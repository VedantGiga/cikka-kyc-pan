// Local-dev only: some networks refuse to resolve Neon hostnames. Fall back to public DNS when the OS resolver fails.
import dns from "node:dns";

const resolver = new dns.Resolver();
resolver.setServers(["8.8.8.8", "1.1.1.1"]);
const orig = dns.lookup;

(dns as any).lookup = function (host: string, opts: any, cb?: any) {
  if (typeof opts === "function") { cb = opts; opts = {}; }
  if (typeof opts === "number") opts = { family: opts };
  (orig as any)(host, opts, (err: any, address: any, family: any) => {
    if (!err || !/neon\.tech$/.test(host)) return cb(err, address, family);
    resolver.resolve4(host, (e2, addrs) => {
      if (e2 || !addrs?.length) return cb(err);
      if (opts?.all) return cb(null, addrs.map((a) => ({ address: a, family: 4 })));
      cb(null, addrs[0], 4);
    });
  });
};
