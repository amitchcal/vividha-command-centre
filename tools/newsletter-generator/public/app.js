const $ = (s) => document.querySelector(s);
const STAGES = [
  { id: 1, name: "Research", detail: "Focus themes and five source files" },
  { id: 2, name: "Editorial assembly", detail: "Nine-section draft and link check" },
  { id: 3, name: "Email design", detail: "HTML and plain-text email" },
];
let token = sessionStorage.getItem("adminToken") || "";
let state = null;
let dirty = false;
let timer = null;

$("#date").value = new Date().toLocaleDateString("en-CA");
$("#token").value = token;

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: { "content-type": "application/json", "x-admin-token": token, ...(opts.headers || {}) },
  });
  const isJson = (res.headers.get("content-type") || "").includes("json");
  const body = isJson ? await res.json() : await res.text();
  if (!res.ok) throw new Error((isJson && body.error) || res.statusText);
  return body;
}

const q = () => `date=${encodeURIComponent($("#date").value)}`;

function banner(message, kind = "error") {
  const box = $("#banner");
  box.classList.toggle("hidden", !message);
  const inner = box.firstElementChild;
  inner.textContent = message || "";
  inner.style.borderColor = kind === "error" ? "var(--bad)" : "var(--ok)";
}

async function refresh() {
  try {
    state = await api(`/api/state?${q()}`);
  } catch (e) {
    banner(token ? e.message : "Enter your admin token and press Connect.");
    return;
  }
  banner("");
  renderState();
  if (state.busy) schedulePoll(); else clearTimeout(timer);
}

function schedulePoll() {
  clearTimeout(timer);
  timer = setTimeout(refresh, 1500);
}

function renderState() {
  const mode = $("#mode");
  mode.textContent = state.sendMode === "live" ? "LIVE SENDING" : "DRY-RUN";
  mode.style.color = state.sendMode === "live" ? "var(--bad)" : "var(--ok)";
  mode.style.borderColor = mode.style.color;

  const list = $("#stages");
  list.replaceChildren();
  for (const s of STAGES) {
    const info = state.stages[s.id];
    const li = el("li", "flex gap-3 items-start");
    const node = el("span", "node", String(s.id));
    node.dataset.s = info.status;
    if (info.status === "done") node.textContent = "✓";
    const body = el("div", "min-w-0 flex-1");
    const head = el("div", "flex items-center gap-2");
    head.append(el("span", "font-semibold", s.name), el("span", "text-xs mono", info.status));
    body.append(head, el("p", "text-xs", s.detail));
    body.lastChild.style.color = "var(--muted)";
    if (info.error) {
      const err = el("p", "text-xs mt-1", info.error);
      err.style.color = "var(--bad)";
      body.append(err);
    }
    if (s.id === 1) {
      for (const [file, reason] of Object.entries(state.unavailable)) {
        const p = el("p", "text-xs mt-1", `${file}: unavailable (${reason})`);
        p.style.color = "var(--warn)";
        body.append(p);
      }
    }
    const run = el("button", "btn mt-2", `Run stage ${s.id}`);
    run.disabled = !!state.busy;
    run.addEventListener("click", () => runStage(s.id));
    body.append(run);
    li.append(node, body);
    list.append(li);
  }
  $("#run-all").disabled = !!state.busy;
  $("#log").textContent = state.logs.join("\n");
  $("#log").scrollTop = $("#log").scrollHeight;

  const ls = state.linkSummary;
  const box = $("#links");
  box.classList.toggle("hidden", !ls);
  if (ls) {
    const bad = ls.failures + ls.ungrounded;
    box.textContent = `${ls.checked} links checked: ${ls.failures} failed, ${ls.warnings} blocked or unverifiable, ${ls.ungrounded} not found in the research files.`;
    const colour = bad ? "var(--bad)" : ls.warnings ? "var(--warn)" : "var(--ok)";
    box.style.borderColor = colour;
    box.style.color = colour;
  }

  const live = state.sendMode === "live";
  $("#send-note").textContent = live
    ? `Live mode. Test goes to ${state.recipients.test} address(es); the final send goes to ${state.recipients.final}.`
    : "Dry-run mode: sending writes an .eml preview to the issue folder and sends nothing. Set SEND_MODE=live in .env to send for real.";
  $("#send-test").disabled = !state.stages[3].files["newsletter.html"];
  $("#send-final").disabled = !state.stages[3].files["newsletter.html"];
  loadPanes();
}

