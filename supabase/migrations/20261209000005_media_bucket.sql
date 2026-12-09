-- Public bucket for media that platforms must fetch by URL (Instagram, YouTube download step). US-04.
-- Public = readable by anyone with the link; uploads only via service role or the dashboard.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 524288000, array['image/jpeg','image/png','video/mp4','video/quicktime'])
on conflict (id) do nothing;
