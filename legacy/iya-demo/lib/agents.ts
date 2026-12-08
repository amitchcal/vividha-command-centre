// The two thinking agents (Chief of Staff and CMO). Each returns strict JSON.
// If the Claude API is unavailable, a simple rule-based planner keeps the demo running.
import { askClaudeJson } from "./claude";
import { AGENTS, AgentId } from "./config";

export type Brief = {
  goal: string;
  topic: string;
  deliverables: string[];
  success_criteria: string[];
  constraints: string[];
};
export type CosPlan = { needs_input: boolean; question?: string; brief?: Brief; note_to_amit: string };
export type Order = { agent: AgentId; command: string; reason: string };
export type CmoPlan = { orders: Order[]; note_to_cos: string };

const AGENT_LIST = Object.entries(AGENTS).map(([id, a]) => `- ${id} ${a.name}: ${a.does}`).join("\n");

const COS_SYSTEM = `You are O-01, Chief of Staff to Amit Chakraborty, founder of AccelPro Digital Marketing Academy (Affiqube brand), Kolkata.
Amit gives you one instruction. You turn it into a clear brief for the CMO. You never do marketing work yourself.
The marketing team can only do these jobs:
${AGENT_LIST}
Rules:
- If the instruction has no clear topic for content and content is requested, ask ONE short question instead of guessing (needs_input = true).
- Keep the topic short (max 12 words), in the words Amit used.
- Success criteria must be checkable (for example "7 posts saved in the Content sheet").
- Plain English, no hype.
Reply with JSON only, in this shape:
{"needs_input": false, "question": "", "note_to_amit": "one sentence on what you are doing",
 "brief": {"goal": "...", "topic": "...", "deliverables": ["..."], "success_criteria": ["..."], "constraints": ["..."]}}`;

const CMO_SYSTEM = `You are O-03, Chief Marketing Officer. You receive a brief from the Chief of Staff and assign work orders to your agents.
Your agents and the exact command each accepts:
- DM-04 Content Writer. command = the content topic as plain text (no leading slash, max 120 characters).
- DM-05 Video Producer. command = "video flow <seconds>" (seconds 8 to 60, default 30). It always uses the newest post, so it must run after DM-04 when both are assigned.
- DM-06 Publisher. command = "/post" (publishes the oldest Ready video).
Rules:
- Assign only the agents the brief needs. Never invent other agents or commands.
- Use "flow" only, never "auto" (automatic rendering is switched off for this demo).
- One order per agent at most.
Reply with JSON only:
{"note_to_cos": "one sentence", "orders": [{"agent": "DM-04", "command": "...", "reason": "one short line"}]}`;

export async function chiefOfStaffPlan(instruction: string): Promise<CosPlan & { fallback?: boolean }> {
  try {
    return await askClaudeJson<CosPlan>(COS_SYSTEM, `Instruction from Amit:\n${instruction}`);
  } catch (e) {
    console.error("CoS fallback", e);
    return { ...ruleBasedBrief(instruction), fallback: true };
  }
}

export async function cmoPlan(brief: Brief, instruction: string): Promise<CmoPlan & { fallback?: boolean }> {
  try {
    const plan = await askClaudeJson<CmoPlan>(CMO_SYSTEM, `Brief:\n${JSON.stringify(brief, null, 2)}\n\nAmit's original words:\n${instruction}`);
    return { ...plan, orders: sanitiseOrders(plan.orders, brief) };
  } catch (e) {
    console.error("CMO fallback", e);
    return { ...ruleBasedOrders(brief, instruction), fallback: true };
  }
}

export async function cmoSummary(brief: Brief, results: { agent: string; status: string; summary: string }[]) {
  try {
    return await askClaudeJson<{ summary: string }>(
      "You are O-03, the CMO. Summarise your team's results for the Chief of Staff in at most 3 short sentences, plain English, honest about failures. Reply as JSON {\"summary\": \"...\"}.",
      `Brief: ${JSON.stringify(brief)}\nResults: ${JSON.stringify(results)}`, 400);
  } catch {
    return { summary: results.map((r) => `${r.agent}: ${r.status}`).join("; ") };
  }
}

export async function cosFinalReport(instruction: string, cmoText: string, results: { agent: string; status: string; summary: string; links: string[] }[]) {
  try {
    return await askClaudeJson<{ report: string; follow_up: string }>(
      "You are O-01, Chief of Staff. Report back to Amit in at most 4 short sentences: what was done, what failed (if anything) and one next step. Plain English. Reply as JSON {\"report\": \"...\", \"follow_up\": \"...\"}.",
      `Amit asked: ${instruction}\nCMO says: ${cmoText}\nResults: ${JSON.stringify(results)}`, 400);
  } catch {
    const done = results.filter((r) => r.status === "done").length;
    return { report: `${done} of ${results.length} work orders finished.`, follow_up: "Check the failed orders in n8n Executions." };
  }
}

// ---- safety net: only the allowed agents and command shapes ever reach n8n
export function sanitiseOrders(orders: Order[] = [], brief: Brief): Order[] {
  const seen = new Set<string>();
  const out: Order[] = [];
  for (const o of orders) {
    if (!(o.agent in AGENTS) || seen.has(o.agent)) continue;
    let command = String(o.command || "").trim();
    if (o.agent === "DM-04") {
      command = command.replace(/^\/+/, "").slice(0, 120) || brief.topic;
    } else if (o.agent === "DM-05") {
      const secs = Math.min(60, Math.max(8, parseInt(command.match(/\d+/)?.[0] || "30", 10)));
      command = `video flow ${secs}`;
    } else if (o.agent === "DM-06") {
      const m = command.match(/^\/post(?:\s+(\d+))?$/);
      command = m ? command : "/post";
    }
    seen.add(o.agent);
    out.push({ agent: o.agent, command, reason: String(o.reason || "").slice(0, 200) });
  }
  return out;
}

function ruleBasedBrief(instruction: string): CosPlan {
  const quoted = instruction.match(/["'“‘]([^"'”’]{3,100})["'”’]/)?.[1];
  const topic = (quoted || instruction.replace(/^(please\s+)?(create|make|write)\s+/i, "")).slice(0, 80);
  return {
    needs_input: false,
    note_to_amit: "Planning with the built-in rules because the Claude API did not answer.",
    brief: {
      goal: instruction.slice(0, 200), topic,
      deliverables: ["7 posts in the Content sheet", "Google Flow prompt pack for one video", "Ready video published to YouTube (private)"],
      success_criteria: ["Each work order reports Done"], constraints: ["Flow path only", "Private upload"],
    },
  };
}

function ruleBasedOrders(brief: Brief, instruction: string): CmoPlan {
  const t = instruction.toLowerCase();
  const orders: Order[] = [];
  if (/content|post|week/.test(t) || !/video|publish|youtube/.test(t)) orders.push({ agent: "DM-04", command: brief.topic, reason: "Content requested" });
  if (/video/.test(t)) orders.push({ agent: "DM-05", command: "video flow 30", reason: "Video requested" });
  if (/publish|youtube|post the video|upload/.test(t)) orders.push({ agent: "DM-06", command: "/post", reason: "Publishing requested" });
  return { note_to_cos: "Assigned by the built-in rules.", orders: sanitiseOrders(orders, brief) };
}
