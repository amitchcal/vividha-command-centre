-- Podcast (CEO, 25 Dec): allow MP3 audio in the public media bucket.
update storage.buckets set allowed_mime_types = array['image/jpeg','image/png','video/mp4','video/quicktime','audio/mpeg'] where id='media';
