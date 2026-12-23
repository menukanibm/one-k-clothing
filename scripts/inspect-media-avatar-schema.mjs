import fs from 'node:fs';
import path from 'node:path';
import sql from 'mssql';

const envPath = path.join(process.cwd(), '.env.local');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq === -1) continue;
    const key = t.slice(0, eq).trim();
    const val = t.slice(eq + 1).trim();
    if (!process.env[key]) process.env[key] = val;
  }
}

async function main() {
  const pool = await sql.connect({
    server: process.env.DB_SERVER,
    database: process.env.DB_DATABASE,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    port: Number(process.env.DB_PORT || 1433),
    options: { encrypt: false, trustServerCertificate: true },
  });

  const tables = await pool.request().query(`
    SELECT TABLE_SCHEMA, TABLE_NAME
    FROM INFORMATION_SCHEMA.TABLES
    WHERE TABLE_TYPE = 'BASE TABLE'
    ORDER BY TABLE_SCHEMA, TABLE_NAME
  `);
  console.log('=== TABLES ===');
  console.table(tables.recordset);

  const cols = await pool.request().query(`
    SELECT
      TABLE_SCHEMA,
      TABLE_NAME,
      COLUMN_NAME,
      DATA_TYPE,
      CHARACTER_MAXIMUM_LENGTH AS MAX_LEN,
      NUMERIC_PRECISION AS PREC,
      NUMERIC_SCALE AS SCALE,
      IS_NULLABLE,
      COLUMN_DEFAULT
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_NAME IN ('Products', 'Users', 'ReturnsExchanges', 'ReturnMeta', 'Orders', 'OrderMeta', 'Categories')
    ORDER BY TABLE_SCHEMA, TABLE_NAME, ORDINAL_POSITION
  `);
  console.log('=== COLUMNS ===');
  console.table(cols.recordset);

  const cats = await pool.request().query('SELECT CategoryID, CategoryName FROM dbo.Categories ORDER BY CategoryID');
  console.log('=== CATEGORIES ===');
  console.table(cats.recordset);

  const checks = await pool.request().query(`
    SELECT t.name AS TABLE_NAME, cc.name AS CONSTRAINT_NAME, cc.definition
    FROM sys.check_constraints cc
    INNER JOIN sys.tables t ON cc.parent_object_id = t.object_id
    WHERE t.name IN ('ReturnsExchanges', 'Orders', 'InventoryLogs')
    ORDER BY t.name, cc.name
  `);
  console.log('=== CHECK CONSTRAINTS ===');
  console.table(checks.recordset);

  const rets = await pool.request().query(`
    SELECT ReturnID, OrderID, VariantID, Quantity, ReturnType, Status
    FROM dbo.ReturnsExchanges
    ORDER BY ReturnID
  `);
  console.log('=== EXISTING ReturnsExchanges ROWS ===');
  console.table(rets.recordset);

  await pool.close();
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
