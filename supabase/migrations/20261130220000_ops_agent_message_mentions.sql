-- KAN-217: Validated @mentions on ops-agent user messages
-- Additive only. Idempotent.
--
-- ROLLBACK: supabase/migrations/rollback/20261130220000_ops_agent_message_mentions_rollback.sql

ALTER TABLE public.cadenza_ops_agent_messages
  ADD COLUMN IF NOT EXISTS mentions JSONB;

COMMENT ON COLUMN public.cadenza_ops_agent_messages.mentions IS
  'KAN-217: validated mentions for a user message, e.g. [{"user_id":"<uuid>","display_name":"…","role":"technician","is_active":true}]. Null for assistant/system rows.';
