"""ElevenLabs text-to-speech helper for the weekly podcast (CEO, 25 Dec).
Voice: Amit's instant clone. Settings agreed 25 Dec: Stability 0.50, Similarity 0.85.
Needs ELEVENLABS_API_KEY (GitHub secret). Voice ID is not secret, so it lives here."""
import json, os, urllib.request

VOICE_ID = os.environ.get("ELEVENLABS_VOICE_ID") or "blWAoXgfGBeGDdmYUWBD"
API = "https://api.elevenlabs.io/v1"
SETTINGS = {"stability": 0.50, "similarity_boost": 0.85}


def _req(path, data=None, accept="application/json"):
    key = os.environ["ELEVENLABS_API_KEY"]
    req = urllib.request.Request(API + path, data=json.dumps(data).encode() if data is not None else None,
                                 headers={"xi-api-key": key, "content-type": "application/json", "accept": accept})
    with urllib.request.urlopen(req, timeout=300) as r:
        return r.read()


def pick_model():
    """Newest model that supports TTS: prefer v4, then v3, then multilingual v2."""
    models = json.loads(_req("/models"))
    ids = [m["model_id"] for m in models if m.get("can_do_text_to_speech")]
    for want in ("eleven_v4", "v4", "eleven_v3", "eleven_multilingual_v2"):
        for i in ids:
            if want in i:
                return i, ids
    return ids[0], ids


def speak(text, model_id):
    """Returns MP3 bytes (44.1 kHz, 128 kbps) for one chunk of text."""
    body = {"text": text, "model_id": model_id, "voice_settings": SETTINGS}
    return _req(f"/text-to-speech/{VOICE_ID}?output_format=mp3_44100_128", body, accept="audio/mpeg")


def credits_left():
    s = json.loads(_req("/user/subscription"))
    return s.get("character_limit", 0) - s.get("character_count", 0)
