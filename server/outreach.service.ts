import { readFileSync } from "node:fs";
import path from "node:path";
import dns from "node:dns/promises";
import { Resend } from "resend";
import { prisma, sql } from "./db.js";

export const NICHES = ["COSMETICS", "FASHION", "SHOES", "BAGS", "PERFUME"] as const;
export type Niche = (typeof NICHES)[number];

/** Public origin used in unsubscribe links. Falls back to the Vercel deployment URL. */
export function publicBase(): string {
  const v = process.env.OUTREACH_PUBLIC_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "") || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "");
  return v.replace(/\/$/, "");
}

// ---------------------------------------------------------------- senders
// OUTREACH_SENDERS='[{"key":"re_xxx","from":"Cikka <partners@mail1.cikka.club>","dailyCap":90}, ...]'  (one per Resend account)
export interface Sender { key: string; from: string; dailyCap: number }

export function loadSenders(): Sender[] {
  const from = (process.env.OUTREACH_FROM_EMAIL || "Cikka <business@cikka.club>").trim();
  const cap = Math.min(Number(process.env.OUTREACH_DAILY_CAP) || 90, 95);
  // 1) explicit list (one entry per Resend account)
  try {
    const raw = JSON.parse(process.env.OUTREACH_SENDERS || "[]");
    const list = (Array.isArray(raw) ? raw : [])
      .filter((x) => x?.key)
      .map((x) => ({ key: String(x.key), from: String(x.from || from), dailyCap: Math.min(Number(x.dailyCap) || cap, 95) }));
    if (list.length) return list;
  } catch { /* fall through to env keys */ }
  // 2) RESEND_API_KEY, plus optional RESEND_API_KEY_2 .. RESEND_API_KEY_5, all sending from business@cikka.club
  const keys = [process.env.RESEND_API_KEY, ...[2, 3, 4, 5].map((n) => process.env[`RESEND_API_KEY_${n}`])]
    .map((k) => (k || "").trim()).filter(Boolean);
  return keys.map((key) => ({ key, from, dailyCap: cap }));
}

const startOfDay = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };

export async function senderStats() {
  const senders = loadSenders();
  const rows = await prisma.outreachEmail.groupBy({
    by: ["senderIdx"], where: { sentAt: { gte: startOfDay() } }, _count: true,
  });
  return senders.map((s, i) => {
    const sent = rows.find((r) => r.senderIdx === i)?._count ?? 0;
    return { index: i, from: s.from, dailyCap: s.dailyCap, sentToday: sent, remaining: Math.max(0, s.dailyCap - sent) };
  });
}

// ---------------------------------------------------------------- enrichment (free: crawl the brand's own site)
const PATHS = ["", "/pages/contact", "/contact", "/contact-us", "/pages/contact-us", "/about", "/about-us", "/pages/about-us", "/pages/our-story", "/our-story", "/pages/team", "/team", "/pages/founders", "/partner", "/partners", "/partnership", "/partnerships", "/partner-with-us", "/pages/partner-with-us", "/collaborate", "/collaborations", "/pages/collaborations", "/wholesale", "/pages/wholesale", "/sell-with-us", "/press", "/pages/press", "/media", "/.well-known/security.txt"];
const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
const JUNK_EMAIL = /(\.(png|jpe?g|gif|svg|webp)$|sentry|wixpress|example\.|your@|name@|user@|@2x)/i;
const GENERIC_LOCALS = ["hello", "hi", "contact", "care", "wecare", "support", "info", "help", "sales", "orders", "customercare", "customercare", "feedback", "enquiry", "enquiries", "query", "service", "returns", "grievance", "shop", "store", "hey", "namaste", "talk", "admin", "office"];
const NO_REPLY = /^(no-?reply|do-?not-?reply|donotreply|mailer-daemon|postmaster|abuse|privacy|legal|unsubscribe|bounce|notifications?|newsletter|webmaster|security|careers?|jobs?|hr|recruit\w*)\b/i;

/** Emails inside escaped JSON/URLs come out as "u003eabc@x.com" or "%20abc@x.com"; strip the junk prefix. */
function cleanEmail(raw: string): string {
  let e = raw.toLowerCase();
  try { e = decodeURIComponent(e); } catch { /* keep */ }
  e = e.replace(/^(u003[ce]|u0026|x3[ce]|%[0-9a-f]{2})+/i, "").replace(/^[^a-z0-9]+/, "");
  return e;
}

/** Fetches a page and returns its HTML plus the final URL. Pages that redirect off the brand's own domain are ignored, so every address comes from the exact business. */
const blocked = new Set<number>();
async function fetchPage(url: string, domain: string): Promise<{ html: string; url: string }> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
    const res = await fetch(url, { signal: ctrl.signal, redirect: "follow", headers: { "User-Agent": "Mozilla/5.0 (compatible; CikkaPartnerBot/1.0; +https://cikka.club)" } });
    clearTimeout(t);
    if (res.status >= 500 || res.status === 403 || res.status === 401) { blocked.add(res.status); return { html: "", url }; }
    const host = new URL(res.url).hostname.replace(/^www\./, "").toLowerCase();
    const bd = baseDomain(domain);
    if (!(host === bd || host.endsWith("." + bd))) return { html: "", url };
    const ct = res.headers.get("content-type") || "";
    if (!ct.includes("text/html")) return { html: "", url };
    return { html: (await res.text()).slice(0, 600_000), url: res.url };
  } catch { return { html: "", url }; }
}

/** Same-domain links on a page that are likely to hold contact details (contact, partner, wholesale, team, policies...). */
const CONTACT_LINK = /contact|reach-?us|get-in-touch|connect|partner|collab|wholesale|bulk|corporate|gifting|distribut|vendor|sell-with|become|press|media|about|team|founder|leadership|story|policies|policy|support|help/i;
function discoverLinks(html: string, pageUrl: string, domain: string): string[] {
  const out = new Set<string>();
  const bd = baseDomain(domain);
  for (const m of html.matchAll(/<a\b[^>]*?href=["']([^"'#]+)["']/gi)) {
    try {
      const u = new URL(m[1].replace(/&amp;/g, "&"), pageUrl);
      const host = u.hostname.replace(/^www\./, "").toLowerCase();
      if (!(host === bd || host.endsWith("." + bd))) continue;
      if (/\.(png|jpe?g|gif|svg|webp|pdf|css|js|xml|ico|zip)$/i.test(u.pathname)) continue;
      if (!CONTACT_LINK.test(u.pathname)) continue;
      out.add(`${u.protocol}//${u.host}${u.pathname.replace(/\/$/, "")}`);
    } catch { /* skip bad href */ }
  }
  return [...out];
}

