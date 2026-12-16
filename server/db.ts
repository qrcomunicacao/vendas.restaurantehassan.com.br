import Database from 'better-sqlite3';
import fs from 'fs';
import mysql from 'mysql2/promise';
import path from 'path';
import type {
  DashboardFilters,
  DashboardPayload,
  ImportRecord,
  SaleRowInput,
  SystemStatus,
  UserRecord,
} from './types.ts';

type EngineType = 'mysql' | 'sqlite';

interface DbState {
  engine: EngineType;
  mysqlPool: mysql.Pool | null;
  sqliteDb: Database.Database | null;
  hostingerConfigured: boolean;
  connected: boolean;
  errorMessage?: string;
}

const state: DbState = {
  engine: 'sqlite',
  mysqlPool: null,
  sqliteDb: null,
  hostingerConfigured: false,
  connected: false,
};

function isMysqlConfigured(): boolean {
  return Boolean(
    process.env.MYSQL_HOST?.trim() &&
      process.env.MYSQL_DATABASE?.trim() &&
      process.env.MYSQL_USER?.trim() &&
      process.env.MYSQL_PASSWORD !== undefined &&
      process.env.MYSQL_PASSWORD !== ''
  );
}

async function initMysqlSchema(pool: mysql.Pool): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      email VARCHAR(190) NOT NULL UNIQUE,
      password_hash VARCHAR(255) NOT NULL,
      role VARCHAR(32) NOT NULL DEFAULT 'admin',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS imports (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      filename VARCHAR(255) NOT NULL,
      company_name VARCHAR(190) NOT NULL,
      period_start DATE NOT NULL,
      period_end DATE NOT NULL,
      row_count INT UNSIGNED NOT NULL,
      replaced_rows INT UNSIGNED NOT NULL DEFAULT 0,
      gross_cents BIGINT NOT NULL,
      discount_cents BIGINT NOT NULL,
      surcharge_cents BIGINT NOT NULL DEFAULT 0,
      net_cents BIGINT NOT NULL,
      service_fee_cents BIGINT NOT NULL,
      total_cents BIGINT NOT NULL,
      divergence_cents BIGINT NOT NULL DEFAULT 0,
      status VARCHAR(32) NOT NULL DEFAULT 'completed',
      imported_by VARCHAR(190) NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS sales (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      import_id INT UNSIGNED NOT NULL,
      sale_date DATE NOT NULL,
      product_code VARCHAR(64) NOT NULL DEFAULT '',
      product_name VARCHAR(255) NOT NULL,
      seller_name VARCHAR(190) NOT NULL,
      table_number VARCHAR(64) NOT NULL DEFAULT '',
      unit VARCHAR(24) NOT NULL DEFAULT 'un',
      quantity_millis BIGINT NOT NULL,
      gross_cents BIGINT NOT NULL,
      discount_cents BIGINT NOT NULL,
      surcharge_cents BIGINT NOT NULL DEFAULT 0,
      net_cents BIGINT NOT NULL,
      service_fee_cents BIGINT NOT NULL,
      total_cents BIGINT NOT NULL,
      INDEX idx_sales_date (sale_date),
      INDEX idx_sales_seller (seller_name),
      INDEX idx_sales_product (product_name),
      INDEX idx_sales_import (import_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS import_lock (
      id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
      locked_by VARCHAR(190) NULL,
      locked_at DATETIME NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(
    `INSERT IGNORE INTO import_lock (id, locked_by, locked_at) VALUES (1, NULL, NULL)`
  );
}

function initSqliteDb(): Database.Database {
  const dataDir = path.resolve(process.cwd(), '.local_data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  const dbPath = path.join(dataDir, 'qrfood_preview.db');
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'admin',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS imports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      filename TEXT NOT NULL,
      company_name TEXT NOT NULL,
      period_start TEXT NOT NULL,
      period_end TEXT NOT NULL,
      row_count INTEGER NOT NULL,
      replaced_rows INTEGER NOT NULL DEFAULT 0,
      gross_cents INTEGER NOT NULL,
      discount_cents INTEGER NOT NULL,
      surcharge_cents INTEGER NOT NULL DEFAULT 0,
      net_cents INTEGER NOT NULL,
      service_fee_cents INTEGER NOT NULL,
      total_cents INTEGER NOT NULL,
      divergence_cents INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'completed',
      imported_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sales (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      import_id INTEGER NOT NULL,
      sale_date TEXT NOT NULL,
      product_code TEXT NOT NULL DEFAULT '',
      product_name TEXT NOT NULL,
      seller_name TEXT NOT NULL,
      table_number TEXT NOT NULL DEFAULT '',
      unit TEXT NOT NULL DEFAULT 'un',
      quantity_millis INTEGER NOT NULL,
      gross_cents INTEGER NOT NULL,
      discount_cents INTEGER NOT NULL,
      surcharge_cents INTEGER NOT NULL DEFAULT 0,
      net_cents INTEGER NOT NULL,
      service_fee_cents INTEGER NOT NULL,
      total_cents INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_sales_date ON sales(sale_date);
    CREATE INDEX IF NOT EXISTS idx_sales_seller ON sales(seller_name);
    CREATE INDEX IF NOT EXISTS idx_sales_product ON sales(product_name);
    CREATE INDEX IF NOT EXISTS idx_sales_import ON sales(import_id);

    CREATE TABLE IF NOT EXISTS import_lock (
      id INTEGER PRIMARY KEY,
      locked_by TEXT NULL,
      locked_at TEXT NULL
    );

    INSERT OR IGNORE INTO import_lock (id, locked_by, locked_at) VALUES (1, NULL, NULL);
  `);

  return db;
}

export async function initializeDatabase(): Promise<void> {
  state.hostingerConfigured = isMysqlConfigured();

  if (state.mysqlPool) {
    try {
      await state.mysqlPool.end();
    } catch {
      // ignore close errors
    }
    state.mysqlPool = null;
  }

  if (state.hostingerConfigured) {
    try {
      const port = Number.parseInt(process.env.MYSQL_PORT || '3306', 10) || 3306;
      const useSsl = process.env.MYSQL_SSL === 'true';
      const pool = mysql.createPool({
        host: process.env.MYSQL_HOST!.trim(),
        port,
        database: process.env.MYSQL_DATABASE!.trim(),
        user: process.env.MYSQL_USER!.trim(),
        password: process.env.MYSQL_PASSWORD!,
        waitForConnections: true,
        connectionLimit: 8,
        queueLimit: 0,
        charset: 'utf8mb4',
        dateStrings: true,
        ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
      });

      await pool.query('SELECT 1');
      await initMysqlSchema(pool);

      state.mysqlPool = pool;
      state.engine = 'mysql';
      state.connected = true;
      state.errorMessage = undefined;
      return;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Falha ao conectar no MySQL da Hostinger.';
      state.engine = 'mysql';
      state.connected = false;
      state.errorMessage = msg;
      console.error('[DB] Hostinger MySQL connection error:', msg);
      return;
    }
  }

  // Preview mode fallback when Hostinger MySQL env vars are not set yet
  if (!state.sqliteDb) {
    state.sqliteDb = initSqliteDb();
  }
  state.engine = 'sqlite';
  state.connected = true;
  state.errorMessage = undefined;
}

function ensureConnected(): void {
  if (!state.connected) {
    throw new Error(
      state.errorMessage || 'Banco de dados MySQL da Hostinger indisponível no momento.'
    );
  }
}

async function queryAll<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  ensureConnected();
  if (state.engine === 'mysql' && state.mysqlPool) {
    const [rows] = await state.mysqlPool.query(sql, params);
    return rows as T[];
  }
  if (state.sqliteDb) {
    return state.sqliteDb.prepare(sql).all(...params) as T[];
  }
  throw new Error('Nenhum mecanismo de banco inicializado.');
}

async function queryOne<T>(sql: string, params: unknown[] = []): Promise<T | null> {
  const rows = await queryAll<T>(sql, params);
  return rows.length > 0 ? rows[0] : null;
}

async function executeRun(
  sql: string,
  params: unknown[] = []
): Promise<{ insertId: number; affectedRows: number }> {
  ensureConnected();
  if (state.engine === 'mysql' && state.mysqlPool) {
    const [result] = await state.mysqlPool.execute<mysql.ResultSetHeader>(
      sql,
      params as Array<string | number | boolean | null>
    );
    return {
      insertId: Number(result.insertId || 0),
      affectedRows: Number(result.affectedRows || 0),
    };
  }
  if (state.sqliteDb) {
    const info = state.sqliteDb.prepare(sql).run(...params);
    return {
      insertId: Number(info.lastInsertRowid || 0),
      affectedRows: Number(info.changes || 0),
    };
  }
  throw new Error('Nenhum mecanismo de banco inicializado.');
}

export async function getSystemStatus(): Promise<SystemStatus> {
  const restaurantName = process.env.RESTAURANT_NAME?.trim() || 'Hassan Cozinha Árabe';
  const reportCompany = process.env.REPORT_COMPANY?.trim() || 'HASSAN COZINHA ARABE';
  const setupKeyRequired = Boolean(process.env.SETUP_KEY && process.env.SETUP_KEY.trim().length > 0);

  if (state.hostingerConfigured && !state.connected) {
    return {
      mode: 'mysql_error',
      databaseLabel: `Hostinger MySQL (${process.env.MYSQL_HOST || ''})`,
      hostingerConfigured: true,
      connected: false,
      errorMessage: state.errorMessage,
      restaurantName,
      reportCompany,
      needsSetup: false,
      setupKeyRequired,
      totalSalesRows: 0,
      totalImports: 0,
    };
  }

  const userCountRow = await queryOne<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM users');
  const salesCountRow = await queryOne<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM sales');
  const importsCountRow = await queryOne<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM imports');

  return {
    mode: state.engine === 'mysql' ? 'hostinger_mysql' : 'local_preview',
    databaseLabel:
      state.engine === 'mysql'
        ? `Hostinger MySQL · ${process.env.MYSQL_DATABASE}`
        : 'Armazenamento local de pré-visualização (aguardando Secrets MySQL)',
    hostingerConfigured: state.hostingerConfigured,
    connected: true,
    restaurantName,
    reportCompany,
    needsSetup: Number(userCountRow?.cnt || 0) === 0,
    setupKeyRequired,
    totalSalesRows: Number(salesCountRow?.cnt || 0),
    totalImports: Number(importsCountRow?.cnt || 0),
  };
}

export async function getUsersCount(): Promise<number> {
  const row = await queryOne<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM users');
  return Number(row?.cnt || 0);
}

export async function findUserByEmail(email: string): Promise<UserRecord | null> {
  return queryOne<UserRecord>(
    'SELECT id, email, password_hash, role, created_at FROM users WHERE LOWER(email) = LOWER(?) LIMIT 1',
    [email.trim()]
  );
}

export async function findUserById(id: number): Promise<UserRecord | null> {
  return queryOne<UserRecord>(
    'SELECT id, email, password_hash, role, created_at FROM users WHERE id = ? LIMIT 1',
    [id]
  );
}

export async function createFirstAdminUser(
  email: string,
  passwordHash: string
): Promise<UserRecord> {
  const existingCount = await getUsersCount();
  if (existingCount > 0) {
    throw new Error('O administrador inicial já foi configurado.');
  }

  const result = await executeRun(
    'INSERT INTO users (email, password_hash, role) VALUES (?, ?, ?)',
    [email.trim().toLowerCase(), passwordHash, 'admin']
  );

  const created = await findUserById(result.insertId);
  if (!created) {
    throw new Error('Falha ao criar usuário administrador.');
  }
  return created;
}

export async function countSalesInPeriod(
  periodStart: string,
  periodEnd: string
): Promise<number> {
  const row = await queryOne<{ cnt: number }>(
    'SELECT COUNT(*) AS cnt FROM sales WHERE sale_date BETWEEN ? AND ?',
    [periodStart, periodEnd]
  );
  return Number(row?.cnt || 0);
}

export interface CommitImportInput {
  filename: string;
  companyName: string;
  periodStart: string;
  periodEnd: string;
  rows: SaleRowInput[];
  grossCents: number;
  discountCents: number;
  surchargeCents: number;
  netCents: number;
  serviceFeeCents: number;
  totalCents: number;
  divergenceCents: number;
  importedBy: string;
}

export async function commitImportTransaction(
  input: CommitImportInput
): Promise<ImportRecord> {
  ensureConnected();

  if (state.engine === 'mysql' && state.mysqlPool) {
    const conn = await state.mysqlPool.getConnection();
    try {
      await conn.beginTransaction();

      // Acquire lock row
      const [lockRows] = await conn.query<mysql.RowDataPacket[]>(
        'SELECT locked_by FROM import_lock WHERE id = 1 FOR UPDATE'
      );
      if (lockRows.length > 0 && lockRows[0].locked_by) {
        throw new Error(`Outra importação está em andamento por ${lockRows[0].locked_by}.`);
      }

      await conn.execute(
        'UPDATE import_lock SET locked_by = ?, locked_at = NOW() WHERE id = 1',
        [input.importedBy]
      );

      const [countRows] = await conn.query<mysql.RowDataPacket[]>(
        'SELECT COUNT(*) AS cnt FROM sales WHERE sale_date BETWEEN ? AND ?',
        [input.periodStart, input.periodEnd]
      );
      const replacedRows = Number(countRows[0]?.cnt || 0);

      await conn.execute('DELETE FROM sales WHERE sale_date BETWEEN ? AND ?', [
        input.periodStart,
        input.periodEnd,
      ]);

      const [importResult] = await conn.execute<mysql.ResultSetHeader>(
        `INSERT INTO imports (
          filename, company_name, period_start, period_end,
          row_count, replaced_rows, gross_cents, discount_cents,
          surcharge_cents, net_cents, service_fee_cents, total_cents,
          divergence_cents, status, imported_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          input.filename,
          input.companyName,
          input.periodStart,
          input.periodEnd,
          input.rows.length,
          replacedRows,
          input.grossCents,
          input.discountCents,
          input.surchargeCents,
          input.netCents,
          input.serviceFeeCents,
          input.totalCents,
          input.divergenceCents,
          'completed',
          input.importedBy,
        ]
      );

      const importId = Number(importResult.insertId);
      const chunkSize = 500;
      for (let i = 0; i < input.rows.length; i += chunkSize) {
        const chunk = input.rows.slice(i, i + chunkSize);
        const placeholders = chunk
          .map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
          .join(', ');
        const values: unknown[] = [];
        for (const r of chunk) {
          values.push(
            importId,
            r.sale_date,
            r.product_code,
            r.product_name,
            r.seller_name,
            r.table_number,
            r.unit,
            r.quantity_millis,
            r.gross_cents,
            r.discount_cents,
            r.surcharge_cents,
            r.net_cents,
            r.service_fee_cents,
            r.total_cents
          );
        }
        await conn.query(
          `INSERT INTO sales (
            import_id, sale_date, product_code, product_name,
            seller_name, table_number, unit, quantity_millis,
            gross_cents, discount_cents, surcharge_cents,
            net_cents, service_fee_cents, total_cents
          ) VALUES ${placeholders}`,
          values
        );
      }

      await conn.execute(
        'UPDATE import_lock SET locked_by = NULL, locked_at = NULL WHERE id = 1'
      );

      await conn.commit();

      const [insertedImports] = await conn.query<mysql.RowDataPacket[]>(
        'SELECT * FROM imports WHERE id = ? LIMIT 1',
        [importId]
      );
      return insertedImports[0] as ImportRecord;
    } catch (err) {
      await conn.rollback();
      try {
        await conn.execute(
          'UPDATE import_lock SET locked_by = NULL, locked_at = NULL WHERE id = 1'
        );
      } catch {
        // ignore cleanup failure
      }
      throw err;
    } finally {
      conn.release();
    }
  }

  if (state.sqliteDb) {
    const db = state.sqliteDb;
    const runTx = db.transaction(() => {
      const lock = db
        .prepare('SELECT locked_by FROM import_lock WHERE id = 1')
        .get() as { locked_by: string | null } | undefined;
      if (lock?.locked_by) {
        throw new Error(`Outra importação está em andamento por ${lock.locked_by}.`);
      }

      db.prepare(
        "UPDATE import_lock SET locked_by = ?, locked_at = datetime('now') WHERE id = 1"
      ).run(input.importedBy);

      const countRow = db
        .prepare('SELECT COUNT(*) AS cnt FROM sales WHERE sale_date BETWEEN ? AND ?')
        .get(input.periodStart, input.periodEnd) as { cnt: number };
      const replacedRows = Number(countRow?.cnt || 0);

      db.prepare('DELETE FROM sales WHERE sale_date BETWEEN ? AND ?').run(
        input.periodStart,
        input.periodEnd
      );

      const impRes = db
        .prepare(
          `INSERT INTO imports (
            filename, company_name, period_start, period_end,
            row_count, replaced_rows, gross_cents, discount_cents,
            surcharge_cents, net_cents, service_fee_cents, total_cents,
            divergence_cents, status, imported_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          input.filename,
          input.companyName,
          input.periodStart,
          input.periodEnd,
          input.rows.length,
          replacedRows,
          input.grossCents,
          input.discountCents,
          input.surchargeCents,
          input.netCents,
          input.serviceFeeCents,
          input.totalCents,
          input.divergenceCents,
          'completed',
          input.importedBy
        );

      const importId = Number(impRes.lastInsertRowid);
      const insertSale = db.prepare(
        `INSERT INTO sales (
          import_id, sale_date, product_code, product_name,
          seller_name, table_number, unit, quantity_millis,
          gross_cents, discount_cents, surcharge_cents,
          net_cents, service_fee_cents, total_cents
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      for (const r of input.rows) {
        insertSale.run(
          importId,
          r.sale_date,
          r.product_code,
          r.product_name,
          r.seller_name,
          r.table_number,
          r.unit,
          r.quantity_millis,
          r.gross_cents,
          r.discount_cents,
          r.surcharge_cents,
          r.net_cents,
          r.service_fee_cents,
          r.total_cents
        );
      }

      db.prepare('UPDATE import_lock SET locked_by = NULL, locked_at = NULL WHERE id = 1').run();
      return db.prepare('SELECT * FROM imports WHERE id = ? LIMIT 1').get(importId) as ImportRecord;
    });

    return runTx();
  }

  throw new Error('Banco de dados não inicializado.');
}

export async function getImportHistory(limit = 100): Promise<ImportRecord[]> {
  return queryAll<ImportRecord>(
    'SELECT * FROM imports ORDER BY id DESC LIMIT ?',
    [limit]
  );
}

function buildWhereClause(filters: DashboardFilters): {
  whereSql: string;
  params: unknown[];
} {
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (filters.startDate) {
    clauses.push('sale_date >= ?');
    params.push(filters.startDate);
  }
  if (filters.endDate) {
    clauses.push('sale_date <= ?');
    params.push(filters.endDate);
  }
  if (filters.seller) {
    clauses.push('seller_name = ?');
    params.push(filters.seller);
  }
  if (filters.product) {
    clauses.push('product_name = ?');
    params.push(filters.product);
  }
  if (filters.search) {
    const like = `%${filters.search.trim()}%`;
    clauses.push('(product_name LIKE ? OR seller_name LIKE ? OR product_code LIKE ?)');
    params.push(like, like, like);
  }

  return {
    whereSql: clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '',
    params,
  };
}

export async function getDashboardData(
  filters: DashboardFilters
): Promise<DashboardPayload> {
  const { whereSql, params } = buildWhereClause(filters);

  const summaryRow = await queryOne<{
    rowCount: number;
    grossCents: number;
    discountCents: number;
    surchargeCents: number;
    netCents: number;
    serviceFeeCents: number;
    totalCents: number;
    activeDays: number;
  }>(
    `SELECT
      COUNT(*) AS rowCount,
      COALESCE(SUM(gross_cents), 0) AS grossCents,
      COALESCE(SUM(discount_cents), 0) AS discountCents,
      COALESCE(SUM(surcharge_cents), 0) AS surchargeCents,
      COALESCE(SUM(net_cents), 0) AS netCents,
      COALESCE(SUM(service_fee_cents), 0) AS serviceFeeCents,
      COALESCE(SUM(total_cents), 0) AS totalCents,
      COUNT(DISTINCT sale_date) AS activeDays
     FROM sales ${whereSql}`,
    params
  );

  const unitsRows = await queryAll<{ unit: string; quantityMillis: number }>(
    `SELECT unit, COALESCE(SUM(quantity_millis), 0) AS quantityMillis
     FROM sales ${whereSql}
     GROUP BY unit
     ORDER BY quantityMillis DESC`,
    params
  );

  const boundsRow = await queryOne<{
    minDate: string | null;
    maxDate: string | null;
  }>('SELECT MIN(sale_date) AS minDate, MAX(sale_date) AS maxDate FROM sales');

  const sellerOptionsRows = await queryAll<{ seller_name: string }>(
    'SELECT DISTINCT seller_name FROM sales ORDER BY seller_name ASC'
  );
  const productOptionsRows = await queryAll<{ product_name: string }>(
    'SELECT DISTINCT product_name FROM sales ORDER BY product_name ASC'
  );

  const monthExpr =
    state.engine === 'mysql' ? "DATE_FORMAT(sale_date, '%Y-%m')" : "strftime('%Y-%m', sale_date)";

  const monthlyRows = await queryAll<{
    month: string;
    rowCount: number;
    grossCents: number;
    discountCents: number;
    surchargeCents: number;
    netCents: number;
    serviceFeeCents: number;
    totalCents: number;
  }>(
    `SELECT
      ${monthExpr} AS month,
      COUNT(*) AS rowCount,
      COALESCE(SUM(gross_cents), 0) AS grossCents,
      COALESCE(SUM(discount_cents), 0) AS discountCents,
      COALESCE(SUM(surcharge_cents), 0) AS surchargeCents,
      COALESCE(SUM(net_cents), 0) AS netCents,
      COALESCE(SUM(service_fee_cents), 0) AS serviceFeeCents,
      COALESCE(SUM(total_cents), 0) AS totalCents
     FROM sales ${whereSql}
     GROUP BY ${monthExpr}
     ORDER BY month ASC`,
    params
  );

  // Last 31 days with transactions (respecting active filters)
  const dailyDesc = await queryAll<{
    date: string;
    rowCount: number;
    grossCents: number;
    netCents: number;
    serviceFeeCents: number;
    totalCents: number;
  }>(
    `SELECT
      sale_date AS date,
      COUNT(*) AS rowCount,
      COALESCE(SUM(gross_cents), 0) AS grossCents,
      COALESCE(SUM(net_cents), 0) AS netCents,
      COALESCE(SUM(service_fee_cents), 0) AS serviceFeeCents,
      COALESCE(SUM(total_cents), 0) AS totalCents
     FROM sales ${whereSql}
     GROUP BY sale_date
     ORDER BY sale_date DESC
     LIMIT 31`,
    params
  );

  const weekdayExpr =
    state.engine === 'mysql'
      ? '(DAYOFWEEK(sale_date) - 1)'
      : "CAST(strftime('%w', sale_date) AS INTEGER)";

  const weekdayRowsRaw = await queryAll<{
    weekdayIndex: number;
    rowCount: number;
    grossCents: number;
    netCents: number;
    serviceFeeCents: number;
    totalCents: number;
  }>(
    `SELECT
      ${weekdayExpr} AS weekdayIndex,
      COUNT(*) AS rowCount,
      COALESCE(SUM(gross_cents), 0) AS grossCents,
      COALESCE(SUM(net_cents), 0) AS netCents,
      COALESCE(SUM(service_fee_cents), 0) AS serviceFeeCents,
      COALESCE(SUM(total_cents), 0) AS totalCents
     FROM sales ${whereSql}
     GROUP BY ${weekdayExpr}`,
    params
  );

  const weekdayLabels = [
    'Domingo',
    'Segunda',
    'Terça',
    'Quarta',
    'Quinta',
    'Sexta',
    'Sábado',
  ];
  const weekdayMap = new Map(weekdayRowsRaw.map((r) => [Number(r.weekdayIndex), r]));
  // Order Monday -> Sunday (1..6, 0)
  const weekdayOrder = [1, 2, 3, 4, 5, 6, 0];
  const weekdays = weekdayOrder.map((idx) => {
    const found = weekdayMap.get(idx);
    return {
      weekdayIndex: idx,
      label: weekdayLabels[idx],
      rowCount: Number(found?.rowCount || 0),
      grossCents: Number(found?.grossCents || 0),
      netCents: Number(found?.netCents || 0),
      serviceFeeCents: Number(found?.serviceFeeCents || 0),
      totalCents: Number(found?.totalCents || 0),
    };
  });

  const topProducts = await queryAll<{
    productCode: string;
    productName: string;
    unit: string;
    quantityMillis: number;
    rowCount: number;
    grossCents: number;
    discountCents: number;
    surchargeCents: number;
    netCents: number;
    serviceFeeCents: number;
    totalCents: number;
  }>(
    `SELECT
      product_code AS productCode,
      product_name AS productName,
      unit,
      COALESCE(SUM(quantity_millis), 0) AS quantityMillis,
      COUNT(*) AS rowCount,
      COALESCE(SUM(gross_cents), 0) AS grossCents,
      COALESCE(SUM(discount_cents), 0) AS discountCents,
      COALESCE(SUM(surcharge_cents), 0) AS surchargeCents,
      COALESCE(SUM(net_cents), 0) AS netCents,
      COALESCE(SUM(service_fee_cents), 0) AS serviceFeeCents,
      COALESCE(SUM(total_cents), 0) AS totalCents
     FROM sales ${whereSql}
     GROUP BY product_code, product_name, unit
     ORDER BY netCents DESC
     LIMIT 250`,
    params
  );

  const sellers = await queryAll<{
    sellerName: string;
    rowCount: number;
    quantityMillis: number;
    grossCents: number;
    discountCents: number;
    surchargeCents: number;
    netCents: number;
    serviceFeeCents: number;
    totalCents: number;
  }>(
    `SELECT
      seller_name AS sellerName,
      COUNT(*) AS rowCount,
      COALESCE(SUM(quantity_millis), 0) AS quantityMillis,
      COALESCE(SUM(gross_cents), 0) AS grossCents,
      COALESCE(SUM(discount_cents), 0) AS discountCents,
      COALESCE(SUM(surcharge_cents), 0) AS surchargeCents,
      COALESCE(SUM(net_cents), 0) AS netCents,
      COALESCE(SUM(service_fee_cents), 0) AS serviceFeeCents,
      COALESCE(SUM(total_cents), 0) AS totalCents
     FROM sales ${whereSql}
     GROUP BY seller_name
     ORDER BY netCents DESC`,
    params
  );

  return {
    summary: {
      rowCount: Number(summaryRow?.rowCount || 0),
      grossCents: Number(summaryRow?.grossCents || 0),
      discountCents: Number(summaryRow?.discountCents || 0),
      surchargeCents: Number(summaryRow?.surchargeCents || 0),
      netCents: Number(summaryRow?.netCents || 0),
      serviceFeeCents: Number(summaryRow?.serviceFeeCents || 0),
      totalCents: Number(summaryRow?.totalCents || 0),
      activeDays: Number(summaryRow?.activeDays || 0),
      unitsBreakdown: unitsRows.map((u) => ({
        unit: u.unit,
        quantityMillis: Number(u.quantityMillis),
      })),
    },
    dateBounds: {
      minDate: boundsRow?.minDate ? String(boundsRow.minDate).slice(0, 10) : null,
      maxDate: boundsRow?.maxDate ? String(boundsRow.maxDate).slice(0, 10) : null,
    },
    filterOptions: {
      sellers: sellerOptionsRows.map((s) => s.seller_name),
      products: productOptionsRows.map((p) => p.product_name),
    },
    monthly: monthlyRows.map((m) => ({
      month: m.month,
      rowCount: Number(m.rowCount),
      grossCents: Number(m.grossCents),
      discountCents: Number(m.discountCents),
      surchargeCents: Number(m.surchargeCents),
      netCents: Number(m.netCents),
      serviceFeeCents: Number(m.serviceFeeCents),
      totalCents: Number(m.totalCents),
    })),
    daily: dailyDesc
      .reverse()
      .map((d) => ({
        date: String(d.date).slice(0, 10),
        rowCount: Number(d.rowCount),
        grossCents: Number(d.grossCents),
        netCents: Number(d.netCents),
        serviceFeeCents: Number(d.serviceFeeCents),
        totalCents: Number(d.totalCents),
      })),
    weekdays,
    topProducts: topProducts.map((p) => ({
      productCode: p.productCode,
      productName: p.productName,
      unit: p.unit,
      quantityMillis: Number(p.quantityMillis),
      rowCount: Number(p.rowCount),
      grossCents: Number(p.grossCents),
      discountCents: Number(p.discountCents),
      surchargeCents: Number(p.surchargeCents),
      netCents: Number(p.netCents),
      serviceFeeCents: Number(p.serviceFeeCents),
      totalCents: Number(p.totalCents),
    })),
    sellers: sellers.map((s) => ({
      sellerName: s.sellerName,
      rowCount: Number(s.rowCount),
      quantityMillis: Number(s.quantityMillis),
      grossCents: Number(s.grossCents),
      discountCents: Number(s.discountCents),
      surchargeCents: Number(s.surchargeCents),
      netCents: Number(s.netCents),
      serviceFeeCents: Number(s.serviceFeeCents),
      totalCents: Number(s.totalCents),
    })),
  };
}
