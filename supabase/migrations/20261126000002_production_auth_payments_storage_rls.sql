-- ============================================================================
-- GEN V — Production Supabase Migration 002:
-- Real Google OIDC Identity, Manual Bank Transfer Submissions, Founder Payment
-- Verification Audit Trail, Row Level Security & Private Supabase Storage Bucket
-- ============================================================================

-- 1. Extend users & google_identities
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS primary_account_id UUID REFERENCES public.users(id) ON DELETE SET NULL;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS account_sequence INTEGER NOT NULL DEFAULT 1;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS supabase_auth_id UUID UNIQUE;

CREATE TABLE IF NOT EXISTS public.google_identities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  google_sub TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  email_verified BOOLEAN NOT NULL DEFAULT TRUE,
  full_name TEXT NOT NULL DEFAULT '',
  avatar_url TEXT,
  scopes_granted TEXT NOT NULL DEFAULT 'openid email profile',
  last_authenticated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Extend youtube_channels & creator_profiles
ALTER TABLE public.youtube_channels ADD COLUMN IF NOT EXISTS google_oauth_verified BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.youtube_channels ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;
CREATE UNIQUE INDEX IF NOT EXISTS idx_youtube_channels_channel_id ON public.youtube_channels(channel_id) WHERE channel_id IS NOT NULL;

ALTER TABLE public.creator_profiles ALTER COLUMN membership_status SET DEFAULT 'PENDING_VERIFICATION';
ALTER TABLE public.creator_profiles DROP CONSTRAINT IF EXISTS creator_profiles_membership_status_check;
ALTER TABLE public.creator_profiles ADD CONSTRAINT creator_profiles_membership_status_check
  CHECK (membership_status IN ('PENDING', 'PENDING_VERIFICATION', 'REJECTED', 'ACTIVE', 'PAST_DUE', 'EXPIRED', 'WAIVED'));

-- 3. Role Standardization: Founder, Admin, Pod Leader, Member
UPDATE public.roles SET name = 'Founder' WHERE slug = 'founder';
UPDATE public.roles SET name = 'Admin' WHERE slug IN ('community_admin', 'admin_moderator');
UPDATE public.roles SET name = 'Pod Leader' WHERE slug = 'pod_leader';
UPDATE public.roles SET name = 'Member' WHERE slug = 'creator';

