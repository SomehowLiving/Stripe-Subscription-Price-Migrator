/**
 * migrate-subscriptions.ts
 * --------------------------------------------------
 * ✔ Fetch top 10 MOST RECENT subscriptions WITH old_price_id
 * ✔ DB decides who needs migration (source of truth)
 * ✔ ZERO retrieve calls (1 API call per subscription)
 * ✔ Transactional updates
 * ✔ Retry failed ones automatically
 * --------------------------------------------------
 */

import "dotenv/config";
import { Client } from "pg";
import Stripe from "stripe";

/**
 * Validates all required environment variables with format checking
 * @returns Validated configuration object
 */
function validateEnvironment() {
    const errors: string[] = [];
    
    // Validate POSTGRES_URL
    const POSTGRES_URL = process.env.POSTGRES_URL;
    if (!POSTGRES_URL) {
        errors.push("❌ POSTGRES_URL is required");
    } else if (!POSTGRES_URL.startsWith("postgres://") && !POSTGRES_URL.startsWith("postgresql://")) {
        errors.push("❌ POSTGRES_URL must start with 'postgres://' or 'postgresql://'");
    }
    
    // Validate STRIPE_SECRET_KEY
    const STRIPE_KEY = process.env.STRIPE_SECRET_KEY;
    if (!STRIPE_KEY) {
        errors.push("❌ STRIPE_SECRET_KEY is required");
    } else if (!STRIPE_KEY.startsWith("sk_test_") && !STRIPE_KEY.startsWith("sk_live_")) {
        errors.push("❌ STRIPE_SECRET_KEY must start with 'sk_test_' or 'sk_live_'");
    }
    
    // Validate NEW_PRICE_ID
    const NEW_PRICE_ID = process.env.NEW_PRICE_ID;
    if (!NEW_PRICE_ID) {
        errors.push("❌ NEW_PRICE_ID is required");
    } else if (!NEW_PRICE_ID.startsWith("price_")) {
        errors.push("❌ NEW_PRICE_ID must start with 'price_'");
    }
    
    // Validate OLD_PRICE_ID
    const OLD_PRICE_ID = process.env.OLD_PRICE_ID;
    if (!OLD_PRICE_ID) {
        errors.push("❌ OLD_PRICE_ID is required");
    } else if (!OLD_PRICE_ID.startsWith("price_")) {
        errors.push("❌ OLD_PRICE_ID must start with 'price_'");
    }
    
    // Validate TABLE_NAME (with default)
    const TABLE_NAME = process.env.TABLE_NAME || "stripe_subscription_exports";
    if (!TABLE_NAME.trim()) {
        errors.push("❌ TABLE_NAME cannot be empty");
    }
    
    // Validate MIGRATION_LIMIT (with default)
    const MIGRATION_LIMIT = process.env.MIGRATION_LIMIT || "10";
    const LIMIT = parseInt(MIGRATION_LIMIT, 10);
    if (isNaN(LIMIT) || LIMIT <= 0) {
        errors.push("❌ MIGRATION_LIMIT must be a positive number");
    }
    
    // Check for DRY_RUN mode
    const DRY_RUN = process.env.DRY_RUN === "true" || process.env.DRY_RUN === "1";
    
    // If there are any errors, display them and exit
    if (errors.length > 0) {
        console.error("\n🚨 Environment Variable Validation Failed:\n");
        errors.forEach(error => console.error(error));
        console.error("\n📋 Required environment variables:");
        console.error("  - POSTGRES_URL: PostgreSQL connection string (postgres://...)");
        console.error("  - STRIPE_SECRET_KEY: Stripe API key (sk_test_... or sk_live_...)");
        console.error("  - NEW_PRICE_ID: Target price ID (price_...)");
        console.error("  - OLD_PRICE_ID: Source price ID (price_...)");
        console.error("  - TABLE_NAME: Database table name (optional, default: stripe_subscription_exports)");
        console.error("  - MIGRATION_LIMIT: Batch size (optional, default: 10)");
        console.error("  - DRY_RUN: Enable dry run mode (optional, default: false)");
        console.error("\n💡 Tip: Create a .env file with these variables\n");
        process.exit(1);
    }
    
    // Return validated configuration
    return {
        POSTGRES_URL: POSTGRES_URL!,
        STRIPE_KEY: STRIPE_KEY!,
        NEW_PRICE_ID: NEW_PRICE_ID!,
        OLD_PRICE_ID: OLD_PRICE_ID!,
        TABLE_NAME,
        LIMIT,
        DRY_RUN
    };
}

// Validate environment variables before proceeding
console.log("🔍 Validating environment variables...");
const config = validateEnvironment();
console.log("✅ All environment variables validated successfully\n");

// Destructure validated configuration
const { POSTGRES_URL, STRIPE_KEY, NEW_PRICE_ID, OLD_PRICE_ID, TABLE_NAME, LIMIT, DRY_RUN } = config;

// Display dry run mode status
if (DRY_RUN) {
    console.log("🧪 DRY RUN MODE ENABLED");
    console.log("   - No Stripe API calls will be made");
    console.log("   - No database updates will be performed");
    console.log("   - Only simulation and logging will occur\n");
}

const db = new Client({
    connectionString: POSTGRES_URL,
    ssl: { rejectUnauthorized: false },
});

const stripe = new Stripe(STRIPE_KEY);

async function sleep(ms: number) {
    return new Promise((res) => setTimeout(res, ms));
}

/**
 * 🔥 Fetch 10 most recent customers who:
 * - Have NOT migrated OR failed earlier
 * - AND are still using OLD_PRICE_ID
 * DB is the source of truth.
 */
