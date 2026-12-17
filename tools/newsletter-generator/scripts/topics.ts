// CLI: rank the week's topics for an issue that has already been drafted. Usage: npm run topics [-- --date YYYY-MM-DD]
import { runTopics } from "../src/agents/topics";
import { createDeps } from "../src/lib/deps";
import { assertDate, todayLocal } from "../src/lib/paths";

const arg = process.argv.indexOf("--date");
const date = assertDate(arg >= 0 ? process.argv[arg + 1] : todayLocal());
runTopics(createDeps(), date, (m) => console.log(m)).catch((e) => { console.error(e instanceof Error ? e.message : String(e)); process.exit(1); });
