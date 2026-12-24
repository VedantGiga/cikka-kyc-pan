import "./dev-dns.js";
import app from "./app.js";

const port = Number(process.env.PORT) || 4001;
app.listen(port, () => console.log(`Outreach API on http://localhost:${port}`));
