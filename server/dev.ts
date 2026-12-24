import "./dev-dns.js";
import app from "./app.js";

const port = Number(process.env.PORT) || 4001;
const server = app.listen(port, () => console.log(`Outreach API on http://localhost:${port}`));

server.on("error", (err: NodeJS.ErrnoException) => {
  if (err.code === "EADDRINUSE") {
    console.error(`Port ${port} is already in use. Stop the existing process on port ${port} or set PORT in .env.local.`);
    process.exit(1);
  }
  throw err;
});

const shutdown = () => {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 500).unref();
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
