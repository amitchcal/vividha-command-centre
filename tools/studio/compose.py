# Build an EduGem Short: scenes/Flow clips full frame (depth parallax on stills), logo top-right, presenter circle
# bottom-left, key phrases in the empty top area (or word-timed captions), cleaned voice-over.
# v3 (21 Dec): optional "beats" in the config: [{at: script word, visual: png|mp4, depth: png, phrase: text}]. Usage: python3 compose.py <config.json>
import json, re, sys, subprocess, difflib, cv2, numpy as np, cairocffi as cairo
sys.path.insert(0, '.'); from glare import deglare
from parallax import prep as px_prep, frame as px_frame

C = json.load(open(sys.argv[1]))
W, H, FPS = 1080, 1920, 30
FILLERS = {"um", "umm", "uh", "uhh", "ah", "aah", "er", "erm", "hmm", "mm"}
norm = lambda s: re.sub(r"[^a-z0-9]", "", s.lower().replace("%", "pct"))

# ---------- 1. Align script words to recognised words (later takes preferred) ----------
asr = [w for w in json.load(open(C["words"])) if norm(w["w"])]
lines = C["lines"]
script = [(li, w) for li, l in enumerate(lines) for w in l.split()]
a_tok = [norm(w["w"]) for w in asr][::-1]
s_tok = [norm(w) for _, w in script][::-1]
match = {}
for blk in difflib.SequenceMatcher(None, s_tok, a_tok, autojunk=False).get_matching_blocks():
    for k in range(blk.size):
        si = len(s_tok) - 1 - (blk.a + k); ai = len(a_tok) - 1 - (blk.b + k)
        match[si] = ai

