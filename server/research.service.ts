import { prisma } from "./db.js";
import { baseDomain } from "./outreach.service.js";

/**
 * Founder research. Layers (all free, public sources):
 *   1. site     the brand's own about / story / team pages + schema.org JSON-LD
 *   2. wikidata public company records (founder property), matched on the brand's website
 *   3. news     Google News headlines ("<Brand> founder <Name>", "<Name>, co-founder of <Brand>")
 *   4. email    only a mailbox the brand itself publishes that matches the founder's name (nothing is guessed or pattern-built)
 * Names found by more than one layer get a higher confidence.
 */

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const API_UA = "CikkaOutreachResearch/1.0 (business@cikka.club)";

async function getText(url: string, opts: { ua?: string; ms?: number; accept?: string } = {}): Promise<string> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), opts.ms ?? 8000);
    const res = await fetch(url, { signal: ctrl.signal, redirect: "follow", headers: { "User-Agent": opts.ua ?? UA, ...(opts.accept ? { Accept: opts.accept } : {}) } });
    clearTimeout(t);
    return res.ok ? (await res.text()).slice(0, 700_000) : "";
  } catch { return ""; }
}

// ---------------------------------------------------------------- name helpers
/** Case-insensitive literal without the /i flag (which would make \p{Lu} match lowercase and break name detection). */
const ci = (lit: string) => lit.replace(/\\.|[a-zA-Z]/g, (c) => (c.length === 2 ? c : `[${c.toLowerCase()}${c.toUpperCase()}]`));
const NAME_TOKEN = "\\p{Lu}[\\p{L}'’.-]{1,18}";
const NAME = `${NAME_TOKEN}(?:\\s${NAME_TOKEN}){1,2}`;
const STOP = new Set(["trending","searches","search","series","in","seed","round","funding","investment","investors","investor","board","advisors","advisory","partners","backed","valuation","revenue","crore","million","billion","arrivals","sellers","offers","offer","sale","gift","gifts","combo","combos","skin","hair","body","face","lip","care","makeup","collection","collections","explore","discover","join","login","cart","account","blog","faq","track","order","orders","policy","terms","privacy","returns","shipping","support","reviews","review","rewards","wishlist","stores","locator","franchise","careers","relations","media","sustainability","ingredients","science","clinical","results","products","product","shop","now","free","off","up","sign","log","get","apply","download","app","follow","subscribe","newsletter","email","phone","call","whatsapp","address","office","head","corporate","services","service","solutions","wholesale","retail","online","offline","digital","global","international","natural","organic","herbal","ayurvedic","luxury","premium","professional","clean","glow","bright","fresh","pure","naturals","labs","lab","studio","studios","house","world","wellness","health","personal","hygiene","fashion","footwear","lifestyle","accessories","jewellery","jewelry","bags","shoes","perfume","fragrance","attar", "our", "the", "meet", "story", "team", "about", "brand", "founder", "founders", "cofounder", "co-founder", "ceo", "and", "of", "at", "by", "from", "for", "with", "how", "why", "what", "this", "that", "his", "her", "their", "india", "indian", "company", "private", "limited", "pvt", "ltd", "group", "co", "inc", "cosmetics", "beauty", "skincare", "shop", "store", "official", "read", "more", "view", "mission", "vision", "values", "contact", "news", "press", "shark", "tank", "managing", "director", "chief", "executive", "officer", "head", "chairman", "president", "new", "latest", "top", "best", "stories", "journey", "born", "built", "behind", "inside", "says", "said", "meet", "led", "led-by"]);

// Headline verbs that get glued onto a name ("Ghazal Alagh Shares ...").
const VERBS = new Set(["raised", "launched", "joined", "named", "appointed", "shares", "slams", "says", "said", "talks", "reveals", "explains", "opens", "launches", "joins", "steps", "gets", "wins", "feels", "calls", "believes", "urges", "warns", "shows", "lists", "plans", "thinks", "speaks", "reacts", "responds", "hits", "bags", "secures", "raises", "buys", "sells", "appears", "defends", "backs", "lauds", "receives", "takes", "makes", "becomes", "turns", "sees", "wants", "needs", "adds", "claims", "rejects", "answers", "recalls", "remembers", "on", "after", "before", "to", "as", "is", "was", "has", "who", "whose", "reflects", "advises", "targets", "eyes", "aims", "hopes", "tells", "asks", "met", "meets"]);
// First words that start a headline phrase, never a person's name.
const BAD_FIRST = new Set(["marketing", "sales", "finance", "operations", "product", "technology", "design", "creative", "manager", "general", "senior", "associate", "executive", "regional", "business", "digital", "after", "before", "questions", "inside", "behind", "meet", "why", "how", "what", "when", "where", "who", "top", "best", "new", "latest", "exclusive", "watch", "read", "see", "here", "this", "these", "india", "indian", "story", "interview", "podcast", "video"]);

