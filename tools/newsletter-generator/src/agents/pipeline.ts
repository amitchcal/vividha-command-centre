import type { Deps } from "../lib/deps";
import type { Log } from "../lib/types";
import { runStage1 } from "./stage1";
import { runStage2 } from "./stage2";
import { runStage3 } from "./stage3";

export type StageId = 1 | 2 | 3;
const runners = { 1: runStage1, 2: runStage2, 3: runStage3 } as const;

/** Run the given stages in order; stops at the first failure. */
export async function runStages(stages: StageId[], deps: Deps, date: string, log: Log, onStage?: (s: StageId) => void): Promise<void> {
  for (const s of stages) {
    onStage?.(s);
    log(`— Stage ${s} started`);
    await runners[s](deps, date, log);
    log(`— Stage ${s} finished`);
  }
}
