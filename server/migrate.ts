import "./dev-dns.js";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { sql } from "./db.js";

const schema = readFileSync(fileURLToPath(new URL("./schema.sql", import.meta.url)), "utf8");
sql(schema)
  .then(() => { console.log("Outreach schema is up to date."); process.exit(0); })
  .catch((e) => { console.error("Migration failed:", e.message); process.exit(1); });
