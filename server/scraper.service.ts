import { prisma } from "./db.js";
import { baseDomain, normalizeDomain, type Niche } from "./outreach.service.js";

/**
 * Discovery scraper. Free sources only: public search result pages (DuckDuckGo HTML, Bing fallback) for
 * niche-specific "best D2C brands" queries -> outbound links on those listicle pages -> validate each
 * candidate is a real online store in that niche. Every (query, page) is logged so the next run
 * moves on to fresh results and finds NEW brands.
 */

export const NICHE_CONFIG: Record<Niche, { queries: string[]; keywords: RegExp }> = {
  COSMETICS: {
    queries: [
      "best D2C beauty brands India", "top Indian skincare brands founders story", "new Indian makeup brands online store",
      "emerging Indian cosmetics startups", "best clean beauty brands India shopify", "indian haircare D2C startups",
      "ayurvedic skincare brands India online", "best Indian lip care and makeup brands", "homegrown beauty brands India list",
    ],
    keywords: /(skin|beauty|makeup|cosmetic|serum|lipstick|hair ?care|moisturi[sz]er|cleanser|sunscreen|face)/i,
  },
  FASHION: {
    queries: [
      "best D2C fashion brands India", "top Indian clothing startups online", "emerging Indian ethnic wear brands online store",
      "indian streetwear brands list", "best Indian women's fashion D2C brands", "homegrown Indian apparel brands shopify",
      "sustainable fashion brands India", "indian menswear D2C startups", "indian activewear and athleisure brands",
    ],
    keywords: /(fashion|apparel|clothing|wear|dress|kurta|saree|t-?shirt|jeans|streetwear|collection)/i,
  },
  SHOES: {
    queries: [
      "best Indian footwear D2C brands", "top Indian sneaker brands startups", "indian shoe brands online store shopify",
      "homegrown Indian footwear brands list", "indian sandals and flip flops brands online", "emerging indian sneaker startups founders",
      "best comfortable shoe brands India D2C",
    ],
    keywords: /(shoe|sneaker|footwear|sandal|loafer|boot|slipper|flip.?flop)/i,
  },
  BAGS: {
    queries: [
      "best Indian bag brands D2C", "top Indian handbag brands online", "indian backpack and luggage startups",
      "homegrown Indian leather bag brands", "emerging Indian accessories brands online store", "indian vegan leather bags brands",
      "best Indian wallet and bag startups founders",
    ],
    keywords: /(bag|handbag|backpack|tote|luggage|wallet|clutch|sling|duffel)/i,
  },
  PERFUME: {
    queries: [
      "best Indian perfume brands D2C", "top Indian fragrance startups online", "indian attar and perfume brands online store",
      "homegrown Indian fragrance brands list", "emerging Indian perfume brands founders", "best Indian body mist and deodorant brands",
      "indian niche perfume houses online",
    ],
    keywords: /(perfume|fragrance|attar|eau de|cologne|deodorant|body mist|scent|parfum)/i,
  },
};

