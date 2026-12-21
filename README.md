# Cikka Seller Outreach

Full-stack Vercel app: React (Vite) frontend in `src/`, Express API in `server/` served as a single Vercel function (`api/index.ts`).
Discovers D2C brands (cosmetics, fashion, shoes, bags, perfume), finds founder/partnership emails, and sends batched outreach via Resend.
Independent of `cikka-backend` (own database, own deploy).

## Local dev
```bash
npm install
cp .env.example .env.local          # fill in DATABASE_URL etc.
npm run db:migrate                  # creates the outreach tables (idempotent)
npm run dev:api                     # API on :4001
npm run dev                         # UI on :5174 (proxies /api to :4001)
```

## Deploy (Vercel)
1. Create a free Postgres (Neon/Supabase) and run `npm run db:migrate` against it.
2. Import this folder as a Vercel project. Add the environment variables from `.env.example`.
3. Scheduling: Vercel Hobby cron is daily only, so add GitHub repo secrets `OUTREACH_URL` and `CRON_SECRET`;
   `.github/workflows/outreach-tick.yml` calls `/api/cron/tick` every 10 minutes.
4. In Resend, add a webhook to `https://<site>/api/outreach/webhook?secret=<OUTREACH_WEBHOOK_SECRET>`
   (events: delivered, bounced, complained).
5. Sign in, then switch on Auto-scraper / Auto-sender on the dashboard.

Every request is time-limited (60s): scraping runs one niche per call, contact lookup is time-boxed, and the tick endpoint finishes in about 20-50s.
