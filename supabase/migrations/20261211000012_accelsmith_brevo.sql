-- AccelSmith (brand_id consulting): Brevo sender and list 3; newsletters go to Brevo drafts.
update brand_profiles
   set extras = coalesce(extras,'{}'::jsonb) || jsonb_build_object('brevo', jsonb_build_object(
       'sender_name','AccelSmith','sender_email','info@accelsmith.com',
       'list_ids', jsonb_build_array(3),'reply_to','info@accelsmith.com')),
       updated_at = now()
 where brand_id = 'consulting';

insert into channels (brand_id, platform, account_ref, credential_name, status, quota_note, daily_limit, auto_publish)
select 'consulting','email','list:3','Core · Brevo','pending_approval',
       'Brevo drafts only; sender info@accelsmith.com (domain authentication pending)',1,false
 where not exists (select 1 from channels where brand_id='consulting' and platform='email');