# ---------- 2. Keep list: cut only inside real pauses (audio energy), never inside words ----------
import wave
wv = wave.open(C["voice_wav"]); sig = np.frombuffer(wv.readframes(wv.getnframes()), np.int16).astype(np.float32) / 32768
hop = wv.getframerate() // 100
env = np.array([np.sqrt(np.mean(sig[i*hop:(i+1)*hop] ** 2) + 1e-12) for i in range(len(sig) // hop)])
db = 20 * np.log10(env); thr = np.percentile(db, 10) + 8; loud = db > thr
segs, i, n_ = [], 0, len(loud)
while i < n_:                                   # speech segments separated by >= 0.30 s of quiet
    if loud[i]:
        j = i; q = 0
        while j < n_ and q < 30:
            q = q + 1 if not loud[j] else 0; j += 1
        segs.append([i / 100, (j - q) / 100]); i = j
    else: i += 1
word_line = {}
for si_, ai_ in match.items(): word_line[ai_] = script[si_][0]
keep = []
for s0, s1 in segs:
    ws = [k for k, w in enumerate(asr) if s0 - 0.15 <= w["s"] <= s1 + 0.05]
    if not ws or all(norm(asr[k]["w"]) in FILLERS for k in ws): continue      # noise or a lone "umm"
    li = next((word_line[k] for k in ws if k in word_line), keep[-1][2] if keep else 0)
    keep.append([max(0, s0 - 0.12), s1 + 0.16, li])
# merge overlapping pads
merged = []
for k in keep:
    if merged and k[0] <= merged[-1][1]: merged[-1][1] = k[1]
    else: merged.append(k)
keep = merged
out_t, src_map, line_start = 0.0, [], {}
for i, (s, e, li) in enumerate(keep):
    if i and keep[i - 1][2] != li: out_t += 0.25          # a little extra room between lines
    line_start.setdefault(li, out_t)
    src_map.append((out_t, s, e)); out_t += e - s
speech_end = out_t
END = C.get("end_card_s", 2.0)
TOTAL = speech_end + 0.4 + END

def src_time(t):  # output time -> source time in the selfie (None during gaps)
    for o, s, e in src_map:
        if o <= t < o + (e - s): return s + (t - o)
    return None

# ---------- 3. Caption chunks from script words with recognised timings ----------
def out_of_src(ts):
    for o, s, e in src_map:
        if s <= ts <= e: return o + (ts - s)
    return None
timed = []
for w in asr:
    if norm(w["w"]) in FILLERS: continue
    t = out_of_src(w["s"] + 0.01)
    if t is None: continue
    li = next(k[2] for k in keep if k[0] <= w["s"] + 0.01 <= k[1])
    tok = w["w"].strip()
    if timed and (tok.startswith("-") or tok in {"%", "'s"}):
        timed[-1][1] += tok; continue
    timed.append([li, tok, t])
chunks, cur = [], []
for li, w, t in timed:
    if cur and (len(" ".join(x[1] for x in cur + [[0, w]])) > 24 or cur[0][0] != li or len(cur) >= 4):
        chunks.append(cur); cur = []
    cur.append([li, w, t])
chunks.append(cur)
caps = []
for k, ch in enumerate(chunks):
    st = ch[0][2]; en = chunks[k + 1][0][2] if k + 1 < len(chunks) else speech_end
    caps.append((st, min(en, st + 2.5), " ".join(x[1] for x in ch)))

def text_img(txt, size=62):
    surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, W, 160); cx = cairo.Context(surf)
    cx.select_font_face("DejaVu Sans", cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD); cx.set_font_size(size)
    xb, yb, tw, th, xa, ya = cx.text_extents(txt); x = (W - tw) / 2 - xb; y = 100
    cx.move_to(x, y); cx.text_path(txt); cx.set_source_rgba(0.04, 0.09, 0.17, 0.95)
    cx.set_line_width(12); cx.set_line_join(cairo.LINE_JOIN_ROUND); cx.stroke_preserve()
    cx.set_source_rgb(1, 1, 1); cx.fill(); surf.flush()
    return np.frombuffer(surf.get_data(), np.uint8).reshape(160, W, 4).copy()
cap_imgs = [text_img(c[2]) for c in caps]

def blend(dst, rgba, x, y):
    h, w = rgba.shape[:2]; a = rgba[..., 3:4].astype(np.float32) / 255
    roi = dst[y:y + h, x:x + w]
    roi[:] = (rgba[..., :3] * a + roi * (1 - a)).astype(np.uint8)

# ---------- 4. Static layers ----------
logo = cv2.imread(C["logo"], cv2.IMREAD_UNCHANGED)
lw = 340; logo = cv2.resize(logo, (lw, int(logo.shape[0] * lw / logo.shape[1])), interpolation=cv2.INTER_AREA)
sh = np.zeros((logo.shape[0] + 24, lw + 24, 4), np.uint8); sh[12:-12, 12:-12, 3] = (logo[..., 3] * 0.55).astype(np.uint8)
sh[..., 3] = cv2.GaussianBlur(sh[..., 3], (0, 0), 6)            # soft drop shadow, no box
blend_logo = sh.copy(); blend(blend_logo[..., :3], logo, 9, 9)
blend_logo[..., 3] = np.maximum(sh[..., 3], np.pad(logo[..., 3], ((9, 15), (9, 15))))
LOGO_XY = (W - blend_logo.shape[1] - 24, 64)
D = 340; CX, CY = 40, 1270                       # presenter circle: diameter, top-left
bg = cv2.imread(C["bg"]); bh, bw = bg.shape[:2]
side = int(min(bw, bh) * 0.62); y0 = int(bh * 0.30); x0 = (bw - side) // 2
bg_crop = cv2.GaussianBlur(cv2.resize(bg[y0:y0 + side, x0:x0 + side], (600, 600)), (0, 0), 3)
circle = np.zeros((D, D), np.float32); cv2.circle(circle, (D // 2, D // 2), D // 2 - 3, 1.0, -1, cv2.LINE_AA)
ring = np.zeros((D + 12, D + 12, 4), np.uint8); cv2.circle(ring, ((D + 12) // 2,) * 2, D // 2 + 3, (255, 255, 255, 255), 6, cv2.LINE_AA)
lut = np.clip(((np.arange(256) / 255) ** 0.92) * 255 * 1.03, 0, 255).astype(np.uint8)   # slight lift
hi = np.where(np.arange(256) > 200, 200 + (np.arange(256) - 200) * 0.55, np.arange(256)).astype(np.uint8)  # soften highlights / glare

scenes = [cv2.resize(cv2.imread(p), (W, H), interpolation=cv2.INTER_AREA) for p in C.get("scenes", [])]
hook = cv2.VideoCapture(C["hook"]) if C.get("hook") else None
hook_fps = hook.get(5) if hook else 24
hook_frames = []
if hook:
    while True:
        ok, f = hook.read()
        if not ok: break
        hook_frames.append(cv2.resize(f, (W, H), interpolation=cv2.INTER_LINEAR))

EYES = json.load(open(C["eyes"])) if C.get("eyes") else []
face = cv2.VideoCapture(C["face"]); mask = cv2.VideoCapture(C["mask"])
f_idx, last_face, last_mask = -1, None, None
def face_at(ts):
    global f_idx, last_face, last_mask
    want = int(round(ts * FPS))
    while f_idx < want:
        ok1, fr = face.read(); ok2, mk = mask.read()
        if not ok1: break
        last_face, last_mask = fr, (mk[..., 0] if mk is not None and mk.ndim == 3 else mk); f_idx += 1
    return last_face, last_mask

end_card = np.full((H, W, 3), (58, 35, 22), np.uint8)
big = cv2.resize(logo, (640, int(logo.shape[0] * 640 / logo.shape[1])), interpolation=cv2.INTER_CUBIC)
blend(end_card, big, (W - 640) // 2, 760)
blend(end_card, text_img("Free weekly AI brief: link in profile", 46), 0, 760 + big.shape[0] + 40)

bounds = [line_start.get(i, 0) for i in range(len(lines))] + [speech_end + 0.4]


# ---------- 4b. Beats: visual + key phrase switch on a spoken trigger word (v3) ----------
def phrase_img(txt, size=80, maxw=940):
    """Key phrase, wrapped, white with soft shadow; numbers in amber. Returns RGBA of fixed height."""
    hh = 520; surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, W, hh); cx = cairo.Context(surf)
    cx.select_font_face("Inter", cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD); cx.set_font_size(size)
    words, rows, cur = txt.split(), [], []
    for w in words:
        if cur and cx.text_extents(" ".join(cur + [w]))[4] > maxw: rows.append(cur); cur = []
        cur.append(w)
    rows.append(cur); lh = size * 1.18; y = (hh - lh * len(rows)) / 2 + size
    for r in rows:
        tw = cx.text_extents(" ".join(r))[4]; x = (W - tw) / 2
        for w in r:
            cx.move_to(x, y); cx.text_path(w + " ")
            amber = any(ch.isdigit() for ch in w) or "%" in w or "$" in w
            cx.set_source_rgb(*((0.98, 0.72, 0.25) if amber else (1, 1, 1))); cx.fill()
            x += cx.text_extents(w + " ")[4]
        y += lh
    surf.flush(); a = np.frombuffer(surf.get_data(), np.uint8).reshape(hh, W, 4).copy()
    sh = np.zeros_like(a); sh[..., 3] = cv2.GaussianBlur(a[..., 3], (0, 0), 10)
    sh[..., 3] = np.clip(sh[..., 3].astype(np.int32) * 0.85, 0, 255).astype(np.uint8)
    sh[..., :3] = (25, 18, 10)                                  # dark shadow behind text for any background
    out = sh.copy(); blend(out[..., :3], a, 0, 0); out[..., 3] = np.maximum(sh[..., 3], a[..., 3]); return out
BEATS = []
if C.get("beats"):
    s_norm = [norm(w) for _, w in script]; pos = 0
    def word_time(si_):
        ai_ = match.get(si_)
        return out_of_src(asr[ai_]["s"] + 0.01) if ai_ is not None else None
    for b in C["beats"]:
        t0 = 0.0
        if b.get("at"):
            k = next((j for j in range(pos, len(s_norm)) if s_norm[j] == norm(b["at"])), None)
            if k is not None:
                pos = k + 1; t0 = word_time(k)
                if t0 is None: t0 = line_start.get(script[k][0], 0)
        vis = None
        if b.get("visual"):
            if b["visual"].lower().endswith(".mp4"):
                cap = cv2.VideoCapture(b["visual"]); fr = []
                while True:
                    ok, f = cap.read()
                    if not ok: break
                    fr.append(cv2.imencode(".jpg", cv2.resize(f, (W, H), interpolation=cv2.INTER_LINEAR), [cv2.IMWRITE_JPEG_QUALITY, 93])[1])  # JPEG in memory: many clips fit in RAM
                vis = ("clip", fr, cap.get(5) or 24)
            else:
                img = cv2.imread(b["visual"])
                if b.get("depth"):
                    vis = ("px", px_prep(img, cv2.imread(b["depth"], cv2.IMREAD_UNCHANGED), W, H))
                else:
                    vis = ("still", cv2.resize(img, (W, H), interpolation=cv2.INTER_AREA))
        BEATS.append({"t": max(0.0, t0 - 0.15), "vis": vis, "phrase": b.get("phrase"),
                      "pimg": phrase_img(b["phrase"]) if b.get("phrase") else None})
    BEATS.sort(key=lambda b: b["t"]); BEATS[0]["t"] = 0.0
    # carry forward: a beat with no visual keeps the previous visual (continuing its own clock)
    for k, b in enumerate(BEATS):
        b["vstart"] = b["t"]
        if b["vis"] is None and k: b["vis"] = BEATS[k - 1]["vis"]; b["vstart"] = BEATS[k - 1]["vstart"]
    for k, b in enumerate(BEATS):
        b["end"] = BEATS[k + 1]["t"] if k + 1 < len(BEATS) else speech_end + 0.4
        nxt = next((x for x in BEATS[k + 1:] if x["vis"] is not b["vis"]), None)
        b["vend"] = nxt["t"] if nxt else speech_end + 0.4
PHRASE_Y = C.get("phrase_y", 300)
def beat_frame(t):
    b = max((x for x in BEATS if x["t"] <= t), key=lambda x: x["t"])
    kind, *v = b["vis"]; p = (t - b["vstart"]) / max(b["vend"] - b["vstart"], 0.1)
    if kind == "clip":
        fr, fps = v; i = int((t - b["vstart"]) * fps)
        if i < len(fr): return cv2.imdecode(fr[i], cv2.IMREAD_COLOR), b
        z = 1.0 + 0.04 * min((i - len(fr)) / (fps * 4), 1)            # hold last frame with a slow push
        M = cv2.getRotationMatrix2D((W / 2, H * 0.55), 0, z)
        return cv2.warpAffine(cv2.imdecode(fr[-1], cv2.IMREAD_COLOR), M, (W, H), borderMode=cv2.BORDER_REFLECT), b
    if kind == "px":
        img, d, X, Y = v[0]; return px_frame(img, d, X, Y, min(p, 1.0), dirn=1 if BEATS.index(b) % 2 else -1), b
    M = cv2.getRotationMatrix2D((W / 2, H * 0.45), 0, 1.0 + 0.07 * p)
    return cv2.warpAffine(v[0], M, (W, H), borderMode=cv2.BORDER_REFLECT), b
def draw_phrase(frame, t):
    b = max((x for x in BEATS if x["t"] <= t and x["phrase"]), key=lambda x: x["t"], default=None)
    if b is None: return
    e = min((t - b["t"]) / 0.35, 1.0); e = 1 - (1 - e) ** 3           # ease-out entrance
    img = b["pimg"].copy(); img[..., 3] = (img[..., 3] * e).astype(np.uint8)
    blend(frame, img, 0, int(PHRASE_Y + 28 * (1 - e)))

# ---------- 5. Render ----------
enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}", "-r", str(FPS),
                        "-i", "-", "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", "-pix_fmt", "yuv420p", C["out_video"]],
                       stdin=subprocess.PIPE)
n = int(TOTAL * FPS); face_comp = None
for fi in range(n):
    t = fi / FPS
    if t >= speech_end + 0.4:
        enc.stdin.write(end_card.tobytes()); continue
    si = max(i for i in range(len(lines)) if bounds[i] <= t or i == 0)
    st, en = bounds[si], bounds[si + 1]; p = (t - st) / max(en - st, 0.1)
    if BEATS:
        frame, _ = beat_frame(t)
    elif si == 0 and hook_frames:
        frame = hook_frames[min(int((t - st) * hook_fps), len(hook_frames) - 1)].copy()
    else:
        z = 1.0 + 0.07 * p                         # slow push-in
        M = cv2.getRotationMatrix2D((W / 2, H * 0.45), 0, z)
        frame = cv2.warpAffine(scenes[si], M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
    blend(frame, blend_logo, *LOGO_XY)
    ts = src_time(t)
    if ts is not None:
        fr, mk = face_at(ts)
        if fr is not None and mk is not None:
            a = cv2.GaussianBlur(mk.astype(np.float32) / 255, (0, 0), 1.5)[..., None]
            person = cv2.LUT(deglare(fr, EYES[min(f_idx, len(EYES) - 1)] if EYES else None), lut)
            comp = (person * a + bg_crop * (1 - a)).astype(np.uint8)
            face_comp = cv2.resize(comp, (D, D), interpolation=cv2.INTER_AREA)
    if face_comp is not None:
        roi = frame[CY:CY + D, CX:CX + D]; c = circle[..., None]
        roi[:] = (face_comp * c + roi * (1 - c)).astype(np.uint8)
        blend(frame, ring, CX - 6, CY - 6)
    if BEATS: draw_phrase(frame, t)
    if C.get("captions", not BEATS):
        for (cs, ce, _), img in zip(caps, cap_imgs):
            if cs <= t < ce: blend(frame, img, 0, 1080); break
    enc.stdin.write(frame.tobytes())
enc.stdin.close(); enc.wait()

# ---------- 6. Audio: same cuts, cleaned, loudness -14 LUFS ----------
parts, labels = [], []
for i, (o, s, e) in enumerate(src_map):
    parts.append(f"[0:a]atrim={s:.3f}:{e:.3f},asetpts=PTS-STARTPTS,afade=t=in:d=0.01,afade=t=out:st={max(e-s-0.012,0):.3f}:d=0.012,adelay={int(o*1000)}|{int(o*1000)}[a{i}]")
    labels.append(f"[a{i}]")
flt = ";".join(parts) + f";{''.join(labels)}amix=inputs={len(labels)}:normalize=0,highpass=f=80,afftdn=nf=-28,acompressor=threshold=-18dB:ratio=2.5:attack=5:release=120,loudnorm=I=-14:TP=-1.5:LRA=9,apad,atrim=0:{TOTAL:.3f}[aout]"
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", C["voice_src"], "-filter_complex", flt, "-map", "[aout]", "-ar", "48000", "-ac", "2", "-c:a", "aac", "-b:a", "192k", C["out_audio"]], check=True)
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", C["out_video"], "-i", C["out_audio"], "-c:v", "copy", "-c:a", "copy", "-shortest", "-movflags", "+faststart", C["out"]], check=True)
json.dump({"beats": [{"t": b["t"], "phrase": b["phrase"]} for b in BEATS], "total": TOTAL, "speech_end": speech_end, "bounds": bounds, "keep": keep, "captions": caps}, open(C["out"] + ".json", "w"), indent=1)
print("done", round(TOTAL, 1), "s")
