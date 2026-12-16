import Database from 'better-sqlite3';
import dns from 'dns/promises';
import fs from 'fs';
import mysql from 'mysql2/promise';
import net from 'net';
import path from 'path';
import { isInitialSeedAvailable, loadInitialSeedPayload } from './seedHassan.ts';
import type {
  DashboardFilters,
  DashboardPayload,
  ImportRecord,
  SaleRowInput,
  SystemStatus,
  UserRecord,
  UserRole,
} from './types.ts';

type EngineType = 'mysql' | 'sqlite';

interface DbState {
  engine: EngineType;
  mysqlPool: mysql.Pool | null;
  sqliteDb: Database.Database | null;
  hostingerConfigured: boolean;
  connected: boolean;
  errorMessage?: string;
  mysqlWarning?: string;
  outboundIp?: string;
}

const state: DbState = {
  engine: 'sqlite',
  mysqlPool: null,
  sqliteDb: null,
  hostingerConfigured: false,
  connected: false,
};

let schemaInitPromise: Promise<void> | null = null;
let seedInitPromise: Promise<void> | null = null;

function isMysqlConfigured(): boolean {
  return Boolean(
    process.env.MYSQL_HOST?.trim() &&
      process.env.MYSQL_DATABASE?.trim() &&
      process.env.MYSQL_USER?.trim() &&
      process.env.MYSQL_PASSWORD !== undefined &&
      process.env.MYSQL_PASSWORD !== ''
  );
}