/** Listicle / tracker pages that link out to real D2C brand sites. Each is consumed once; add more any time. */
export const SEED_PAGES: Record<Niche, string[]> = {
  COSMETICS: [
    "https://www.d2cstory.com/category/beauty/", "https://www.d2cstory.com/category/skin-care/", "https://www.d2cstory.com/category/hair-care/", "https://www.d2cstory.com/category/personal-care/", "https://www.clickpost.ai/blog/d2c-brands-in-india/skin-care", "https://www.clickpost.ai/blog/d2c-brands-in-india/hair-care",
    "https://www.customfit.ai/blog/discover-radiance-the-top-20-d2c-beauty-brands-in-india-you-should-know-about", "https://www.indianstartuptimes.com/news/the-d2c-50-top-50-d2c-beauty-and-personal-care-brands-of-2026/",
    "https://blinkstore.in/?p=3739", "https://www.beautymatter.com/articles/direct-to-consumer-brands-in-the-beauty-industry-in-india", "https://inc42.com/features/d2c-brands-that-are-disrupting-indias-consumer-market",
  ],
  FASHION: [
    "https://www.d2cstory.com/category/apparel/", "https://www.d2cstory.com/category/fashion/", "https://www.d2cstory.com/category/activewear/", "https://www.d2cstory.com/category/innerwear/", "https://www.d2cstory.com/category/sleepwear/", "https://www.d2cstory.com/category/swimwear/", "https://www.clickpost.ai/blog/d2c-brands-in-india/clothing-and-apparel", "https://www.clickpost.ai/blog/d2c-brands-in-india/lifestyle",
    "https://www.indianstartuptimes.com/awards/top-50-d2c-fashion-lifestyle-brands-2026/", "https://qikink.com/blog/top-d2c-brands-in-india/", "https://qikink.com/blog/d2c-brands-in-india/",
    "https://inc42.com/features/d2c-brands-that-are-disrupting-indias-consumer-market", "https://inc42.com/web-stories/9-fashion-brands-disrupting-the-d2c-landscape-of-india",
  ],
  SHOES: [
    "https://www.d2cstory.com/category/footwear/", "https://www.d2cstory.com/category/footwear/sneakers/", "https://www.trymintly.com/blog/top-athletic-sneaker-brands-in-d2c-mode-in-india", "https://india.entrepreneur.com/news-and-trends/indian-homegrown-sneaker-brands-find-their-footing-in-a/499200",
    "https://www.esquireindia.co.in/amp/story/style/just-landed/5-homegrown-sneaker-brands-that-should-be-on-your-radar", "https://elle.in/fashion/homegrown-sneaker-brands-redefining-the-game-8604080",
    "https://mapsofindia.com/my-india/india/list-of-homegrown-sneaker-brands-in-india", "https://www.businessworld.in/article/its-all-in-the-kicks-571687",
  ],
  BAGS: [
    "https://www.d2cstory.com/bags/backpack-handbags/", "https://www.d2cstory.com/category/bags/", "https://www.d2cstory.com/category/luggage/",
    "https://elle.in/fashion/the-desi-bag-edit-homegrown-labels-worth-adding-to-your-cart-12141582", "https://lbb.in/mumbai/buy-bags-mumbai-shopping",
    "https://www.esquireindia.co.in/style/just-landed/you-need-to-start-paying-more-attention-to-bags-by-indian-brands", "https://yourstory.com/smbstory/indian-handbags-brands-successful-businesses-da-milano-hidesign-baggit-inc5/amp",
  ],
  PERFUME: [
    "https://www.d2cstory.com/category/fragrances/", "https://www.d2cstory.com/fragrances/eaux-de-parfum/", "https://luxe.outlookindia.com/whats-new/7-homegrown-indian-perfume-brands-that-are-making-scentsational-waves",
    "https://www.esquireindia.co.in/style/grooming/indias-best-new-perfumes-of-2026-attar-vetiver-homegrown-brands-worth-wearing", "https://www.esquireindia.co.in/style/grooming/best-luxury-indian-perfume-brands-to-buy-in-2026-forest-essentials-isak-and-more",
    "https://www.platform-mag.com/lifestyle/6-homegrown-indian-perfume-brands.html", "https://elle.in/stories/indie-fragrances-9498373",
  ],
};

// Domains that are never a D2C seller we want (marketplaces, social, media, tooling, big retailers).
const BLOCK = new RegExp(
  "(^|\\.)(" + [
    "google|bing|duckduckgo|yahoo|facebook|instagram|twitter|x|linkedin|youtube|pinterest|reddit|quora|medium|wikipedia|tumblr|whatsapp|telegram",
    "amazon|flipkart|myntra|meesho|ajio|nykaa|tatacliq|snapdeal|jiomart|purplle|nykaafashion|firstcry|limeroad|shopclues|etsy|ebay|alibaba|aliexpress|walmart",
    "shopify|wix|wixsite|wordpress|blogspot|squarespace|godaddy|cloudflare|github|apple|microsoft|play\\.google",
    "forbes|inc42|yourstory|economictimes|livemint|business-standard|hindustantimes|indiatimes|timesofindia|ndtv|moneycontrol|techcrunch|entrackr|startuptalky|tracxn|crunchbase|ambitionbox|glassdoor|naukri|indeed|zaubacorp|instafinancials|cbinsights|owler|similarweb|trustpilot|justdial|indiamart|tofler",
    "vogue|elle|cosmopolitan|femina|harpersbazaar|grazia|buzzfeed|lifestylesia|thehindu|indianexpress|news18|bbc|cnn|nytimes",
    "d2cstory|clickpost|qikink|customfit|blinkstore|indianstartuptimes|beautymatter|inventiva|esquireindia|elle|lbb|outlookindia|platform-mag|indiaretailing|businessworld|openthemagazine|mapsofindia|entrepreneur|hellomagazine|trymintly|peakxv|aboutamazon|theprint|inkl|luxebook|trendingpunjabi|lifestylesia|d2cstory|inc42|pages",
    "gov|nic|bing|msn|archive|w3|schema|gstatic|googleapis|googletagmanager|cloudfront|amazonaws|vercel|netlify",
  ].join("|") + ")(\\.|$)", "i");
