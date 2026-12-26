"""Faceless teaser videos (CEO, 26 Dec): kinetic text and simple motion on brand colours, Amit's cloned voice, AI-voice label.
9:16, 30 fps. Usage: python3 make.py <key> [--silent]  (--silent = fixed timings, no voice; for layout checks)."""
import json, math, os, subprocess, sys, tempfile
from PIL import Image, ImageDraw, ImageFont

W, H, FPS = 1080, 1920, 30
HERE = os.path.dirname(os.path.abspath(__file__))
BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
REG = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
GOLD, BLACK, CREAM, GREY = (244, 211, 127), (14, 14, 14), (240, 234, 216), (170, 164, 150)


def font(path, size): return ImageFont.truetype(path, size)


def wrap(draw, text, f, width):
    words, lines, cur = text.split(), [], ""
    for w in words:
        t = (cur + " " + w).strip()
        if draw.textlength(t, font=f) <= width: cur = t
        else: lines.append(cur); cur = w
    if cur: lines.append(cur)
    return lines


def ease(x): x = max(0.0, min(1.0, x)); return 1 - (1 - x) ** 3


_GLOW = None


def glow():
    """Soft warm glow, drawn once and blurred so it has no visible rings."""
    global _GLOW
    if _GLOW is None:
        from PIL import ImageFilter
        g = Image.new("RGB", (1400, 1400), BLACK)
        gd = ImageDraw.Draw(g)
        for r in range(650, 0, -10):
            a = int(34 * (1 - r / 650))
            gd.ellipse((700 - r, 700 - r, 700 + r, 700 + r), fill=(14 + a, 14 + int(a * 0.8), 14 + int(a * 0.3)))
        _GLOW = g.filter(ImageFilter.GaussianBlur(40))
    return _GLOW


def background(t):
    """Near-black with a slow-moving warm glow and drifting gold particles."""
    img = Image.new("RGB", (W, H), BLACK)
    cx, cy = W * (0.5 + 0.2 * math.sin(t * 0.25)), H * (0.5 + 0.06 * math.cos(t * 0.2))
    img.paste(glow(), (int(cx - 700), int(cy - 700)))
    d = ImageDraw.Draw(img)
    for i in range(28):
        x = (i * 397 + t * (18 + i % 5 * 6)) % W
        y = (i * 683 - t * (30 + i % 7 * 9)) % H
        s = 2 + i % 3
        d.ellipse((x, y, x + s, y + s), fill=(120, 100, 50))
    return img


def frame(scene, logo, t, dur, brand):
    img = background(t + scene.get("_t0", 0))
    d = ImageDraw.Draw(img)
    img.paste(logo, (W - logo.width - 70, 90), logo)
    p_in, p_out = ease(t / 0.6), ease((dur - t) / 0.35)
    vis = min(p_in, p_out)
    y = 880
    if scene.get("num"):                       # number badge pops in
        r = int(80 * ease(t / 0.45))
        if r > 2:
            d.ellipse((540 - r, 690 - r, 540 + r, 690 + r), fill=GOLD)
            f = font(BOLD, max(10, int(r * 1.1)))
            d.text((540, 690), scene["num"], font=f, fill=BLACK, anchor="mm")
        y = 880
    if scene.get("kicker"):
        f = font(BOLD, 40)
        d.text((W // 2, y - 90 + int(30 * (1 - p_in))), scene["kicker"].upper(), font=f, fill=tuple(int(c * vis) for c in GOLD), anchor="mm")
    ft = font(BOLD, 84 if len(scene["title"]) < 34 else 72)
    for i, line in enumerate(wrap(d, scene["title"], ft, W - 160)):   # title lines slide up one after another
        li = ease((t - 0.15 - i * 0.18) / 0.5) * p_out
        col = tuple(int(BLACK[k] + (CREAM[k] - BLACK[k]) * li) for k in range(3))
        d.text((W // 2, y + i * 104 + int(50 * (1 - li))), line, font=ft, fill=col, anchor="mm")
        last = y + i * 104
    lw = int((W - 360) * ease((t - 0.5) / 0.6) * p_out)               # gold rule draws across
    d.rectangle((W // 2 - lw // 2, last + 90, W // 2 + lw // 2, last + 96), fill=GOLD)
    fb = font(REG, 50)
    words = scene["body"].split()
    shown = int(len(words) * ease((t - 0.8) / max(0.8, dur * 0.45)))   # body appears word by word with the voice
    lines = wrap(d, " ".join(words), fb, W - 200)
    count = 0
    for i, line in enumerate(lines):
        ws = line.split()
        part = " ".join(ws[:max(0, shown - count)])
        count += len(ws)
        col = tuple(int(c * p_out) for c in (CREAM if scene.get("cta") else GREY))
        d.text((W // 2, last + 190 + i * 72), part, font=fb, fill=col, anchor="mm")
    f = font(REG, 30)
    d.text((W // 2, H - 110), "AI voice of Amit  ·  " + brand, font=f, fill=(130, 124, 110), anchor="mm")
    return img


def main():
    key, silent = sys.argv[1], "--silent" in sys.argv
    spec = json.load(open(os.path.join(HERE, "scripts.json")))[key]
    logo = Image.open(os.path.join(HERE, spec["logo"])).convert("RGBA")
    logo = logo.resize((150, 150)) if logo.width < 150 else logo
    logo.thumbnail((320, 160))
    tmp = tempfile.mkdtemp()
    durs, wavs = [], []
    for i, sc in enumerate(spec["scenes"]):
        if silent:
            durs.append(4.0); continue
        sys.path.insert(0, os.path.join(HERE, "..", "podcast"))
        from tts import speak_any
        mp3, _ = speak_any(sc["say"])
        p = os.path.join(tmp, f"s{i}.mp3"); open(p, "wb").write(mp3)
        dur = float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", p]))
        durs.append(dur + 0.6); wavs.append(p)
    out = os.path.join(tmp, "video.mp4")
    ff = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS),
                           "-i", "-", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", out], stdin=subprocess.PIPE)
    t0 = 0.0
    for sc, dur in zip(spec["scenes"], durs):
        sc["_t0"] = t0
        for n in range(int(dur * FPS)):
            ff.stdin.write(frame(sc, logo, n / FPS, dur, spec["brand"]).tobytes())
        t0 += dur
    ff.stdin.close(); ff.wait()
    final = os.path.join(HERE, f"{key}.mp4")
    if silent:
        os.replace(out, final)
    else:
        # each scene's voice starts 0.3 s into its scene; concat with padding, then normalise loudness
        parts = []
        for p, dur in zip(wavs, durs):
            q = p + ".wav"
            subprocess.check_call(["ffmpeg", "-y", "-loglevel", "error", "-i", p, "-af", f"adelay=300|300,apad,atrim=0:{dur}", "-ar", "44100", "-ac", "2", q])
            parts.append(q)
        lst = os.path.join(tmp, "a.txt"); open(lst, "w").write("".join(f"file '{q}'\n" for q in parts))
        subprocess.check_call(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", lst, "-i", out, "-map", "1:v", "-map", "0:a",
                               "-c:v", "copy", "-af", "loudnorm=I=-14:TP=-1.5", "-c:a", "aac", "-b:a", "160k", "-shortest", final])
    print("MADE", final, round(sum(durs), 1), "s")


if __name__ == "__main__":
    main()
