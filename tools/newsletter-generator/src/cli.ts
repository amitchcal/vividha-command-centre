import { runStages, type StageId } from "./agents/pipeline";
import { createDeps } from "./lib/deps";
import { assertDate, todayLocal } from "./lib/paths";
import { errMsg } from "./lib/types";

const [cmd, ...rest] = process.argv.slice(2);
const dateFlag = rest.indexOf("--date");
const date = assertDate(dateFlag >= 0 ? rest[dateFlag + 1] : todayLocal());

async function main() {
  const deps = createDeps();
  if (cmd === "mcp-tools") {
    for (const s of await deps.mcp.listTools()) {
      console.log(`\n${s.server}`);
      for (const t of s.tools) console.log(`  - ${t.name}${t.description ? `: ${t.description.slice(0, 100)}` : ""}`);
    }
    if (!deps.config.servers.some((s) => s.enabled)) console.log("No MCP servers are enabled in mcp_config.json.");
    return;
  }
  const stages: StageId[] | undefined = cmd === "all" ? [1, 2, 3] : cmd && ["1", "2", "3"].includes(cmd) ? [Number(cmd) as StageId] : undefined;
  if (!stages) {
    console.error("Usage: npm run stage -- <1|2|3|all> [--date YYYY-MM-DD]\n       npm run mcp:tools");
    process.exit(2);
  }
  await runStages(stages, deps, date, (m) => console.log(m));
  console.log(`Done. Output: output/${date}/`);
}

main().catch((e) => {
  console.error(`Error: ${errMsg(e)}`);
  process.exit(1);
});
