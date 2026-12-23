import fs from 'node:fs';
import path from 'node:path';
import sql from 'mssql';

for (const line of fs.readFileSync(path.join(process.cwd(), '.env.local'), 'utf8').split(/\r?\n/)) {
  const t = line.trim();
  if (!t || t.startsWith('#')) continue;
  const eq = t.indexOf('=');
  if (eq > 0 && !process.env[t.slice(0, eq).trim()]) {
    process.env[t.slice(0, eq).trim()] = t.slice(eq + 1).trim();
  }
}

const pool = await sql.connect({
  server: process.env.DB_SERVER,
  database: process.env.DB_DATABASE,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  port: Number(process.env.DB_PORT || 1433),
  options: { encrypt: false, trustServerCertificate: true },
});

const r = await pool.request().query(`
  SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE, CHARACTER_MAXIMUM_LENGTH AS MAX_LEN, IS_NULLABLE
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = 'dbo'
    AND (
      TABLE_NAME IN ('ProductMedia', 'ExchangeDetails')
      OR (TABLE_NAME = 'Users' AND COLUMN_NAME = 'AvatarUrl')
    )
  ORDER BY TABLE_NAME, ORDINAL_POSITION
`);
console.table(r.recordset);
await pool.close();
