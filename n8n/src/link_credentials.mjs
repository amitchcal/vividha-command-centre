// Writes import-ready copies of the 00_Core workflows with this instance's credential ids filled in,
// so n8n links every node to its login on import. The generic files in workflows/ keep empty ids (any client).
// Usage: node src/link_credentials.mjs instances/<name>.json   → instances/<name>/*.json
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cfgPath = process.argv[2];
if (!cfgPath) { console.error('Usage: node src/link_credentials.mjs instances/<name>.json'); process.exit(1); }
const cfg = JSON.parse(readFileSync(join(root, cfgPath), 'utf8'));
const out = join(root, 'instances', basename(cfgPath, '.json'));
mkdirSync(out, { recursive: true });

const src = join(root, 'workflows', '00_Core');
const report = [];
for (const f of readdirSync(src).filter((x) => x.endsWith('.json'))) {
  const wf = JSON.parse(readFileSync(join(src, f), 'utf8'));
  let linked = 0; const missing = new Set();
  for (const n of wf.nodes) {
    for (const c of Object.values(n.credentials || {})) {
      const id = cfg.credentials[c.name];
      if (id) { c.id = id; linked++; } else missing.add(c.name);
    }
  }
  writeFileSync(join(out, f), JSON.stringify(wf, null, 2));
  report.push(`${f.padEnd(28)} linked ${String(linked).padStart(2)}  ${missing.size ? 'still to link: ' + [...missing].join(', ') : 'all linked'}`);
}
console.log(report.join('\n'));