const BLOCK_TLD = /\.(gov|edu|mil)(\.[a-z]{2})?$/i;

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

async function get(url: string, timeout = 9000): Promise<{ ok: boolean; status: number; text: string; type: string }> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeout);
    const res = await fetch(url, { signal: ctrl.signal, redirect: "follow", headers: { "User-Agent": UA, "Accept-Language": "en-IN,en;q=0.9" } });
    clearTimeout(t);
    const type = res.headers.get("content-type") || "";
    const text = type.includes("html") || type.includes("json") || type.includes("xml") || type.includes("text/plain") ? (await res.text()).slice(0, 500_000) : "";
    return { ok: res.ok, status: res.status, text, type };
  } catch { return { ok: false, status: 0, text: "", type: "" }; }
}

const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"');

function linksFromHtml(html: string): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/href=["'](https?:\/\/[^"'#\s]+)["']/gi)) out.push(decode(m[1]));
  return out;
}

/** Bing wraps results as bing.com/ck/a?...&u=a1<base64url(target)>. */
function unwrapBing(href: string): string {
  if (!/bing\.com\/ck\/a/.test(href)) return href;
  const u = href.match(/[?&]u=a1([^&]+)/)?.[1];
  if (!u) return "";
  try { return Buffer.from(u.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"); } catch { return ""; }
}

async function searchEngine(query: string, page: number): Promise<{ engine: string; urls: string[] }> {
  // DuckDuckGo HTML endpoint
  const ddg = await get(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}&s=${page * 30}`);
  if (ddg.ok && ddg.text.includes("result__a")) {
    const urls = [...ddg.text.matchAll(/result__a[^>]*href=["']([^"']+)["']/gi)].map((m) => {
      const h = decode(m[1]);
      const u = h.match(/uddg=([^&]+)/);
      return u ? decodeURIComponent(u[1]) : h.startsWith("//") ? "https:" + h : h;
    });
    if (urls.length) return { engine: "ddg", urls };
  }
  // Bing fallback
  const bing = await get(`https://www.bing.com/search?q=${encodeURIComponent(query)}&first=${page * 10 + 1}&cc=in`);
  if (bing.ok) {
    const urls = [...bing.text.matchAll(/<li class="b_algo"[\s\S]*?<a[^>]+href="(https?:\/\/[^"]+)"/gi)].map((m) => unwrapBing(decode(m[1]))).filter(Boolean);
    if (urls.length) return { engine: "bing", urls };
  }
  return { engine: "none", urls: [] };
}

function okDomain(d: string | null): d is string {
  return !!d && d.includes(".") && !BLOCK.test(d) && !BLOCK_TLD.test(d) && d.length < 60;
}

interface Validated { name: string; domain: string; instagram?: string }

/** Confirms the domain is a live online store whose homepage talks about this niche. */
async function validate(domain: string, niche: Niche, trusted = false): Promise<Validated | null> {
  const home = await get(`https://${domain}`);
  if (!home.ok || !home.text) return null;
  const html = home.text;
  const shopify = (await get(`https://${domain}/products.json?limit=1`, 6000)).type.includes("json");
  const storeSignals = trusted || shopify || /add to cart|add-to-cart|buy now|\/cart|shopping.?cart|woocommerce|\/collections\//i.test(html);
  if (!storeSignals) return null;
  const sample = (html.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || "") + " " + (html.match(/name=["']description["'][^>]*content=["']([^"']*)/i)?.[1] || "") + " " + html.replace(/<[^>]+>/g, " ").slice(0, 6000);
  if (!trusted && !NICHE_CONFIG[niche].keywords.test(sample)) return null;
  // Indian brand heuristic: .in/.co.in, ₹ / INR / "India" on the homepage
  const indian = trusted || /\.in$|\.co\.in$/.test(domain) || /₹|\bINR\b|\bRs\.?\s?\d|made in india|\bindia\b/i.test(html);
  if (!indian) return null;
  const siteName = html.match(/property=["']og:site_name["'][^>]*content=["']([^"']+)/i)?.[1]
    || (html.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || "").split(/[|\-–—:]/)[0];
  let name = decode((siteName || domain.split(".")[0]).replace(/\s*\(.*?\)\s*/g, " ").split(/\s[-–—|:]\s/)[0].replace(/\s+/g, " ").trim()).slice(0, 60) || domain.split(".")[0];
  if (name.length > 38) name = domain.split(".")[0].replace(/^./, (c) => c.toUpperCase());
  return { name, domain, instagram: html.match(/instagram\.com\/([a-z0-9._]{2,30})/i)?.[1] };
}

async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = []; let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const x = items[i++]; out.push(await fn(x)); } }));
  return out;
}

// ---------------------------------------------------------------- D2CStory brand directory (~900 Indian D2C brands, renewable)
const DIR = "https://www.d2cstory.com";
let dirCache: { at: number; urls: string[] } | null = null;

async function directoryUrls(): Promise<string[]> {
  if (dirCache && Date.now() - dirCache.at < 6 * 3600_000) return dirCache.urls;
  const idx = await get(`${DIR}/sitemap-index.xml`, 15000);
  const subs = [...idx.text.matchAll(/<loc>([^<]+)/g)].map((m) => m[1]);
  const urls: string[] = [];
  for (const sm of subs) {
    const x = await get(sm, 20000);
    for (const m of x.text.matchAll(/<loc>([^<]+)/g)) if (/\/brand\/[^/]+\/?$/.test(m[1])) urls.push(m[1]);
  }
  if (urls.length) dirCache = { at: Date.now(), urls };
  return urls;
}

function classifyTitle(title: string): Niche | null {
  const t = title.toLowerCase().replace(/wearables?|eyewear|jewel\w*/g, "");
  if (/fragrance|perfume|attar|deodorant/.test(t)) return "PERFUME";
  if (/footwear|shoe|sneaker|sandal/.test(t)) return "SHOES";
  if (/\bbags?\b|luggage|backpack|wallet/.test(t)) return "BAGS";
  if (/beauty|skin|hair|makeup|cosmetic|personal care|grooming|body/.test(t)) return "COSMETICS";
  if (/fashion|apparel|cloth|wear|ethnic|saree|kurta|denim|lingerie|garment|streetwear|tee/.test(t)) return "FASHION";
  return null;
}

async function scrapeDirectory(target: Niche, maxNew: number, budgetMs = 45_000): Promise<ScrapeResult> {
  const started = Date.now();
  const all = await directoryUrls();
  const doneRows = await prisma.outreachScrapeLog.findMany({ where: { query: { startsWith: "d2c:" } }, select: { query: true } });
  const done = new Set(doneRows.map((r) => r.query));
  const todo = all.filter((u) => !done.has("d2c:" + u.split("/brand/")[1].replace(/\/$/, "")));
  const names: string[] = [];
  let seen = 0, created = 0, targetNew = 0;

  while (todo.length && Date.now() - started < budgetMs && targetNew < maxNew) {
    const chunk = todo.splice(0, 16);
    await pool(chunk, 8, async (url) => {
      const slug = url.split("/brand/")[1].replace(/\/$/, "");
      const page = await get(url, 10000);
      seen++;
      const title = decode(page.text.match(/<title>([^<]*)/)?.[1] || "");
      const niche = classifyTitle((title.split("—")[1] || "").split(":")[0]);
      let outcome: Niche | "SKIP" = "SKIP";
      if (niche) {
        const link = page.text.match(/href="(https?:\/\/[^"#\s]+?)[?&]referrer=d2cstory/i)?.[1];
        const d = link ? normalizeDomain(link) : null;
        if (d) {
          const dom = baseDomain(d);
          const exists = await prisma.outreachBrand.findUnique({ where: { domain: dom } });
          if (!exists) {
            const v = await validate(d, niche, true);
            if (v) {
              const display = decode(title.split("—")[0]).trim() || v.name;
              try {
                await prisma.outreachBrand.create({ data: { name: display.slice(0, 60), domain: dom, website: `https://${d}`, niche, source: "scrape:d2cstory", instagram: v.instagram } });
                names.push(display); created++; if (niche === target) targetNew++;
                outcome = niche;
              } catch { /* duplicate race */ }
            }
          }
        }
      }
      await prisma.outreachScrapeLog.create({ data: { niche: outcome === "SKIP" ? "SKIP" : outcome, query: "d2c:" + slug, page: 0, engine: "d2cstory", candidates: 1, newBrands: outcome === "SKIP" ? 0 : 1 } });
    });
  }
  return { niche: target, query: `d2cstory directory (${seen} pages read, ${todo.length} left)`, page: 0, engine: "d2cstory", candidates: seen, newBrands: created, names };
}

export interface ScrapeResult { niche: string; query: string; page: number; engine: string; candidates: number; newBrands: number; names: string[] }

/** Scrape one fresh (query,page) slice for a niche. */
export async function scrapeNiche(niche: Niche, maxNew = 15, budgetMs = 40_000): Promise<ScrapeResult> {
  const dir = await scrapeDirectory(niche, maxNew, budgetMs).catch((e) => { console.error("[scrape] directory failed:", e?.message); return null; });
  if (dir && dir.newBrands > 0) return dir;
  const cfg = NICHE_CONFIG[niche];
  const used = await prisma.outreachScrapeLog.findMany({ where: { niche }, select: { query: true, page: true, createdAt: true } });
  const usedKey = new Set(used.map((u) => `${u.query}|${u.page}`));
  // 1) next unused seed listicle page; 2) otherwise search-engine slices (best effort; engines may block bots)
  const seed = SEED_PAGES[niche].find((u) => !usedKey.has(`seed:${u}|0`));
  let pick: { query: string; page: number };
  let engine = "seed";
  const candidates = new Set<string>();
  const articles: string[] = [];
  if (seed) {
    pick = { query: `seed:${seed}`, page: 0 };
    articles.push(seed);
  } else {
    pick = { query: "", page: 0 };
    outer: for (let page = 0; page < 6; page++) for (const query of cfg.queries) if (!usedKey.has(`${query}|${page}`)) { pick = { query, page }; break outer; }
    if (!pick.query) pick = { query: cfg.queries[Math.floor(Math.random() * cfg.queries.length)], page: Math.floor(Math.random() * 6) };
    const r = await searchEngine(pick.query, pick.page);
    engine = r.engine;
    for (const u of r.urls) { const d = normalizeDomain(u); if (okDomain(d)) candidates.add(d); }
    articles.push(...r.urls.filter((u) => { const d = normalizeDomain(u); return d && !candidates.has(d); }).slice(0, 8));
    if (!r.urls.length) {
      // search engines blocked us: re-read the least recently used listing page (they get new brands added over time)
      const lastUsed = (u: string) => Math.max(0, ...used.filter((x) => x.query === `seed:${u}`).map((x) => x.createdAt.getTime()));
      const oldest = [...SEED_PAGES[niche]].sort((a, b) => lastUsed(a) - lastUsed(b))[0];
      pick = { query: `seed:${oldest}`, page: 0 };
      engine = "seed-recycle";
      articles.push(oldest);
    }
  }
  await pool(articles, 4, async (u) => {
    const page = await get(u, 12000);
    const own = normalizeDomain(u);
    for (const l of linksFromHtml(page.text)) { const d = normalizeDomain(l); if (okDomain(d) && d !== own) candidates.add(d); }
  });

  const existing = new Set((await prisma.outreachBrand.findMany({ where: { domain: { in: [...candidates] } }, select: { domain: true } })).map((b) => b.domain));
  const fresh = [...candidates].filter((d) => !existing.has(d)).slice(0, 80);

  const names: string[] = [];
  const checked = await pool(fresh, 6, (d) => validate(d, niche));
  if (process.env.OUTREACH_SCRAPE_DEBUG) console.log("[scrape]", pick.query, "candidates", candidates.size, "fresh", fresh.length, "valid", checked.filter(Boolean).length);
  for (const v of checked) {
    if (!v || names.length >= maxNew) continue;
    try {
      await prisma.outreachBrand.create({ data: { name: v.name, domain: v.domain, website: `https://${v.domain}`, niche, source: `scrape:${engine}`, instagram: v.instagram } });
      names.push(v.name);
    } catch { /* duplicate race */ }
  }
  await prisma.outreachScrapeLog.create({ data: { niche, query: pick.query, page: pick.page, engine, candidates: candidates.size, newBrands: names.length } });
  return { niche, query: pick.query, page: pick.page, engine, candidates: candidates.size, newBrands: names.length, names };
}

export async function recentScrapeLogs() {
  return prisma.outreachScrapeLog.findMany({ orderBy: { createdAt: "desc" }, take: 15 });
}
