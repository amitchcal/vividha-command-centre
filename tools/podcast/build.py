"""Weekly podcast build (CEO, 25-26 Dec): this week's newsletter -> ~9-minute script -> Amit's cloned voice -> MP3 in storage.
One episode, labelled as AI voice. Never publishes anywhere: the CEO reviews it before the issue goes out."""
import json, os, re, urllib.request
from tts import speak_any

SB, KEY = os.environ["SUPABASE_URL"].strip(), os.environ["SUPABASE_SERVICE_ROLE_KEY"].strip()  # secrets may end in a newline
MODEL = os.environ.get("ANTHROPIC_MODEL", "claude-sonnet-5-5")


def sb_get(path):
    req = urllib.request.Request(f"{SB}/rest/v1/{path}", headers={"apikey": KEY, "authorization": "Bearer " + KEY})
    return json.load(urllib.request.urlopen(req, timeout=60))


def upload(path, data, ctype):
    req = urllib.request.Request(f"{SB}/storage/v1/object/media/{path}", data=data, method="POST",
                                 headers={"authorization": "Bearer " + KEY, "content-type": ctype, "x-upsert": "true"})
    urllib.request.urlopen(req, timeout=300).read()
    return f"{SB}/storage/v1/object/public/media/{path}"


PROMPT = """Write the spoken script for this week's episode of the "AI brief this week" podcast, from the newsletter below.

Voice: Amit Chakraborty, Kolkata, 25 years in IT, banking and payments. Calm, warm, practical, Indian English. He speaks to
senior professionals and business owners, many of whom are not technical. Serious, never hype.

Structure, about 1,250 to 1,350 words in total (about 9 minutes):
1. Opening (about 60 words): greet listeners, say plainly that this is Amit's AI-generated voice reading a script he approved, and what is coming.
2. The five most useful stories from the newsletter, about 200 words each. For each: what happened, why it matters to the
   listener's work or business, and one thing they can do this week. Before each story, a one-line question the listener might
   ask, written on its own line starting with "Q:" (it will be shown on screen; it is also read aloud).
3. From our workshop (about 80 words): AccelSmith, "we automate the work that slows your team down", with a free AI audit at
   accelsmith.com; and AccelPro Academy, "AI for executives and managers: automate your everyday work", at accelpro.academy.
4. Close (about 40 words): the full issue is in your inbox; reply with a question for next week.

Rules: plain spoken text only, no markdown, headings, bullets, emojis or URLs other than accelsmith.com and accelpro.academy.
Use only facts in the newsletter; do not add numbers or claims it does not contain. Write numbers as they should be spoken.

NEWSLETTER:
"""


def write_script(body):
    req = urllib.request.Request("https://api.anthropic.com/v1/messages", method="POST", data=json.dumps({
        "model": MODEL, "max_tokens": 16000, "messages": [{"role": "user", "content": PROMPT + body}]}).encode(),
        headers={"x-api-key": os.environ["ANTHROPIC_API_KEY"].strip(), "anthropic-version": "2023-06-01", "content-type": "application/json"})
    res = json.load(urllib.request.urlopen(req, timeout=600))
    if res.get("stop_reason") != "end_turn":   # 26 Dec: a cut-off script was recorded; never voice a partial script
        raise RuntimeError(f"Script incomplete (stop_reason {res.get('stop_reason')})")
    return "".join(b.get("text", "") for b in res["content"]).strip()


def chunks(text, limit=2400):
    """Split on paragraph boundaries so each TTS call stays well under the per-request limit."""
    out, cur = [], ""
    for para in [p.strip() for p in text.split("\n") if p.strip()]:
        if cur and len(cur) + len(para) + 2 > limit:
            out.append(cur); cur = ""
        cur = (cur + "\n\n" + para).strip()
    if cur: out.append(cur)
    return out


item = sb_get("content_items?brand_id=eq.vividha&type=eq.newsletter&order=created_at.desc&limit=1&select=id,body,meta")[0]
issue = (item.get("meta") or {}).get("issue_date") or "latest"
script = write_script(item["body"])
words = len(re.findall(r"\w+", script))
print(f"Script: {words} words (~{words/150:.1f} min)")
spoken = re.sub(r"^Q:\s*", "", script, flags=re.M)          # questions are read aloud as normal sentences
audio = b""
for i, part in enumerate(chunks(spoken), 1):
    mp3, model = speak_any(part)
    print(f"chunk {i}: {len(part)} chars, model {model}")
    audio += mp3                                              # same format (44.1 kHz/128 kbps) MP3 chunks join cleanly
print("EPISODE_URL", upload(f"vividha/podcast/{issue}.mp3", audio, "audio/mpeg"))
# The media bucket accepts images, video and audio only, so the script goes to the run log for review.
print("----- SCRIPT -----\n" + script + "\n----- END SCRIPT -----")
