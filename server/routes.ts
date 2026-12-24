import { Router, Request, Response, NextFunction } from "express";
import crypto from "node:crypto";
import { prisma, sql } from "./db.js";
import * as svc from "./outreach.service.js";
import * as scraper from "./scraper.service.js";
import * as research from "./research.service.js";

const asyncHandler = (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => { Promise.resolve(fn(req, res, next)).catch(next); };

/** Public endpoints (unsubscribe + Resend webhook) — mounted at /api/outreach. */
export const outreachPublic = Router();

outreachPublic.all("/unsubscribe/:token", asyncHandler(async (req, res) => {
  const ok = await svc.unsubscribe(String(req.params.token));
  res.status(ok ? 200 : 404).type("html").send(`<p style="font-family:Arial;padding:40px">${ok ? "You've been unsubscribed. You won't hear from us again." : "Link not found."}</p>`);
}));

outreachPublic.post("/webhook", asyncHandler(async (req, res) => {
  const secret = process.env.OUTREACH_WEBHOOK_SECRET || "";
  if (!secret || String(req.query.secret || "") !== secret) { res.status(401).end(); return; }
  await svc.handleResendEvent(req.body);
  res.json({ ok: true });
}));

/** Admin endpoints for the Outreach portal — mounted at /api/outreach-admin. Simple email+password login (internal use). */
const TOKEN_TTL_MS = 12 * 3600_000;
const secret = () => process.env.OUTREACH_AUTH_SECRET || "";
const b64 = (b: Buffer | string) => Buffer.from(b).toString("base64url");
const sign = (payload: string) => crypto.createHmac("sha256", secret()).update(payload).digest("base64url");
const safeEq = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };

function issueToken(email: string) {
  const p = b64(JSON.stringify({ email, exp: Date.now() + TOKEN_TTL_MS }));
  return `${p}.${sign(p)}`;
}
function verifyToken(t: string): string | null {
  if (secret().length < 16) return null;
  const [p, sig] = t.split(".");
  if (!p || !sig || !safeEq(sig, sign(p))) return null;
  try { const d = JSON.parse(Buffer.from(p, "base64url").toString()); return d.exp > Date.now() ? String(d.email) : null; } catch { return null; }
}

const fails = new Map<string, { n: number; until: number }>();

export const outreachAdmin = Router();

outreachAdmin.post("/auth/login", (req, res) => {
  const ip = req.ip || "x";
  const f = fails.get(ip);
  if (f && f.n >= 5 && f.until > Date.now()) { res.status(429).json({ error: "Too many attempts. Try again in a minute." }); return; }
  const wantEmail = (process.env.OUTREACH_ADMIN_EMAIL || "").toLowerCase();
  const wantPass = process.env.OUTREACH_ADMIN_PASSWORD || "";
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");
  const ok = !!wantEmail && wantPass.length >= 8 && secret().length >= 16 && safeEq(email, wantEmail) && safeEq(password, wantPass);
  if (!ok) { fails.set(ip, { n: (f && f.until > Date.now() ? f.n : 0) + 1, until: Date.now() + 60_000 }); res.status(401).json({ error: "Invalid email or password" }); return; }
  fails.delete(ip);
  res.json({ token: issueToken(email), email });
});

function requireAuth(req: Request, res: Response, next: NextFunction) {
  const email = verifyToken((req.headers.authorization || "").replace(/^Bearer /, ""));
  if (!email) { res.status(401).json({ error: "Session expired. Please sign in again." }); return; }
  (req as any).outreachUser = email;
  next();
}
outreachAdmin.use(requireAuth);
outreachAdmin.get("/auth/me", (req, res) => { res.json({ email: (req as any).outreachUser }); });

outreachAdmin.patch("/settings", asyncHandler(async (req, res) => {
  for (const k of ["scraperEnabled", "senderEnabled"] as const) {
    if (typeof req.body?.[k] === "boolean") await svc.setFlag(k, req.body[k]);
  }
  res.json(await svc.getFlags());
}));

outreachAdmin.get("/templates", (_req, res) => { res.json({ items: svc.getTemplates() }); });

