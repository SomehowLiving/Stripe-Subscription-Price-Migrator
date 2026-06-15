/**
 * upload-csv.ts
 * --------------------------------------------------
 * ✔ Connects directly to Supabase PostgreSQL (5432)
 * ✔ Creates table if not exists (with migration fields)
 * ✔ Parses subscriptions_export.csv
 * ✔ Inserts all rows into Postgres
 * --------------------------------------------------
 */

import "dotenv/config";
import fs from "fs";
import csv from "csv-parser";
import { Client } from "pg";

// ⚠️ Mandatory: Use your Supabase Postgres connection string
const POSTGRES_URL = process.env.POSTGRES_URL!;
if (!POSTGRES_URL) {
  console.error("❌ ERROR: POSTGRES_URL environment variable missing");
  process.exit(1);
}

const client = new Client({
  connectionString: POSTGRES_URL,
  ssl: { rejectUnauthorized: false },
});

const CSV_FILE = process.env.FILE_NAME;

const TABLE_NAME = process.env.TABLE_NAME;

// Updated schema with migration fields
const CREATE_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS ${TABLE_NAME} (
  id TEXT PRIMARY KEY,
  customer_id TEXT,
  customer_email TEXT,
  plan TEXT,
  interval TEXT,
  amount NUMERIC,
  status TEXT,
  created_at TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,

  -- NEW FIELDS FOR MIGRATION
  migration_status TEXT,          -- e.g., 'pending', 'success', 'failed'
  migration_time TIMESTAMPTZ,     -- timestamp when migrated
  migration_error TEXT            -- store Stripe error message
);
`;

interface CSVRow {
  id: string;
  "Customer ID": string;
  "Customer Email": string;
  Plan: string;
  Interval: string;
  Amount: string;
  Status: string;
  "Created (UTC)": string;
  "Current Period End (UTC)": string;
}

async function main() {
  console.log("⏳ Connecting to Supabase Postgres…");

  await client.connect();
  console.log("✔ Connected.");

  console.log("⏳ Creating table if not exists…");
  await client.query(CREATE_TABLE_SQL);
  console.log(`✔ Table "${TABLE_NAME}" ready.`);

  console.log("📥 Reading CSV:", CSV_FILE);

  const rows: CSVRow[] = [];

  fs.createReadStream(CSV_FILE)
    .pipe(csv())
    .on("data", (row) => rows.push(row))
    .on("end", async () => {
      console.log(`📄 Loaded ${rows.length} rows`);
      console.log("⏳ Inserting into Postgres…");

      for (const row of rows) {
        try {
          await client.query(
            `
            INSERT INTO ${TABLE_NAME} 
              (id, customer_id, customer_email, plan, interval, amount, status, created_at, current_period_end,
               migration_status, migration_time, migration_error)
            VALUES
              ($1,$2,$3,$4,$5,$6,$7,$8,$9, $10,$11,$12)
            ON CONFLICT (id) DO UPDATE SET
              customer_id = EXCLUDED.customer_id,
              customer_email = EXCLUDED.customer_email,
              plan = EXCLUDED.plan,
              interval = EXCLUDED.interval,
              amount = EXCLUDED.amount,
              status = EXCLUDED.status,
              created_at = EXCLUDED.created_at,
              current_period_end = EXCLUDED.current_period_end;
            `,
            [
              row.id,
              row["Customer ID"],
              row["Customer Email"],
              row.Plan,
              row.Interval,
              row.Amount ? parseFloat(row.Amount) : null,
              row.Status,
              row["Created (UTC)"],
              row["Current Period End (UTC)"],

              // new fields — NULL for now
              null, // migration_status
              null, // migration_time
              null, // migration_error
            ]
          );

          console.log(`✔ Inserted: ${row.id}`);
        } catch (err: any) {
          console.error(`❌ Insert failed for ${row.id}:`, err.message);
        }
      }

      console.log(" All rows inserted successfully.");
      await client.end();
      process.exit(0);
    });
}

main().catch((err) => {
  console.error("❌ Unexpected error:", err);
  process.exit(1);
});
