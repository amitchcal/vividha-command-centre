-- 10 Dec 2026, after the first live runs (applied directly; kept here for traceability).
-- AG-08: no footer/unsubscribe text (Brevo template adds it), CTA only in meta (rendered as a button), always a preheader.
update public.agent_prompts set output_rules = output_rules || E'\nDo not write an unsubscribe line or subscription footer: the email system adds the legally required footer and unsubscribe link. Put the main call to action only in meta.cta_label and meta.cta_url (it becomes a button); do not repeat it as a link at the end of the body. Always fill meta.preheader (max 90 characters).'
where agent_id = 'AG-08' and brand_id is null and active;
-- AG-02: social posts always carry 3-5 hashtags in the hashtags field.
update public.agent_prompts set output_rules = output_rules || E'\nFor LinkedIn, Instagram and Facebook posts always fill "hashtags" with 3 to 5 relevant hashtags (no # needed); do not put hashtags inside the body.'
where agent_id = 'AG-02' and brand_id is null and active;
