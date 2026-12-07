# Production Deployment Guide - Billing & Features

Complete guide for deploying the production-ready billing, subscription, photo archival, and video features to Cadenza.

## Prerequisites

- Supabase project (production instance)
- Vercel account with admin-portal deployed
- Stripe account (production mode)
- Cloudflare R2 bucket for photo archival
- EAS account for technician-app builds

## Part 1: Environment Variables

### Admin Portal (Vercel)

Add these environment variables in Vercel Dashboard → Project → Settings → Environment Variables:

```bash
# Supabase
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...
SUPABASE_SERVICE_ROLE_KEY=eyJ...

# Stripe (Production)
NEXT_PUBLIC_PAYMENT_GATEWAY=stripe
STRIPE_SECRET_KEY=sk_live_...
STRIPE_WEBHOOK_SECRET=whsec_...
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_live_...

# App Configuration
NEXT_PUBLIC_APP_URL=https://app.cadenzaops.com
CRON_SECRET=your-secure-random-string

# Cloudflare R2 (photo archive, KAN-32) — names only; see Part 4
R2_ENDPOINT=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET_NAME=
PHOTO_ARCHIVE_ENABLED=false
PHOTO_ARCHIVE_COMPANY_ALLOWLIST=
PHOTO_ARCHIVE_ALL_COMPANIES=
PHOTO_ARCHIVE_BATCH_SIZE=

# Storage Encryption
STORAGE_MASTER_KEY=your-64-char-hex-key

# Optional: PayU (if using)
PAYU_MERCHANT_ID=xxx
PAYU_ACCOUNT_ID=xxx
PAYU_API_KEY=xxx
PAYU_API_LOGIN=xxx
PAYU_TEST=false
PAYU_RESPONSE_URL=https://app.cadenzaops.com/payments/payu/return
```

### Technician App (EAS Build)

Add to `eas.json` secrets or `.env.production`:

```bash
EXPO_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=eyJ...
# Admin portal base URL; also used to open archived (R2) photos via /api/photos/[id]
EXPO_PUBLIC_ADMIN_API_URL=https://app.cadenzaops.com
```

### Supabase (Database Settings)

No database settings are needed for the photo archive. The old `app.supabase_url` /
`app.cron_secret` settings only served the pg_cron migration, which must not be applied (Part 6).

## Part 2: Stripe Setup

### 1. Create Products and Prices

Run the setup script locally with production Stripe keys:

```bash
cd admin-portal
STRIPE_SECRET_KEY=sk_live_... \
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co \
SUPABASE_SERVICE_ROLE_KEY=eyJ... \
node scripts/setup-stripe-products.js
```

This creates:
- Free Plan: price_xxx (price_free_monthly)
- Standard Plan: price_xxx at $14.99 per unit/month
- Pro Plan: price_xxx at $24.99 per unit/month

**Save the Stripe Price IDs** output by the script - you'll need them.

### 2. Update Database with Price IDs

If the script didn't update the database automatically, run:

```sql
UPDATE cadenza_billing_plans
SET provider_price_map = jsonb_set(
  provider_price_map,
  '{stripe}',
  '"price_xxx"'
)
WHERE id = 'plan_free';

UPDATE cadenza_billing_plans
SET provider_price_map = jsonb_set(
  provider_price_map,
  '{stripe}',
  '"price_xxx"'
)
WHERE id = 'plan_necessary_month';

UPDATE cadenza_billing_plans
SET provider_price_map = jsonb_set(
  provider_price_map,
  '{stripe}',
  '"price_xxx"'
)
WHERE id = 'plan_pro_month';
```

Replace `price_xxx` with actual Stripe Price IDs.

### 3. Configure Webhook

1. Go to Stripe Dashboard → Developers → Webhooks
2. Add endpoint: `https://app.cadenzaops.com/api/webhooks/stripe`
3. Select events:
   - `checkout.session.completed`
   - `customer.subscription.created`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
   - `customer.subscription.trial_will_end`
   - `invoice.paid`
   - `invoice.payment_failed`
   - `payment_method.attached`
   - `payment_method.detached`
   - `customer.created`
   - `customer.updated`
4. Copy webhook signing secret to `STRIPE_WEBHOOK_SECRET` env var

### 4. Test Webhook Delivery

```bash
# Send test event
stripe trigger checkout.session.completed --api-key sk_live_...

# Check Vercel logs for successful processing
vercel logs --prod
```

## Part 3: Database Migrations

Apply migrations to production Supabase:

```bash
cd /workspace
supabase link --project-ref your-project-ref
supabase db push --include-all
```

Or apply manually via Supabase SQL Editor:

1. `20261025181746_data_driven_billing_tiers.sql`
2. `20261025182000_add_photo_archive_columns.sql` (already applied on the shared project)

**Do NOT apply `20261025182500_setup_photo_archive_cron.sql`.** It enables `pg_cron` and schedules
the superseded Edge Functions (including cleanup) against unset database settings. The archive runs
from a Vercel cron instead (Part 5). Exclude it from any `supabase db push`.