async function ensureMysqlColumn(
  pool: mysql.Pool,
  table: string,
  column: string,
  alterSql: string
): Promise<void> {
  const [rows] = await pool.query<mysql.RowDataPacket[]>(
    `SELECT COUNT(*) AS cnt
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  if (Number(rows[0]?.cnt || 0) === 0) {
    await pool.query(alterSql);
  }
}

async function initMysqlSchema(pool: mysql.Pool): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(120) NOT NULL DEFAULT '',
      email VARCHAR(190) NOT NULL UNIQUE,
      password_hash VARCHAR(255) NOT NULL,
      role VARCHAR(32) NOT NULL DEFAULT 'admin',
      active TINYINT(1) NOT NULL DEFAULT 1,
      token_version INT UNSIGNED NOT NULL DEFAULT 1,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      last_login_at DATETIME NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await ensureMysqlColumn(
    pool,
    'users',
    'name',
    "ALTER TABLE users ADD COLUMN name VARCHAR(120) NOT NULL DEFAULT '' AFTER id"
  );
  await ensureMysqlColumn(
    pool,
    'users',
    'role',
    "ALTER TABLE users ADD COLUMN role VARCHAR(32) NOT NULL DEFAULT 'admin' AFTER password_hash"
  );
  await ensureMysqlColumn(
    pool,
    'users',
    'active',
    'ALTER TABLE users ADD COLUMN active TINYINT(1) NOT NULL DEFAULT 1 AFTER role'
  );
  await ensureMysqlColumn(
    pool,
    'users',
    'token_version',
    'ALTER TABLE users ADD COLUMN token_version INT UNSIGNED NOT NULL DEFAULT 1 AFTER active'
  );
  await ensureMysqlColumn(
    pool,
    'users',
    'created_at',
    'ALTER TABLE users ADD COLUMN created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP'
  );
  await ensureMysqlColumn(
    pool,
    'users',
    'last_login_at',
    'ALTER TABLE users ADD COLUMN last_login_at DATETIME NULL'
  );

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
      file_hash CHAR(64) NOT NULL DEFAULT '',
      status VARCHAR(32) NOT NULL DEFAULT 'completed',
      imported_by VARCHAR(190) NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await ensureMysqlColumn(
    pool,
    'imports',
    'file_hash',
    "ALTER TABLE imports ADD COLUMN file_hash CHAR(64) NOT NULL DEFAULT '' AFTER divergence_cents"
  );

  await pool.query(`
    CREATE TABLE IF NOT EXISTS sales (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      import_id INT UNSIGNED NOT NULL,
      sale_date DATE NOT NULL,
      product_code VARCHAR(64) NOT NULL DEFAULT '',
      product_name VARCHAR(255) NOT NULL,
      cfop VARCHAR(20) NOT NULL DEFAULT '',
      seller_name VARCHAR(190) NOT NULL,
      table_number VARCHAR(64) NOT NULL DEFAULT '',
      unit VARCHAR(24) NOT NULL DEFAULT 'un',
      quantity_millis BIGINT NOT NULL,
      unit_cents BIGINT NOT NULL DEFAULT 0,
      gross_cents BIGINT NOT NULL,
      discount_cents BIGINT NOT NULL,
      surcharge_cents BIGINT NOT NULL DEFAULT 0,
      net_cents BIGINT NOT NULL,
      service_fee_cents BIGINT NOT NULL,
      total_cents BIGINT NOT NULL,
      people INT NOT NULL DEFAULT 1,
      INDEX idx_sales_date (sale_date),
      INDEX idx_sales_seller (seller_name),
      INDEX idx_sales_product (product_name),
      INDEX idx_sales_import (import_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await ensureMysqlColumn(
    pool,
    'sales',
    'cfop',
    "ALTER TABLE sales ADD COLUMN cfop VARCHAR(20) NOT NULL DEFAULT '' AFTER product_name"
  );
  await ensureMysqlColumn(
    pool,
    'sales',
    'unit_cents',
    'ALTER TABLE sales ADD COLUMN unit_cents BIGINT NOT NULL DEFAULT 0 AFTER quantity_millis'
  );
  await ensureMysqlColumn(
    pool,
    'sales',
    'people',
    'ALTER TABLE sales ADD COLUMN people INT NOT NULL DEFAULT 1 AFTER total_cents'
  );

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

function ensureSqliteColumn(
  db: Database.Database,
  table: string,
  column: string,
  alterSql: string
): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(alterSql);
  }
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
      name TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'admin',
      active INTEGER NOT NULL DEFAULT 1,
      token_version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_login_at TEXT NULL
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
      file_hash TEXT NOT NULL DEFAULT '',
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
      cfop TEXT NOT NULL DEFAULT '',
      seller_name TEXT NOT NULL,
      table_number TEXT NOT NULL DEFAULT '',
      unit TEXT NOT NULL DEFAULT 'un',
      quantity_millis INTEGER NOT NULL,
      unit_cents INTEGER NOT NULL DEFAULT 0,
      gross_cents INTEGER NOT NULL,
      discount_cents INTEGER NOT NULL,
      surcharge_cents INTEGER NOT NULL DEFAULT 0,
      net_cents INTEGER NOT NULL,
      service_fee_cents INTEGER NOT NULL,
      total_cents INTEGER NOT NULL,
      people INTEGER NOT NULL DEFAULT 1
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

  ensureSqliteColumn(db, 'users', 'name', "ALTER TABLE users ADD COLUMN name TEXT NOT NULL DEFAULT ''");
  ensureSqliteColumn(db, 'users', 'active', 'ALTER TABLE users ADD COLUMN active INTEGER NOT NULL DEFAULT 1');
  ensureSqliteColumn(db, 'users', 'token_version', 'ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 1');
  ensureSqliteColumn(db, 'users', 'last_login_at', 'ALTER TABLE users ADD COLUMN last_login_at TEXT NULL');
  ensureSqliteColumn(db, 'imports', 'file_hash', "ALTER TABLE imports ADD COLUMN file_hash TEXT NOT NULL DEFAULT ''");
  ensureSqliteColumn(db, 'sales', 'cfop', "ALTER TABLE sales ADD COLUMN cfop TEXT NOT NULL DEFAULT ''");
  ensureSqliteColumn(db, 'sales', 'unit_cents', 'ALTER TABLE sales ADD COLUMN unit_cents INTEGER NOT NULL DEFAULT 0');
  ensureSqliteColumn(db, 'sales', 'people', 'ALTER TABLE sales ADD COLUMN people INTEGER NOT NULL DEFAULT 1');

  return db;
}

async function tryConnectMysqlHost(
  connectHost: string,
  originalHost: string,
  port: number,
  useSsl: boolean
): Promise<mysql.Pool> {
  // Pool sized for shared hosting per standard Section 4
  const pool = mysql.createPool({
    host: connectHost,
    port,
    database: process.env.MYSQL_DATABASE!.trim(),
    user: process.env.MYSQL_USER!.trim(),
    password: process.env.MYSQL_PASSWORD!,
    waitForConnections: true,
    connectionLimit: 5,
    maxIdle: 5,
    idleTimeout: 60000,
    queueLimit: 20,
    connectTimeout: 5000,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000,
    charset: 'utf8mb4',
    dateStrings: true,
    ...(useSsl
      ? {
          ssl: {
            rejectUnauthorized: false,
            ...(net.isIP(originalHost) === 0 ? { servername: originalHost } : {}),
          },
        }
      : {}),
  });

  try {
    await pool.query('SELECT 1');
    await initMysqlSchema(pool);
    return pool;
  } catch (err) {
    try {
      await pool.end();
    } catch {
      // ignore close errors
    }
    throw err;
  }
}

async function seedInitialHassanIfEmpty(): Promise<void> {
  if (!isInitialSeedAvailable()) return;
  if (seedInitPromise) {
    await seedInitPromise;
    return;
  }

  seedInitPromise = (async () => {
    try {
      const impRow = await queryOne<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM imports');
      const salesRow = await queryOne<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM sales');
      if (Number(impRow?.cnt || 0) === 0 && Number(salesRow?.cnt || 0) === 0) {
        const seed = loadInitialSeedPayload();
        await commitImportTransaction({
          filename: seed.filename,
          companyName: seed.companyName,
          periodStart: seed.periodStart,
          periodEnd: seed.periodEnd,
          rows: seed.rows,
          grossCents: seed.grossCents,
          discountCents: seed.discountCents,
          surchargeCents: seed.surchargeCents,
          netCents: seed.netCents,
          serviceFeeCents: seed.serviceFeeCents,
          totalCents: seed.totalCents,
          divergenceCents: seed.divergenceCents,
          fileHash: seed.fileHash,
          importedBy: 'base-inicial-hassan',
        });
      }
    } catch (err) {
      console.warn(
        '[Seed] Initial Hassan seed skipped:',
        err instanceof Error ? err.message : 'unknown error'
      );
    } finally {
      seedInitPromise = null;
    }
  })();

  await seedInitPromise;
}

export async function initializeDatabase(): Promise<void> {
  if (schemaInitPromise) {
    await schemaInitPromise;
    return;
  }

  schemaInitPromise = (async () => {
    state.hostingerConfigured = isMysqlConfigured();
    state.mysqlWarning = undefined;
    state.outboundIp = undefined;

    if (state.mysqlPool) {
      try {
        await state.mysqlPool.end();
      } catch {
        // ignore close errors
      }
      state.mysqlPool = null;
    }

    if (state.hostingerConfigured) {
      const rawHost = process.env.MYSQL_HOST!.trim();
      const port = Number.parseInt(process.env.MYSQL_PORT || '3306', 10) || 3306;
      const useSsl = process.env.MYSQL_SSL === 'true';

      const candidateHosts: string[] = [];
      if (net.isIP(rawHost) === 0) {
        try {
          const ipv4 = await dns.lookup(rawHost, { family: 4 });
          if (ipv4?.address) {
            candidateHosts.push(ipv4.address);
          }
        } catch {
          // ignore IPv4 lookup failure
        }
      }
      if (!candidateHosts.includes(rawHost)) {
        candidateHosts.push(rawHost);
      }

      let lastError: unknown = null;
      for (const candidate of candidateHosts) {
        try {
          const pool = await tryConnectMysqlHost(candidate, rawHost, port, useSsl);
          state.mysqlPool = pool;
          state.engine = 'mysql';
          state.connected = true;
          state.errorMessage = undefined;
          state.mysqlWarning = undefined;
          await seedInitialHassanIfEmpty();
          return;
        } catch (err) {
          lastError = err;
        }
      }

      const msg =
        lastError instanceof Error
          ? lastError.message
          : 'Falha ao conectar no MySQL da Hostinger.';
      const ipMatch = msg.match(/@'([^']+)'/);
      state.outboundIp = ipMatch ? ipMatch[1] : undefined;
      state.mysqlWarning = msg;
      state.errorMessage = undefined;
      console.warn('[DB] Hostinger MySQL unavailable, falling back to local preview:', msg);
    }

    if (!state.sqliteDb) {
      state.sqliteDb = initSqliteDb();
    }
    state.engine = 'sqlite';
    state.connected = true;
    state.errorMessage = undefined;
    await seedInitialHassanIfEmpty();
  })().finally(() => {
    schemaInitPromise = null;
  });

  await schemaInitPromise;
}

function ensureConnected(): void {
  if (!state.connected) {
    throw new Error(state.errorMessage || 'Banco de dados indisponível no momento.');
  }
}

async function queryAll<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  ensureConnected();
  if (state.engine === 'mysql' && state.mysqlPool) {
    const [rows] = await state.mysqlPool.execute(
      { sql, timeout: 5000 },
      params as Array<string | number | boolean | null>
    );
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
      { sql, timeout: 5000 },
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

  const userCountRow = await queryOne<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM users');
  const salesCountRow = await queryOne<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM sales');
  const importsCountRow = await queryOne<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM imports');

  return {
    mode: state.engine === 'mysql' ? 'hostinger_mysql' : 'local_preview',
    databaseLabel:
      state.engine === 'mysql'
        ? `Hostinger MySQL · ${process.env.MYSQL_DATABASE}`
        : state.mysqlWarning
        ? 'Banco local temporário (aguardando autorização MySQL Remoto Hostinger)'
        : 'Armazenamento local de pré-visualização (aguardando Secrets MySQL)',
    hostingerConfigured: state.hostingerConfigured,
    connected: true,
    mysqlWarning: state.mysqlWarning,
    outboundIp: state.outboundIp,
    restaurantName,
    reportCompany,
    needsSetup: Number(userCountRow?.cnt || 0) === 0,
    setupKeyRequired,
    totalSalesRows: Number(salesCountRow?.cnt || 0),
    totalImports: Number(importsCountRow?.cnt || 0),
    initialSeedAvailable: isInitialSeedAvailable(),
  };
}

export async function getUsersCount(): Promise<number> {
  const row = await queryOne<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM users');
  return Number(row?.cnt || 0);
}

export async function findUserByEmail(email: string): Promise<UserRecord | null> {
  return queryOne<UserRecord>(
    'SELECT id, name, email, password_hash, role, active, token_version, created_at, last_login_at FROM users WHERE LOWER(email) = LOWER(?) LIMIT 1',
    [email.trim()]
  );
}

export async function findUserById(id: number): Promise<UserRecord | null> {
  return queryOne<UserRecord>(
    'SELECT id, name, email, password_hash, role, active, token_version, created_at, last_login_at FROM users WHERE id = ? LIMIT 1',
    [id]
  );
}

export async function listAllUsers(): Promise<UserRecord[]> {
  return queryAll<UserRecord>(
    'SELECT id, name, email, password_hash, role, active, token_version, created_at, last_login_at FROM users ORDER BY id ASC'
  );
}

export async function createFirstAdminUser(
  name: string,
  email: string,
  passwordHash: string
): Promise<UserRecord> {
  ensureConnected();
  const cleanName = name.trim() || email.split('@')[0];
  const cleanEmail = email.trim().toLowerCase();

  if (state.engine === 'mysql' && state.mysqlPool) {
    const conn = await state.mysqlPool.getConnection();
    try {
      await conn.beginTransaction();
      const [rows] = await conn.query<mysql.RowDataPacket[]>(
        'SELECT COUNT(*) AS cnt FROM users FOR UPDATE'
      );
      if (Number(rows[0]?.cnt || 0) > 0) {
        throw new Error('O administrador inicial já foi configurado.');
      }
      const [res] = await conn.execute<mysql.ResultSetHeader>(
        'INSERT INTO users (name, email, password_hash, role, active, token_version) VALUES (?, ?, ?, ?, 1, 1)',
        [cleanName, cleanEmail, passwordHash, 'admin']
      );
      await conn.commit();
      const created = await findUserById(Number(res.insertId));
      if (!created) throw new Error('Falha ao criar administrador.');
      return created;
    } catch (err) {
      try {
        await conn.rollback();
      } catch {
        // ignore rollback error
      }
      throw err;
    } finally {
      conn.release();
    }
  }

  if (state.sqliteDb) {
    const db = state.sqliteDb;
    const tx = db.transaction(() => {
      const cnt = db.prepare('SELECT COUNT(*) AS cnt FROM users').get() as { cnt: number };
      if (Number(cnt?.cnt || 0) > 0) {
        throw new Error('O administrador inicial já foi configurado.');
      }
      const res = db
        .prepare(
          'INSERT INTO users (name, email, password_hash, role, active, token_version) VALUES (?, ?, ?, ?, 1, 1)'
        )
        .run(cleanName, cleanEmail, passwordHash, 'admin');
      return Number(res.lastInsertRowid);
    });
    const id = tx();
    const created = await findUserById(id);
    if (!created) throw new Error('Falha ao criar administrador.');
    return created;
  }

  throw new Error('Banco de dados indisponível.');
}

export async function createUserAccount(input: {
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
}): Promise<UserRecord> {
  const existing = await findUserByEmail(input.email);
  if (existing) {
    throw new Error('Já existe um usuário cadastrado com este e-mail.');
  }

  const res = await executeRun(
    'INSERT INTO users (name, email, password_hash, role, active, token_version) VALUES (?, ?, ?, ?, 1, 1)',
    [input.name.trim(), input.email.trim().toLowerCase(), input.passwordHash, input.role]
  );

  const created = await findUserById(res.insertId);
  if (!created) throw new Error('Falha ao criar usuário.');
  return created;
}

export async function updateUserAccount(
  id: number,
  updates: {
    name?: string;
    role?: UserRole;
    active?: boolean;
    passwordHash?: string;
    bumpTokenVersion?: boolean;
  }
): Promise<UserRecord> {
  const current = await findUserById(id);
  if (!current) {
    throw new Error('Usuário não encontrado.');
  }

  const nextName = updates.name !== undefined ? updates.name.trim() : current.name;
  const nextRole = updates.role !== undefined ? updates.role : current.role;
  const nextActive = updates.active !== undefined ? (updates.active ? 1 : 0) : current.active;
  const nextHash = updates.passwordHash !== undefined ? updates.passwordHash : current.password_hash;
  const nextTokenVersion =
    updates.bumpTokenVersion || updates.active === false || updates.role !== undefined
      ? Number(current.token_version || 1) + 1
      : Number(current.token_version || 1);

  if (current.role === 'admin' && Number(current.active) === 1) {
    const removingAdmin = nextRole !== 'admin' || nextActive !== 1;
    if (removingAdmin) {
      const adminsRow = await queryOne<{ cnt: number }>(
        "SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin' AND active = 1"
      );
      if (Number(adminsRow?.cnt || 0) <= 1) {
        throw new Error('Não é possível desativar ou rebaixar o último administrador ativo.');
      }
    }
  }

  await executeRun(
    'UPDATE users SET name = ?, role = ?, active = ?, password_hash = ?, token_version = ? WHERE id = ?',
    [nextName, nextRole, nextActive, nextHash, nextTokenVersion, id]
  );

  const updated = await findUserById(id);
  if (!updated) throw new Error('Falha ao atualizar usuário.');
  return updated;
}

export async function deleteUserAccount(id: number, actorId: number): Promise<void> {
  if (id === actorId) {
    throw new Error('Você não pode excluir a própria conta em uso.');
  }
  const target = await findUserById(id);
  if (!target) {
    throw new Error('Usuário não encontrado.');
  }
  if (target.role === 'admin' && Number(target.active) === 1) {
    const adminsRow = await queryOne<{ cnt: number }>(
      "SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin' AND active = 1"
    );
    if (Number(adminsRow?.cnt || 0) <= 1) {
      throw new Error('Não é possível excluir o último administrador ativo.');
    }
  }
  await executeRun('DELETE FROM users WHERE id = ?', [id]);
}

export async function recordUserLogin(id: number, upgradedHash?: string): Promise<void> {
  const nowSql = state.engine === 'mysql' ? 'NOW()' : "datetime('now')";
  if (upgradedHash) {
    await executeRun(
      `UPDATE users SET password_hash = ?, last_login_at = ${nowSql} WHERE id = ?`,
      [upgradedHash, id]
    );
  } else {
    await executeRun(`UPDATE users SET last_login_at = ${nowSql} WHERE id = ?`, [id]);
  }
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
  fileHash: string;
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
          divergence_cents, file_hash, status, imported_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
          input.fileHash,
          'completed',
          input.importedBy,
        ]
      );

      const importId = Number(importResult.insertId);
      const chunkSize = 1000;
      for (let i = 0; i < input.rows.length; i += chunkSize) {
        const chunk = input.rows.slice(i, i + chunkSize);
        const placeholders = chunk
          .map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
          .join(', ');
        const values: unknown[] = [];
        for (const r of chunk) {
          values.push(
            importId,
            r.sale_date,
            r.product_code,
            r.product_name,
            r.cfop || '',
            r.seller_name,
            r.table_number,
            r.unit,
            r.quantity_millis,
            r.unit_cents || 0,
            r.gross_cents,
            r.discount_cents,
            r.surcharge_cents,
            r.net_cents,
            r.service_fee_cents,
            r.total_cents,
            r.people || 1
          );
        }
        await conn.query(
          `INSERT INTO sales (
            import_id, sale_date, product_code, product_name, cfop,
            seller_name, table_number, unit, quantity_millis, unit_cents,
            gross_cents, discount_cents, surcharge_cents,
            net_cents, service_fee_cents, total_cents, people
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
      try {
        await conn.rollback();
      } catch {
        // ignore rollback error
      }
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
            divergence_cents, file_hash, status, imported_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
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
          input.fileHash,
          'completed',
          input.importedBy
        );

      const importId = Number(impRes.lastInsertRowid);
      const insertSale = db.prepare(
        `INSERT INTO sales (
          import_id, sale_date, product_code, product_name, cfop,
          seller_name, table_number, unit, quantity_millis, unit_cents,
          gross_cents, discount_cents, surcharge_cents,
          net_cents, service_fee_cents, total_cents, people
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      for (const r of input.rows) {
        insertSale.run(
          importId,
          r.sale_date,
          r.product_code,
          r.product_name,
          r.cfop || '',
          r.seller_name,
          r.table_number,
          r.unit,
          r.quantity_millis,
          r.unit_cents || 0,
          r.gross_cents,
          r.discount_cents,
          r.surcharge_cents,
          r.net_cents,
          r.service_fee_cents,
          r.total_cents,
          r.people || 1
        );
      }

      db.prepare('UPDATE import_lock SET locked_by = NULL, locked_at = NULL WHERE id = 1').run();
      return db.prepare('SELECT * FROM imports WHERE id = ? LIMIT 1').get(importId) as ImportRecord;
    });

    return runTx();
  }

  throw new Error('Banco de dados não inicializado.');
}

