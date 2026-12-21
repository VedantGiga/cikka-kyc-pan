import crypto from "node:crypto";
import express, { type NextFunction, type Request, type Response } from "express";
import { outreachAdmin, outreachPublic } from "./routes.js";
import { runTick } from "./tick.js";

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(express.json({ limit: "512kb" }));

app.get("/api/health", (_req, res) => { res.json({ ok: true }); });
app.use("/api/outreach", outreachPublic);
app.use("/api/outreach-admin", outreachAdmin);

// Scheduler entry point: GitHub Actions / Vercel Cron call this with `Authorization: Bearer $CRON_SECRET`.
app.all("/api/cron/tick", async (req, res, next) => {
  try {
    const want = process.env.CRON_SECRET || "";
    const got = (req.headers.authorization || "").replace(/^Bearer /, "");
    const ok = want.length >= 16 && got.length === want.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want));
    if (!ok) { res.status(401).json({ error: "Unauthorized" }); return; }
    res.json(await runTick());
  } catch (e) { next(e); }
});

app.use("/api", (_req, res) => { res.status(404).json({ error: "Not found" }); });
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error("[api]", err.message);
  res.status(500).json({ error: "Internal server error" });
});

export default app;