/** schema.org Organization / ContactPoint emails published in a page's JSON-LD. */
function jsonLdEmails(html: string): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    const walk = (n: any) => {
      if (!n || typeof n !== "object") return;
      if (Array.isArray(n)) return n.forEach(walk);
      if (typeof n.email === "string") out.push(n.email.replace(/^mailto:/i, ""));
      Object.values(n).forEach(walk);
    };
    try { walk(JSON.parse(m[1])); } catch { /* ignore invalid JSON-LD */ }
  }
  return out;
}

/** in.sugarcosmetics.com -> sugarcosmetics.com (brand mailboxes live on the bare domain). */
export function baseDomain(d: string): string {
  const parts = d.split(".");
  while (parts.length > 2 && !(parts.length === 3 && /^(co|com|org|net)$/.test(parts[1])) && /^(www|in|shop|store|buy|m|app|web|india|en)$/.test(parts[0])) parts.shift();
  return parts.join(".");
}

export function normalizeDomain(input: string): string | null {
  try {
    const u = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
    return u.hostname.replace(/^www\./, "").toLowerCase() || null;
  } catch { return null; }
}

function classify(email: string, nearText: string): { role: string; score: number; name?: string } {
  const local = email.split("@")[0].toLowerCase();
  const ctx = nearText.toLowerCase();
  const nameMatch = nearText.match(/([A-Z][a-z]+(?:\s[A-Z][a-z]+){1,2})\s*[,\-–|(]?\s*(Co-?\s?Founder|Founder|CEO|Director)/);
  if (/co-?\s?founder/.test(ctx) && nameMatch) return { role: "COFOUNDER", score: 90, name: nameMatch[1] };
  if (nameMatch) return { role: /ceo/i.test(nameMatch[2]) ? "CEO" : "FOUNDER", score: 90, name: nameMatch[1] };
  if (/founder|ceo/.test(local)) return { role: "FOUNDER", score: 85 };
  if (/partner|collab|business|brand|bd|affiliate|wholesale/.test(local)) return { role: "PARTNERSHIPS", score: 75 };
  if (/market|growth|pr$|media/.test(local)) return { role: "MARKETING", score: 65 };
  if (local === "team") return { role: "TEAM", score: 60 };
  if (GENERIC_LOCALS.includes(local)) return { role: "GENERIC", score: 35 };
  // firstname@brand.com with no founder evidence: could be anyone on the team, so keep it low and let a human decide
  return { role: "TEAM", score: 40 };
}

/** Does the domain accept mail? System DNS first, then Cloudflare DNS-over-HTTPS (system DNS is flaky on some networks). */
export async function hasMx(domain: string): Promise<boolean> {
  try { if ((await dns.resolveMx(domain)).length > 0) return true; } catch { /* fall through */ }
  try {
    const r = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=MX`, { headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(5000) });
    const j: any = await r.json();
    return j?.Status === 0 && (j?.Answer?.length ?? 0) > 0;
  } catch { return false; }
}

// ---------------------------------------------------------------- Google search layer
const SEARCH_SKIP = /(^|\.)(google|facebook|instagram|twitter|x|linkedin|youtube|pinterest|reddit|quora|wikipedia|whatsapp|amazon|flipkart)\./i;
export const googleSearchConfigured = () => !!(process.env.GOOGLE_SEARCH_API_KEY && process.env.GOOGLE_SEARCH_CX);

/** One Google search through the official Custom Search JSON API (Google scraping is blocked for bots). Returns result text (titles + snippets) and result URLs. */
async function webSearch(query: string): Promise<{ text: string; urls: string[]; error?: string }> {
  if (!googleSearchConfigured()) return { text: "", urls: [], error: "not-configured" };
  try {
    const u = new URL("https://www.googleapis.com/customsearch/v1");
    u.searchParams.set("key", process.env.GOOGLE_SEARCH_API_KEY!);
    u.searchParams.set("cx", process.env.GOOGLE_SEARCH_CX!);
    u.searchParams.set("q", query);
    u.searchParams.set("gl", "in");
    u.searchParams.set("num", "10");
    const r = await fetch(u, { signal: AbortSignal.timeout(9000) });
    if (!r.ok) return { text: "", urls: [], error: r.status === 429 ? "quota" : `http-${r.status}` };
    const j: any = await r.json();
    const items: any[] = j.items ?? [];
    const text = items.map((i) => `${i.title ?? ""} ${i.snippet ?? ""} ${i.link ?? ""} ${JSON.stringify(i.pagemap?.metatags?.[0] ?? {})}`).join(" ");
    return { text, urls: items.map((i) => String(i.link || "")).filter(Boolean) };
  } catch { return { text: "", urls: [], error: "network" }; }
}

let googleError: string | undefined;
/** Web search for addresses on the brand's own domain, in result snippets and in the top result pages (press, directories, the brand's own pages). */
async function searchContacts(brandName: string, domain: string, deadline: number): Promise<{ email: string; source: string }[]> {
  const bd = baseDomain(domain);
  const out = new Map<string, string>();
  const take = (blob: string, source: string) => {
    for (const m of blob.matchAll(EMAIL_RE)) {
      const email = cleanEmail(m[0]);
      const edom = email.split("@")[1];
      if (JUNK_EMAIL.test(email) || NO_REPLY.test(email.split("@")[0]) || !(edom === bd || edom.endsWith("." + bd))) continue;
      if (!out.has(email)) out.set(email, source);
    }
  };
  const queries = [`"@${bd}"`, `"${bd}" contact email`, `"${brandName}" founder email "@${bd}"`, `"${brandName}" partnership collaboration email "@${bd}"`, `site:${bd} "@${bd}"`];
  const pages: string[] = [];
  for (const q of queries) {
    if (Date.now() > deadline) break;
    const r = await webSearch(q);
    if (r.error) { googleError = r.error; if (r.error === "not-configured" || r.error === "quota") break; }
    take(r.text, `https://www.google.com/search?q=${encodeURIComponent(q)}`);
    for (const u of r.urls) { try { if (!SEARCH_SKIP.test(new URL(u).hostname) && !pages.includes(u)) pages.push(u); } catch { /* skip */ } }
  }
  for (const u of pages.slice(0, 6)) {
    if (Date.now() > deadline) break;
    try {
      const res = await fetch(u, { headers: { "User-Agent": "Mozilla/5.0 (compatible; CikkaPartnerBot/1.0; +https://cikka.club)" }, signal: AbortSignal.timeout(7000), redirect: "follow" });
      if (res.ok && (res.headers.get("content-type") || "").includes("text/html")) take((await res.text()).slice(0, 400_000).replace(/mailto:/gi, " "), u);
    } catch { /* ignore unreachable result */ }
  }
  return [...out].map(([email, source]) => ({ email, source }));
}

export async function enrichBrand(brandId: string, maxMs = 20_000) {
  const deadline = Date.now() + maxMs;
  const brand = await prisma.outreachBrand.findUnique({ where: { id: brandId } });
  if (!brand) throw new Error("Brand not found");
  let phone: string | undefined;
  let instagram: string | undefined;

  const found = new Map<string, { role: string; score: number; name?: string; source: string }>();
  const queue: string[] = PATHS.map((p) => `https://${brand.domain}${p}`);
  const seen = new Set<string>();
  const bd = baseDomain(brand.domain);
  for (let i = 0; i < queue.length && i < 40; i++) {
    if (Date.now() > deadline) break;
    const target = queue[i];
    if (seen.has(target)) continue;
    seen.add(target);
    const { html, url } = await fetchPage(target, brand.domain);
    if (!html) continue;
    seen.add(url);
    // follow contact/partner/about links the site itself exposes (added once, from the first pages)
    if (i < 3) for (const l of discoverLinks(html, url, brand.domain)) if (!seen.has(l) && !queue.includes(l)) queue.push(l);
    const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    instagram ||= html.match(/instagram\.com\/([a-z0-9._]{2,30})/i)?.[1];
    phone ||= text.match(/(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}/)?.[0];
    const hay = html.replace(/mailto:/gi, " ") + " " + text + " " + jsonLdEmails(html).join(" ");
    for (const m of hay.matchAll(EMAIL_RE)) {
      const email = cleanEmail(m[0]);
      if (JUNK_EMAIL.test(email) || NO_REPLY.test(email.split("@")[0]) || !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)) continue;
      const edom = email.split("@")[1];
      // only mailboxes on the brand's own domain
      if (!(edom === bd || edom.endsWith("." + bd))) continue;
      const idx = text.toLowerCase().indexOf(email);
      const near = idx >= 0 ? text.slice(Math.max(0, idx - 120), idx + 120) : "";
      const c = { ...classify(email, near), source: url };
      const prev = found.get(email);
      if (!prev || c.score > prev.score) found.set(email, c);
    }
  }

  // Layer 2: search engines, for brands whose own site hides or blocks contact details
  let searched = false;
  if (found.size === 0 || ![...found.values()].some((c) => c.role !== "GENERIC")) {
    searched = true;
    googleError = undefined;
    for (const r of await searchContacts(brand.name, brand.domain, deadline + 12_000).catch(() => [])) {
      if (!found.has(r.email)) found.set(r.email, { ...classify(r.email, ""), source: r.source });
    }
  }

  const mx = await hasMx(brand.domain);
  let created = 0;
  if (mx) {
    for (const [email, c] of found) {
      const exists = await prisma.outreachContact.findUnique({ where: { email } });
      if (exists) continue;
      await prisma.outreachContact.create({ data: { brandId, email, name: c.name, role: c.role, score: c.score, mxValid: true, sourceUrl: c.source } });
      created++;
    }
  }
  const total = await prisma.outreachContact.count({ where: { brandId } });
  await prisma.outreachBrand.update({
    where: { id: brandId },
    data: { status: total ? "ENRICHED" : "NO_CONTACT", phone: brand.phone ?? phone, instagram: brand.instagram ?? instagram },
  });
  const reason = total ? undefined
    : blocked.size ? "The brand's website blocks automated visits"
    : !mx ? "The domain does not accept email"
    : searched && googleError === "not-configured" ? "Google search is not set up (add GOOGLE_SEARCH_API_KEY and GOOGLE_SEARCH_CX)"
    : searched && googleError === "quota" ? "Google search daily limit reached; try again tomorrow"
    : searched && googleError ? `Google search failed (${googleError})`
    : searched ? "No email address is published on the site or found on Google"
    : "No email address found on the site";
  blocked.clear();
  return { brandId, contactsFound: created, total, reason };
}

