"""ElevenLabs text-to-speech helper for the weekly podcast (CEO, 25 Dec).
Voice: Amit's instant clone. Settings agreed 25 Dec: Stability 0.50, Similarity 0.85.
Needs ELEVENLABS_API_KEY (GitHub secret). Voice ID is not secret, so it lives here."""
import json, os, urllib.request, urllib.error

VOICE_ID = os.environ.get("ELEVENLABS_VOICE_ID") or "blWAoXgfGBeGDdmYUWBD"
API = "https://api.elevenlabs.io/v1"
SETTINGS = {"stability": 0.50, "similarity_boost": 0.85}


def _req(path, data=None, accept="application/json"):
    key = os.environ["ELEVENLABS_API_KEY"].strip()
    req = urllib.request.Request(API + path, data=json.dumps(data).encode() if data is not None else None,
                                 headers={"xi-api-key": key, "content-type": "application/json", "accept": accept})
    with urllib.request.urlopen(req, timeout=300) as r:
        return r.read()


# The key is restricted to Text to Speech + Voices, so models are not listed: try newest first.
MODEL_ORDER = ("eleven_v4", "eleven_v3", "eleven_multilingual_v2")


def speak_any(text):
    """Speak with the newest model that accepts the request; returns (mp3_bytes, model_id)."""
    last = None
    for m in MODEL_ORDER:
        try:
            return speak(text, m), m
        except urllib.error.HTTPError as e:
            last = f"{m}: HTTP {e.code} {e.read()[:300]!r}"
            if e.code in (401, 403) and b"model" not in (last.encode()):
                raise RuntimeError(last)
            print("model not used ->", last)
    raise RuntimeError(last)


def speak(text, model_id):
    """Returns MP3 bytes (44.1 kHz, 128 kbps) for one chunk of text."""
    body = {"text": text, "model_id": model_id, "voice_settings": SETTINGS}
    return _req(f"/text-to-speech/{VOICE_ID}?output_format=mp3_44100_128", body, accept="audio/mpeg")

