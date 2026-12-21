import pg from "pg";

/**
 * Tiny data layer over `pg`. Mirrors the handful of Prisma-style calls the outreach code uses
 * (findMany/findFirst/findUnique/create/update/upsert/count/groupBy + one-level include), so the
 * services stay readable and we avoid the Prisma engine on serverless.
 */
const globalForPool = globalThis as unknown as { __outreachPool?: pg.Pool };

function getPool(): pg.Pool {
  if (!globalForPool.__outreachPool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    const pool = new pg.Pool({
      connectionString: url,
      max: 5, // serverless: keep per-instance connections small (use a pooled/Neon URL)
      idleTimeoutMillis: 10_000,
      ssl: /localhost|127\.0\.0\.1/.test(url) ? undefined : { rejectUnauthorized: false },
    });
    pool.on("error", (e) => console.error("[db] idle client error:", e.message));
    globalForPool.__outreachPool = pool;
  }
  return globalForPool.__outreachPool;
}

export const sql = (text: string, params: unknown[] = []) => getPool().query(text, params);

type Row = Record<string, any>;
type Where = Record<string, any>;
interface Opts { where?: Where; orderBy?: Record<string, "asc" | "desc"> | Record<string, "asc" | "desc">[]; take?: number; include?: Record<string, any>; data?: Row; select?: unknown }

const TABLES: Record<string, string> = {
  outreachBrand: "outreach_brands",
  outreachContact: "outreach_contacts",
  outreachFounder: "outreach_founders",
  outreachEmail: "outreach_emails",
  outreachScrapeLog: "outreach_scrape_logs",
  outreachSetting: "outreach_settings",
};
const HAS_UPDATED_AT = new Set(["outreachBrand", "outreachSetting"]);
const RELATIONS: Record<string, Record<string, { model: string; type: "one" | "many"; fk: string }>> = {
  outreachContact: { brand: { model: "outreachBrand", type: "one", fk: "brandId" }, emails: { model: "outreachEmail", type: "many", fk: "contactId" } },
  outreachBrand: { contacts: { model: "outreachContact", type: "many", fk: "brandId" }, founders: { model: "outreachFounder", type: "many", fk: "brandId" } },
  outreachFounder: { brand: { model: "outreachBrand", type: "one", fk: "brandId" }, contacts: { model: "outreachContact", type: "many", fk: "founderId" } },
};
const q = (c: string) => `"${c.replace(/"/g, "")}"`;

function buildWhere(where: Where | undefined, params: unknown[]): string {
  if (!where) return "";
  const parts: string[] = [];
  for (const [col, v] of Object.entries(where)) {
    if (v === undefined) continue;
    if (v !== null && typeof v === "object" && !(v instanceof Date)) {
      if ("in" in v) { params.push(v.in); parts.push(`${q(col)} = ANY($${params.length})`); }
      if ("startsWith" in v) { params.push(String(v.startsWith).replace(/[%_\\]/g, "\\$&") + "%"); parts.push(`${q(col)} LIKE $${params.length}`); }
      if ("not" in v) {
        if (v.not === null) parts.push(`${q(col)} IS NOT NULL`);
        else { params.push(v.not); parts.push(`${q(col)} <> $${params.length}`); }
      }
      if ("gte" in v) { params.push(v.gte); parts.push(`${q(col)} >= $${params.length}`); }
      if ("lt" in v) { params.push(v.lt); parts.push(`${q(col)} < $${params.length}`); }
    } else if (v === null) parts.push(`${q(col)} IS NULL`);
    else { params.push(v); parts.push(`${q(col)} = $${params.length}`); }
  }
  return parts.length ? " WHERE " + parts.join(" AND ") : "";
}

function buildOrder(orderBy: Opts["orderBy"]): string {
  if (!orderBy) return "";
  const list = Array.isArray(orderBy) ? orderBy : [orderBy];
  const parts = list.flatMap((o) => Object.entries(o).map(([c, d]) => `${q(c)} ${d === "desc" ? "DESC" : "ASC"}`));
  return parts.length ? " ORDER BY " + parts.join(", ") : "";
}

