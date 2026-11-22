-- ============================================================================
-- UG Made — Reply to a specific chat message (text or voice note)
-- Safe to re-run.
-- ============================================================================
ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS reply_to_id UUID REFERENCES public.messages(id) ON DELETE SET NULL;
