import sql from 'mssql';

function getConfig() {
  const server = process.env.DB_SERVER;
  const database = process.env.DB_DATABASE;
  const user = process.env.DB_USER;
  const password = process.env.DB_PASSWORD;
  const port = Number(process.env.DB_PORT || 1433);

  if (!server || !database || !user || !password) {
    throw new Error(
      'Database environment variables are missing. Please check DB_SERVER, DB_DATABASE, DB_USER, and DB_PASSWORD in .env.local.'
    );
  }

  return {
    server,
    database,
    user,
    password,
    port,
    connectionTimeout: 20000,
    requestTimeout: 30000,
    options: {
      encrypt: false,
      trustServerCertificate: true,
      enableArithAbort: true,
    },
    pool: {
      max: 5,
      min: 0,
      idleTimeoutMillis: 30000,
      acquireTimeoutMillis: 20000,
    },
  };
}

const globalForSql = globalThis;

export async function getPool() {
  if (globalForSql.__onekSqlPool) {
    if (globalForSql.__onekSqlPool.connected) {
      return globalForSql.__onekSqlPool;
    }
    try {
      await globalForSql.__onekSqlPool.close();
    } catch {
      // ignore close errors on stale pool
    }
    globalForSql.__onekSqlPool = null;
  }

  if (globalForSql.__onekSqlPoolPromise) {
    return globalForSql.__onekSqlPoolPromise;
  }

  const pool = new sql.ConnectionPool(getConfig());
  pool.on('error', () => {
    globalForSql.__onekSqlPool = null;
    globalForSql.__onekSqlPoolPromise = null;
  });

  globalForSql.__onekSqlPoolPromise = pool
    .connect()
    .then((connectedPool) => {
      globalForSql.__onekSqlPool = connectedPool;
      globalForSql.__onekSqlPoolPromise = null;
      return connectedPool;
    })
    .catch((err) => {
      globalForSql.__onekSqlPool = null;
      globalForSql.__onekSqlPoolPromise = null;
      throw err;
    });

  return globalForSql.__onekSqlPoolPromise;
}

/**
 * Execute a callback inside a single SQL transaction.
 * Automatically rolls back on error and rethrows.
 */
export async function withTransaction(callback) {
  const pool = await getPool();
  const transaction = new sql.Transaction(pool);
  await transaction.begin();
  let rolledBack = false;

  try {
    const result = await callback(transaction);
    await transaction.commit();
    return result;
  } catch (err) {
    if (!rolledBack) {
      try {
        await transaction.rollback();
        rolledBack = true;
      } catch {
        // already rolled back by SQL Server
      }
    }
    throw err;
  }
}

export { sql };
