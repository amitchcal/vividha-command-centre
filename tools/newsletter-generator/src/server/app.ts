import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import express, { type NextFunction, type Request, type Response } from "express";
import { runStages, type StageId } from "../agents/pipeline";
import { DraftSaveSchema, RESEARCH_FILES } from "../agents/stage2";
import type { Deps } from "../lib/deps";
import { exists, readText, writeText } from "../lib/fsx";
import { sendNewsletter } from "../lib/mail";
import { assertDate, outputRoot, ROOT, runDir, todayLocal } from "../lib/paths";
import { validateDraft } from "../lib/sections";
import { errMsg } from "../lib/types";

const STAGE_FILES: Record<StageId, string[]> = {
  1: ["focus_themes.md", ...RESEARCH_FILES],
  2: ["final_draft.md", "link_report.md"],
  3: ["newsletter.html", "newsletter.txt"],
};
const READABLE = new Set([...Object.values(STAGE_FILES).flat(), "newsletter_meta.json"]);
const MAX_LOG_LINES = 400;

const sha = (s: string) => crypto.createHash("sha256").update(s).digest();

export function createApp(deps: Deps) {
  const { env } = deps;
  const token = env.ADMIN_TOKEN ?? "";
  const app = express();
  app.disable("x-powered-by");

  // Runtime state: one job at a time; logs and last errors are kept in memory per date.
  let running: { date: string; stage: StageId } | null = null;
  const logs = new Map<string, string[]>();
  const errors = new Map<string, Partial<Record<StageId, string>>>();
  const logFor = (date: string) => (m: string) => {
    const arr = logs.get(date) ?? [];
    arr.push(`${new Date().toLocaleTimeString("en-GB")}  ${m}`);
    logs.set(date, arr.slice(-MAX_LOG_LINES));
  };

  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    next();
  });

  // DNS-rebinding guard: when bound to loopback, only accept loopback Host headers.
  if (["127.0.0.1", "localhost", "::1"].includes(env.HOST)) {
    const allowed = new Set([`127.0.0.1:${env.PORT}`, `localhost:${env.PORT}`, `[::1]:${env.PORT}`]);
    app.use((req, res, next) => (allowed.has(req.headers.host ?? "") ? next() : void res.status(403).json({ error: "Host not allowed" })));
  }

  app.use(express.static(path.join(ROOT, "public")));

  // Every API route needs the admin token, sent in a header (never in the URL).
  const api = express.Router();
  api.use(express.json({ limit: "1mb" }));
  api.use((req: Request, res: Response, next: NextFunction) => {
    const sent = String(req.headers["x-admin-token"] ?? "");
    if (!token || !crypto.timingSafeEqual(sha(sent), sha(token))) return void res.status(401).json({ error: "Invalid or missing admin token" });
    next();
  });

  const dateOf = (req: Request) => assertDate(String(req.query.date ?? req.body?.date ?? todayLocal()));

  api.get("/state", async (req, res) => {
    const date = dateOf(req);
    const dir = runDir(env, date);
    const stages: Record<number, { status: string; files: Record<string, boolean>; error?: string }> = {};
    for (const s of [1, 2, 3] as StageId[]) {
      const files = Object.fromEntries(await Promise.all(STAGE_FILES[s].map(async (f) => [f, await exists(path.join(dir, f))] as const)));
      const complete = Object.values(files).every(Boolean);
      const err = errors.get(date)?.[s];
      const status = running?.date === date && running.stage === s ? "running" : err ? "failed" : complete ? "done" : "idle";
      stages[s] = { status, files, error: err };
    }
    const unavailable: Record<string, string> = {};
    for (const f of RESEARCH_FILES) {
      if (!(await exists(path.join(dir, f)))) continue;
      const m = (await readText(dir, f)).match(/^## UNAVAILABLE: (.+)$/m);
      if (m) unavailable[f] = m[1];
    }
    const linkSummary = (await exists(path.join(dir, "link_report.json"))) ? JSON.parse(await readText(dir, "link_report.json")) : null;
    const runs = (await fs.readdir(outputRoot(env)).catch(() => [] as string[])).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort().reverse();
    res.json({
      date, busy: running, stages, unavailable, linkSummary, runs,
      logs: logs.get(date) ?? [],
      sendMode: env.SEND_MODE,
      recipients: { test: (env.TEST_MAIL_TO ?? "").split(",").filter(Boolean).length, final: (env.MAIL_TO ?? "").split(",").filter(Boolean).length },
    });
  });

  api.post("/run", (req, res) => {
    const date = dateOf(req);
    const stage = req.body?.stage;
    const stages: StageId[] | undefined = stage === "all" ? [1, 2, 3] : [1, 2, 3].includes(Number(stage)) ? [Number(stage) as StageId] : undefined;
    if (!stages) return void res.status(400).json({ error: 'stage must be 1, 2, 3 or "all"' });
    if (running) return void res.status(409).json({ error: `Stage ${running.stage} is already running` });

    running = { date, stage: stages[0] };
    errors.set(date, {});
    const log = logFor(date);
    void runStages(stages, deps, date, log, (s) => { running = { date, stage: s }; })
      .catch((e) => {
        const failed = running?.stage ?? stages[0];
        errors.set(date, { ...errors.get(date), [failed]: errMsg(e) });
        log(`ERROR in stage ${failed}: ${errMsg(e)}`);
      })
      .finally(() => { running = null; });
    res.status(202).json({ started: stages });
  });

  api.get("/file", async (req, res) => {
    const name = String(req.query.name ?? "");
    if (!READABLE.has(name)) return void res.status(400).json({ error: "Unknown file" });
    const dir = runDir(env, dateOf(req));
    if (!(await exists(path.join(dir, name)))) return void res.status(404).json({ error: `${name} does not exist yet` });
    res.type(name.endsWith(".html") ? "text/plain" : "text/plain; charset=utf-8").send(await readText(dir, name));
  });

  api.put("/draft", async (req, res) => {
    const date = dateOf(req);
    const parsed = DraftSaveSchema.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: "content must be a non-empty string under 200 KB" });
    await writeText(runDir(env, date), "final_draft.md", parsed.data.content.replace(/\r\n/g, "\n"));
    res.json({ saved: true, warnings: validateDraft(parsed.data.content) });
  });

  api.post("/send", async (req, res) => {
    const date = dateOf(req);
    const kind = req.body?.kind;
    if (kind !== "test" && kind !== "final") return void res.status(400).json({ error: 'kind must be "test" or "final"' });
    if (kind === "final" && req.body?.confirm !== true) return void res.status(400).json({ error: "Final send requires confirm: true" });
    if (running) return void res.status(409).json({ error: "A stage is running" });
    const dir = runDir(env, date);
    if (!(await exists(path.join(dir, "newsletter.html")))) return void res.status(400).json({ error: "Run Stage 3 first" });
    const meta = JSON.parse(await readText(dir, "newsletter_meta.json")) as { subject: string };
    // SEND_MODE is re-checked inside sendNewsletter on the server; the client cannot override it.
    const result = await sendNewsletter({ env, kind, dir, subject: meta.subject, html: await readText(dir, "newsletter.html"), text: await readText(dir, "newsletter.txt") });
    logFor(date)(`${kind} email: ${result.detail}`);
    res.json(result);
  });

  app.use("/api", api);

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const invalidDate = err instanceof Error && err.message.startsWith("Invalid date");
    const status = err instanceof SyntaxError || invalidDate ? 400 : 500;
    res.status(status).json({ error: err instanceof SyntaxError ? "Malformed request body" : errMsg(err) });
  });
  return app;
}
