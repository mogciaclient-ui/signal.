-- Nullable, additive field; existing clients, RLS and grants are unchanged.
ALTER TABLE public.workspaces ADD COLUMN IF NOT EXISTS common_profile jsonb;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.workspaces'::regclass AND conname='workspaces_common_profile_object') THEN
  ALTER TABLE public.workspaces ADD CONSTRAINT workspaces_common_profile_object CHECK (common_profile IS NULL OR jsonb_typeof(common_profile)='object');
 END IF;
END $$;