**Verify migrations:**

```sql
-- Check billing plans
SELECT id, name, amount_cents, pricing_model, active FROM cadenza_billing_plans;

-- Check archive columns (storage_tier, archive_key, archived_at, size_bytes, thumb_path)
\d cadenza_report_photos
```

## Part 4: Cloudflare R2 Setup (KAN-32)

Gabriel creates the Cloudflare resources and pastes the values himself in the dashboards. Never put
values in the repo, in `.env.example`, in logs, or in chat.

### 1. Create R2 Bucket

1. Go to Cloudflare Dashboard → R2 → Create Bucket
2. Name: `cadenza-photos-archive`
3. Location: Automatic; storage class **Standard** (not Infrequent Access)
4. Keep it **private**: no public access and no `r2.dev` development URL

### 2. Create API Token

1. R2 → Manage R2 API Tokens → Create API Token
2. Permissions: **Object Read & Write**, scoped to `cadenza-photos-archive` only
3. Save Access Key ID and Secret Access Key

### 3. Vercel environment (project `cadenza.app`, Production and Preview)

| Name | Value / default |
|------|-----------------|
| `R2_ENDPOINT` | `https://<account-id>.r2.cloudflarestorage.com` |
| `R2_ACCESS_KEY_ID` | from the token |
| `R2_SECRET_ACCESS_KEY` | from the token |
| `R2_BUCKET_NAME` | `cadenza-photos-archive` |
| `PHOTO_ARCHIVE_ENABLED` | `false` (default when unset). Only `1` / `true` / `yes` turns the job on. R2 keys alone never start it. |
| `PHOTO_ARCHIVE_COMPANY_ALLOWLIST` | Comma-separated company UUIDs. Required for a run unless `PHOTO_ARCHIVE_ALL_COMPANIES` is true; when set it always limits the run. Start with QA companies only. |
| `PHOTO_ARCHIVE_ALL_COMPANIES` | Unset / `false`. Set `true` only after the QA pilot to process every company with an empty allowlist. |
| `PHOTO_ARCHIVE_BATCH_SIZE` | Default `50`, clamped to 1–200. Total photos per run (not per company). |

`CRON_SECRET` (already used by the other `/api/cron/*` jobs) authorizes the archive cron. Production
and Development share one database, so confirm the flag is **off in Preview and Production** after
pasting the keys. Viewing archived photos only needs the four `R2_*` variables, so turning the flag
off never hides photos that were already archived.

### 4. Test R2 Connection

```bash
# Install AWS CLI (R2 is S3-compatible)
aws configure --profile r2
# Enter R2 Access Key ID and Secret

# Test upload
echo "test" > test.txt
aws s3 cp test.txt s3://cadenza-photos-archive/ \
  --endpoint-url https://<account-id>.r2.cloudflarestorage.com \
  --profile r2

# Verify
aws s3 ls s3://cadenza-photos-archive/ \
  --endpoint-url https://<account-id>.r2.cloudflarestorage.com \
  --profile r2
```

## Part 5: Photo archive cron (Vercel)

The archive runs as `GET|POST /api/cron/archive-photos` in the admin portal, scheduled daily at
08:00 UTC in `admin-portal/vercel.json`, authorized with `Authorization: Bearer $CRON_SECRET`
(401 otherwise, including when `CRON_SECRET` is unset). This **replaces** the Supabase Edge Functions
`archive-photos` and `cleanup-archived-photos`; both now return `410 superseded`, touch no data, and
must not be deployed or scheduled. No Edge Function secrets are needed.

Each run is a no-op (`{"enabled":false,"reason":...}`) unless the flag is on, all four `R2_*`
variables are set, and an allowlist (or `PHOTO_ARCHIVE_ALL_COMPANIES=true`) is configured. Only
companies whose plan has `photo_archive_provider = 'r2'` (Standard, Pro) are processed, and only
active hot photos older than the plan's `photo_hot_storage_days` (default 30), oldest first, up to the
batch size. For each photo: download from `report-photos` → `PutObject` to
`{company_id}/{yyyy}/{photo_id}{ext}` → `HeadObject` size check → row set to
`storage_tier='archive'` with `archive_key`, `archived_at`, `size_bytes` (keeping `storage_path` as
history) → only then remove the Supabase object. Any failure before the row update leaves the photo
hot and untouched. Rows are never hard-deleted.

**Retention cleanup is disabled** and has no route or schedule.

Suggested first enablement (Gabriel only):

1. Keys pasted, flag still `false`; a run returns `reason: "disabled"`.
2. Set `PHOTO_ARCHIVE_ENABLED=true` with a QA-only `PHOTO_ARCHIVE_COMPANY_ALLOWLIST` and a small
   `PHOTO_ARCHIVE_BATCH_SIZE`, then call `?dry_run=1` (lists eligible ids, writes nothing).
3. Run once without `dry_run`, confirm the QA photo opens in Photo history and in the technician app.
4. Only then widen the allowlist or set `PHOTO_ARCHIVE_ALL_COMPANIES=true`.

