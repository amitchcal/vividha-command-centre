-- US-28: the Vividha AI Brief goes to the Vividha list right after the CEO approves it in the Command Centre.
update brand_profiles
set extras = jsonb_set(coalesce(extras, '{}'::jsonb), '{brevo,auto_send}', 'true'::jsonb, true)
where brand_id = 'vividha';