function cleanName(raw: string, brand: string): string | null {
  let toks = raw.replace(/\s+/g, " ").replace(/[.,;:–—-]+$/g, "").trim().split(" ").map((t) => t.replace(/['’]s$/i, "").replace(/['’]$/, ""));
  while (toks.length > 1 && /^(mr|mrs|ms|miss|dr|prof|shri|smt|sri)\.?$/i.test(toks[0])) toks.shift();
  while (toks.length > 2 && (VERBS.has(toks[toks.length - 1].toLowerCase()) || /(ed|ing)$/i.test(toks[toks.length - 1]))) toks.pop();
  if (toks.length > 1 && VERBS.has(toks[toks.length - 1].toLowerCase())) toks = toks.slice(0, -1);
  if (toks.length < 2 || toks.length > 3) return null;
  if (BAD_FIRST.has(toks[0].toLowerCase())) return null;
  const brandToks = new Set(brand.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
  for (const t of toks) {
    const l = t.toLowerCase().replace(/[.'’]/g, "");
    if (STOP.has(l) || l.length < 2 || brandToks.has(l)) return null;
    if (/^[A-Z]{2,}$/.test(t.replace(/\./g, ""))) return null; // acronyms: VIP, HUL, INR
    if (/\d/.test(t)) return null;
  }
  return toks.join(" ");
}

function titleOf(ctx: string): "FOUNDER" | "COFOUNDER" | "CEO" {
  const c = ctx.toLowerCase();
  if (/co-?\s?founder/.test(c)) return "COFOUNDER";
  if (/founder/.test(c)) return "FOUNDER";
  return "CEO";
}

interface Found { name: string; title: "FOUNDER" | "COFOUNDER" | "CEO"; source: "site" | "wikidata" | "news"; url?: string; base: number }

// ---------------------------------------------------------------- layer 1: brand site
const SITE_PATHS = ["/pages/about-us", "/pages/about", "/about-us", "/about", "/pages/our-story", "/our-story", "/pages/founders", "/founders", "/pages/meet-the-founders", "/pages/team", "/team", "/pages/the-team", "/pages/our-founders", "/pages/leadership", "/leadership"];
const ROLE = `(?:${ci("co")}-?\\s?${ci("founder")}|${ci("founder")}(?:\\s*(?:&|and)\\s*(?:${ci("ceo")}|${ci("director")}|${ci("managing director")}))?|${ci("ceo")}|${ci("managing director")})`;

function namesFromHtml(html: string, brand: string, url: string): Found[] {
  const out: Found[] = [];
  // schema.org JSON-LD: Organization.founder
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const walk = (n: any) => {
        if (!n || typeof n !== "object") return;
        if (Array.isArray(n)) return n.forEach(walk);
        const f = n.founder ?? n.founders;
        for (const p of ([] as any[]).concat(f ?? [])) {
          const nm = typeof p === "string" ? p : p?.name;
          const c = nm && cleanName(String(nm), brand);
          if (c) out.push({ name: c, title: "FOUNDER", source: "site", url, base: 88 });
        }
        Object.values(n).forEach(walk);
      };
      walk(JSON.parse(m[1]));
    } catch { /* bad JSON-LD */ }
  }
  const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
  // "Name, Co-founder" / "Name - Founder & CEO"
  for (const m of text.matchAll(new RegExp(`(${NAME})\\s*[,\\-–|:(]?\\s*(${ROLE})`, "gu"))) {
    const c = cleanName(m[1], brand); if (c) out.push({ name: c, title: titleOf(m[2]), source: "site", url, base: 85 });
  }
  // "Founded by Name" / "Founder: Name" / "Co-founder Name"
  for (const m of text.matchAll(new RegExp(`(?:${ci("founded by")}|${ci("started by")}|${ci("created by")}|${ci("founder")}\\s*:|${ROLE}\\s*[:\\-–|,]?)\\s*(${NAME})`, "gu"))) {
    const c = cleanName(m[1], brand); if (c) out.push({ name: c, title: titleOf(m[0]), source: "site", url, base: 80 });
  }
  return out;
}

async function siteLayer(domain: string, brand: string, deadline: number): Promise<Found[]> {
  const out: Found[] = [];
  for (const p of SITE_PATHS) {
    if (Date.now() > deadline) break;
    const url = `https://${domain}${p}`;
    const html = await getText(url, { ms: 6000 });
    if (html) out.push(...namesFromHtml(html, brand, url));
    if (out.length >= 4) break;
  }
  return out;
}

// ---------------------------------------------------------------- layer 2: Wikidata
async function wikidataLayer(domain: string, brand: string): Promise<Found[]> {
  const api = "https://www.wikidata.org/w/api.php";
  const json = async (qs: string) => { try { return JSON.parse(await getText(`${api}?${qs}&format=json`, { ua: API_UA, accept: "application/json", ms: 7000 })); } catch { return null; } };
  const search = await json(`action=wbsearchentities&search=${encodeURIComponent(brand)}&language=en&limit=5`);
  const ids: string[] = (search?.search || []).map((s: any) => s.id);
  if (!ids.length) return [];
  const ents = await json(`action=wbgetentities&ids=${ids.join("|")}&props=claims`);
  const founderIds: string[] = [];
  for (const id of ids) {
    const claims = ents?.entities?.[id]?.claims;
    const sites: string[] = (claims?.P856 || []).map((c: any) => String(c.mainsnak?.datavalue?.value || ""));
    if (!sites.some((s) => { try { return baseDomain(new URL(s).hostname.replace(/^www\./, "")) === domain; } catch { return false; } })) continue;
    for (const c of claims?.P112 || []) { const q = c.mainsnak?.datavalue?.value?.id; if (q) founderIds.push(q); }
  }
  if (!founderIds.length) return [];
  const labels = await json(`action=wbgetentities&ids=${founderIds.slice(0, 5).join("|")}&props=labels&languages=en`);
  return founderIds.slice(0, 5).map((q) => labels?.entities?.[q]?.labels?.en?.value).filter(Boolean)
    .map((n: string) => cleanName(n, brand)).filter((n): n is string => !!n)
    .map((name) => ({ name, title: "FOUNDER" as const, source: "wikidata" as const, url: `https://www.wikidata.org/wiki/${founderIds[0]}`, base: 90 }));
}

// ---------------------------------------------------------------- layer 3: news headlines
const decodeXml = (s: string) => s.replace(/<!\[CDATA\[|\]\]>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&").replace(/<[^>]+>/g, " ");
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

async function newsLayer(brand: string): Promise<Found[]> {
  const xml = await getText(`https://news.google.com/rss/search?q=${encodeURIComponent(`"${brand}" founder`)}&hl=en-IN&gl=IN&ceid=IN:en`, { ms: 9000 });
  if (!xml) return [];
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 25).map((m) => ({
    title: decodeXml(m[1].match(/<title>([\s\S]*?)<\/title>/)?.[1] || ""),
    link: decodeXml(m[1].match(/<link>([\s\S]*?)<\/link>/)?.[1] || "").trim(),
  }));
  const b = ci(esc(brand));
  const out: Found[] = [];
  for (const it of items) {
    const t = it.title.replace(/\s+-\s+[^-]+$/, ""); // drop " - Publisher"
    if (!new RegExp(b).test(t)) continue;
    const pats: RegExp[] = [
      new RegExp(`(${NAME})\\s*,?\\s*(?:${ci("the")}\\s)?(${ROLE})(?:\\s*(?:&|and)\\s*\\w+)?\\s*(?:${ci("of")}|${ci("at")})\\s*${b}`, "gu"),
      new RegExp(`${b}(?:['’][sS])?\\s+(${ROLE})\\s*,?\\s*(${NAME})`, "gu"),
      new RegExp(`${b}\\s+(?:${ci("co")}-?\\s?)?${ci("founder")}s?\\s+(${NAME})`, "gu"),
      new RegExp(`(?:${ci("founded")}|${ci("started")}|${ci("created")})\\s+${ci("by")}\\s+(${NAME})`, "gu"),
    ];
    pats.forEach((re, i) => {
      for (const m of t.matchAll(re)) {
        const raw = i === 1 ? m[2] : i === 0 ? m[1] : m[1];
        const c = cleanName(raw, brand);
        if (c) out.push({ name: c, title: titleOf(m[0]), source: "news", url: it.link, base: 58 });
      }
    });
  }
  return out;
}

// ---------------------------------------------------------------- merge
interface Merged { name: string; nameKey: string; title: Found["title"]; sources: Set<string>; url?: string; confidence: number }

function merge(found: Found[]): Merged[] {
  const map = new Map<string, Merged & { hits: number }>();
  for (const f of found) {
    const key = f.name.toLowerCase().replace(/[^a-z ]/g, "").trim();
    const cur = map.get(key);
    if (!cur) map.set(key, { name: f.name, nameKey: key, title: f.title, sources: new Set([f.source]), url: f.url, confidence: f.base, hits: 1 });
    else {
      cur.hits++;
      if (!cur.sources.has(f.source)) cur.confidence = Math.max(cur.confidence, f.base) + 8; // corroborated by another layer
      else cur.confidence = Math.max(cur.confidence, f.base);
      cur.sources.add(f.source);
      if (f.title === "COFOUNDER" && cur.title === "CEO") cur.title = f.title;
      if (f.title === "FOUNDER" && cur.title === "CEO") cur.title = f.title;
      cur.url ||= f.url;
    }
  }
  const list = [...map.values()].map((m) => ({ ...m, confidence: Math.min(95, m.confidence + (m.hits > 2 ? 5 : 0)) }));
  // Weak, news-only single mentions are noisy; keep them only if nothing better exists.
  const strong = list.filter((m) => m.sources.size > 1 || !m.sources.has("news") || m.hits > 1);
  return (strong.length ? strong : list).sort((a, b) => b.confidence - a.confidence).slice(0, 4);
}

// ---------------------------------------------------------------- layer 4: emails
const ascii = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]/g, "");

