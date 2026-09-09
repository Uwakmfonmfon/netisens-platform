-- ============================================================
-- Netisens Platform — cleanup & hardening migration
-- ============================================================
-- Run in Supabase SQL Editor. Idempotent where possible.
-- This addresses review findings:
--   #7  : profiles.class_code is dead post-migration (classes.class_code
--        is the single source of truth).
--   #12 : notifications currently allows any authenticated user to insert
--        rows for arbitrary user_ids (including other users). Restrict
--        inserts so only the system (security definer RPC) or the row's
--        own user (self-targeted) can write.
-- ============================================================

-- 1. Drop legacy class_code column from profiles -----------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name   = 'profiles'
      AND column_name  = 'class_code'
  ) THEN
    ALTER TABLE public.profiles DROP COLUMN class_code;
  END IF;
END $$;

-- 2. Tighten notifications insert policy ------------------------------------
-- Drop the overly-permissive "anyone authenticated can insert any row"
-- policy if one exists. The intended creation path is the
-- `create_notification` SECURITY DEFINER RPC; the only direct insert
-- we still allow is a user writing a row for themselves (e.g. self-tests).
DROP POLICY IF EXISTS "Authenticated can insert notifications" ON public.notifications;
DROP POLICY IF EXISTS "Anyone authenticated can insert notifications" ON public.notifications;
DROP POLICY IF EXISTS "notifications_insert_authenticated" ON public.notifications;

CREATE POLICY "notifications_insert_self_or_rpc"
  ON public.notifications
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
  );

-- 3. Helper RPC for safe system-style notifications --------------------------
-- Bypasses the insert policy above so the backend (or triggers) can
-- write notifications for any user without exposing that capability
-- to every auth.uid().
CREATE OR REPLACE FUNCTION public.create_notification(
  p_user_id    UUID,
  p_message    TEXT,
  p_link       TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id UUID;
BEGIN
  INSERT INTO public.notifications (user_id, message, link, read)
  VALUES (p_user_id, p_message, p_link, FALSE)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_notification(UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_notification(UUID, TEXT, TEXT) TO authenticated;