let panesKey = "";
async function loadPanes(force = false) {
  const key = `${state.date}|${JSON.stringify(state.stages[2].files)}|${JSON.stringify(state.stages[3].files)}|${state.stages[2].status}|${state.stages[3].status}`;
  if (!force && key === panesKey) return;
  panesKey = key;
  const get = (name) => api(`/api/file?${q()}&name=${name}`).catch(() => null);
  const [draft, html, txt, report, meta] = await Promise.all([
    get("final_draft.md"), get("newsletter.html"), get("newsletter.txt"), get("link_report.md"), get("newsletter_meta.json"),
  ]);
  if (!dirty) { $("#draft").value = draft || ""; }
  $("#linkreport").textContent = report || "No link report yet.";
  $("#html-frame").srcdoc = html || "<p style='font-family:sans-serif;padding:1rem;color:#555'>No HTML yet. Run Stage 3.</p>";
  $("#text-pane").textContent = txt || "No plain text yet. Run Stage 3.";
  const subj = $("#subject");
  subj.classList.toggle("hidden", !meta);
  if (meta) { const m = JSON.parse(meta); subj.textContent = `Subject: ${m.subject}  |  Preheader: ${m.preheader}`; }
}

async function runStage(stage) {
  if ((stage === 2 || stage === "all") && dirty && !confirm("You have unsaved edits. Running Stage 2 replaces the draft. Continue?")) return;
  if ((stage === 2 || stage === "all") && state.stages[2].files["final_draft.md"] && !confirm("This replaces final_draft.md (the previous one is kept as final_draft.prev.md). Continue?")) return;
  try {
    await api("/api/run", { method: "POST", body: JSON.stringify({ stage, date: $("#date").value }) });
    dirty = false;
    $("#dirty").classList.add("hidden");
    await refresh();
  } catch (e) { banner(e.message); }
}

$("#draft").addEventListener("input", () => {
  dirty = true;
  $("#save").disabled = false;
  $("#dirty").classList.remove("hidden");
});

$("#save").addEventListener("click", async () => {
  try {
    const r = await api("/api/draft", { method: "PUT", body: JSON.stringify({ date: $("#date").value, content: $("#draft").value }) });
    dirty = false;
    $("#save").disabled = true;
    $("#dirty").classList.add("hidden");
    banner(r.warnings.length ? `Saved. Structure warning: ${r.warnings.join(" ")}` : "Saved. Run Stage 3 to refresh the email.", r.warnings.length ? "error" : "ok");
  } catch (e) { banner(e.message); }
});

async function download(name, type) {
  try {
    const text = await api(`/api/file?${q()}&name=${name}`);
    const a = el("a");
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = `${$("#date").value}-${name}`;
    a.click();
    URL.revokeObjectURL(a.href);
  } catch (e) { banner(e.message); }
}
$("#dl-html").addEventListener("click", () => download("newsletter.html", "text/html"));
$("#dl-txt").addEventListener("click", () => download("newsletter.txt", "text/plain"));

async function send(kind) {
  try {
    const r = await api("/api/send", { method: "POST", body: JSON.stringify({ date: $("#date").value, kind, confirm: kind === "final" }) });
    banner(r.detail, "ok");
    refresh();
  } catch (e) { banner(e.message); }
}
$("#send-test").addEventListener("click", () => send("test"));
$("#send-final").addEventListener("click", () => {
  const live = state.sendMode === "live";
  const msg = live
    ? `Send the final newsletter to ${state.recipients.final} recipient(s) now? This cannot be undone.`
    : "Dry-run mode: this writes an .eml preview and sends nothing. Continue?";
  if (confirm(msg)) send("final");
});

$("#run-all").addEventListener("click", () => runStage("all"));
$("#refresh").addEventListener("click", () => loadPanes(true));
$("#connect").addEventListener("click", () => {
  token = $("#token").value.trim();
  sessionStorage.setItem("adminToken", token);
  panesKey = "";
  refresh();
});
$("#date").addEventListener("change", () => { dirty = false; panesKey = ""; refresh(); });

if (token) refresh(); else banner("Enter your admin token and press Connect.");
