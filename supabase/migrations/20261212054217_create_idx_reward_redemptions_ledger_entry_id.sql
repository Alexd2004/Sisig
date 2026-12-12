-- LOY-02: index reward_redemptions.ledger_entry_id.
-- One concern: the idx_reward_redemptions_ledger_entry_id index.
--
-- public.list_my_points_history (LOY-02) joins each ledger row to the redemption that spent
-- it, to show the reward name. The foreign key reward_redemptions.ledger_entry_id had no
-- index, so that join scanned the table. No data changes.
--
-- Forward-only: no existing migration is edited.

create index idx_reward_redemptions_ledger_entry_id
  on public.reward_redemptions (ledger_entry_id);
