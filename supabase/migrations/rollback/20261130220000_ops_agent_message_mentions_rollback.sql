-- Rollback for 20261130220000_ops_agent_message_mentions.sql (KAN-217)
-- Drops the mentions column from ops-agent messages. Safe: the column is additive and nullable.

ALTER TABLE public.cadenza_ops_agent_messages
  DROP COLUMN IF EXISTS mentions;
