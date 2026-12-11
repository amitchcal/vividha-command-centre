import { currentBrand } from "@/lib/brand";
import { gate } from "@/lib/gate";
import { db } from "@/lib/db";
import ContentForm from "../../ContentForm";
import { createContent } from "../../actions";
import { Flash, Title, pillarNames } from "../../ui";

export default async function NewPost({ searchParams }: { searchParams: Promise<{ err?: string; channel?: string }> }) {
  const off = await gate("new_post");
  if (off) return off;
  const sp = await searchParams;
  const brand = await currentBrand();
  const { data } = await db().from("brand_profiles").select("pillars").eq("brand_id", brand).maybeSingle();
  const pillars = pillarNames(data?.pillars);
  // Hashtag hint from the unit's own pillars (UX review M5).
  const tagHint = (p: string[]) => p.slice(0, 2).map((x) => x.replace(/[^A-Za-z0-9 ]/g, "").split(" ").slice(0, 3).map((w) => w[0]?.toUpperCase() + w.slice(1)).join("")).join(" ");
  return (
    <>
      <Title eyebrow="Content" title="New" em="post" sub="Write it, attach media, then save as Draft, Needs approval or Ready to publish." />
      <Flash err={sp.err} />
      <ContentForm action={createContent} isNew item={{ channel: sp.channel }} pillars={pillars} tagHint={tagHint(pillars)} />
    </>
  );
}

