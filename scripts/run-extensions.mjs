import fs from 'node:fs';
import path from 'node:path';
import sql from 'mssql';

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

async function main() {
  const sqlScript = fs.readFileSync(
    path.join(process.cwd(), 'scripts', 'setup-extensions.sql'),
    'utf8'
  );

  const pool = await sql.connect({
    server: process.env.DB_SERVER,
    database: process.env.DB_DATABASE,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    port: Number(process.env.DB_PORT || 1433),
    connectionTimeout: 20000,
    requestTimeout: 30000,
    options: { encrypt: false, trustServerCertificate: true },
  });

  await pool.request().batch(sqlScript);

  const check = await pool.request().query(`
    SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES
    WHERE TABLE_SCHEMA = 'dbo' AND TABLE_NAME IN ('ShopSettings', 'OrderMeta', 'UserSecurity', 'ReturnMeta')
    ORDER BY TABLE_NAME
  `);
  console.log('Extension tables verified:', check.recordset.map((r) => r.TABLE_NAME));

  const settings = await pool.request().query(`SELECT SettingID, StoreName, SupervisorMaxDiscountPct, CashierMaxDiscountPct FROM dbo.ShopSettings`);
  console.log('ShopSettings row:', settings.recordset);

  await pool.close();
}

main().catch((err) => {
  console.error('Failed to run setup-extensions.sql:', err.message);
  process.exit(1);
});
