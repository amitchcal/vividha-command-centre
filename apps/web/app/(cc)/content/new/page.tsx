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
  return (
    <>
      <Title eyebrow="Content" title="New" em="post" sub="Write it, attach media, then save as Draft, Needs approval or Ready to publish." />
      <Flash err={sp.err} />
      <ContentForm action={createContent} isNew item={{ channel: sp.channel }} pillars={pillars} />
    </>
  );
}

