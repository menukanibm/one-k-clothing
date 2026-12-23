import fs from 'node:fs';
import path from 'node:path';
import sql from 'mssql';

const envPath = path.join(process.cwd(), '.env.local');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (!process.env[key]) process.env[key] = val;
  }
}

async function run() {
  const pool = await sql.connect({
    server: process.env.DB_SERVER,
    database: process.env.DB_DATABASE,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    port: Number(process.env.DB_PORT || 1433),
    options: { encrypt: false, trustServerCertificate: true },
  });

  const cols = await pool.request().query(`
    SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE, CHARACTER_MAXIMUM_LENGTH AS MAX_LEN, IS_NULLABLE, COLUMN_DEFAULT
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = 'dbo'
      AND TABLE_NAME IN ('Users', 'Roles', 'UserSecurity', 'EmailVerifications', 'AuthRateLimits')
    ORDER BY TABLE_NAME, ORDINAL_POSITION
  `);
  console.log('=== SCHEMA ===');
  console.table(cols.recordset);

  const roles = await pool.request().query('SELECT RoleID, RoleName FROM dbo.Roles ORDER BY RoleID');
  console.log('=== ROLES ===');
  console.table(roles.recordset);

  const users = await pool.request().query(`
    SELECT u.UserID, u.Email, r.RoleName, u.IsActive
    FROM dbo.Users u
    INNER JOIN dbo.Roles r ON u.RoleID = r.RoleID
    ORDER BY u.UserID
  `);
  console.log('=== EXISTING USERS (no hashes) ===');
  console.table(users.recordset);

  await pool.close();
}

run().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