function candidateLocals(first: string, last: string, shape: string): string {
  switch (shape) {
    case "first": return first;
    case "first.last": return `${first}.${last}`;
    case "firstlast": return `${first}${last}`;
    case "flast": return `${first[0]}${last}`;
    default: return first;
  }
}

async function applyEmails(brandId: string, _domain: string, founder: { id: string; name: string; title: string; confidence: number }) {
  const toks = founder.name.split(" ").map(ascii).filter(Boolean);
  if (toks.length < 2) return 0;
  const first = toks[0], last = toks[toks.length - 1];
  const existing = await prisma.outreachContact.findMany({ where: { brandId } });
  const shapes = ["first", "first.last", "firstlast", "flast"];

  // published mailbox that matches the founder's name -> upgrade it
  for (const c of existing) {
    const local = String(c.email).split("@")[0].toLowerCase();
    if (shapes.some((s) => candidateLocals(first, last, s) === local)) {
      await prisma.outreachContact.update({ where: { id: c.id }, data: { name: founder.name, role: founder.title, score: Math.max(c.score, 92), founderId: founder.id, kind: "PUBLISHED" } });
      return 1;
    }
  }
  // No guessed or pattern-built addresses: only a mailbox the brand itself publishes can be attached to a founder.
  return 0;
}