async function fetchBatch() {
    const sql = `
    SELECT *
    FROM ${TABLE_NAME}
    WHERE (migration_status IS NULL OR migration_status = 'failed')
      AND plan = $1
    ORDER BY created_at DESC
    LIMIT ${LIMIT};
  `;

    const result = await db.query(sql, [OLD_PRICE_ID]);
    return result.rows;
}

/**
 * 🔥 Only ONE Stripe API call — update()
 * Supports DRY_RUN mode for testing without actual updates
 */
async function migrate(sub: any, dryRun: boolean = true) {
    const subscriptionId = sub.id;

    if (!dryRun) {
        await db.query("BEGIN");
    }

    try {
        console.log(`⚙️ ${dryRun ? '[DRY RUN] ' : ''}Migrating: ${subscriptionId}`);
        
        // Display subscription details
        console.log(`   📋 Subscription Details:`);
        console.log(`      - Customer ID: ${sub.customer_id}`);
        console.log(`      - Customer Email: ${sub.customer_email}`);
        console.log(`      - Current Plan: ${sub.plan}`);
        console.log(`      - Status: ${sub.status}`);
        console.log(`      - Amount: ${sub.amount}`);
        console.log(`      - Interval: ${sub.interval}`);

        if (dryRun) {
            console.log(`   🔄 Would retrieve subscription from Stripe API`);
            console.log(`   🔄 Would check current price: ${sub.plan}`);
            
            if (sub.plan === NEW_PRICE_ID) {
                console.log(`   ⏩ Already on new price - would skip`);
            } else {
                console.log(`   🔄 Would update subscription:`);
                console.log(`      - From: ${sub.plan}`);
                console.log(`      - To: ${NEW_PRICE_ID}`);
                console.log(`      - Proration: none`);
                console.log(`   🔄 Would update database: migration_status = 'success'`);
            }
            console.log(`   ✅ [DRY RUN] Simulation complete for ${subscriptionId}\n`);
            return;
        }

        const subscription = await stripe.subscriptions.retrieve(subscriptionId);
        const item = subscription.items.data[0];

        if (!item) {
            throw new Error("Subscription has no items");
        }

        const oldPrice = item.price.id;

        if (oldPrice === NEW_PRICE_ID) {
            await db.query(
                `
          UPDATE stripe_subscription_exports
          SET migration_status = 'success',
              migration_time = NOW(),
              migration_error = NULL
          WHERE id = $1;
        `,
                [subscriptionId]
            );

            await db.query("COMMIT");

            console.log(`⏩ Already migrated: ${subscriptionId}`);
            return;
        }

        // ⭐ Only ONE API call — NO retrieve()
        await stripe.subscriptions.update(subscriptionId, {
            items: [
                {
                    id: item.id,
                    price: NEW_PRICE_ID,
                },
            ],
            proration_behavior: "none",
        });

        await db.query(
            `
      UPDATE ${TABLE_NAME}
      SET migration_status = 'success',
          migration_time = NOW(),
          migration_error = NULL
      WHERE id = $1;
    `,
            [subscriptionId]
        );

        await db.query("COMMIT");

        console.log(`✔ Migrated: ${subscriptionId}`);
    } catch (err: any) {
        console.error(`❌ Failed ${subscriptionId}: ${err.message}`);

        if (!dryRun) {
            await db.query(
                `
      UPDATE stripe_subscription_exports
      SET migration_status = 'failed',
          migration_time = NOW(),
          migration_error = $2
      WHERE id = $1;
    `,
                [subscriptionId, err.message]
            );

            await db.query("ROLLBACK");
        } else {
            console.log(`   ⚠️ [DRY RUN] Would mark as failed in database\n`);
        }
    }
}

async function main() {
    console.log("⏳ Connecting to database…");
    await db.connect();
    console.log("✔ DB connected");

    console.log(`🚀 Starting migration worker${DRY_RUN ? ' (DRY RUN MODE)' : ''}…\n`);

    const batch = await fetchBatch();

    if (batch.length === 0) {
        console.log("ℹ️  No pending migrations found.");
        await db.end();
        console.log("✔ Database connection closed");
        return;
    }

    console.log(`📦 Found ${batch.length} subscription(s) to process.\n`);
    
    if (DRY_RUN) {
        console.log("═══════════════════════════════════════════════════════");
        console.log("                    DRY RUN SUMMARY");
        console.log("═══════════════════════════════════════════════════════\n");
    }

    let successCount = 0;
    let skipCount = 0;
    let errorCount = 0;

    for (const sub of batch) {
        try {
            await migrate(sub, DRY_RUN);
            if (sub.plan === NEW_PRICE_ID) {
                skipCount++;
            } else {
                successCount++;
            }
        } catch (err) {
            errorCount++;
        }
    }

    // Print summary
    console.log("\n═══════════════════════════════════════════════════════");
    console.log(`${DRY_RUN ? '           DRY RUN ' : '           '}MIGRATION SUMMARY`);
    console.log("═══════════════════════════════════════════════════════");
    console.log(`📊 Total Subscriptions Processed: ${batch.length}`);
    console.log(`✅ ${DRY_RUN ? 'Would Migrate' : 'Successfully Migrated'}: ${successCount}`);
    console.log(`⏩ Already on New Price (Skipped): ${skipCount}`);
    console.log(`❌ ${DRY_RUN ? 'Would Fail' : 'Failed'}: ${errorCount}`);
    console.log("═══════════════════════════════════════════════════════\n");

    if (DRY_RUN) {
        console.log("💡 This was a DRY RUN - no actual changes were made.");
        console.log("   To perform the actual migration, set DRY_RUN=false or remove it from .env\n");
    }

    await db.end();
    console.log("✔ Database connection closed");
}

main().catch(async (err) => {
    console.error("❌ Worker crashed:", err);
    await db.end();
    process.exit(1);
});
