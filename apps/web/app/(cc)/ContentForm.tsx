"use client";
// Create or edit a post. Media can be uploaded inline; the public link is added to the media list.
import { useState } from "react";
import { CHANNELS, TYPES } from "@/lib/content";
import Uploader from "./Uploader";

export type FormItem = {
  id?: string; channel?: string; type?: string; title?: string | null; body?: string | null; pillar?: string | null;
  hashtags?: string[]; media?: string; scheduled?: string;
};

const LIMITS: Record<string, string> = {
  youtube: "Title up to 100 characters. Needs one video. Uploads stay private until the API audit is passed.",
  instagram: "Caption up to 2,200 characters, 30 hashtags. Needs one image or video.",
  facebook: "Text post, or text with one image or video.",
  linkedin: "Up to 3,000 characters. Publisher arrives after Meta and YouTube.",
  linkedin_personal: "Up to 3,000 characters. Publisher arrives after Meta and YouTube.",
  email: "Title is the subject line. Publisher arrives with Brevo.",
};

export default function ContentForm({ action, item, isNew, pillars }: { action: (f: FormData) => void; item: FormItem; isNew: boolean; pillars: string[] }) {
  const [channel, setChannel] = useState(item.channel || "youtube");
  const [media, setMedia] = useState(item.media || "");
  const [body, setBody] = useState(item.body || "");

  return (
    <form action={action} className="card form">
      {item.id && <input type="hidden" name="id" value={item.id} />}
      <div className="form-grid">
        <label>Channel
          <select name="channel" value={channel} onChange={(e) => setChannel(e.target.value)}>
            {CHANNELS.map((c) => <option key={c} value={c}>{c.replace("_", " ")}</option>)}
          </select>
        </label>
        <label>Type
          <select name="type" defaultValue={item.type || (channel === "youtube" ? "short" : "post")}>
            {TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        <label>Pillar
          <select name="pillar" defaultValue={item.pillar || ""}>
            <option value="">–</option>
            {pillars.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </label>
        <label>Publish at (IST, optional)
          <input type="datetime-local" name="scheduled_at" defaultValue={item.scheduled} />
        </label>
      </div>
      <p className="muted small">{LIMITS[channel]}</p>
      <label>Title / subject<input name="title" defaultValue={item.title || ""} maxLength={300} /></label>
      <label>Caption / description <span className="muted small">{body.length} characters</span>
        <textarea name="body" rows={7} value={body} onChange={(e) => setBody(e.target.value)} />
      </label>
      <label>Hashtags (space or comma separated)<input name="hashtags" defaultValue={(item.hashtags || []).join(" ")} placeholder="AccelPro AIforPM" /></label>
      <label>Media links (one public https link per line)
        <textarea name="media" rows={3} value={media} onChange={(e) => setMedia(e.target.value)} placeholder="Upload below, or paste a public link" />
      </label>
      <Uploader onDone={(d) => setMedia((m) => (m ? `${m.trim()}\n${d.url}` : d.url))} />
      <div className="row">
        {isNew ? (
          <>
            <label className="inline">Save as
              <select name="status" defaultValue="scheduled">
                <option value="draft">Draft</option>
                <option value="needs_approval">Needs approval</option>
                <option value="scheduled">Ready to publish</option>
              </select>
            </label>
            <button className="btn primary" type="submit">Save post</button>
          </>
        ) : (
          <button className="btn primary" type="submit">Save changes</button>
        )}
      </div>
    </form>
  );
}