/** Looks up contacts for NEW brands (6 at a time) and stops starting new brands once `budgetMs` is used (serverless time limit). */
export async function enrichPending(limit = 10, budgetMs = 40_000, retryNoContact = false) {
  const end = Date.now() + budgetMs;
  const brands = await prisma.outreachBrand.findMany({ where: { status: { in: retryNoContact ? ["NEW", "NO_CONTACT"] : ["NEW"] } }, take: limit, orderBy: { createdAt: "asc" } });
  const out: unknown[] = [];
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(6, brands.length) }, async () => {
    while (i < brands.length && Date.now() < end) {
      const b = brands[i++];
      out.push(await enrichBrand(b.id, Math.max(4000, Math.min(15_000, end - Date.now()))).catch((e) => ({ brandId: b.id, error: String(e?.message || e) })));
    }
  }));
  return out;
}

// ---------------------------------------------------------------- import
export async function importBrands(rows: { name?: string; website: string; niche: string }[]) {
  let added = 0, skipped = 0;
  for (const r of rows) {
    const domain = normalizeDomain(r.website || "");
    const niche = String(r.niche || "").toUpperCase();
    if (!domain || !(NICHES as readonly string[]).includes(niche)) { skipped++; continue; }
    const exists = await prisma.outreachBrand.findUnique({ where: { domain } });
    if (exists) { skipped++; continue; }
    await prisma.outreachBrand.create({ data: { name: r.name?.trim() || domain.split(".")[0], domain, website: `https://${domain}`, niche, source: "import" } });
    added++;
  }
  return { added, skipped };
}

