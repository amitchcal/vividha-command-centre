import { createDeps } from "../lib/deps";
import { createApp } from "./app";

const deps = createDeps();
const { env } = deps;

if (!env.ADMIN_TOKEN || env.ADMIN_TOKEN.length < 16) {
  console.error("ADMIN_TOKEN must be set to at least 16 characters. Generate one with: openssl rand -hex 24");
  process.exit(1);
}

createApp(deps).listen(env.PORT, env.HOST, () => {
  console.log(`Dashboard: http://${env.HOST}:${env.PORT}  (SEND_MODE=${env.SEND_MODE})`);
  if (!["127.0.0.1", "localhost", "::1"].includes(env.HOST)) console.warn("Warning: bound to a non-loopback address. Put it behind HTTPS and a firewall.");
});
