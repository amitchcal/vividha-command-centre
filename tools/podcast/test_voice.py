"""One short test generation: checks key, voice and model, uploads the MP3 to Supabase storage."""
import os, time, urllib.request
from tts import speak_any

TEXT = ("Hello, this is a quick test of the AI brief this week podcast pipeline. "
        "If you can hear this in Amit's voice, from Kolkata, the set-up is working.")
audio, model = speak_any(TEXT)
print("Using model:", model)
path = f"vividha/podcast/test-{int(time.time())}.mp3"
sb = os.environ["SUPABASE_URL"]
req = urllib.request.Request(f"{sb}/storage/v1/object/media/{path}", data=audio, method="POST",
                             headers={"authorization": "Bearer " + os.environ["SUPABASE_SERVICE_ROLE_KEY"],
                                      "content-type": "audio/mpeg", "x-upsert": "true"})
urllib.request.urlopen(req, timeout=120).read()
print("TEST_URL", f"{sb}/storage/v1/object/public/media/{path}")
