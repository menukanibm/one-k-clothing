import fs from 'node:fs';
import path from 'node:path';
import sql from 'mssql';

// Load .env.local without extra deps
const envPath = path.join(process.cwd(), '.env.local');
if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim();
    if (!process.env[key]) process.env[key] = val;
  }
}

async function run() {
  const config = {
    server: process.env.DB_SERVER,
    database: process.env.DB_DATABASE,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    port: Number(process.env.DB_PORT || 1433),
    connectionTimeout: 20000,
    requestTimeout: 30000,
    options: {
      encrypt: false,
      trustServerCertificate: true,
    },
  };

  console.log(`Connecting to ${config.server} / ${config.database} ...`);
  const pool = await sql.connect(config);
  console.log('Connected successfully.\n');

  const tables = await pool.request().query(`
    SELECT TABLE_NAME, TABLE_TYPE
    FROM INFORMATION_SCHEMA.TABLES
    WHERE TABLE_SCHEMA = 'dbo'
    ORDER BY TABLE_NAME
  `);
  console.log('=== TABLES ===');
  console.table(tables.recordset);

  const cols = await pool.request().query(`
    SELECT
      c.TABLE_NAME,
      c.ORDINAL_POSITION,
      c.COLUMN_NAME,
      c.DATA_TYPE,
      c.CHARACTER_MAXIMUM_LENGTH AS MAX_LEN,
      c.NUMERIC_PRECISION AS PREC,
      c.NUMERIC_SCALE AS SCALE,
      c.IS_NULLABLE,
      c.COLUMN_DEFAULT,
      COLUMNPROPERTY(OBJECT_ID('dbo.' + c.TABLE_NAME), c.COLUMN_NAME, 'IsIdentity') AS IS_IDENTITY
    FROM INFORMATION_SCHEMA.COLUMNS c
    WHERE c.TABLE_SCHEMA = 'dbo'
    ORDER BY c.TABLE_NAME, c.ORDINAL_POSITION
  `);
  console.log('\n=== COLUMNS ===');
  console.table(cols.recordset);

  const checks = await pool.request().query(`
    SELECT
      t.name AS TABLE_NAME,
      cc.name AS CONSTRAINT_NAME,
      cc.definition AS CHECK_DEF
    FROM sys.check_constraints cc
    INNER JOIN sys.tables t ON cc.parent_object_id = t.object_id
    ORDER BY t.name, cc.name
  `);
  console.log('\n=== CHECK CONSTRAINTS ===');
  console.table(checks.recordset);

  const uniques = await pool.request().query(`
    SELECT
      tc.TABLE_NAME,
      tc.CONSTRAINT_TYPE,
      tc.CONSTRAINT_NAME,
      kcu.COLUMN_NAME
    FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS tc
    JOIN INFORMATION_SCHEMA.KEY_COLUMN_USAGE kcu
      ON tc.CONSTRAINT_NAME = kcu.CONSTRAINT_NAME
     AND tc.TABLE_SCHEMA = kcu.TABLE_SCHEMA
    WHERE tc.TABLE_SCHEMA = 'dbo'
    ORDER BY tc.TABLE_NAME, tc.CONSTRAINT_TYPE, kcu.ORDINAL_POSITION
  `);
  console.log('\n=== KEYS & CONSTRAINTS ===');
  console.table(uniques.recordset);

  const rowCounts = await pool.request().query(`
    SELECT
      t.name AS TABLE_NAME,
      SUM(p.rows) AS ROW_COUNT
    FROM sys.tables t
    JOIN sys.partitions p ON t.object_id = p.object_id AND p.index_id IN (0,1)
    GROUP BY t.name
    ORDER BY t.name
  `);
  console.log('\n=== ROW COUNTS ===');
  console.table(rowCounts.recordset);

  const roles = await pool.request().query(`SELECT * FROM dbo.Roles ORDER BY RoleID`);
  console.log('\n=== ROLES DATA ===');
  console.table(roles.recordset);

  const cats = await pool.request().query(`SELECT * FROM dbo.Categories ORDER BY CategoryID`);
  console.log('\n=== CATEGORIES DATA ===');
  console.table(cats.recordset);

  await pool.close();
}

run().catch((err) => {
  console.error('SCHEMA INSPECTION FAILED:', err.message);
  if (err.originalError) console.error('Original:', err.originalError.message);
  process.exit(1);
});