// ---------------------------------------------------------------- email content (per-niche templates)
// Placeholders: {{greeting}} {{brand}}. Step 1 = intro, 2 = follow-up (day 3), 3 = last note (day 6).
interface Tpl { label: string; steps: { subject: string; body: string }[] }
const INTRO = "I'm Sujal, founder of Cikka, a rewards-led shopping app where members earn and spend CI Points on products they love. The rewards are funded by the market itself, not by the brands that sell here.";
// Early-joiner offer, included in the first email of every category.
const PERKS = "As one of our early joiners, {{brand}} would get:\n- 60 days of free advertisement slots\n- A 2% discount on our commission\n- Exclusive visibility\n- Free festive partnership for the next three festivals";
const CTA = "If this sounds interesting, just reply to this email and we'll set up a quick call to walk you through onboarding.";
export const TEMPLATES: Record<string, Tpl> = {
  COSMETICS: { label: "Beauty & cosmetics", steps: [
    { subject: "Bringing {{brand}} to Cikka's beauty shoppers", body: "{{greeting}}\n\n" + INTRO + " Beauty is one of our fastest-growing categories, and {{brand}}'s range stood out to us. We're onboarding a small set of skincare and makeup brands as sellers.\n\n" + PERKS + "\n\n" + CTA + "\n\nThanks," },
    { subject: "Re: Bringing {{brand}} to Cikka's beauty shoppers", body: "{{greeting}}\n\nA quick follow-up on my earlier note. Happy to share how seller onboarding and payouts work for beauty brands, with no commitment.\n\nThanks,\nTeam Cikka" },
    { subject: "Closing the loop on {{brand}} x Cikka", body: "{{greeting}}\n\nI'll close the loop here so I don't clutter your inbox. If selling {{brand}} on Cikka is ever of interest, just reply and we'll pick it up.\n\nThanks,\nTeam Cikka" },
  ] },
  FASHION: { label: "Fashion & apparel", steps: [
    { subject: "Selling {{brand}} on Cikka", body: "{{greeting}}\n\n" + INTRO + " Our members shop fashion often, and {{brand}} fits the kind of homegrown label they look for. We're bringing on a small set of fashion brands as sellers.\n\n" + PERKS + "\n\n" + CTA + "\n\nThanks," },
    { subject: "Re: Selling {{brand}} on Cikka", body: "{{greeting}}\n\nFollowing up on my note below. Glad to share what seller onboarding, listing and payouts look like for fashion brands.\n\nThanks,\nTeam Cikka" },
    { subject: "Last note from Cikka", body: "{{greeting}}\n\nLast message from me, I promise. If you'd like {{brand}} in front of Cikka members, reply any time and we'll take it from there.\n\nThanks,\nTeam Cikka" },
  ] },
  SHOES: { label: "Footwear", steps: [
    { subject: "Footwear partnership: {{brand}} x Cikka", body: "{{greeting}}\n\n" + INTRO + " We're building out our footwear category and {{brand}} is on our shortlist of brands to onboard as sellers.\n\n" + PERKS + "\n\n" + CTA + "\n\nThanks," },
    { subject: "Re: Footwear partnership: {{brand}} x Cikka", body: "{{greeting}}\n\nJust checking in on my earlier email. Happy to walk through onboarding, shipping and payouts for footwear sellers.\n\nThanks,\nTeam Cikka" },
    { subject: "Final note on {{brand}} x Cikka", body: "{{greeting}}\n\nI'll leave it here. If you ever want {{brand}} listed on Cikka, reply and we'll set things up.\n\nThanks,\nTeam Cikka" },
  ] },
  BAGS: { label: "Bags & accessories", steps: [
    { subject: "Listing {{brand}} on Cikka", body: "{{greeting}}\n\n" + INTRO + " We're adding bags and accessories brands, and {{brand}}'s designs caught our eye. We're onboarding a small set of them as sellers.\n\n" + PERKS + "\n\n" + CTA + "\n\nThanks," },
    { subject: "Re: Listing {{brand}} on Cikka", body: "{{greeting}}\n\nFollowing up on my last email. I can share the onboarding steps and how payouts work whenever you're ready.\n\nThanks,\nTeam Cikka" },
    { subject: "Closing the loop: {{brand}} x Cikka", body: "{{greeting}}\n\nI won't keep emailing. If {{brand}} on Cikka sounds interesting later, just reply.\n\nThanks,\nTeam Cikka" },
  ] },
  PERFUME: { label: "Fragrance", steps: [
    { subject: "Bringing {{brand}} fragrances to Cikka", body: "{{greeting}}\n\n" + INTRO + " Fragrance is a category our members love to gift and explore, and {{brand}} is a brand we'd like to feature. We're onboarding a few fragrance brands as sellers.\n\n" + PERKS + "\n\n" + CTA + "\n\nThanks," },
    { subject: "Re: Bringing {{brand}} fragrances to Cikka", body: "{{greeting}}\n\nA quick follow-up. Happy to explain how seller onboarding and payouts work for fragrance brands, no commitment.\n\nThanks,\nTeam Cikka" },
    { subject: "Last note from Cikka", body: "{{greeting}}\n\nLast one from me. If you'd like {{brand}} on Cikka, reply any time and we'll pick it up.\n\nThanks,\nTeam Cikka" },
  ] },
};

const fill = (t: string, brand: string, greeting: string) => t.replace(/{{greeting}}/g, greeting).replace(/{{brand}}/g, brand);

export const CALENDLY_URL = "https://calendly.com/sujal-cikka/30min";
const REPLY_TO = (process.env.OUTREACH_REPLY_TO || "business@cikka.club").trim();
const PHONE = "+91 7990318345";

/**
 * Email-safe (tables + inline CSS) footer: company contact line + a "schedule a meeting" call to action.
 * It deliberately does NOT repeat a person's name: each email already ends with its own sign-off
 * (Sujal on the intro, Team Cikka on the follow-ups).
 */
export function signatureHtml(logoSrc = "cid:cikka-logo"): string {
  return `
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin-top:28px;font-family:Arial,Helvetica,sans-serif">
 <tr><td style="border-top:1px solid #ececf3;padding-top:18px">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
   <td style="vertical-align:middle;padding-right:14px"><img src="${logoSrc}" width="44" height="44" alt="Cikka" style="display:block;border:0;width:44px;height:44px"></td>
   <td style="vertical-align:middle;font-size:13px;line-height:1.5;color:#6b6b80">
    <span style="color:#14142b;font-size:14px;font-weight:700">Sujal</span><br>Founder, Cikka<br>
    <a href="tel:+917990318345" style="color:#14142b;font-size:14px;font-weight:700;text-decoration:none">${PHONE}</a><br>
    <a href="${CALENDLY_URL}" target="_blank" style="color:#6d28d9;font-weight:600;text-decoration:none">Schedule a meeting to understand more &rarr;</a>
   </td>
  </tr></table>
 </td></tr>
 <tr><td style="padding-top:12px;font-size:11.5px;line-height:1.6;color:#9a9ab0">
  For more business enquiries, email <a href="mailto:business@cikka.club" style="color:#6d28d9;text-decoration:none">business@cikka.club</a> or visit <a href="https://seller.cikka.club" style="color:#6d28d9;text-decoration:none">seller.cikka.club</a>
 </td></tr>
</table>`;
}

