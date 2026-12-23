import fs from 'node:fs';
import path from 'node:path';
import sql from 'mssql';

const envPath = path.join(process.cwd(), '.env.local');
for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
  const t = line.trim();
  if (!t || t.startsWith('#')) continue;
  const i = t.indexOf('=');
  if (i > 0 && !process.env[t.slice(0, i).trim()]) {
    process.env[t.slice(0, i).trim()] = t.slice(i + 1).trim();
  }
}

const shouldUpdate = process.argv.includes('--apply');

async function main() {
  const pool = await sql.connect({
    server: process.env.DB_SERVER,
    database: process.env.DB_DATABASE,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    port: Number(process.env.DB_PORT || 1433),
    options: { encrypt: false, trustServerCertificate: true },
  });

  const cols = await pool.request().query(`
    SELECT COLUMN_NAME, DATA_TYPE, CHARACTER_MAXIMUM_LENGTH AS MAX_LEN, IS_NULLABLE
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = 'dbo' AND TABLE_NAME = 'ShopSettings'
    ORDER BY ORDINAL_POSITION
  `);
  console.log('=== ShopSettings COLUMNS ===');
  console.table(cols.recordset);

  const before = await pool.request().query('SELECT SettingID, StoreName, Tagline, ReceiptFooter FROM dbo.ShopSettings');
  console.log('=== BEFORE ===');
  console.table(before.recordset);

  if (shouldUpdate) {
    const upd = await pool.request().query(`
      UPDATE dbo.ShopSettings
      SET StoreName = N'ONE-K',
          UpdatedAt = GETDATE()
      WHERE SettingID = 1
        AND (
          StoreName LIKE N'%K One%'
          OR StoreName LIKE N'%K-One%'
          OR StoreName LIKE N'%One K%'
          OR StoreName LIKE N'%ONE-K (%'
        );
      SELECT @@ROWCOUNT AS RowsUpdated;
    `);
    console.log('Rows updated:', upd.recordset[0]?.RowsUpdated);

    const after = await pool.request().query('SELECT SettingID, StoreName, Tagline, ReceiptFooter FROM dbo.ShopSettings');
    console.log('=== AFTER ===');
    console.table(after.recordset);
  }

  await pool.close();
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