async function attachIncludes(model: string, rows: Row[], include: Record<string, any> | undefined) {
  if (!include || !rows.length) return rows;
  for (const [name, spec] of Object.entries(include)) {
    const rel = RELATIONS[model]?.[name];
    if (!rel) continue;
    const sub: Opts = spec && typeof spec === "object" ? spec : {};
    if (rel.type === "one") {
      const ids = [...new Set(rows.map((r) => r[rel.fk]))];
      const found = await delegate(rel.model).findMany({ where: { id: { in: ids } } });
      const byId = new Map(found.map((f: Row) => [f.id, f]));
      for (const r of rows) r[name] = byId.get(r[rel.fk]) ?? null;
    } else {
      const ids = rows.map((r) => r.id);
      const found: Row[] = await delegate(rel.model).findMany({ where: { ...(sub.where || {}), [rel.fk]: { in: ids } }, orderBy: sub.orderBy });
      const grouped = new Map<string, Row[]>();
      for (const f of found) { const k = f[rel.fk]; (grouped.get(k) || grouped.set(k, []).get(k)!).push(f); }
      for (const r of rows) { const g = grouped.get(r.id) || []; r[name] = sub.take ? g.slice(0, sub.take) : g; }
    }
  }
  return rows;
}

function delegate(model: string) {
  const table = TABLES[model];
  const api = {
    async findMany(o: Opts = {}): Promise<Row[]> {
      const params: unknown[] = [];
      let text = `SELECT * FROM ${table}` + buildWhere(o.where, params) + buildOrder(o.orderBy);
      if (o.take) { params.push(o.take); text += ` LIMIT $${params.length}`; }
      const res = await sql(text, params);
      return attachIncludes(model, res.rows, o.include);
    },
    async findFirst(o: Opts = {}): Promise<Row | null> { return (await api.findMany({ ...o, take: 1 }))[0] ?? null; },
    async findUnique(o: Opts): Promise<Row | null> { return api.findFirst(o); },
    async create(o: Opts): Promise<Row> {
      const data = Object.fromEntries(Object.entries(o.data || {}).filter(([, v]) => v !== undefined));
      const cols = Object.keys(data);
      const text = cols.length
        ? `INSERT INTO ${table} (${cols.map(q).join(",")}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(",")}) RETURNING *`
        : `INSERT INTO ${table} DEFAULT VALUES RETURNING *`;
      return (await sql(text, cols.map((c) => data[c]))).rows[0];
    },
    async update(o: Opts): Promise<Row> {
      const data = Object.fromEntries(Object.entries(o.data || {}).filter(([, v]) => v !== undefined));
      const params: unknown[] = [];
      const sets = Object.entries(data).map(([c, v]) => { params.push(v); return `${q(c)} = $${params.length}`; });
      if (HAS_UPDATED_AT.has(model)) sets.push(`"updatedAt" = now()`);
      const res = await sql(`UPDATE ${table} SET ${sets.join(", ")}` + buildWhere(o.where, params) + " RETURNING *", params);
      if (!res.rows[0]) throw new Error("Record not found");
      return res.rows[0];
    },
    async upsert(o: { where: Where; create: Row; update: Row }): Promise<Row> {
      const cols = Object.keys(o.create);
      const keyCol = Object.keys(o.where)[0];
      const updates = Object.keys(o.update).map((c) => `${q(c)} = EXCLUDED.${q(c)}`);
      if (HAS_UPDATED_AT.has(model)) updates.push(`"updatedAt" = now()`);
      const text = `INSERT INTO ${table} (${cols.map(q).join(",")}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(",")}) ON CONFLICT (${q(keyCol)}) DO UPDATE SET ${updates.join(", ")} RETURNING *`;
      return (await sql(text, cols.map((c) => o.create[c]))).rows[0];
    },
    async count(o: Opts = {}): Promise<number> {
      const params: unknown[] = [];
      return (await sql(`SELECT count(*)::int AS n FROM ${table}` + buildWhere(o.where, params), params)).rows[0].n;
    },
    async groupBy(o: { by: string[]; where?: Where; _count?: unknown }): Promise<Row[]> {
      const params: unknown[] = [];
      const by = o.by.map(q).join(", ");
      const res = await sql(`SELECT ${by}, count(*)::int AS _count FROM ${table}` + buildWhere(o.where, params) + ` GROUP BY ${by}`, params);
      return res.rows;
    },
  };
  return api;
}

export const prisma = {
  outreachBrand: delegate("outreachBrand"),
  outreachContact: delegate("outreachContact"),
  outreachFounder: delegate("outreachFounder"),
  outreachEmail: delegate("outreachEmail"),
  outreachScrapeLog: delegate("outreachScrapeLog"),
  outreachSetting: delegate("outreachSetting"),
};
