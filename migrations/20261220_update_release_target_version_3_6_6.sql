-- Advance active release policy target_version to 3.6.6 so existing PWA/desktop
-- terminals on siifmart.com become eligible to activate the deployed 3.6.6 build.
-- min_supported_version and rollout_paused guards remain preserved.

UPDATE public.app_release_policies
SET target_version = '3.6.6',
    updated_at = now()
WHERE target_version = '3.6.5'
  AND rollout_paused = false;

ALTER TABLE public.app_release_policies
    ALTER COLUMN target_version SET DEFAULT '3.6.6';
