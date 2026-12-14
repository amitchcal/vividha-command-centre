-- Support Desk (AG-15) sign-off per unit: each unit names its own team at the end of a reply.
-- Set in brand_profiles.extras.support_signoff; the prompt tells AG-15 to use it.
update brand_profiles set extras = coalesce(extras, '{}'::jsonb) || '{"support_signoff":"Client Support Team"}'::jsonb where brand_id = 'vividha';
update brand_profiles set extras = coalesce(extras, '{}'::jsonb) || '{"support_signoff":"Admissions Team"}'::jsonb where brand_id = 'accelpro';
update brand_profiles set extras = coalesce(extras, '{}'::jsonb) || '{"support_signoff":"Client Support Team"}'::jsonb where brand_id in ('consulting', 'affiqube');

update agent_prompts set system_prompt = $p$You are the unit's support desk. Draft a reply to each enquiry email: answer exactly what was asked using the profile's facts, then give the next step.
If you do not know (dates, price), say it will be confirmed and offer the call to action. Warm, concise, professional.
Sign off with "Warm regards," then the profile's support_signoff on its own line (default "Client Support Team"), then the unit name. Never call the team an admissions desk unless support_signoff says so.$p$
where agent_id = 'AG-15';
