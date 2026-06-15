# Quick Start Guide - PostgreSQL CSV Upload

## Prerequisites

- PostgreSQL installed and running
- Node.js and npm installed
- CSV file with migration data

## 5-Minute Setup

### 1. Install Dependencies

```bash
npm install
```

### 2. Setup Environment

```bash
# Copy environment template
cp .env.example .env

# Edit .env with your PostgreSQL credentials
# Default values work for local PostgreSQL installation
```

### 3. Create Database

```bash
createdb payment_migrations
```

### 4. Prepare CSV File

Create or place your `subscriptions_export.csv` file in this directory:

```csv
subscriptionId,customerId,oldPriceId,newPriceId,migratedAt,status
sub_1234567890,cus_ABC123,price_old,price_new,2024-01-15T10:30:00Z,success
```

### 5. Upload to PostgreSQL

```bash
npm run upload
```

## Expected Output

```
🔗 Connecting to PostgreSQL...
✅ Connected to PostgreSQL
📄 Reading CSV file: ./subscriptions_export.csv
✅ Parsed 3 records from CSV
📊 Detected columns: subscriptionId, customerId, oldPriceId, newPriceId, migratedAt, status
🔨 Creating table if not exists...
✅ Table 'subscription_migrations' ready
🔨 Creating indexes...
✅ Indexes created successfully
📤 Uploading 3 records to PostgreSQL...
✅ Successfully uploaded 3 records to PostgreSQL
📊 Table: subscription_migrations
🗄️  Database: payment_migrations
📈 Total records in database: 3
🔌 PostgreSQL connection closed
✨ Upload completed successfully
```

## Verify Upload

Connect to PostgreSQL and check the data:

```bash
psql -U postgres -d payment_migrations
```

```sql
-- View all records
SELECT * FROM subscription_migrations;

-- Count records
SELECT COUNT(*) FROM subscription_migrations;

-- View successful migrations
SELECT * FROM successful_migrations;

-- View statistics
SELECT * FROM migration_stats;
```

## Common Issues

### PostgreSQL Not Running

```bash
# Start PostgreSQL
brew services start postgresql  # macOS
sudo service postgresql start   # Linux
```

### Database Doesn't Exist

```bash
createdb payment_migrations
```

### Authentication Failed

Check your `.env` file:
- `PG_USER` should match your PostgreSQL username
- `PG_PASSWORD` should be correct
- Try: `psql -U postgres` to test connection

### CSV File Not Found

Ensure `subscriptions_export.csv` is in the migrations directory:

```bash
ls -la subscriptions_export.csv
```

## Next Steps

- View the full [README.md](./README.md) for detailed documentation
- Check [schema.sql](./schema.sql) for database schema details
- See example queries in the README
- Integrate with the main API endpoints

## Support

For detailed troubleshooting, see the main [README.md](./README.md) file.
