-- Outreach schema (idempotent). Applied by `npm run db:migrate`.
CREATE TABLE IF NOT EXISTS outreach_brands (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "name" TEXT NOT NULL,
  "domain" TEXT NOT NULL UNIQUE,
  "website" TEXT NOT NULL,
  "niche" TEXT NOT NULL,
  "source" TEXT NOT NULL DEFAULT 'manual',
  "status" TEXT NOT NULL DEFAULT 'NEW',
  "phone" TEXT,
  "instagram" TEXT,
  "notes" TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS outreach_brands_status_niche_idx ON outreach_brands("status", "niche");

CREATE TABLE IF NOT EXISTS outreach_contacts (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "brandId" TEXT NOT NULL REFERENCES outreach_brands("id") ON DELETE CASCADE,
  "email" TEXT NOT NULL UNIQUE,
  "name" TEXT,
  "role" TEXT NOT NULL DEFAULT 'GENERIC',
  "score" INTEGER NOT NULL DEFAULT 30,
  "status" TEXT NOT NULL DEFAULT 'NEW',
  "mxValid" BOOLEAN NOT NULL DEFAULT false,
  "unsubToken" TEXT NOT NULL UNIQUE DEFAULT gen_random_uuid()::text,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS outreach_contacts_status_score_idx ON outreach_contacts("status", "score");
CREATE INDEX IF NOT EXISTS outreach_contacts_brand_idx ON outreach_contacts("brandId");

CREATE TABLE IF NOT EXISTS outreach_emails (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "contactId" TEXT NOT NULL REFERENCES outreach_contacts("id") ON DELETE CASCADE,
  "step" INTEGER NOT NULL DEFAULT 1,
  "senderIdx" INTEGER NOT NULL,
  "resendId" TEXT,
  "status" TEXT NOT NULL DEFAULT 'SENT',
  "error" TEXT,
  "sentAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS outreach_emails_sender_sent_idx ON outreach_emails("senderIdx", "sentAt");
CREATE INDEX IF NOT EXISTS outreach_emails_contact_step_idx ON outreach_emails("contactId", "step");
CREATE INDEX IF NOT EXISTS outreach_emails_resend_idx ON outreach_emails("resendId");

CREATE TABLE IF NOT EXISTS outreach_scrape_logs (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "niche" TEXT NOT NULL,
  "query" TEXT NOT NULL,
  "page" INTEGER NOT NULL DEFAULT 0,
  "engine" TEXT NOT NULL DEFAULT '',
  "candidates" INTEGER NOT NULL DEFAULT 0,
  "newBrands" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS outreach_scrape_logs_idx ON outreach_scrape_logs("niche", "query", "page");

CREATE TABLE IF NOT EXISTS outreach_settings (
  "key" TEXT PRIMARY KEY,
  "value" TEXT NOT NULL,
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Founder research ---------------------------------------------------------------
ALTER TABLE outreach_brands ADD COLUMN IF NOT EXISTS "researchedAt" TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS outreach_founders (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "brandId" TEXT NOT NULL REFERENCES outreach_brands("id") ON DELETE CASCADE,
  "name" TEXT NOT NULL,
  "nameKey" TEXT NOT NULL,
  "title" TEXT NOT NULL DEFAULT 'FOUNDER',       -- FOUNDER | COFOUNDER | CEO
  "sources" TEXT NOT NULL DEFAULT '',            -- comma list: site,wikidata,news
  "sourceUrl" TEXT,
  "confidence" INTEGER NOT NULL DEFAULT 50,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE ("brandId", "nameKey")
);
CREATE INDEX IF NOT EXISTS outreach_founders_brand_idx ON outreach_founders("brandId");

ALTER TABLE outreach_contacts ADD COLUMN IF NOT EXISTS "kind" TEXT NOT NULL DEFAULT 'PUBLISHED'; -- PUBLISHED only: addresses the brand itself publishes
ALTER TABLE outreach_contacts ADD COLUMN IF NOT EXISTS "founderId" TEXT REFERENCES outreach_founders("id") ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS outreach_contacts_founder_idx ON outreach_contacts("founderId");

-- Where each address was found (exact page URL), so it can be verified by hand.
ALTER TABLE outreach_contacts ADD COLUMN IF NOT EXISTS "sourceUrl" TEXT;
-- Guessed (founder@/partnerships@/first.last@) addresses were removed: only published addresses are kept.
DELETE FROM outreach_contacts WHERE "kind" = 'INFERRED';

-- Do-not-contact list (replied / paused). kind = EMAIL | DOMAIN; value is lower-case.
CREATE TABLE IF NOT EXISTS outreach_suppressions (
  "id" TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "kind" TEXT NOT NULL,
  "value" TEXT NOT NULL,
  "reason" TEXT NOT NULL DEFAULT 'REPLIED',
  "note" TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE ("kind", "value")
);
