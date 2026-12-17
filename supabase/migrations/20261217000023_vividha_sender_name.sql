-- CEO decision 17 Dec 2026: newsletter sender name shows the person and the show; address stays info@vividhaenterprise.com.
update brand_profiles
   set extras = jsonb_set(extras, '{brevo,sender_name}', '"Amit | AI brief this week"')
 where brand_id = 'vividha';