export async function restoreInitialHassanSeed(importedBy: string): Promise<ImportRecord> {
  const seed = loadInitialSeedPayload();
  return commitImportTransaction({
    filename: seed.filename,
    companyName: seed.companyName,
    periodStart: seed.periodStart,
    periodEnd: seed.periodEnd,
    rows: seed.rows,
    grossCents: seed.grossCents,
    discountCents: seed.discountCents,
    surchargeCents: seed.surchargeCents,
    netCents: seed.netCents,
    serviceFeeCents: seed.serviceFeeCents,
    totalCents: seed.totalCents,
    divergenceCents: seed.divergenceCents,
    fileHash: seed.fileHash,
    importedBy,
  });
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

export async function getSalesForExport(
  filters: DashboardFilters,
  limit = 50000
): Promise<SaleRowInput[]> {
  const { whereSql, params } = buildWhereClause(filters);
  return queryAll<SaleRowInput>(
    `SELECT sale_date, product_code, product_name, cfop, seller_name, table_number, unit,
            quantity_millis, unit_cents, gross_cents, discount_cents, surcharge_cents,
            net_cents, service_fee_cents, total_cents, people
     FROM sales ${whereSql}
     ORDER BY sale_date ASC, id ASC
     LIMIT ?`,
    [...params, limit]
  );
}

export async function getDashboardData(
  filters: DashboardFilters
): Promise<DashboardPayload> {
  const { whereSql, params } = buildWhereClause(filters);

  const summaryRow = await queryOne<{
    rowCount: number;
    productCodesCount: number;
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
      COUNT(DISTINCT product_code) AS productCodesCount,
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
      MAX(product_name) AS productName,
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
     GROUP BY product_code, unit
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
      productCodesCount: Number(summaryRow?.productCodesCount || 0),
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
