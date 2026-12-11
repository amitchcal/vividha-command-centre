-- UX review S5: AG-14 now sends from the unit's mailbox after approval (no Gmail drafts).
update agents set does = 'Personalised outreach emails; sent from the unit''s mailbox only after approval' where id = 'AG-14';