// One niche per request so each call fits in a serverless time limit; the dashboard loops over niches.
outreachAdmin.post("/scrape", asyncHandler(async (req, res) => {
  const niche = String(req.body?.niche || "").toUpperCase();
  if (!(svc.NICHES as readonly string[]).includes(niche)) { res.status(400).json({ error: "Unknown niche" }); return; }
  res.json({ results: [await scraper.scrapeNiche(niche as svc.Niche, 20, 40_000)] });
}));

outreachAdmin.get("/scrape-logs", asyncHandler(async (_req, res) => { res.json({ items: await scraper.recentScrapeLogs() }); }));

outreachAdmin.get("/overview", asyncHandler(async (_req, res) => {
  const [brands, contacts, senders, flags, founders, kinds, pending, niches] = await Promise.all([
    prisma.outreachBrand.groupBy({ by: ["status"], _count: true }),
    prisma.outreachContact.groupBy({ by: ["status"], _count: true }),
    svc.senderStats(),
    svc.getFlags(),
    prisma.outreachFounder.count(),
    prisma.outreachContact.groupBy({ by: ["kind"], where: { founderId: { not: null }, kind: "PUBLISHED" } }),
    prisma.outreachBrand.count({ where: { researchedAt: null, status: { in: ["ENRICHED", "NO_CONTACT", "EMAILED", "APPROVED"] } } }),
    prisma.outreachBrand.groupBy({ by: ["niche"], _count: true }),
  ]);
  res.json({ brands, niches, contacts, senders, flags, founders: { total: founders, withEmail: kinds.length, pendingResearch: pending } });
}));

outreachAdmin.get("/brands", asyncHandler(async (req, res) => {
  const qs = req.query as Record<string, string | undefined>;
  const page = Math.max(1, Number(qs.page) || 1);
  const pageSize = Math.min(100, Math.max(5, Number(qs.pageSize) || 25));
  const base: string[] = [];
  const params: unknown[] = [];
  const ph = (v: unknown) => { params.push(v); return `$${params.length}`; };
  if (qs.niche) base.push(`b."niche" = ${ph(qs.niche)}`);
  const term = (qs.q || "").trim().replace(/[%_\\]/g, "");
  if (term) {
    const p = ph(`%${term}%`);
    base.push(`(b."name" ILIKE ${p} OR b."domain" ILIKE ${p} OR EXISTS (SELECT 1 FROM outreach_contacts c WHERE c."brandId"=b."id" AND (c."email" ILIKE ${p} OR c."name" ILIKE ${p})) OR EXISTS (SELECT 1 FROM outreach_founders f WHERE f."brandId"=b."id" AND f."name" ILIKE ${p}))`);
  }
  const hasC = `EXISTS (SELECT 1 FROM outreach_contacts c WHERE c."brandId"=b."id")`;
  const hasF = `EXISTS (SELECT 1 FROM outreach_founders f WHERE f."brandId"=b."id")`;
  if (qs.contact === "yes") base.push(hasC);
  if (qs.contact === "no") base.push(`NOT ${hasC}`);
  if (qs.founder === "yes") base.push(hasF);
  if (qs.founder === "no") base.push(`NOT ${hasF}`);
  const roles: Record<string, string> = {
    founder: `c."role" IN ('FOUNDER','COFOUNDER','CEO')`, partnerships: `c."role" = 'PARTNERSHIPS'`,
    marketing: `c."role" = 'MARKETING'`, decision: `c."score" >= 60`,
  };
  if (qs.quality && roles[qs.quality]) base.push(`EXISTS (SELECT 1 FROM outreach_contacts c WHERE c."brandId"=b."id" AND ${roles[qs.quality]})`);
  const wh = (extra: string[]) => (base.length + extra.length ? `WHERE ${[...base, ...extra].join(" AND ")}` : "");
  const sp = [...params];
  const statusCond = qs.status ? [`b."status" = $${sp.push(qs.status)}`] : [];
  const order: Record<string, string> = {
    newest: `b."createdAt" DESC`, oldest: `b."createdAt" ASC`, name: `LOWER(b."name") ASC`,
    best: `COALESCE((SELECT MAX(c."score") FROM outreach_contacts c WHERE c."brandId"=b."id"),0) DESC, b."createdAt" DESC`,
  };
  const orderBy = order[qs.sort || ""] || order.newest;
  const [rows, count, facets] = await Promise.all([
    sql(`SELECT b."id" FROM outreach_brands b ${wh(statusCond)} ORDER BY ${orderBy} LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`, sp),
    sql(`SELECT COUNT(*)::int AS n FROM outreach_brands b ${wh(statusCond)}`, sp),
    sql(`SELECT b."status", COUNT(*)::int AS n FROM outreach_brands b ${wh([])} GROUP BY b."status"`, params),
  ]);
  const ids: string[] = rows.rows.map((r: any) => r.id);
  const found: any[] = ids.length ? await prisma.outreachBrand.findMany({
    where: { id: { in: ids } },
    include: { contacts: { where: { kind: "PUBLISHED" }, orderBy: { score: "desc" } }, founders: { orderBy: { confidence: "desc" } } },
  }) : [];
  const items = ids.map((id) => found.find((b) => b.id === id)).filter(Boolean);
  res.json({ items, total: count.rows[0].n, page, pageSize, facets: Object.fromEntries(facets.rows.map((r: any) => [r.status, r.n])) });
}));

