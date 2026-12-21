import { Router, Request, Response, NextFunction } from "express";
import crypto from "node:crypto";
import { prisma } from "./db.js";
import * as svc from "./outreach.service.js";
import * as scraper from "./scraper.service.js";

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
  const [brands, contacts, senders, flags] = await Promise.all([
    prisma.outreachBrand.groupBy({ by: ["status"], _count: true }),
    prisma.outreachContact.groupBy({ by: ["status"], _count: true }),
    svc.senderStats(),
    svc.getFlags(),
  ]);
  res.json({ brands, contacts, senders, flags });
}));

outreachAdmin.get("/brands", asyncHandler(async (req, res) => {
  const { niche, status } = req.query as Record<string, string | undefined>;
  const items = await prisma.outreachBrand.findMany({
    where: { ...(niche ? { niche } : {}), ...(status ? { status } : {}) },
    include: { contacts: { orderBy: { score: "desc" } } },
    orderBy: { createdAt: "desc" }, take: 1000,
  });
  res.json({ items });
}));

outreachAdmin.post("/brands/import", asyncHandler(async (req, res) => {
  const rows = Array.isArray(req.body?.rows) ? req.body.rows.slice(0, 500) : [];
  res.json(await svc.importBrands(rows));
}));

outreachAdmin.post("/enrich", asyncHandler(async (req, res) => {
  const id = req.body?.brandId as string | undefined;
  res.json(id ? await svc.enrichBrand(id) : { results: await svc.enrichPending(Math.min(Number(req.body?.limit) || 30, 60), 45_000) });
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
  res.json({ brand: await prisma.outreachBrand.update({ where: { id: String(req.params.id) }, data: { status } }) });
}));

outreachAdmin.post("/send-now", asyncHandler(async (req, res) => {
  const ids = Array.isArray(req.body?.contactIds) ? req.body.contactIds.filter((x: unknown) => typeof x === "string") : [];
  if (!ids.length) { res.status(400).json({ error: "Select at least one contact" }); return; }
  res.json(await svc.sendNow(ids));
}));

outreachAdmin.post("/send-batch", asyncHandler(async (req, res) => {
  // manual trigger: small batch, no artificial spacing so the request returns quickly
  res.json(await svc.runSendBatch({ maxPerRun: Math.min(Number(req.body?.limit) || 5, 10), spacing: false }));
}));
