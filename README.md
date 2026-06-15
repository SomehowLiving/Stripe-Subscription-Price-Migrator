# Stripe Subscription Migration Tool

A robust, production-ready solution for migrating Stripe subscriptions from one price to another with PostgreSQL audit trails, batch processing, and comprehensive error handling.

---

## 📋 Table of Contents

- [Overview](#-overview)
- [Prerequisites](#-prerequisites)
- [Quick Start](#-quick-start)
- [Configuration](#-configuration)
- [Database Schema](#-database-schema)
- [Migration Process](#-migration-process)
- [Testing & Safety](#-testing--safety)
- [Monitoring & Troubleshooting](#-monitoring--troubleshooting)
- [Security](#-security-best-practices)

---

## 🎯 Overview

This tool provides a safe, auditable way to migrate Stripe subscriptions in batches while maintaining detailed audit trails. Key benefits include:

| Feature | Benefit |
|---------|---------|
| **Batch Processing** | Prevents API rate limiting and system overload |
| **PostgreSQL Tracking** | Full audit trail of all migration attempts |
| **Error Recovery** | Automatic retry of failed migrations |
| **Dry Run Mode** | Test everything before making real changes |
| **Detailed Logging** | Monitor progress with real-time console output |

---

## ✅ Prerequisites

Before starting, ensure you have:

- **Node.js** v16 or higher
- **PostgreSQL** database (Supabase, RDS, or self-hosted)
- **Stripe Account** with API access
- **Active Subscriptions** to migrate in Stripe

---

## 🚀 Quick Start

### Step 1: Export Subscriptions from Stripe

1. **Navigate to Stripe Dashboard:**
   - Test: `https://dashboard.stripe.com/<account_id>/test/subscriptions`
   - Production: `https://dashboard.stripe.com/<account_id>/subscriptions`

2. **Download CSV:**
   - Click **"Export"** (top-right corner)
   - Select **"Export all subscriptions"** or apply filters
   - Download the CSV file

3. **Prepare file:**
   ```bash
   # Rename to match expected filename
   mv downloaded_file.csv subscriptions.csv
   
   # Place in project root
   cp subscriptions.csv ./
   ```

### Step 2: Install & Configure Locally

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Create environment file:**
   ```bash
   cp .env.example .env
   ```

3. **Edit `.env` with your details:**
   ```env
   # PostgreSQL Connection
   POSTGRES_URL=postgres://user:password@host:port/database
   
   # Table Configuration
   TABLE_NAME=stripe_subscription_exports
   FILE_NAME=subscriptions.csv
   ```

### Step 3: Upload CSV to PostgreSQL

```bash
npm run upload
```

This command:
- ✅ Connects to your PostgreSQL database
- ✅ Creates `stripe_subscription_exports` table (if needed)
- ✅ Imports all subscriptions from CSV
- ✅ Adds migration tracking fields
- ✅ Handles duplicate entries gracefully

**Sample Output:**
```
⏳ Connecting to Supabase Postgres…
✔ Connected.
⏳ Creating table if not exists…
✔ Table "stripe_subscription_exports" ready.
📥 Reading CSV: subscriptions.csv
📄 Loaded 150 rows
⏳ Inserting into Postgres…
✔ Inserted: sub_1234567890
✔ Inserted: sub_0987654321
...
✔ All rows inserted successfully.
```

### Step 4: Deploy Migration Service

#### Gather Required Information

Before deploying, collect these credentials:

| Item | Where to Find | Format |
|------|---------------|--------|
| **Stripe Secret Key** | `https://dashboard.stripe.com/<id>/apikeys` | `sk_test_...` or `sk_live_...` |
| **Old Price ID** | `https://dashboard.stripe.com/<id>/products` | `price_...` |
| **New Price ID** | `https://dashboard.stripe.com/<id>/products` | `price_...` |
| **PostgreSQL URL** | Database provider | `postgres://...` |

#### Deploy on Render

1. **Create new Web Service on [Render.com](https://render.com):**
   - Connect your GitHub repository
   - Name: `stripe-migration-worker`
   - Runtime: Node

2. **Configure service settings:**
   ```
   Build Command:  npm install
   Start Command:  tsx migrate.ts
   ```

3. **Add environment variables:**
   ```env
   # PostgreSQL Connection
   POSTGRES_URL=postgres://user:password@host:port/database
   
   # Stripe Configuration (REQUIRED)
   STRIPE_SECRET_KEY=sk_test_your_secret_key_here
   OLD_PRICE_ID=price_old_price_id_here
   NEW_PRICE_ID=price_new_price_id_here
   
   # Migration Settings
   TABLE_NAME=stripe_subscription_exports
   MIGRATION_LIMIT=25
   ```

---

## ⚙️ Configuration

### Environment Variables

| Variable | Required | Default | Description |
|----------|:--------:|---------|-------------|
| `POSTGRES_URL` | ✅ | — | PostgreSQL connection string (`postgres://` or `postgresql://`) |
| `STRIPE_SECRET_KEY` | ✅ | — | Stripe API secret key (`sk_test_` or `sk_live_`) |
| `OLD_PRICE_ID` | ✅ | — | Source price ID to migrate FROM (`price_...`) |
| `NEW_PRICE_ID` | ✅ | — | Target price ID to migrate TO (`price_...`) |
| `TABLE_NAME` | ⚠️ | `stripe_subscription_exports` | PostgreSQL table name |
| `FILE_NAME` | ⚠️ | `subscriptions.csv` | CSV filename |
| `MIGRATION_LIMIT` | ⚠️ | `10` | Subscriptions per batch |
| `DRY_RUN` | ⚠️ | `true` | Dry run mode enabled |

### Batch Size Recommendations

Choose `MIGRATION_LIMIT` based on your requirements:

```
Conservative:  10-15 subscriptions/batch
               → Safest, minimal impact
               → Use for production migrations

Moderate:      20-30 subscriptions/batch  ✅ RECOMMENDED
               → Good balance of speed & stability
               → Handles most scenarios

Aggressive:    40-50 subscriptions/batch
               → Faster processing
               → Risk of rate limiting
               → Use only if monitoring closely
```

> **Why batch processing matters:**
> - Prevents Stripe API rate limiting (15 req/s)
> - Reduces database connection load
> - Allows monitoring between batches
> - Minimizes production system impact
> - Enables safe retry of failures

---

## 📊 Database Schema

The tool creates a PostgreSQL table with complete tracking:

```sql
CREATE TABLE stripe_subscription_exports (
  -- Core Subscription Data
  id TEXT PRIMARY KEY,                    -- Stripe subscription ID
  customer_id TEXT,                       -- Stripe customer ID
  customer_email TEXT,                    -- Customer email address
  plan TEXT,                              -- Current price ID
  interval TEXT,                          -- Billing interval (month/year/week)
  amount NUMERIC,                         -- Subscription amount in cents
  status TEXT,                            -- Subscription status (active/past_due/etc)
  created_at TIMESTAMPTZ,                 -- Subscription creation date
  current_period_end TIMESTAMPTZ,         -- Current billing cycle ends
  
  -- Migration Tracking
  migration_status TEXT,                  -- 'pending' | 'success' | 'failed' | NULL
  migration_time TIMESTAMPTZ,             -- When migration was attempted
  migration_error TEXT                    -- Error details if failed
);
```

---

## 🔄 Migration Process

### How It Works

```
┌─────────────────────────────────────────────────────┐
│ 1. VALIDATION PHASE                                 │
│ - Verify all env variables                          │
│ - Validate Stripe key format                        │
│ - Test database connection                          │
└──────────────────┬──────────────────────────────────┘
                   ↓
┌─────────────────────────────────────────────────────┐
│ 2. BATCH SELECTION PHASE                            │
│ - Query subscriptions where migration_status = NULL │
│ - Filter by OLD_PRICE_ID                            │
│ - Order by created_at (newest first)                │
│ - Limit to MIGRATION_LIMIT count                    │
└──────────────────┬──────────────────────────────────┘
                   ↓
┌─────────────────────────────────────────────────────┐
│ 3. MIGRATION PHASE                                  │
│ - For each subscription:                            │
│   • Fetch from Stripe                               │
│   • Check if already migrated (skip if yes)         │
│   • Update to NEW_PRICE_ID                          │
│   • Set proration_behavior = 'none'                 │
│   • Record status in database                       │
└──────────────────┬──────────────────────────────────┘
                   ↓
┌─────────────────────────────────────────────────────┐
│ 4. RESULT TRACKING                                  │
│ - Update migration_status (success/failed)          │
│ - Store error message if failed                     │
│ - Failed items retry in next batch                  │
│ - Close database connection                         │
└─────────────────────────────────────────────────────┘
```

### Migration States

| Status | Meaning | Action |
|--------|---------|--------|
| `NULL` | Not yet attempted | Will be migrated |
| `success` | Successfully migrated | Skipped in future batches |
| `failed` | Migration failed | Will be retried automatically |

---

## 🧪 Testing & Safety

### Dry Run Mode (Recommended First Step)

**Dry Run mode** simulates the entire migration without making any changes to Stripe or your database.

#### Enable Dry Run

```bash
# In .env file
DRY_RUN=true

# Or via command line
DRY_RUN=true tsx migrate.ts
```

#### What It Does

✅ **WILL:**
- Validate all configuration
- Connect to database (read-only)
- Fetch subscriptions marked for migration
- Show detailed info for each subscription
- Display what would be changed
- Provide summary statistics

❌ **WON'T:**
- Make any Stripe API calls
- Update subscriptions
- Modify database records

#### Example Dry Run Output

```
🧪 DRY RUN MODE ENABLED
   - No Stripe API calls will be made
   - No database updates will be performed

⚙️ [DRY RUN] Migrating: sub_1234567890
   📋 Subscription Details:
      • Customer ID: cus_ABC123
      • Email: customer@example.com
      • Current Plan: price_old_id_123
      • Status: active
      • Amount: $29.99
      • Interval: monthly
   🔄 Would update:
      • From: price_old_id_123
      • To: price_new_id_456
      • Proration: none
   ✅ [DRY RUN] Simulation complete

═══════════════════════════════════════════════════════
              DRY RUN MIGRATION SUMMARY
═══════════════════════════════════════════════════════
📊 Total Processed:        5 subscriptions
✅ Would Migrate:          3
⏩ Already Migrated:       2 (skipped)
❌ Would Fail:            0
═══════════════════════════════════════════════════════

💡 This was a DRY RUN - no changes were made.
```

### Recommended Testing Workflow

```bash
# Step 1: Small dry run test
MIGRATION_LIMIT=5 DRY_RUN=true tsx migrate.ts

# Step 2: Review output carefully
# ...

# Step 3: Run actual migration (small batch)
MIGRATION_LIMIT=5 tsx migrate.ts

# Step 4: Verify in Stripe dashboard
# Check subscriptions updated correctly

# Step 5: Scale up gradually
MIGRATION_LIMIT=15 tsx migrate.ts

# Step 6: Continue with larger batches
MIGRATION_LIMIT=25 tsx migrate.ts
```

### Pre-Production Checklist

- [ ] Backup PostgreSQL database
- [ ] Export all subscriptions from Stripe
- [ ] Upload CSV to database
- [ ] Verify all subscriptions imported
- [ ] Run dry run with MIGRATION_LIMIT=5
- [ ] Review dry run output carefully
- [ ] Migrate small batch (5-10 subscriptions)
- [ ] Verify in Stripe dashboard
- [ ] Check database records updated
- [ ] Monitor logs and error rates
- [ ] Gradually increase MIGRATION_LIMIT
- [ ] Keep monitoring until complete

---

## 📈 Monitoring & Troubleshooting

### Check Migration Progress

Connect to PostgreSQL and run these queries:

**Overall Statistics:**
```sql
SELECT 
  migration_status,
  COUNT(*) as count
FROM stripe_subscription_exports
GROUP BY migration_status
ORDER BY migration_status;
```

**Recent Migrations:**
```sql
SELECT 
  id,
  customer_email,
  migration_status,
  migration_time,
  migration_error
FROM stripe_subscription_exports
WHERE migration_time IS NOT NULL
ORDER BY migration_time DESC
LIMIT 20;
```

**Failed Migrations (Review These):**
```sql
SELECT 
  id,
  customer_email,
  migration_error,
  migration_time
FROM stripe_subscription_exports
WHERE migration_status = 'failed'
ORDER BY migration_time DESC;
```

**Pending Migrations:**
```sql
SELECT COUNT(*) as pending_count
FROM stripe_subscription_exports
WHERE migration_status IS NULL
  AND plan = 'price_old_id_here';
```

### Console Logs

The migration script outputs detailed logs:

```
🔍 Validating environment variables...
✅ All environment variables validated

⏳ Connecting to database…
✔ DB connected

🚀 Starting migration worker…
📦 Found 25 subscriptions to migrate

⚙️ Migrating: sub_1234567890
   Customer: customer@example.com
   From: price_old → To: price_new
✔ Migrated: sub_1234567890

⚙️ Migrating: sub_0987654321
✔ Migrated: sub_0987654321

🏁 Migration batch complete
✔ Database connection closed
```

### Common Issues & Solutions

#### ❌ Environment Variable Validation Failed

**Error:**
```
🚨 Environment Variable Validation Failed:
❌ STRIPE_SECRET_KEY must start with 'sk_test_' or 'sk_live_'
```

**Solutions:**
- Use **Secret Key**, not Publishable Key
- Check `.env` file for typos
- Verify key format matches Stripe requirements
- Get correct key from: `https://dashboard.stripe.com/<id>/apikeys`

---

#### ❌ Database Connection Failed

**Error:**
```
❌ Worker crashed: connection refused
```

**Solutions:**
- Verify `POSTGRES_URL` is correct
- Ensure PostgreSQL is running
- Check network connectivity to database
- Test connection manually: `psql "your_postgres_url"`
- Verify SSL settings if required

---

#### ❌ CSV File Not Found

**Error:**
```
❌ ERROR: ENOENT: no such file or directory, open 'subscriptions.csv'
```

**Solutions:**
- Ensure CSV is in project root directory
- Verify filename matches `FILE_NAME` in `.env`
- Check file permissions are readable
- List directory: `ls -la subscriptions.csv`

---

#### ❌ Stripe API Rate Limit

**Error:**
```
❌ Failed sub_xxx: Rate limit exceeded (15 requests/second)
```

**Solutions:**
- Reduce `MIGRATION_LIMIT` (e.g., from 30 to 15)
- Wait a few minutes before retrying
- Failed subscriptions auto-retry in next batch
- Consider running migrations during off-peak hours

---

#### ⏩ Already Migrated Detected

**Output:**
```
⏩ Already migrated: sub_1234567890
```

**This is expected:** The tool detects already-migrated subscriptions and safely skips them.

---

## 🔒 Security Best Practices

### Essential

| Practice | Reason |
|----------|--------|
| **Never commit `.env` to git** | Prevents credential exposure |
| **Use environment variables** | Centralizes secret management |
| **Start in test mode** | Allows safe testing before production |
| **Backup database first** | Enables rollback if needed |
| **Use restricted API keys** | Limits damage if key is compromised |

### Recommended

```bash
# ✅ DO: Use test mode first
STRIPE_SECRET_KEY=sk_test_...

# ✅ DO: Set restrictive permissions
chmod 600 .env

# ✅ DO: Rotate keys after migration
# Revoke old key in Stripe dashboard

# ❌ DON'T: Hardcode secrets
STRIPE_SECRET_KEY=sk_test_... in code

# ❌ DON'T: Share credentials
# Keep .env local only

# ❌ DON'T: Run in production without backup
# Always backup database first
```

---

## 📚 Additional Resources

- [Stripe API Documentation](https://stripe.com/docs/api)
- [Stripe Subscriptions Guide](https://stripe.com/docs/billing/subscriptions/overview)
- [PostgreSQL Connection Strings](https://www.postgresql.org/docs/current/libpq-connect.html)
- [Render Deployment Guide](https://render.com/docs)

---

## 🎉 Success Criteria

After migration completes successfully, verify:

- ✅ All subscriptions updated to new price in Stripe
- ✅ Database records marked `migration_status = 'success'`
- ✅ No unexpected failures (or minimal failures for review)
- ✅ Customers continue billing without interruption
- ✅ Invoice history preserved in Stripe
- ✅ Billing cycles unaffected

---

## 📝 Notes

**Batch Processing:** Large migrations are intentionally processed in batches. This ensures system stability, prevents rate limiting, and allows for monitoring between batches.

**Auto-Retry:** Failed migrations are automatically retried in subsequent batches. Monitor the database to ensure the retry count doesn't indicate a systemic issue.

**No Downtime:** Customers experience zero downtime during migration. Billing continues seamlessly.

---

## 🤝 Support & Troubleshooting

Having issues? Follow this checklist:

1. ✅ Review the **[Troubleshooting](#common-issues--solutions)** section above
2. ✅ Check environment variables with: `env | grep STRIPE`
3. ✅ Review database logs for connection errors
4. ✅ Verify Stripe API key in dashboard
5. ✅ Test database connection separately
6. ✅ Run dry run mode first: `DRY_RUN=true tsx migrate.ts`
7. ✅ Check migration logs in database
8. ✅ Review Stripe API error responses

---

## 📄 License

ISC

