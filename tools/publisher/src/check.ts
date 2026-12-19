// Pre-flight check (run once after COMPOSIO_API_KEY and the connections exist): confirms the key works,
// lists each channel's Composio connection and prints the live schema of the Facebook tool we call.
// Read-only: it never posts.
import { Composio } from "./composio.js";
import { Db } from "./db.js";
import { readEnv } from "./env.js";
import { FB_TOOL } from "./channels/facebook.js";

const env = readEnv();
if (!env.composioKey) { console.error("COMPOSIO_API_KEY missing"); process.exit(1); }
const composio = new Composio(env.composioKey);
const db = new Db(env);

const accounts = await fetch("https://backend.composio.dev/api/v3.1/connected_accounts?limit=50", { headers: { "x-api-key": env.composioKey } });
if (!accounts.ok) { console.error(`Composio key rejected: HTTP ${accounts.status}`); process.exit(1); }
const list: any = await accounts.json();
console.log("Composio connections:");
for (const a of list.items ?? []) console.log(`  ${a.id}  ${a.toolkit?.slug ?? a.appName ?? "?"}  ${a.status}`);

const channels: any[] = await db.get(`channels?brand_id=eq.${env.brand}&select=platform,status,auto_publish,account_ref,composio_account_id`);
console.log(`\nChannels for ${env.brand}:`);
for (const c of channels.filter((c) => ["youtube", "instagram", "facebook", "linkedin_personal"].includes(c.platform)))
  console.log(`  ${c.platform.padEnd(18)} status=${c.status} auto=${c.auto_publish} account=${c.account_ref ?? "-"} composio=${c.composio_account_id ?? "-"}`);

for (const slug of [FB_TOOL]) {
  try {
    const s = await composio.schema(slug);
    console.log(`\n${slug} inputs:`, JSON.stringify(s.input_parameters?.properties ? Object.keys(s.input_parameters.properties) : s, null, 0).slice(0, 800));
  } catch (e) { console.log(`\n${slug}: ${(e as Error).message}`); }
}