## Part 6: pg_cron — do not use

`pg_cron` is not enabled on the shared Supabase project, and
`20261025182500_setup_photo_archive_cron.sql` must **not** be applied. Do not run
`CREATE EXTENSION pg_cron` for the photo archive. Vercel cron (Part 5) is the only scheduler.

## Part 7: Technician App Build

### Update Mobile App

1. **Install dependencies:**
   ```bash
   cd technician-app
   npm install expo-image-manipulator @aws-sdk/client-s3 @aws-sdk/s3-request-presigner
   ```

2. **Update eas.json for production:**
   ```json
   {
     "build": {
       "production": {
         "env": {
           "EXPO_PUBLIC_SUPABASE_URL": "https://your-project.supabase.co",
           "EXPO_PUBLIC_SUPABASE_ANON_KEY": "eyJ..."
         }
       }
     }
   }
   ```

3. **Build and submit:**
   ```bash
   eas build --platform all --profile production
   eas submit --platform all --profile production
   ```

## Part 8: Testing Checklist

### Billing Flow
- [ ] Free plan signup works (no payment)
- [ ] Paid plan signup redirects to Stripe Checkout
- [ ] Checkout quantity field works (1-1000 validation)
- [ ] Checkout session receives correct quantity
- [ ] Webhook creates subscription with correct quantity
- [ ] Seat limits enforced when inviting technicians
- [ ] Upgrade/downgrade flow works
- [ ] Subscription cancellation works

### Photo Compression
- [ ] Mobile app compresses photos to 1600px max
- [ ] Thumbnails generated at 320px
- [ ] Photos visible in admin dashboard
- [ ] Archive cron returns `reason: "disabled"` while `PHOTO_ARCHIVE_ENABLED` is off
- [ ] QA-allowlisted run moves an old QA photo to R2 (dry run first)
- [ ] Archived photos open in Photo history, the job report, `/api/photos/[id]`, and the technician app
- [ ] Retention cleanup stays disabled (no route, no schedule)

### Plan Limits
- [ ] Free plan expires after 90 days (or configured duration)
- [ ] Photo per-service limits enforced
- [ ] Video upload blocked on non-Pro plans
- [ ] Report history filtered by plan limit
- [ ] Data export blocked on non-Pro plans

## Part 9: Monitoring

### Stripe Dashboard
- Monitor subscription creations
- Check for failed payments
- Review webhook delivery logs

### Vercel Logs
```bash
vercel logs --prod --since 1h
```

### Supabase Logs
- Check the `/api/cron/archive-photos` run summaries in Vercel logs (ids and step names only)
- Monitor database for failed photos (storage_tier inconsistencies)

### Database Queries

```sql
-- Active subscriptions by plan
SELECT plan_id, status, COUNT(*) 
FROM cadenza_billing_subscriptions 
WHERE status IN ('active', 'trialing', 'past_due')
GROUP BY plan_id, status;

-- Photos pending archive
SELECT COUNT(*), company_id 
FROM cadenza_report_photos 
WHERE storage_tier = 'hot' 
  AND created_at < NOW() - INTERVAL '30 days'
GROUP BY company_id;

-- Archive job errors
SELECT * FROM cadenza_report_photos 
WHERE storage_tier = 'archive' 
  AND archive_key IS NULL;
```

## Part 10: Rollback Plan

If critical issues arise:

1. **Stripe Webhook Issues:**
   - Disable webhook in Stripe Dashboard
   - Fix and redeploy admin-portal
   - Re-enable webhook

2. **Archive Job Failures:**
   - Set `PHOTO_ARCHIVE_ENABLED=false` in Vercel; new runs become no-ops. Keep the `R2_*` variables so
     already-archived photos stay viewable.
   - To restore a photo: copy the R2 object back to `report-photos` at `storage_path`, verify it, then
     set `storage_tier='hot'` and clear `archive_key` / `archived_at`. Delete the R2 object only after
     the Supabase copy verifies. No schema rollback is needed.

3. **Database Migration Issues:**
   ```sql
   -- Rollback tiers migration
   UPDATE cadenza_billing_plans SET pricing_model = 'flat' WHERE pricing_model = 'per_technician';
   DELETE FROM cadenza_billing_plans WHERE id = 'plan_pro_month';
   ```

## Support

For issues during deployment:
- Check Vercel logs: `vercel logs --prod`
- Check Supabase logs: Dashboard → Logs
- Check Stripe webhook delivery: Dashboard → Developers → Webhooks → [endpoint] → Attempts
- Review migration status: `SELECT * FROM supabase_migrations.schema_migrations;`

## Post-Deployment

1. Test complete signup flow end-to-end
2. Verify cron jobs run successfully (wait 24h)
3. Monitor for any errors in first week
4. Set up alerts for:
   - Failed Stripe webhooks
   - Archive job failures
   - Stuck video compression jobs
5. Document any production-specific configuration changes
