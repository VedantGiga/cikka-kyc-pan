import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { prisma, sql } from "./db.js";
import { pauseTarget, render } from "./outreach.service.js";

const OWN = ["cikka.club"];
const FREE = new Set(["gmail.com", "yahoo.com", "yahoo.in", "outlook.com", "hotmail.com", "icloud.com", "rediffmail.com", "proton.me", "protonmail.com", "live.com"]);
const SKIP_FROM = /(mailer-daemon|postmaster|no-?reply|donotreply|bounce)/i;
const SKIP_SUBJECT = /(ticket (received|#|no)|ticket #|mail acknowledg|acknowledg(e)?ment|request (received|logged)|we have received|undeliverable|delivery status|automatic reply|auto[- ]?reply|out of office|failure notice)/i;

/** "Re: Fwd: Listing X on Cikka" -> "listing x on cikka" */
const norm = (subj: string) => subj.replace(/^\s*((re|fwd?|aw|sv)\s*:\s*)+/i, "").replace(/\s+/g, " ").trim().toLowerCase();

export const replyDetectorConfigured = () => !!(process.env.IMAP_USER && process.env.IMAP_PASSWORD);

async function getSetting(key: string) { return (await prisma.outreachSetting.findUnique({ where: { key } }))?.value; }
async function setSetting(key: string, value: string) { await prisma.outreachSetting.upsert({ where: { key }, create: { key, value }, update: { value } }); }

/** Reads new mail in the business mailbox; a reply from (or CC'ing) someone we emailed pauses their follow-ups. */
export async function detectReplies(maxMs = 25_000) {
  if (!replyDetectorConfigured()) return { skipped: "IMAP_USER / IMAP_PASSWORD not set" };
  const deadline = Date.now() + maxMs;
  const client = new ImapFlow({
    host: process.env.IMAP_HOST || "imap.gmail.com", port: Number(process.env.IMAP_PORT) || 993, secure: true,
    auth: { user: process.env.IMAP_USER!, pass: process.env.IMAP_PASSWORD! }, logger: false,
  });
  const paused: string[] = [];
  let scanned = 0;
  await client.connect();
  const lock = await client.getMailboxLock(process.env.IMAP_MAILBOX || "INBOX");
  try {
    const validity = String((client.mailbox as any)?.uidValidity ?? "");
    const lastUid = validity === (await getSetting("replyUidValidity")) ? Number(await getSetting("replyLastUid") || 0) : 0;
    const range = lastUid ? `${lastUid + 1}:*` : undefined;
    const since = new Date(Date.now() - 10 * 86_400_000);
    const uids = ((await client.search(range ? { uid: range } : { since }, { uid: true })) || []).filter((u) => u > lastUid).sort((a, b) => a - b).slice(0, 60);
    let maxUid = lastUid;
    for (const uid of uids) {
      if (Date.now() > deadline) break;
      const msg = await client.fetchOne(String(uid), { source: true }, { uid: true });
      maxUid = Math.max(maxUid, uid); scanned++;
      if (!msg || !msg.source) continue;
      const m = await simpleParser(msg.source);
      const subject = m.subject || "";
      const from = m.from?.value?.[0]?.address?.toLowerCase() || "";
      if (!from || SKIP_FROM.test(from) || SKIP_SUBJECT.test(subject) || OWN.some((d) => from.endsWith("@" + d))) continue;
      if (String(m.headers.get("auto-submitted") || "").toLowerCase().startsWith("auto-")) continue;

      // sender + everyone on To/CC (the reply may come from a colleague and CC us), excluding our own addresses
      const addrs = new Set<string>([from]);
      for (const f of [m.to, m.cc]) for (const a of (Array.isArray(f) ? f : f ? [f] : [])) for (const v of a.value) if (v.address) addrs.add(v.address.toLowerCase());
      for (const a of [...addrs]) if (OWN.some((d) => a.endsWith("@" + d))) addrs.delete(a);

      // Only a reply to an outreach mail we sent counts: the subject must be (Re:) one of the subjects
      // that cikka-kyc-pan sent to that brand. Unrelated mail from the same company is ignored.
      const replySubject = norm(subject);
      if (!replySubject) continue;
      const pausedHere = new Set<string>();
      for (const a of addrs) {
        const domain = a.split("@")[1];
        const cands = (await sql(
          `SELECT c."email", c."name", b."domain", b."name" AS "brandName", b."niche" FROM outreach_contacts c JOIN outreach_brands b ON b."id"=c."brandId"
           WHERE EXISTS (SELECT 1 FROM outreach_emails e WHERE e."contactId"=c."id" AND e."status"<>'FAILED')
             AND (c."email"=$1 OR ($2::boolean = false AND (b."domain"=$3 OR lower(split_part(c."email",'@',2))=$3)))`,
          [a, FREE.has(domain), domain])).rows;
        const hit = cands.find((c: any) => [1, 2, 3].some((st) => norm(render(st, c.brandName, c.niche, c.name ?? undefined).subject) === replySubject));
        if (!hit) continue;
        const target = FREE.has(domain) || hit.email === a && domain !== hit.domain ? a : hit.domain;
        if (pausedHere.has(target)) continue; pausedHere.add(target);
        const r = await pauseTarget(target, `Auto: reply from ${from} — "${subject.slice(0, 80)}"`, { subject, fromEmail: from, source: "auto", date: m.date });
        if (r.contactsPaused) paused.push(target);
      }
    }
    await setSetting("replyUidValidity", validity);
    if (maxUid > lastUid) await setSetting("replyLastUid", String(maxUid));
  } finally { lock.release(); await client.logout().catch(() => {}); }
  return { scanned, paused: [...new Set(paused)] };
}