-- 4. Manual Bank Transfer Payment Submissions & Founder Verification History
CREATE TABLE IF NOT EXISTS public.payment_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  user_email TEXT NOT NULL,
  plan_code TEXT NOT NULL CHECK (plan_code IN ('MONTHLY', 'QUARTERLY', 'SIX_MONTHS', 'ANNUAL')),
  plan_label TEXT NOT NULL,
  duration_days INTEGER NOT NULL DEFAULT 30 CHECK (duration_days > 0),
  base_amount_ngn INTEGER NOT NULL DEFAULT 1000,
  savings_ngn INTEGER NOT NULL DEFAULT 0,
  discount_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  discount_amount_ngn INTEGER NOT NULL DEFAULT 0,
  amount_ngn INTEGER NOT NULL CHECK (amount_ngn >= 0),
  currency TEXT NOT NULL DEFAULT 'NGN',
  bank_name_snapshot TEXT NOT NULL,
  bank_account_name_snapshot TEXT NOT NULL,
  bank_account_number_snapshot TEXT NOT NULL,
  receipt_storage_bucket TEXT NOT NULL DEFAULT 'payment-receipts',
  receipt_storage_path TEXT NOT NULL,
  receipt_file_name TEXT NOT NULL,
  receipt_mime_type TEXT NOT NULL CHECK (receipt_mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  receipt_size_bytes INTEGER NOT NULL CHECK (receipt_size_bytes > 0 AND receipt_size_bytes <= 5242880),
  verification_status TEXT NOT NULL DEFAULT 'PENDING_VERIFICATION' CHECK (verification_status IN ('PENDING_VERIFICATION', 'APPROVED', 'REJECTED')),
  rejection_reason TEXT,
  reviewed_by_founder_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((verification_status <> 'REJECTED') OR (rejection_reason IS NOT NULL AND length(btrim(rejection_reason)) > 0)),
  CHECK ((verification_status = 'PENDING_VERIFICATION') OR (reviewed_by_founder_id IS NOT NULL AND reviewed_at IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS public.payment_verification_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_submission_id UUID NOT NULL REFERENCES public.payment_submissions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  actor_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL CHECK (action IN ('SUBMITTED', 'RESUBMITTED', 'APPROVED', 'REJECTED')),
  previous_status TEXT,
  new_status TEXT NOT NULL CHECK (new_status IN ('PENDING_VERIFICATION', 'APPROVED', 'REJECTED')),
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_one_pending_payment_submission_per_user
  ON public.payment_submissions(user_id)
  WHERE verification_status = 'PENDING_VERIFICATION';
CREATE INDEX IF NOT EXISTS idx_payment_submissions_status_submitted
  ON public.payment_submissions(verification_status, submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_submissions_user
  ON public.payment_submissions(user_id, submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_verification_history_submission
  ON public.payment_verification_history(payment_submission_id, created_at DESC);

-- 5. Configurable Temporary Bank Account Details (Replaceable via Founder Portal or SQL)
INSERT INTO public.system_settings (key, value_json, description)
VALUES (
  'bank_transfer_config',
  '{"accountName":"GEN V TECHNOLOGIES","bankName":"Example Bank","accountNumber":"0123456789","instructions":"Make payment to the bank account displayed above. After completing your transfer, upload a screenshot of your successful payment for verification."}'::jsonb,
  'Configurable manual bank transfer destination account details'
)
ON CONFLICT (key) DO NOTHING;

-- 6. Supabase Private Storage Bucket & Storage RLS Policies (`payment-receipts`)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.schemata WHERE schema_name = 'storage') THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES (
      'payment-receipts',
      'payment-receipts',
      FALSE,
      5242880,
      ARRAY['image/jpeg', 'image/png', 'image/webp']
    )
    ON CONFLICT (id) DO UPDATE SET
      public = FALSE,
      file_size_limit = 5242880,
      allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

    -- Members can upload receipts ONLY into their own <user_id>/ folder
    EXECUTE 'DROP POLICY IF EXISTS receipts_member_upload ON storage.objects';
    EXECUTE $pol$
      CREATE POLICY receipts_member_upload ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (
        bucket_id = 'payment-receipts'
        AND EXISTS (
          SELECT 1 FROM public.users u
          WHERE (u.supabase_auth_id = auth.uid() OR u.id = auth.uid())
            AND u.id::text = (storage.foldername(name))[1]
        )
      )
    $pol$;

    -- Members can view ONLY their own uploaded receipts
    EXECUTE 'DROP POLICY IF EXISTS receipts_member_read_own ON storage.objects';
    EXECUTE $pol$
      CREATE POLICY receipts_member_read_own ON storage.objects
      FOR SELECT TO authenticated
      USING (
        bucket_id = 'payment-receipts'
        AND EXISTS (
          SELECT 1 FROM public.users u
          WHERE (u.supabase_auth_id = auth.uid() OR u.id = auth.uid())
            AND u.id::text = (storage.foldername(name))[1]
        )
      )
    $pol$;

    -- Founders ONLY can view all submitted receipts for verification (Admins & other members blocked)
    EXECUTE 'DROP POLICY IF EXISTS receipts_founder_read_all ON storage.objects';
    EXECUTE $pol$
      CREATE POLICY receipts_founder_read_all ON storage.objects
      FOR SELECT TO authenticated
      USING (
        bucket_id = 'payment-receipts'
        AND EXISTS (
          SELECT 1 FROM public.users u
          JOIN public.user_roles ur ON ur.user_id = u.id
          JOIN public.roles r ON r.id = ur.role_id
          WHERE (u.supabase_auth_id = auth.uid() OR u.id = auth.uid())
            AND r.slug = 'founder'
        )
      )
    $pol$;
  END IF;
END
$$;
