// Media library for the active brand. Uploads go straight to Supabase Storage (public bucket "media").
import { gate } from "@/lib/gate";
import { currentBrand } from "@/lib/brand";
import { db } from "@/lib/db";
import Uploader from "../Uploader";
import { Title, ist } from "../ui";
import CopyButton from "./CopyButton";

export default async function MediaPage() {
  const off = await gate("media");
  if (off) return off;
  const brand = await currentBrand();
  const { data, error } = await db().from("media_assets").select("id,kind,url,mime,bytes,storage_path,created_at")
    .eq("brand_id", brand).order("created_at", { ascending: false }).limit(120);
  return (
    <>
      <Title eyebrow="Media" title="Media" em="library" sub="Upload images and videos once; use the link in any post. Files are public so platforms can fetch them." />
      <section className="card"><h2>Upload</h2><Uploader /></section>
      <section className="card" style={{ marginTop: 18 }}>
        <h2>{data?.length ?? 0} files</h2>
        {error && <p className="err">{error.message}</p>}
        <div className="media-grid">
          {(data ?? []).map((m) => (
            <div key={m.id} className="media-card">
              <a href={m.url ?? "#"} target="_blank" className="media-tile">
                {m.kind === "video" ? <video src={m.url ?? undefined} muted playsInline preload="metadata" /> : <img src={m.url ?? undefined} alt="" />}
              </a>
              <div className="small muted">{m.storage_path?.split("/").pop()}</div>
              <div className="row small"><span className="muted">{m.bytes ? `${(m.bytes / 1048576).toFixed(1)} MB` : ""} · {ist(m.created_at)}</span>{m.url && <CopyButton text={m.url} />}</div>
            </div>
          ))}
        </div>
        {!data?.length && <p className="muted small">No files yet.</p>}
      </section>
    </>
  );
}