// ---------------------------------------------------------------- orchestration
export interface ResearchResult { brandId: string; brand: string; founders: string[]; emails: number }

export async function researchBrand(brandId: string, maxMs = 20_000): Promise<ResearchResult> {
  const deadline = Date.now() + maxMs;
  const brand = await prisma.outreachBrand.findUnique({ where: { id: brandId } });
  if (!brand) throw new Error("Brand not found");
  const domain = baseDomain(brand.domain);
  const found: Found[] = [];

  const [site, wiki, news] = await Promise.all([
    siteLayer(brand.domain, brand.name, deadline).catch(() => []),
    wikidataLayer(domain, brand.name).catch(() => []),
    newsLayer(brand.name).catch(() => []),
  ]);
  found.push(...site, ...wiki, ...news);

  const merged = merge(found);
  let emails = 0;
  const names: string[] = [];
  for (const m of merged) {
    const existing = await prisma.outreachFounder.findFirst({ where: { brandId, nameKey: m.nameKey } });
    const row = existing ?? await prisma.outreachFounder.create({ data: { brandId, name: m.name, nameKey: m.nameKey, title: m.title, sources: [...m.sources].join(","), sourceUrl: m.url, confidence: m.confidence } });
    names.push(m.name);
    emails += await applyEmails(brandId, domain, { id: row.id, name: row.name, title: row.title, confidence: row.confidence }).catch(() => 0);
  }
  await prisma.outreachBrand.update({ where: { id: brandId }, data: { researchedAt: new Date() } });
  return { brandId, brand: brand.name, founders: names, emails };
}

/** Researches brands that have been contact-searched but not yet researched (6 at a time, time-boxed). */
export async function researchPending(limit = 10, budgetMs = 40_000): Promise<ResearchResult[]> {
  const end = Date.now() + budgetMs;
  const brands = await prisma.outreachBrand.findMany({ where: { researchedAt: null, status: { in: ["ENRICHED", "NO_CONTACT", "EMAILED", "APPROVED"] } }, take: limit, orderBy: { createdAt: "asc" } });
  const out: ResearchResult[] = [];
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(4, brands.length) }, async () => {
    while (i < brands.length && Date.now() < end) {
      const b = brands[i++];
      try { out.push(await researchBrand(b.id, Math.max(5000, Math.min(15_000, end - Date.now())))); }
      catch { await prisma.outreachBrand.update({ where: { id: b.id }, data: { researchedAt: new Date() } }).catch(() => undefined); }
    }
  }));
  return out;
}