let logoCache: Buffer | null | undefined;
/** Inline (CID) logo so it shows without hosting; null if the file is missing. */
function logoAttachment() {
  if (logoCache === undefined) {
    try { logoCache = readFileSync(path.resolve(process.cwd(), "public/logo.png")); } catch { logoCache = null; }
  }
  return logoCache ? [{ filename: "cikka-logo.png", content: logoCache, contentId: "cikka-logo" }] : undefined;
}

function signatureText(): string {
  return `--\nSujal\nFounder, Cikka | ${PHONE}\nSchedule a meeting to understand more (30 minutes, no commitment): ${CALENDLY_URL}\nFor more business enquiries, email business@cikka.club or visit seller.cikka.club`;
}

export function render(step: number, brandName: string, niche: string, contactName: string | undefined, _unsubUrl?: string) {
  const tpl = TEMPLATES[niche] || TEMPLATES.FASHION;
  const st = tpl.steps[Math.min(Math.max(step, 1), 3) - 1];
  const greeting = contactName ? `Hi ${contactName.split(" ")[0]},` : `Hi ${brandName} team,`;
  const body = fill(st.body, brandName, greeting);
  const esc = (x: string) => x.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.6;color:#222">${esc(body).split("\n").map((l) => l ? `<p style="margin:0 0 12px">${l}</p>` : "").join("")}${signatureHtml()}</div>`;
  const text = body + "\n\n" + signatureText();
  return { subject: fill(st.subject, brandName, greeting), text, html };
}

export function getTemplates() {
  const footerHtml = signatureHtml("/logo.png");
  return Object.entries(TEMPLATES).map(([niche, t]) => ({
    niche, label: t.label, footerHtml,
    steps: t.steps.map((st, i) => ({ step: i + 1, when: ["Intro", "Follow-up (day 3)", "Last note (day 6)"][i], subject: fill(st.subject, "{{brand}}", "Hi {{name}},"), body: fill(st.body, "{{brand}}", "Hi {{name}},") })),
  }));
}

// ---------------------------------------------------------------- batch sender
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Sends one small batch. Safe to call from cron every few minutes:
 *  - never exceeds a sender's daily cap
 *  - round-robins across Resend accounts so no single mailbox bursts
 *  - max `maxPerRun` emails, spaced 20-60s apart (looks human, protects reputation)
 *  - at most one email per brand per run, and skips unsubscribed/bounced/replied contacts
 *  - follow-ups only after 3 days (step 2) / 6 days from the first email (step 3) with no reply
 */
