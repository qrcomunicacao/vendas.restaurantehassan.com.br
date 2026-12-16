import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  type AuthenticatedRequest,
  checkAccountLockout,
  clearFailedAttempts,
  hashPassword,
  recordFailedAttempt,
  requireAuth,
  requireRole,
  revokeAuthToken,
  signAuthToken,
  toPublicUser,
  verifyPasswordWithMigration,
  verifySetupKey,
} from './server/auth.ts';
import {
  generateSampleHassanCsv,
  parseGarcomWebCsv,
} from './server/csvParser.ts';
import {
  commitImportTransaction,
  countSalesInPeriod,
  createFirstAdminUser,
  createUserAccount,
  deleteUserAccount,
  findUserByEmail,
  findUserById,
  getDashboardData,
  getImportHistory,
  getSalesForExport,
  getSystemStatus,
  getUsersCount,
  initializeDatabase,
  listAllUsers,
  recordUserLogin,
  restoreInitialHassanSeed,
  updateUserAccount,
} from './server/db.ts';
import type {
  CsvPreviewSummary,
  DashboardFilters,
  SaleRowInput,
  UserRole,
} from './server/types.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isProd = process.env.NODE_ENV === 'production';

const MAX_CSV_BYTES = 15 * 1024 * 1024; // 15 MiB
const PREVIEW_TTL_MS = 20 * 60 * 1000; // 20 minutes
const VALID_ROLES: UserRole[] = ['admin', 'manager', 'viewer'];

interface StoredPreview {
  userId: number;
  summary: CsvPreviewSummary;
  rows: SaleRowInput[];
  expiresAt: number;
}

const previewStore = new Map<string, StoredPreview>();

function pruneExpiredPreviews(): void {
  const now = Date.now();
  for (const [id, entry] of previewStore.entries()) {
    if (entry.expiresAt < now) {
      previewStore.delete(id);
    }
  }
}

function summarizeUnits(
  rows: SaleRowInput[]
): Array<{ unit: string; quantityMillis: number }> {
  const map = new Map<string, number>();
  for (const r of rows) {
    map.set(r.unit, (map.get(r.unit) || 0) + r.quantity_millis);
  }
  return Array.from(map.entries())
    .map(([unit, quantityMillis]) => ({ unit, quantityMillis }))
    .sort((a, b) => b.quantityMillis - a.quantityMillis);
}

function normalizeClientIp(req: Request): string {
  let ip = req.ip || req.socket.remoteAddress || '0.0.0.0';
  if (ip.startsWith('::ffff:')) {
    ip = ip.slice(7);
  }
  const ipv4Port = ip.match(/^(\d+\.\d+\.\d+\.\d+):\d+$/);
  if (ipv4Port) {
    ip = ipv4Port[1];
  }
  return ip;
}

function parseDashboardFilters(query: Request['query']): DashboardFilters {
  return {
    startDate:
      typeof query.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(query.startDate)
        ? query.startDate
        : undefined,
    endDate:
      typeof query.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(query.endDate)
        ? query.endDate
        : undefined,
    seller:
      typeof query.seller === 'string' && query.seller.trim()
        ? query.seller.trim().slice(0, 190)
        : undefined,
    product:
      typeof query.product === 'string' && query.product.trim()
        ? query.product.trim().slice(0, 255)
        : undefined,
    search:
      typeof query.search === 'string' && query.search.trim()
        ? query.search.trim().slice(0, 120)
        : undefined,
  };
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[;"\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function formatCentsCsv(cents: number): string {
  return (cents / 100).toFixed(2).replace('.', ',');
}

function formatMillisCsv(millis: number): string {
  return (millis / 1000).toFixed(3).replace('.', ',');
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_CSV_BYTES },
});

