// Turns a week-plan day into an AITuber script: one "[visual] narration" line per scene.
// Square brackets set each scene's picture in AITuber; we keep only the scene description
// (not the long Flow prompt) and add our fixed style so every Short looks related.

export type Scene = { seconds: number; description: string; voiceover_line: string; on_screen_text?: string };

export const STYLE_NOTE = "soft 3D clay-like miniature office, deep navy, teal and warm white, calm, no text, no logos, no faces";

export function buildScript(scenes: Scene[]): string {
  return scenes
    .map((s) => `[${s.description.replace(/[[\]]/g, "").replace(/\.\.+$/, ".").trim()} Style: ${STYLE_NOTE}] ${s.voiceover_line.trim()}`)
    .join("\n\n");
}

export const totalSeconds = (scenes: Scene[]) => scenes.reduce((n, s) => n + (Number(s.seconds) || 0), 0);
