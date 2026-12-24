import { prisma } from "./db.js";
import { NICHES, enrichPending, getFlags, runSendBatch, type Niche } from "./outreach.service.js";
import { detectReplies } from "./reply-detector.js";
import { scrapeNiche } from "./scraper.service.js";
import { researchPending } from "./research.service.js";

const istParts = () => {
  const f = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", hour: "2-digit", hour12: false }).formatToParts(new Date());
  return { day: f.find((p) => p.type === "weekday")?.value || "", hour: Number(f.find((p) => p.type === "hour")?.value) % 24 };
};

/**
 * One scheduler pass, designed to finish well inside a serverless time limit (~55s).
 * Called every few minutes by GitHub Actions (and once a day by Vercel Cron as a backstop).
 *  1. sender switch on + weekday 10:00-17:59 IST -> send up to 3 emails (to approved contacts)
 *  2. scraper switch on -> scrape the next niche in rotation (<=22s)
 *  3. contact lookup for new brands (<=14s), always on
 *  4. founder research for already-searched brands (<=15s), always on
 */
export async function runTick() {
  const started = Date.now();
  const flags = await getFlags();
  const out: Record<string, unknown> = { flags };

  // always first: a reply must pause follow-ups before anything is sent
  out.replies = await detectReplies(15_000).catch((e) => ({ error: String(e?.message || e) }));

  const { day, hour } = istParts();
  if (flags.senderEnabled && !["Sat", "Sun"].includes(day) && hour >= 10 && hour < 18) {
    out.send = await runSendBatch({ maxPerRun: 3, spacing: false }).catch((e) => ({ error: String(e?.message || e) }));
  }

  if (flags.scraperEnabled) {
    const cur = await prisma.outreachSetting.findUnique({ where: { key: "nicheCursor" } });
    const idx = Number(cur?.value || 0) % NICHES.length;
    await prisma.outreachSetting.upsert({ where: { key: "nicheCursor" }, create: { key: "nicheCursor", value: String(idx + 1) }, update: { value: String(idx + 1) } });
    const niche = NICHES[idx] as Niche;
    const r = await scrapeNiche(niche, 20, 22_000).catch((e) => ({ error: String(e?.message || e) }));
    out.scrape = "error" in r ? r : { niche, new: r.newBrands, note: r.query };
  }

  let left = 52_000 - (Date.now() - started);
  if (left > 6_000) out.enriched = (await enrichPending(30, Math.min(14_000, left - 4_000)).catch(() => [])).length;
  left = 52_000 - (Date.now() - started);
  if (left > 8_000) {
    const r = await researchPending(8, Math.min(15_000, left - 4_000)).catch(() => []);
    out.researched = { brands: r.length, founders: r.reduce((a, x) => a + x.founders.length, 0) };
  }

  out.ms = Date.now() - started;
  return out;
}
