-- Core unit newsletters: Brevo list 4 ("Vividha newsletter"). Drafts only.
update brand_profiles set extras = jsonb_set(extras, '{brevo,list_ids}', '[4]'::jsonb), updated_at = now() where brand_id = 'vividha';
update channels set account_ref = 'list:4', quota_note = 'Brevo drafts only; sender info@vividhaenterprise.com (domain authentication pending)'
 where brand_id = 'vividha' and platform = 'email';
