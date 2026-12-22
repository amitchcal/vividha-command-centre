# EduGem Short builder (manual studio)

Builds a 9:16 Short from Amit's Flow images/clips and a selfie recording.

Inputs per day (Amit's PC, `C:\Users\amitc\Videos\EduGem\2026-Wnn\DayN\`): `scene-1..6.png`, hook clip (`*.mp4` from Flow),
selfie video. Shared: `EduGem\office-bg.png`, `2026-W52\Vividha Enterprise Logo.png` (fake checkerboard; cut out by alpha keying).

Steps (cloud session):
1. Stage files via the device bridge. Extract `voice.wav` (16 kHz mono) and `face600.mp4` (crop 900x900 at x=90,y=520 of 1080x1920, scale 600).
2. Push `voice.wav` + `face600.mp4` to branch `asr-tmp` under `tmp-asr/` with the workflow in `gh-transcribe-mask.yml`
   (faster-whisper small.en word timings + MediaPipe selfie mask), then `gh-eyes.yml` (face landmarks for glasses glare).
   Results are committed back to the branch (artifact downloads are blocked from the session); fetch with `git show origin/asr-tmp:tmp-asr/...`.
3. `python3 compose.py dayN.json` (see `day1.example.json`): cuts only inside real pauses (audio energy), scene timing per
   script line, floating logo top-right, presenter circle bottom-left on office background, glare reduction, end card, -14 LUFS.
4. Upload with `gh-upload.yml` (Supabase storage `media/vividha/studio/...`), then set `media_refs` on the day's items.

Next version (agreed 20 Dec): Flow clips for hook + 2 key scenes, 3D parallax on the rest, key phrases placed in empty
space instead of subtitles.