export async function runSendBatch(opts: { maxPerRun?: number; spacing?: boolean } = {}) {
  const senders = loadSenders();
  if (!senders.length) return { sent: 0, reason: "No senders configured (OUTREACH_SENDERS)" };
  const base = publicBase();
  const maxPerRun = opts.maxPerRun ?? 5;
  const stats = await senderStats();
  const remaining = stats.map((s) => s.remaining);
  if (!remaining.some((r) => r > 0)) return { sent: 0, reason: "Daily caps reached" };

  const day = 86_400_000;
  const due: { contactId: string; step: number }[] = [];
  const fresh = await prisma.outreachContact.findMany({
    where: { status: "APPROVED", emails: { none: {} } },
    orderBy: { score: "desc" }, take: maxPerRun * 3, select: { id: true, brandId: true },
  });
  const seenBrands = new Set<string>();
  for (const c of fresh) { if (!seenBrands.has(c.brandId)) { seenBrands.add(c.brandId); due.push({ contactId: c.id, step: 1 }); } }

  const sentContacts = await prisma.outreachContact.findMany({
    where: { status: "SENT" }, include: { emails: { orderBy: { step: "desc" }, take: 1 } }, take: 50,
  });
  for (const c of sentContacts) {
    const last = c.emails[0];
    if (!last || last.step >= 3) continue;
    const wait = 3 * day; // step 2 three days after the intro, step 3 three days after step 2 (day 6)
    if (Date.now() - last.sentAt.getTime() >= wait) due.push({ contactId: c.id, step: last.step + 1 });
  }

  let sent = 0, failed = 0, rr = (await prisma.outreachEmail.count({ where: { sentAt: { gte: startOfDay() } } })) % senders.length;
  for (const job of due) {
    if (sent >= maxPerRun) break;
    let idx = -1;
    for (let k = 0; k < senders.length; k++) { const i = (rr + k) % senders.length; if (remaining[i] > 0) { idx = i; break; } }
    if (idx < 0) break;
    rr = idx + 1;

    const contact = await prisma.outreachContact.findUnique({ where: { id: job.contactId }, include: { brand: true } });
    if (!contact || contact.kind !== "PUBLISHED" || ["BOUNCED", "COMPLAINED", "UNSUBSCRIBED", "REPLIED", "REJECTED"].includes(contact.status)) continue;
    if (await pauseReason(contact.email, contact.brand)) continue;

    const unsubUrl = `${base}/api/outreach/unsubscribe/${contact.unsubToken}`;
    const msg = render(job.step, contact.brand.name, contact.brand.niche, contact.name ?? undefined, unsubUrl);
    try {
      const resend = new Resend(senders[idx].key);
      const { data, error } = await resend.emails.send({
        from: senders[idx].from, to: contact.email, subject: msg.subject, text: msg.text, html: msg.html, attachments: logoAttachment(), replyTo: REPLY_TO,
        headers: { "List-Unsubscribe": `<${unsubUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
      });
      if (error) throw new Error(error.message);
      await prisma.outreachEmail.create({ data: { contactId: contact.id, step: job.step, senderIdx: idx, resendId: data?.id } });
      await prisma.outreachContact.update({ where: { id: contact.id }, data: { status: "SENT" } });
      await prisma.outreachBrand.update({ where: { id: contact.brandId }, data: { status: "EMAILED" } });
      remaining[idx]--; sent++;
    } catch (e: any) {
      failed++;
      await prisma.outreachEmail.create({ data: { contactId: contact.id, step: job.step, senderIdx: idx, status: "FAILED", error: String(e?.message || e).slice(0, 300) } });
    }
    if (opts.spacing !== false && sent < maxPerRun) await sleep(20_000 + Math.random() * 40_000);
  }
  return { sent, failed, queued: due.length };
}

// ---------------------------------------------------------------- webhooks / unsubscribe
export async function handleResendEvent(evt: { type?: string; data?: { email_id?: string } }) {
  const id = evt?.data?.email_id;
  if (!id) return;
  const map: Record<string, string> = { "email.delivered": "DELIVERED", "email.bounced": "BOUNCED", "email.complained": "COMPLAINED" };
  const status = map[evt.type || ""];
  if (!status) return;
  const mail = await prisma.outreachEmail.findFirst({ where: { resendId: id } });
  if (!mail) return;
  await prisma.outreachEmail.update({ where: { id: mail.id }, data: { status } });
  if (status !== "DELIVERED") await prisma.outreachContact.update({ where: { id: mail.contactId }, data: { status } });
}

export async function unsubscribe(token: string) {
  const c = await prisma.outreachContact.findUnique({ where: { unsubToken: token } });
  if (!c) return false;
  await prisma.outreachContact.update({ where: { id: c.id }, data: { status: "UNSUBSCRIBED" } });
  return true;
}

// ---------------------------------------------------------------- dashboard switches
export type FlagKey = "scraperEnabled" | "senderEnabled";

export async function getFlags(): Promise<Record<FlagKey, boolean>> {
  const rows = await prisma.outreachSetting.findMany();
  const on = (k: FlagKey) => rows.find((r) => r.key === k)?.value === "true";
  return { scraperEnabled: on("scraperEnabled"), senderEnabled: on("senderEnabled") };
}

export async function setFlag(key: FlagKey, value: boolean) {
  await prisma.outreachSetting.upsert({ where: { key }, create: { key, value: String(value) }, update: { value: String(value) } });
}

// ---------------------------------------------------------------- instant send (hand-picked contacts)
export interface SendNowResult { contactId: string; email: string; ok: boolean; step?: number; error?: string }

/**
 * Sends immediately to the chosen contacts (no spacing). Still honours: sender daily caps, suppression
 * (bounced / complained / unsubscribed), and the 3-step limit. Picking a contact counts as approving it.
 */
export async function sendNow(contactIds: string[]): Promise<{ results: SendNowResult[]; reason?: string }> {
  const senders = loadSenders();
  if (!senders.length) return { results: [], reason: "No Resend senders configured. Set OUTREACH_SENDERS on the backend." };
  const base = publicBase();
  const stats = await senderStats();
  const remaining = stats.map((s) => s.remaining);
  let rr = (await prisma.outreachEmail.count({ where: { sentAt: { gte: startOfDay() } } })) % senders.length;
  const results: SendNowResult[] = [];

  for (const id of contactIds.slice(0, 25)) {
    const contact = await prisma.outreachContact.findUnique({ where: { id }, include: { brand: true, emails: { where: { status: { not: "FAILED" } }, orderBy: { step: "desc" }, take: 1 } } });
    if (!contact) { results.push({ contactId: id, email: "?", ok: false, error: "Contact not found" }); continue; }
    const fail = (error: string) => results.push({ contactId: id, email: contact.email, ok: false, error });
    if (contact.kind !== "PUBLISHED") { fail("Not a published address (guessed addresses are never sent)"); continue; }
    if (["BOUNCED", "COMPLAINED", "UNSUBSCRIBED", "REPLIED", "REJECTED"].includes(contact.status)) { fail(`Suppressed (${contact.status.toLowerCase()})`); continue; }
    { const why = await pauseReason(contact.email, contact.brand); if (why) { fail(`Paused (${why})`); continue; } }
    // the internal test company can be emailed repeatedly; it always gets the first email
    const step = contact.brand.source === "test" ? 1 : (contact.emails[0]?.step ?? 0) + 1;
    if (step > 3) { fail("All 3 emails already sent"); continue; }

    let idx = -1;
    for (let k = 0; k < senders.length; k++) { const i = (rr + k) % senders.length; if (remaining[i] > 0) { idx = i; break; } }
    if (idx < 0) { fail("Daily sending limit reached on all Resend accounts"); continue; }
    rr = idx + 1;

    const unsubUrl = `${base}/api/outreach/unsubscribe/${contact.unsubToken}`;
    const msg = render(step, contact.brand.name, contact.brand.niche, contact.name ?? undefined, unsubUrl);
    try {
      const resend = new Resend(senders[idx].key);
      const { data, error } = await resend.emails.send({
        from: senders[idx].from, to: contact.email, subject: msg.subject, text: msg.text, html: msg.html, attachments: logoAttachment(), replyTo: REPLY_TO,
        headers: { "List-Unsubscribe": `<${unsubUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
      });
      if (error) throw new Error(error.message);
      await prisma.outreachEmail.create({ data: { contactId: contact.id, step, senderIdx: idx, resendId: data?.id } });
      await prisma.outreachContact.update({ where: { id: contact.id }, data: { status: "SENT" } });
      await prisma.outreachBrand.update({ where: { id: contact.brandId }, data: { status: "EMAILED" } });
      remaining[idx]--;
      results.push({ contactId: id, email: contact.email, ok: true, step });
    } catch (e: any) {
      const m = String(e?.message || e).slice(0, 300);
      await prisma.outreachEmail.create({ data: { contactId: contact.id, step, senderIdx: idx, status: "FAILED", error: m } });
      fail(m);
    }
  }
  return { results };
}

export const ROLE_GROUPS: Record<string, string[]> = {
  founders: ["FOUNDER", "COFOUNDER", "CEO"],
  partnerships: ["PARTNERSHIPS"],
  marketing: ["MARKETING"],
  general: ["TEAM"],
};

export interface BulkCandidate {
  id: string;
  email: string;
  name: string | null;
  role: string;
  brandName: string;
  niche: string;
}

/** Contacts that have never been emailed, matching the chosen groups. Used by the bulk-send panel. */
export async function bulkCandidateList(groups: string[], niche?: string): Promise<BulkCandidate[]> {
  const roles = groups.flatMap((g) => ROLE_GROUPS[g] ?? []);
  if (!roles.length) return [];
  const params: unknown[] = [roles];
  let nicheSql = "";
  if (niche) { params.push(niche); nicheSql = `AND b."niche" = $2`; }
  const r = await sql(
    `SELECT c."id", c."email", c."name", c."role", b."name" AS "brandName", b."niche"
     FROM outreach_contacts c JOIN outreach_brands b ON b."id" = c."brandId"
     WHERE c."kind" = 'PUBLISHED' AND c."status" IN ('NEW','APPROVED') AND c."role" = ANY($1) AND b."source" <> 'test'
       AND NOT EXISTS (SELECT 1 FROM outreach_emails e WHERE e."contactId" = c."id" AND e."status" <> 'FAILED') ${nicheSql}
     ORDER BY c."score" DESC, c."createdAt" ASC`, params);
  return r.rows as BulkCandidate[];
}

export async function bulkCandidates(groups: string[], niche?: string): Promise<string[]> {
  const rows = await bulkCandidateList(groups, niche);
  return rows.map((x) => x.id);
}

export interface SentEmailRow {
  id: string;
  step: number;
  senderIdx: number;
  status: string;
  error: string | null;
  sentAt: string;
  contactId: string;
  email: string;
  contactName: string | null;
  role: string;
  brandId: string;
  brandName: string;
  domain: string;
  niche: string;
}

/** Paginated list of all emails sent to brands, newest first. */
export async function sentEmails(opts: { page?: number; pageSize?: number; q?: string; niche?: string; status?: string }) {
  const page = Math.max(1, Number(opts.page) || 1);
  const pageSize = Math.min(100, Math.max(10, Number(opts.pageSize) || 25));
  const conds: string[] = [];
  const params: unknown[] = [];
  const add = (clause: string, val: unknown) => { params.push(val); return clause.replace("$?", `$${params.length}`); };
  if (opts.niche) conds.push(add(`b."niche" = $?`, opts.niche));
  if (opts.status) conds.push(add(`e."status" = $?`, opts.status));
  if (opts.q?.trim()) {
    const like = `%${opts.q.trim().toLowerCase()}%`;
    params.push(like);
    const p = `$${params.length}`;
    conds.push(`(LOWER(b."name") LIKE ${p} OR LOWER(b."domain") LIKE ${p} OR LOWER(c."email") LIKE ${p} OR LOWER(COALESCE(c."name", '')) LIKE ${p})`);
  }
  const where = conds.length ? `WHERE ${conds.join(" AND ")}` : "";
  const [rows, count] = await Promise.all([
    sql(
      `SELECT e."id", e."step", e."senderIdx", e."status", e."error", e."sentAt",
              c."id" AS "contactId", c."email", c."name" AS "contactName", c."role",
              b."id" AS "brandId", b."name" AS "brandName", b."domain", b."niche"
       FROM outreach_emails e
       JOIN outreach_contacts c ON c."id" = e."contactId"
       JOIN outreach_brands b ON b."id" = c."brandId"
       ${where}
       ORDER BY e."sentAt" DESC
       LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
      params,
    ),
    sql(
      `SELECT COUNT(*)::int AS n
       FROM outreach_emails e
       JOIN outreach_contacts c ON c."id" = e."contactId"
       JOIN outreach_brands b ON b."id" = c."brandId"
       ${where}`,
      params,
    ),
  ]);
  return { items: rows.rows as SentEmailRow[], total: count.rows[0].n as number, page, pageSize };
}


// ---------------------------------------------------------------- replies / pause
const STOP_BRAND = ["REPLIED", "ONBOARDED", "REJECTED"];

// Creates the do-not-contact table on first use, so no manual migration is needed on a fresh deploy.
let suppressionsReady: Promise<unknown> | null = null;
export function ensureSuppressions() {
  suppressionsReady ??= sql(`CREATE TABLE IF NOT EXISTS outreach_suppressions (
    "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text, "kind" TEXT NOT NULL, "value" TEXT NOT NULL,
    "reason" TEXT NOT NULL DEFAULT 'REPLIED', "note" TEXT, "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE ("kind", "value"));
    CREATE TABLE IF NOT EXISTS outreach_replies (
    "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text, "contactId" TEXT NOT NULL, "brandId" TEXT NOT NULL, "email" TEXT NOT NULL,
    "step" INTEGER NOT NULL DEFAULT 1, "subject" TEXT, "fromEmail" TEXT, "source" TEXT NOT NULL DEFAULT 'manual', "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now())`).catch((e) => { suppressionsReady = null; throw e; });
  return suppressionsReady;
}

/** Why this address must not be emailed (reply / manual pause), or null when it is free to contact. */
export async function pauseReason(email: string, brand: { status: string; domain: string }): Promise<string | null> {
  if (STOP_BRAND.includes(brand.status)) return `brand ${brand.status.toLowerCase()}`;
  await ensureSuppressions();
  const e = email.toLowerCase(), d = e.split("@")[1] ?? "";
  const r = await sql(`SELECT kind FROM outreach_suppressions WHERE ("kind"='EMAIL' AND "value"=$1) OR ("kind"='DOMAIN' AND "value" = ANY($2))`, [e, [d, brand.domain.toLowerCase()]]);
  return r.rows.length ? `${r.rows[0].kind.toLowerCase()} on do-not-contact list` : null;
}

function normTarget(raw: string) {
  const v = raw.trim().toLowerCase().replace(/^mailto:/, "").replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "");
  if (!v) throw new Error("Enter an email or domain");
  if (v.includes("@")) { if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) throw new Error("Invalid email"); return { kind: "EMAIL" as const, value: v }; }
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(v)) throw new Error("Invalid domain");
  return { kind: "DOMAIN" as const, value: v };
}

/** Pause all follow-ups for an email (or a whole domain): adds to the do-not-contact list and marks matching contacts/brands REPLIED. */
export async function pauseTarget(raw: string, note?: string, meta: { subject?: string; fromEmail?: string; source?: "auto" | "manual"; date?: Date } = {}) {
  const t = normTarget(raw);
  await ensureSuppressions();
  await sql(`INSERT INTO outreach_suppressions ("kind","value","reason","note") VALUES ($1,$2,'REPLIED',$3) ON CONFLICT ("kind","value") DO UPDATE SET "note"=EXCLUDED."note"`, [t.kind, t.value, note?.slice(0, 300) || null]);
  const cond = t.kind === "EMAIL" ? `c."email" = $1` : `(lower(split_part(c."email",'@',2)) = $1 OR b."domain" = $1)`;
  const hit = await sql(`UPDATE outreach_contacts c SET "status"='REPLIED' FROM outreach_brands b WHERE b."id"=c."brandId" AND ${cond} AND c."status" IN ('NEW','APPROVED','SENT') RETURNING c."id", c."email", c."brandId", (SELECT COALESCE(max(e."step"),0) FROM outreach_emails e WHERE e."contactId"=c."id" AND e."status"<>'FAILED') AS "step"`, [t.value]);
  for (const r of hit.rows) {
    await sql(`INSERT INTO outreach_replies ("contactId","brandId","email","step","subject","fromEmail","source","createdAt") VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [r.id, r.brandId, r.email, r.step, meta.subject?.slice(0, 200) || null, meta.fromEmail || null, meta.source || "manual", meta.date && !isNaN(+meta.date) ? meta.date : new Date()]);
  }
  const brandIds = [...new Set(hit.rows.map((r: any) => r.brandId))];
  if (brandIds.length) await sql(`UPDATE outreach_brands SET "status"='REPLIED', "updatedAt"=now() WHERE "id" = ANY($1) AND "status" NOT IN ('ONBOARDED')`, [brandIds]);
  return { ...t, contactsPaused: hit.rows.length };
}

export async function resumeTarget(id: string) {
  await ensureSuppressions();
  const r = await sql(`DELETE FROM outreach_suppressions WHERE "id"=$1 RETURNING "kind","value"`, [id]);
  const t = r.rows[0]; if (!t) return { resumed: 0 };
  const cond = t.kind === "EMAIL" ? `c."email" = $1` : `(lower(split_part(c."email",'@',2)) = $1 OR b."domain" = $1)`;
  const hit = await sql(`UPDATE outreach_contacts c SET "status" = CASE WHEN EXISTS (SELECT 1 FROM outreach_emails e WHERE e."contactId"=c."id" AND e."status"<>'FAILED') THEN 'SENT' ELSE 'APPROVED' END FROM outreach_brands b WHERE b."id"=c."brandId" AND ${cond} AND c."status"='REPLIED' RETURNING c."brandId"`, [t.value]);
  const brandIds = [...new Set(hit.rows.map((x: any) => x.brandId))];
  if (brandIds.length) await sql(`UPDATE outreach_brands SET "status"='EMAILED', "updatedAt"=now() WHERE "id" = ANY($1) AND "status"='REPLIED'`, [brandIds]);
  return { resumed: hit.rows.length };
}

export async function listSuppressions() {
  await ensureSuppressions();
  return (await sql(`SELECT "id","kind","value","reason","note","createdAt" FROM outreach_suppressions ORDER BY "createdAt" DESC LIMIT 500`)).rows;
}

/** Contacts that have been emailed, with sequence progress and next follow-up date. */
export async function sequences(opts: { q?: string; state?: string; page: number; pageSize: number }) {
  await ensureSuppressions();
  const params: any[] = []; const where: string[] = [`EXISTS (SELECT 1 FROM outreach_emails x WHERE x."contactId"=c."id" AND x."status"<>'FAILED')`];
  if (opts.q) { params.push(`%${opts.q.toLowerCase()}%`); where.push(`(lower(c."email") LIKE $${params.length} OR lower(b."name") LIKE $${params.length} OR b."domain" LIKE $${params.length})`); }
  const paused = `(c."status" IN ('REPLIED','REJECTED') OR b."status" IN ('REPLIED','ONBOARDED','REJECTED') OR EXISTS (SELECT 1 FROM outreach_suppressions s WHERE (s."kind"='EMAIL' AND s."value"=lower(c."email")) OR (s."kind"='DOMAIN' AND s."value" IN (lower(split_part(c."email",'@',2)), b."domain"))))`;
  if (opts.state === "paused") where.push(paused); else if (opts.state === "active") where.push(`NOT ${paused}`, `c."status" = 'SENT'`);
  const from = `FROM outreach_contacts c JOIN outreach_brands b ON b."id"=c."brandId" WHERE ${where.join(" AND ")}`;
  const total = (await sql(`SELECT count(*)::int n ${from}`, params)).rows[0].n;
  const off = (opts.page - 1) * opts.pageSize;
  const rows = (await sql(`SELECT c."id", c."email", c."name", c."status" AS "contactStatus", b."id" AS "brandId", b."name" AS "brandName", b."domain", b."status" AS "brandStatus",
      ${paused} AS "paused",
      (SELECT max(e."step") FROM outreach_emails e WHERE e."contactId"=c."id" AND e."status"<>'FAILED') AS "step",
      (SELECT max(e."sentAt") FROM outreach_emails e WHERE e."contactId"=c."id" AND e."status"<>'FAILED') AS "lastSentAt"
    ${from} ORDER BY "lastSentAt" DESC NULLS LAST LIMIT ${opts.pageSize} OFFSET ${off}`, params)).rows;
  const items = rows.map((r: any) => ({ ...r, nextFollowUpAt: !r.paused && r.contactStatus === "SENT" && r.step < 3 ? new Date(new Date(r.lastSentAt).getTime() + 3 * 86_400_000).toISOString() : null }));
  return { items, total, page: opts.page, pageSize: opts.pageSize };
}


/** Brands/contacts that replied (auto-detected from the mailbox, or marked by hand), newest first. */
export async function listReplies() {
  await ensureSuppressions();
  return (await sql(`SELECT r."id", r."email", r."step", r."subject", r."fromEmail", r."source", r."createdAt", c."name" AS "contactName", c."status" AS "contactStatus",
      b."id" AS "brandId", b."name" AS "brandName", b."domain",
      (SELECT s."id" FROM outreach_suppressions s WHERE (s."kind"='EMAIL' AND s."value"=lower(r."email")) OR (s."kind"='DOMAIN' AND s."value" IN (lower(split_part(r."email",'@',2)), b."domain")) ORDER BY s."kind" LIMIT 1) AS "suppressionId"
    FROM outreach_replies r JOIN outreach_contacts c ON c."id"=r."contactId" JOIN outreach_brands b ON b."id"=r."brandId"
    WHERE c."status"='REPLIED' ORDER BY r."createdAt" DESC LIMIT 500`)).rows;
}
