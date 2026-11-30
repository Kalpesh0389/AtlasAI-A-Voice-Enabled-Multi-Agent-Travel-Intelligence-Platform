-- Backfill public.profiles for any auth.users accounts created before the
-- on_auth_user_created trigger was active.
INSERT INTO public.profiles (id, name)
SELECT
  u.id,
  COALESCE(
    NULLIF(TRIM(u.raw_user_meta_data->>'name'), ''),
    NULLIF(TRIM(u.raw_user_meta_data->>'full_name'), ''),
    SPLIT_PART(COALESCE(u.email, ''), '@', 1),
    ''
  )
FROM auth.users u
WHERE NOT EXISTS (
  SELECT 1 FROM public.profiles p WHERE p.id = u.id
)
ON CONFLICT (id) DO NOTHING;