async function startServer(): Promise<void> {
  await initializeDatabase();

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', ['loopback', 'linklocal', 'uniquelocal']);

  // Request ID correlation + global security headers
  app.use((req: Request, res: Response, next: NextFunction) => {
    const requestId = crypto.randomUUID();
    res.locals.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader(
      'Permissions-Policy',
      'geolocation=(), microphone=(), camera=(), payment=(), usb=()'
    );
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');

    const forwardedProto = req.headers['x-forwarded-proto'];
    if (req.secure || forwardedProto === 'https') {
      res.setHeader(
        'Strict-Transport-Security',
        'max-age=31536000; includeSubDomains'
      );
    }

    if (isProd) {
      res.setHeader(
        'Content-Security-Policy',
        [
          "default-src 'self'",
          "script-src 'self'",
          "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
          "font-src 'self' https://fonts.gstatic.com",
          "img-src 'self' data: blob:",
          "connect-src 'self'",
          "object-src 'none'",
          "base-uri 'self'",
          "form-action 'self'",
          "frame-ancestors 'self'",
        ].join('; ')
      );
    }

    if (req.path.startsWith('/api/')) {
      res.setHeader(
        'Cache-Control',
        'no-store, no-cache, must-revalidate, private'
      );
      res.setHeader('Pragma', 'no-cache');
    }

    next();
  });

  // Block dotfiles (.env, .git, etc.) and private attachment folders
  app.use((req: Request, res: Response, next: NextFunction) => {
    let decodedPath: string;
    try {
      decodedPath = decodeURIComponent(req.path);
    } catch {
      res.status(400).json({ error: 'Caminho inválido.' });
      return;
    }

    if (!isProd && decodedPath.startsWith('/node_modules/.vite/')) {
      next();
      return;
    }

    const segments = decodedPath.split('/').filter(Boolean);
    const hasForbiddenDotfile = segments.some(
      (seg) => seg.startsWith('.') && seg !== '.well-known'
    );
    const isPrivateAttachments =
      decodedPath === '/assets/aistudio' ||
      decodedPath.startsWith('/assets/aistudio/');

    if (hasForbiddenDotfile || isPrivateAttachments) {
      res.status(403).json({ error: 'Acesso proibido.' });
      return;
    }

    next();
  });

  // Strict 16kb body limit on authentication routes, 1mb on data routes
  app.use('/api/auth', express.json({ limit: '16kb' }));
  app.use(express.json({ limit: '1mb' }));

  // Clean JSON error handling for malformed or oversized JSON payloads
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err && typeof err === 'object' && 'status' in err) {
      const status = Number((err as { status?: number }).status || 400);
      const type = (err as { type?: string }).type;
      if (type === 'entity.too.large' || status === 413) {
        res.status(413).json({ error: 'Tamanho máximo do payload JSON excedido.' });
        return;
      }
      if (err instanceof SyntaxError || status === 400) {
        res.status(400).json({ error: 'JSON inválido na requisição.' });
        return;
      }
    }
    next(err);
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => normalizeClientIp(req),
    handler: (_req, res) => {
      res.status(429).json({
        error: 'Muitas tentativas seguidas. Aguarde alguns minutos e tente novamente.',
      });
    },
  });

  const writeLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 60,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => normalizeClientIp(req),
    handler: (_req, res) => {
      res.status(429).json({
        error: 'Limite temporário de requisições excedido. Aguarde um instante.',
      });
    },
  });

  // System & Hostinger MySQL status (never exposes secrets)
  app.get('/api/system/status', async (_req, res) => {
    try {
      const status = await getSystemStatus();
      res.json(status);
    } catch {
      res.status(500).json({ error: 'Erro ao consultar status do sistema.' });
    }
  });

  app.post('/api/system/reconnect', writeLimiter, async (_req, res) => {
    try {
      await initializeDatabase();
      const status = await getSystemStatus();
      res.json(status);
    } catch {
      res.status(500).json({ error: 'Erro ao reconectar ao banco de dados.' });
    }
  });

  // First-run atomic admin setup
  app.post('/api/auth/setup', authLimiter, async (req, res) => {
    const startNs = process.hrtime.bigint();
    let dbMs = 0;
    let hashMs = 0;

    try {
      const dbCountStart = process.hrtime.bigint();
      const userCount = await getUsersCount();
      dbMs += Number(process.hrtime.bigint() - dbCountStart) / 1e6;

      if (userCount > 0) {
        res.status(403).json({
          error: 'A configuração inicial já foi concluída e está bloqueada.',
        });
        return;
      }

      const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 120) : '';
      const email =
        typeof req.body?.email === 'string' ? req.body.email.trim().slice(0, 190) : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const setupKey = typeof req.body?.setupKey === 'string' ? req.body.setupKey : '';

      if (!verifySetupKey(setupKey)) {
        res.status(403).json({ error: 'Chave de instalação inválida.' });
        return;
      }

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: 'Informe um endereço de e-mail válido.' });
        return;
      }

      if (password.length < 12 || password.length > 128) {
        res.status(400).json({
          error: 'A senha do administrador deve ter entre 12 e 128 caracteres.',
        });
        return;
      }

      const hashStart = process.hrtime.bigint();
      const passwordHash = await hashPassword(password);
      hashMs = Number(process.hrtime.bigint() - hashStart) / 1e6;

      const dbCreateStart = process.hrtime.bigint();
      const created = await createFirstAdminUser(name, email, passwordHash);
      dbMs += Number(process.hrtime.bigint() - dbCreateStart) / 1e6;

      const token = signAuthToken({
        id: created.id,
        email: created.email,
        role: created.role,
        token_version: created.token_version,
      });

      const totalMs = Number(process.hrtime.bigint() - startNs) / 1e6;
      console.log(
        JSON.stringify({
          event: 'auth_setup',
          requestId: res.locals.requestId,
          status: 201,
          dbMs: Math.round(dbMs * 100) / 100,
          hashMs: Math.round(hashMs * 100) / 100,
          totalMs: Math.round(totalMs * 100) / 100,
        })
      );

      res.status(201).json({ token, user: toPublicUser(created) });
    } catch (err) {
      const msg =
        err instanceof Error && err.message.includes('configurado')
          ? err.message
          : 'Erro na configuração inicial.';
      res.status(400).json({ error: msg });
    }
  });

  // Email & password login (constant-time anti-enumeration + 2-layer lockout)
  app.post('/api/auth/login', authLimiter, async (req, res) => {
    const startNs = process.hrtime.bigint();
    let dbMs = 0;
    let hashMs = 0;

    try {
      const email =
        typeof req.body?.email === 'string' ? req.body.email.trim().slice(0, 190) : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!email || !password || password.length > 256) {
        res.status(400).json({ error: 'Preencha e-mail e senha.' });
        return;
      }

      const lockout = checkAccountLockout(email);
      if (lockout.blocked) {
        res.setHeader('Retry-After', String(lockout.retryAfterSec));
        res.status(429).json({
          error: `Conta temporariamente bloqueada por tentativas excessivas. Tente novamente em ${Math.ceil(
            lockout.retryAfterSec / 60
          )} minuto(s).`,
        });
        return;
      }

      const dbStart = process.hrtime.bigint();
      const user = await findUserByEmail(email);
      dbMs += Number(process.hrtime.bigint() - dbStart) / 1e6;

      const isActiveUser = Boolean(user && Number(user.active ?? 1) === 1);
      const targetHash = isActiveUser && user ? user.password_hash : null;

      const hashStart = process.hrtime.bigint();
      const check = await verifyPasswordWithMigration(password, targetHash);
      hashMs += Number(process.hrtime.bigint() - hashStart) / 1e6;

      if (!user || !isActiveUser || !check.valid) {
        recordFailedAttempt(email);
        const totalMs = Number(process.hrtime.bigint() - startNs) / 1e6;
        console.log(
          JSON.stringify({
            event: 'auth_login_failed',
            requestId: res.locals.requestId,
            status: 401,
            dbMs: Math.round(dbMs * 100) / 100,
            hashMs: Math.round(hashMs * 100) / 100,
            totalMs: Math.round(totalMs * 100) / 100,
          })
        );
        res.status(401).json({ error: 'Login ou senha incorretos.' });
        return;
      }

      clearFailedAttempts(email);

      let upgradedHash: string | undefined;
      if (check.needsRehash) {
        const rehashStart = process.hrtime.bigint();
        upgradedHash = await hashPassword(password);
        hashMs += Number(process.hrtime.bigint() - rehashStart) / 1e6;
      }

      const dbUpdateStart = process.hrtime.bigint();
      await recordUserLogin(user.id, upgradedHash);
      dbMs += Number(process.hrtime.bigint() - dbUpdateStart) / 1e6;

      const token = signAuthToken({
        id: user.id,
        email: user.email,
        role: user.role,
        token_version: Number(user.token_version || 1),
      });

      const totalMs = Number(process.hrtime.bigint() - startNs) / 1e6;
      console.log(
        JSON.stringify({
          event: 'auth_login_ok',
          requestId: res.locals.requestId,
          status: 200,
          dbMs: Math.round(dbMs * 100) / 100,
          hashMs: Math.round(hashMs * 100) / 100,
          totalMs: Math.round(totalMs * 100) / 100,
        })
      );

      res.json({ token, user: toPublicUser(user) });
    } catch {
      res.status(500).json({ error: 'Erro interno ao autenticar.' });
    }
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
    if (req.authToken) {
      revokeAuthToken(req.authToken);
    }
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.user });
  });

  app.post(
    '/api/auth/change-password',
    requireAuth,
    authLimiter,
    async (req: AuthenticatedRequest, res) => {
      try {
        const currentPassword =
          typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
        const newPassword =
          typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

        if (!currentPassword || !newPassword) {
          res.status(400).json({ error: 'Informe a senha atual e a nova senha.' });
          return;
        }
        if (newPassword.length < 12 || newPassword.length > 128) {
          res.status(400).json({
            error: 'A nova senha deve ter entre 12 e 128 caracteres.',
          });
          return;
        }

        const userRecord = await findUserById(req.user!.id);
        if (!userRecord) {
          res.status(401).json({ error: 'Sessão inválida.' });
          return;
        }

        const check = await verifyPasswordWithMigration(
          currentPassword,
          userRecord.password_hash
        );
        if (!check.valid) {
          res.status(401).json({ error: 'Senha atual incorreta.' });
          return;
        }

        const nextHash = await hashPassword(newPassword);
        const updated = await updateUserAccount(userRecord.id, {
          passwordHash: nextHash,
          bumpTokenVersion: true,
        });

        if (req.authToken) {
          revokeAuthToken(req.authToken);
        }

        const freshToken = signAuthToken({
          id: updated.id,
          email: updated.email,
          role: updated.role,
          token_version: updated.token_version,
        });

        res.json({
          ok: true,
          token: freshToken,
          user: toPublicUser(updated),
        });
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Erro ao alterar senha.',
        });
      }
    }
  );

  // User Management Routes (Admin only)
  app.get(
    '/api/users',
    requireAuth,
    requireRole(['admin']),
    async (_req, res) => {
      try {
        const users = await listAllUsers();
        res.json({ users: users.map(toPublicUser) });
      } catch {
        res.status(500).json({ error: 'Erro ao listar usuários.' });
      }
    }
  );

  app.post(
    '/api/users',
    requireAuth,
    requireRole(['admin']),
    writeLimiter,
    async (req, res) => {
      try {
        const name =
          typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 120) : '';
        const email =
          typeof req.body?.email === 'string' ? req.body.email.trim().slice(0, 190) : '';
        const password = typeof req.body?.password === 'string' ? req.body.password : '';
        const role = req.body?.role as UserRole;

        if (name.length < 2) {
          res.status(400).json({ error: 'Informe o nome do usuário (mínimo 2 caracteres).' });
          return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          res.status(400).json({ error: 'Informe um e-mail válido.' });
          return;
        }
        if (password.length < 12 || password.length > 128) {
          res.status(400).json({
            error: 'A senha deve ter entre 12 e 128 caracteres.',
          });
          return;
        }
        if (!VALID_ROLES.includes(role)) {
          res.status(400).json({ error: 'Perfil de acesso inválido.' });
          return;
        }

        const passwordHash = await hashPassword(password);
        const created = await createUserAccount({
          name,
          email,
          passwordHash,
          role,
        });

        res.status(201).json({ user: toPublicUser(created) });
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Erro ao criar usuário.',
        });
      }
    }
  );

  app.patch(
    '/api/users/:id',
    requireAuth,
    requireRole(['admin']),
    writeLimiter,
    async (req: AuthenticatedRequest, res) => {
      try {
        const targetId = Number.parseInt(req.params.id, 10);
        if (!Number.isFinite(targetId) || targetId <= 0) {
          res.status(400).json({ error: 'Identificador de usuário inválido.' });
          return;
        }

        const updates: {
          name?: string;
          role?: UserRole;
          active?: boolean;
          passwordHash?: string;
          bumpTokenVersion?: boolean;
        } = {};

        if (req.body?.name !== undefined) {
          if (typeof req.body.name !== 'string' || req.body.name.trim().length < 2) {
            res.status(400).json({ error: 'Nome inválido (mínimo 2 caracteres).' });
            return;
          }
          updates.name = req.body.name.trim().slice(0, 120);
        }

        if (req.body?.role !== undefined) {
          if (!VALID_ROLES.includes(req.body.role as UserRole)) {
            res.status(400).json({ error: 'Perfil inválido.' });
            return;
          }
          if (targetId === req.user!.id && req.body.role !== 'admin') {
            res.status(400).json({
              error: 'Você não pode alterar o próprio perfil de administrador.',
            });
            return;
          }
          updates.role = req.body.role as UserRole;
        }

        if (req.body?.active !== undefined) {
          if (typeof req.body.active !== 'boolean') {
            res.status(400).json({ error: 'Status ativo inválido.' });
            return;
          }
          if (targetId === req.user!.id && req.body.active === false) {
            res.status(400).json({
              error: 'Você não pode desativar a própria conta em uso.',
            });
            return;
          }
          updates.active = req.body.active;
        }

        if (typeof req.body?.password === 'string' && req.body.password.length > 0) {
          if (req.body.password.length < 12 || req.body.password.length > 128) {
            res.status(400).json({
              error: 'A nova senha deve ter entre 12 e 128 caracteres.',
            });
            return;
          }
          updates.passwordHash = await hashPassword(req.body.password);
          updates.bumpTokenVersion = true;
        }

        const updated = await updateUserAccount(targetId, updates);
        res.json({ user: toPublicUser(updated) });
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Erro ao atualizar usuário.',
        });
      }
    }
  );

  app.delete(
    '/api/users/:id',
    requireAuth,
    requireRole(['admin']),
    writeLimiter,
    async (req: AuthenticatedRequest, res) => {
      try {
        const targetId = Number.parseInt(req.params.id, 10);
        if (!Number.isFinite(targetId) || targetId <= 0) {
          res.status(400).json({ error: 'Identificador de usuário inválido.' });
          return;
        }
        await deleteUserAccount(targetId, req.user!.id);
        res.json({ ok: true });
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Erro ao excluir usuário.',
        });
      }
    }
  );

  // Preview uploaded Garçom Web CSV
  app.post(
    '/api/imports/preview',
    requireAuth,
    requireRole(['admin', 'manager']),
    writeLimiter,
    (req, res, next) => {
      upload.single('file')(req, res, (err) => {
        if (err) {
          res.status(400).json({
            error:
              err.code === 'LIMIT_FILE_SIZE'
                ? 'O arquivo CSV excede o limite de 15 MiB.'
                : 'Erro ao receber o arquivo CSV.',
          });
          return;
        }
        next();
      });
    },
    async (req: AuthenticatedRequest, res) => {
      try {
        pruneExpiredPreviews();
        if (!req.file) {
          res.status(400).json({ error: 'Selecione um arquivo CSV para validar.' });
          return;
        }

        const safeName = path.basename(req.file.originalname || 'vendas.csv');
        if (!safeName.toLowerCase().endsWith('.csv') && !req.file.mimetype.includes('csv') && !req.file.mimetype.includes('text')) {
          res.status(400).json({ error: 'Envie apenas arquivos no formato .csv.' });
          return;
        }

        const expectedCompany =
          process.env.REPORT_COMPANY?.trim() || 'HASSAN COZINHA ARABE';
        const parsed = parseGarcomWebCsv(req.file.buffer, expectedCompany);
        const existingRowsInPeriod = await countSalesInPeriod(
          parsed.periodStart,
          parsed.periodEnd
        );

        const previewId = crypto.randomUUID();
        const summary: CsvPreviewSummary = {
          previewId,
          filename: safeName,
          companyName: parsed.companyName,
          companyMatches: parsed.companyMatches,
          expectedCompany,
          periodStart: parsed.periodStart,
          periodEnd: parsed.periodEnd,
          periodSource: parsed.periodSource,
          rowCount: parsed.rows.length,
          existingRowsInPeriod,
          grossCents: parsed.grossCents,
          discountCents: parsed.discountCents,
          surchargeCents: parsed.surchargeCents,
          netCents: parsed.netCents,
          serviceFeeCents: parsed.serviceFeeCents,
          totalCents: parsed.totalCents,
          footerTotalCents: parsed.footerTotalCents,
          divergenceCents: parsed.divergenceCents,
          fileHash: parsed.fileHash,
          unitsBreakdown: summarizeUnits(parsed.rows),
          warnings: parsed.warnings,
          sampleRows: parsed.rows.slice(0, 10),
          createdAt: Date.now(),
        };

        previewStore.set(previewId, {
          userId: req.user!.id,
          summary,
          rows: parsed.rows,
          expiresAt: Date.now() + PREVIEW_TTL_MS,
        });

        res.json(summary);
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error ? err.message : 'Erro ao processar o arquivo CSV.',
        });
      }
    }
  );

  // Preview synthetic compatible test CSV
  app.post(
    '/api/imports/sample-preview',
    requireAuth,
    requireRole(['admin', 'manager']),
    writeLimiter,
    async (req: AuthenticatedRequest, res) => {
      try {
        pruneExpiredPreviews();
        const mode =
          req.body?.mode === 'march_replacement' ? 'march_replacement' : 'quarter';
        const { filename, buffer } = generateSampleHassanCsv(mode);
        const expectedCompany =
          process.env.REPORT_COMPANY?.trim() || 'HASSAN COZINHA ARABE';
        const parsed = parseGarcomWebCsv(buffer, expectedCompany);
        const existingRowsInPeriod = await countSalesInPeriod(
          parsed.periodStart,
          parsed.periodEnd
        );

        const previewId = crypto.randomUUID();
        const summary: CsvPreviewSummary = {
          previewId,
          filename,
          companyName: parsed.companyName,
          companyMatches: parsed.companyMatches,
          expectedCompany,
          periodStart: parsed.periodStart,
          periodEnd: parsed.periodEnd,
          periodSource: parsed.periodSource,
          rowCount: parsed.rows.length,
          existingRowsInPeriod,
          grossCents: parsed.grossCents,
          discountCents: parsed.discountCents,
          surchargeCents: parsed.surchargeCents,
          netCents: parsed.netCents,
          serviceFeeCents: parsed.serviceFeeCents,
          totalCents: parsed.totalCents,
          footerTotalCents: parsed.footerTotalCents,
          divergenceCents: parsed.divergenceCents,
          fileHash: parsed.fileHash,
          unitsBreakdown: summarizeUnits(parsed.rows),
          warnings: parsed.warnings,
          sampleRows: parsed.rows.slice(0, 10),
          createdAt: Date.now(),
        };

        previewStore.set(previewId, {
          userId: req.user!.id,
          summary,
          rows: parsed.rows,
          expiresAt: Date.now() + PREVIEW_TTL_MS,
        });

        res.json(summary);
      } catch {
        res.status(500).json({ error: 'Erro ao gerar dados de teste.' });
      }
    }
  );

  // Commit validated CSV preview into database transactionally
  app.post(
    '/api/imports/commit',
    requireAuth,
    requireRole(['admin', 'manager']),
    writeLimiter,
    async (req: AuthenticatedRequest, res) => {
      try {
        pruneExpiredPreviews();
        const previewId =
          typeof req.body?.previewId === 'string' ? req.body.previewId.trim() : '';
        const confirmed = req.body?.confirmed === true;

        if (!previewId) {
          res.status(400).json({ error: 'Identificador de prévia inválido.' });
          return;
        }
        if (!confirmed) {
          res.status(400).json({
            error: 'Marque a caixa de confirmação antes de gravar no banco.',
          });
          return;
        }

        const stored = previewStore.get(previewId);
        if (!stored || stored.userId !== req.user!.id) {
          res.status(404).json({
            error: 'Prévia expirada ou não encontrada. Reenvie o arquivo CSV.',
          });
          return;
        }

        const record = await commitImportTransaction({
          filename: stored.summary.filename,
          companyName: stored.summary.companyName,
          periodStart: stored.summary.periodStart,
          periodEnd: stored.summary.periodEnd,
          rows: stored.rows,
          grossCents: stored.summary.grossCents,
          discountCents: stored.summary.discountCents,
          surchargeCents: stored.summary.surchargeCents,
          netCents: stored.summary.netCents,
          serviceFeeCents: stored.summary.serviceFeeCents,
          totalCents: stored.summary.totalCents,
          divergenceCents: stored.summary.divergenceCents,
          fileHash: stored.summary.fileHash,
          importedBy: req.user!.email,
        });

        previewStore.delete(previewId);
        res.status(201).json(record);
      } catch (err) {
        res.status(500).json({
          error:
            err instanceof Error
              ? err.message
              : 'Erro ao gravar importação no banco.',
        });
      }
    }
  );

  // Restore initial server seed (21,529 Hassan records)
  app.post(
    '/api/imports/seed-initial',
    requireAuth,
    requireRole(['admin', 'manager']),
    writeLimiter,
    async (req: AuthenticatedRequest, res) => {
      try {
        const record = await restoreInitialHassanSeed(req.user!.email);
        res.status(201).json(record);
      } catch (err) {
        res.status(500).json({
          error:
            err instanceof Error
              ? err.message
              : 'Erro ao restaurar a base inicial no banco.',
        });
      }
    }
  );

  app.get('/api/imports/history', requireAuth, async (_req, res) => {
    try {
      const history = await getImportHistory(100);
      res.json({ imports: history });
    } catch {
      res.status(500).json({ error: 'Erro ao buscar histórico.' });
    }
  });

  app.get('/api/dashboard', requireAuth, async (req, res) => {
    try {
      const filters = parseDashboardFilters(req.query);
      const data = await getDashboardData(filters);
      res.json(data);
    } catch {
      res.status(500).json({ error: 'Erro ao carregar indicadores.' });
    }
  });

  // Authenticated exports (CSV selection & full JSON backup)
  app.get('/api/exports/sales.csv', requireAuth, async (req, res) => {
    try {
      const filters = parseDashboardFilters(req.query);
      const rows = await getSalesForExport(filters, 50000);
      const header = [
        'Data',
        'Codigo',
        'Produto',
        'Vendedor',
        'Mesa',
        'Unidade',
        'Quantidade',
        'Bruto',
        'Desconto',
        'Acrescimo',
        'Liquido',
        'Servico',
        'Total',
      ].join(';');

      const lines = [header];
      for (const r of rows) {
        lines.push(
          [
            escapeCsvCell(r.sale_date),
            escapeCsvCell(r.product_code),
            escapeCsvCell(r.product_name),
            escapeCsvCell(r.seller_name),
            escapeCsvCell(r.table_number),
            escapeCsvCell(r.unit),
            escapeCsvCell(formatMillisCsv(r.quantity_millis)),
            escapeCsvCell(formatCentsCsv(r.gross_cents)),
            escapeCsvCell(formatCentsCsv(r.discount_cents)),
            escapeCsvCell(formatCentsCsv(r.surcharge_cents)),
            escapeCsvCell(formatCentsCsv(r.net_cents)),
            escapeCsvCell(formatCentsCsv(r.service_fee_cents)),
            escapeCsvCell(formatCentsCsv(r.total_cents)),
          ].join(';')
        );
      }

      const bom = Buffer.from([0xef, 0xbb, 0xbf]);
      const csvBuf = Buffer.concat([bom, Buffer.from(lines.join('\r\n'), 'utf8')]);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="qrfood-selecao.csv"'
      );
      res.send(csvBuf);
    } catch {
      res.status(500).json({ error: 'Erro ao exportar CSV.' });
    }
  });

  app.get(
    '/api/exports/backup.json',
    requireAuth,
    requireRole(['admin', 'manager']),
    async (_req, res) => {
      try {
        const [imports, sales] = await Promise.all([
          getImportHistory(500),
          getSalesForExport({}, 100000),
        ]);
        const payload = {
          exportedAt: new Date().toISOString(),
          importsCount: imports.length,
          salesCount: sales.length,
          imports,
          sales,
        };
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          'attachment; filename="qrfood-backup.json"'
        );
        res.send(JSON.stringify(payload, null, 2));
      } catch {
        res.status(500).json({ error: 'Erro ao gerar backup JSON.' });
      }
    }
  );

  // Unknown API routes always return JSON 404 (never SPA HTML)
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'Rota da API não encontrada.' });
  });

  // Frontend serving: Vite middleware in development, static dist in production
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { dotfiles: 'deny' }));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).json({ error: 'Build não encontrado.' });
      }
    });
  }

  // Global error handler returning generic JSON without stack traces
  app.use((_err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (res.headersSent) return;
    res.status(500).json({ error: 'Erro interno do servidor.' });
  });

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`QR Food Analytics 4.0 listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