// Founder research (site pages, Wikidata, news, email patterns). Time-boxed so it fits a serverless request.
outreachAdmin.post("/research", asyncHandler(async (req, res) => {
  const id = req.body?.brandId as string | undefined;
  if (id) { res.json({ results: [await research.researchBrand(id, 25_000)] }); return; }
  res.json({ results: await research.researchPending(Math.min(Number(req.body?.limit) || 12, 30), 45_000) });
}));

// Founders found so far, with their email candidates. Filtered in JS (a few thousand rows at most).
outreachAdmin.get("/founders", asyncHandler(async (req, res) => {
  const { niche, kind, q, withEmail } = req.query as Record<string, string | undefined>;
  const rows = await prisma.outreachFounder.findMany({ include: { brand: true, contacts: { where: { kind: "PUBLISHED" } } }, orderBy: { confidence: "desc" }, take: 2000 });
  const needle = (q || "").toLowerCase();
  const items = rows.filter((f: any) => {
    if (niche && f.brand?.niche !== niche) return false;
    if (kind && !f.contacts.some((c: any) => c.kind === kind)) return false;
    if (withEmail === "1" && !f.contacts.length) return false;
    if (needle && !`${f.name} ${f.brand?.name} ${f.brand?.domain}`.toLowerCase().includes(needle)) return false;
    return true;
  });
  res.json({ items });
}));

outreachAdmin.post("/brands/import", asyncHandler(async (req, res) => {
  const rows = Array.isArray(req.body?.rows) ? req.body.rows.slice(0, 500) : [];
  res.json(await svc.importBrands(rows));
}));

outreachAdmin.post("/enrich", asyncHandler(async (req, res) => {
  const id = req.body?.brandId as string | undefined;
  res.json(id ? await svc.enrichBrand(id) : { results: await svc.enrichPending(Math.min(Number(req.body?.limit) || 30, 60), 45_000, true) });
}));

outreachAdmin.patch("/contacts/:id", asyncHandler(async (req, res) => {
  const status = String(req.body?.status || "");
  if (!["APPROVED", "REJECTED", "NEW", "REPLIED"].includes(status)) { res.status(400).json({ error: "Bad status" }); return; }
  const c = await prisma.outreachContact.update({ where: { id: String(req.params.id) }, data: { status } });
  if (status === "APPROVED") await prisma.outreachBrand.update({ where: { id: c.brandId }, data: { status: "APPROVED" } });
  res.json({ contact: c });
}));

outreachAdmin.patch("/brands/:id", asyncHandler(async (req, res) => {
  const status = String(req.body?.status || "");
  if (!["REPLIED", "ONBOARDED", "REJECTED", "NEW"].includes(status)) { res.status(400).json({ error: "Bad status" }); return; }
  const brand = await prisma.outreachBrand.update({ where: { id: String(req.params.id) }, data: { status } });
  // a brand that replied / onboarded / was rejected must stop all follow-ups to its contacts too
  if (status === "REPLIED" || status === "ONBOARDED") await sql(`UPDATE outreach_contacts SET "status"='REPLIED' WHERE "brandId"=$1 AND "status" IN ('NEW','APPROVED','SENT')`, [brand.id]);
  if (status === "REJECTED") await sql(`UPDATE outreach_contacts SET "status"='REJECTED' WHERE "brandId"=$1 AND "status" IN ('NEW','APPROVED','SENT')`, [brand.id]);
  res.json({ brand });
}));

