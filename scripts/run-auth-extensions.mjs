import fs from 'node:fs';
import path from 'node:path';
import sql from 'mssql';

const envPath = path.join(process.cwd(), '.env.local');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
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
  const script = fs.readFileSync(
    path.join(process.cwd(), 'scripts', 'setup-auth-extensions.sql'),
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

  await pool.request().batch(script);

  const check = await pool.request().query(`
    SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE, IS_NULLABLE
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = 'dbo'
      AND TABLE_NAME IN ('EmailVerifications', 'AuthRateLimits', 'UserSecurity')
    ORDER BY TABLE_NAME, ORDINAL_POSITION
  `);
  console.log('Verified auth extension schema:');
  console.table(check.recordset);

  await pool.close();
}

main().catch((err) => {
  console.error('Migration failed:', err.message);
  process.exit(1);
});