outreachAdmin.get("/sequences", asyncHandler(async (req, res) => {
  const { page, pageSize, q, state } = req.query as Record<string, string | undefined>;
  res.json(await svc.sequences({ page: Number(page) || 1, pageSize: Math.min(Number(pageSize) || 25, 100), q, state }));
}));
outreachAdmin.get("/replies", asyncHandler(async (_req, res) => { res.json({ items: await svc.listReplies() }); }));
outreachAdmin.get("/suppressions", asyncHandler(async (_req, res) => { res.json({ items: await svc.listSuppressions() }); }));
outreachAdmin.post("/pause", asyncHandler(async (req, res) => {
  try { res.json(await svc.pauseTarget(String(req.body?.target || ""), req.body?.note)); } catch (e: any) { res.status(400).json({ error: e.message }); }
}));
outreachAdmin.post("/resume/:id", asyncHandler(async (req, res) => { res.json(await svc.resumeTarget(String(req.params.id))); }));

outreachAdmin.post("/send-now", asyncHandler(async (req, res) => {
  const ids = Array.isArray(req.body?.contactIds) ? req.body.contactIds.filter((x: unknown) => typeof x === "string") : [];
  if (!ids.length) { res.status(400).json({ error: "Select at least one contact" }); return; }
  res.json(await svc.sendNow(ids));
}));

// Bulk send by contact type. dryRun only counts; otherwise sends one chunk (<=25) and reports what is left.
outreachAdmin.post("/send-bulk", asyncHandler(async (req, res) => {
  const groups: string[] = Array.isArray(req.body?.groups) ? req.body.groups.filter((g: unknown) => typeof g === "string") : [];
  const niche = typeof req.body?.niche === "string" && req.body.niche ? req.body.niche : undefined;
  const ids = await svc.bulkCandidates(groups, niche);
  const capacity = (await svc.senderStats()).reduce((a, s) => a + s.remaining, 0);
  if (req.body?.dryRun) {
    const contacts = await svc.bulkCandidateList(groups, niche);
    res.json({ matched: contacts.length, capacity, contacts });
    return;
  }
  const want = Math.min(Number(req.body?.limit) || 25, 25, capacity);
  if (want <= 0) { res.json({ matched: ids.length, capacity, sent: 0, failed: 0, reason: capacity <= 0 ? "Daily sending limit reached. Sending resumes tomorrow." : undefined }); return; }
  const out = await svc.sendNow(ids.slice(0, want));
  const sent = out.results.filter((r) => r.ok).length;
  res.json({ matched: ids.length - sent, capacity: capacity - sent, sent, failed: out.results.length - sent, reason: out.reason, errors: out.results.filter((r) => !r.ok).slice(0, 3).map((r) => `${r.email}: ${r.error}`) });
}));

outreachAdmin.get("/sent-emails", asyncHandler(async (req, res) => {
  const { page, pageSize, q, niche, status } = req.query as Record<string, string | undefined>;
  res.json(await svc.sentEmails({ page: Number(page) || 1, pageSize: Number(pageSize) || 25, q, niche, status }));
}));

outreachAdmin.post("/send-batch", asyncHandler(async (req, res) => {
  // manual trigger: small batch, no artificial spacing so the request returns quickly
  res.json(await svc.runSendBatch({ maxPerRun: Math.min(Number(req.body?.limit) || 5, 10), spacing: false }));
}));

outreachAdmin.post("/check-replies", asyncHandler(async (_req, res) => {
  const { detectReplies } = await import("./reply-detector.js");
  try { res.json(await detectReplies(40_000)); } catch (e: any) { res.status(502).json({ error: `Mailbox check failed: ${e.message}` }); }
}));
