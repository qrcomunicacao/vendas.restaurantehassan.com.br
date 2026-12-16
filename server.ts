import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  type AuthenticatedRequest,
  hashPassword,
  requireAuth,
  signAuthToken,
  verifyPassword,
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
  findUserByEmail,
  getDashboardData,
  getImportHistory,
  getSystemStatus,
  getUsersCount,
  initializeDatabase,
} from './server/db.ts';
import type { CsvPreviewSummary, SaleRowInput } from './server/types.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MAX_CSV_BYTES = 15 * 1024 * 1024; // 15 MiB
const PREVIEW_TTL_MS = 20 * 60 * 1000; // 20 minutes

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

function summarizeUnits(rows: SaleRowInput[]): Array<{ unit: string; quantityMillis: number }> {
  const map = new Map<string, number>();
  for (const r of rows) {
    map.set(r.unit, (map.get(r.unit) || 0) + r.quantity_millis);
  }
  return Array.from(map.entries())
    .map(([unit, quantityMillis]) => ({ unit, quantityMillis }))
    .sort((a, b) => b.quantityMillis - a.quantityMillis);
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_CSV_BYTES },
});

async function startServer(): Promise<void> {
  await initializeDatabase();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // System & Hostinger MySQL status (never exposes secrets)
  app.get('/api/system/status', async (_req, res) => {
    try {
      const status = await getSystemStatus();
      res.json(status);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao consultar status do sistema.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/system/reconnect', async (_req, res) => {
    try {
      await initializeDatabase();
      const status = await getSystemStatus();
      res.json(status);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao reconectar ao banco.';
      res.status(500).json({ error: msg });
    }
  });

  // First-run admin setup
  app.post('/api/auth/setup', async (req, res) => {
    try {
      const userCount = await getUsersCount();
      if (userCount > 0) {
        res.status(403).json({
          error: 'A configuração inicial já foi concluída e está bloqueada.',
        });
        return;
      }

      const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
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

      if (password.length < 12) {
        res.status(400).json({
          error: 'A senha do administrador deve ter no mínimo 12 caracteres.',
        });
        return;
      }

      const passwordHash = hashPassword(password);
      const created = await createFirstAdminUser(email, passwordHash);
      const publicUser = { id: created.id, email: created.email, role: created.role };
      const token = signAuthToken(publicUser);

      res.status(201).json({ token, user: publicUser });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro na configuração inicial.';
      res.status(400).json({ error: msg });
    }
  });

  // Email & password login
  app.post('/api/auth/login', async (req, res) => {
    try {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!email || !password) {
        res.status(400).json({ error: 'Preencha e-mail e senha.' });
        return;
      }

      const user = await findUserByEmail(email);
      if (!user || !verifyPassword(password, user.password_hash)) {
        res.status(401).json({ error: 'E-mail ou senha incorretos.' });
        return;
      }

      const publicUser = { id: user.id, email: user.email, role: user.role };
      const token = signAuthToken(publicUser);
      res.json({ token, user: publicUser });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao autenticar.';
      res.status(500).json({ error: msg });
    }
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.user });
  });

  // Preview uploaded Garçom Web CSV
  app.post(
    '/api/imports/preview',
    requireAuth,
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

        const expectedCompany = process.env.REPORT_COMPANY?.trim() || 'HASSAN COZINHA ARABE';
        const parsed = parseGarcomWebCsv(req.file.buffer, expectedCompany);
        const existingRowsInPeriod = await countSalesInPeriod(
          parsed.periodStart,
          parsed.periodEnd
        );

        const previewId = crypto.randomUUID();
        const summary: CsvPreviewSummary = {
          previewId,
          filename: req.file.originalname || 'vendas.csv',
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
        const msg = err instanceof Error ? err.message : 'Erro ao processar o arquivo CSV.';
        res.status(400).json({ error: msg });
      }
    }
  );

  // Preview synthetic compatible test CSV
  app.post('/api/imports/sample-preview', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      pruneExpiredPreviews();
      const mode =
        req.body?.mode === 'march_replacement' ? 'march_replacement' : 'quarter';
      const { filename, buffer } = generateSampleHassanCsv(mode);
      const expectedCompany = process.env.REPORT_COMPANY?.trim() || 'HASSAN COZINHA ARABE';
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
      const msg = err instanceof Error ? err.message : 'Erro ao gerar dados de teste.';
      res.status(500).json({ error: msg });
    }
  });

  // Commit validated CSV preview into database transactionally
  app.post('/api/imports/commit', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      pruneExpiredPreviews();
      const previewId = typeof req.body?.previewId === 'string' ? req.body.previewId.trim() : '';
      if (!previewId) {
        res.status(400).json({ error: 'Identificador de prévia inválido.' });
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
        importedBy: req.user!.email,
      });

      previewStore.delete(previewId);
      res.status(201).json(record);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao gravar importação no banco.';
      res.status(500).json({ error: msg });
    }
  });

  app.get('/api/imports/history', requireAuth, async (_req, res) => {
    try {
      const history = await getImportHistory(100);
      res.json({ imports: history });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao buscar histórico.';
      res.status(500).json({ error: msg });
    }
  });

  app.get('/api/dashboard', requireAuth, async (req, res) => {
    try {
      const startDate =
        typeof req.query.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.startDate)
          ? req.query.startDate
          : undefined;
      const endDate =
        typeof req.query.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.endDate)
          ? req.query.endDate
          : undefined;
      const seller =
        typeof req.query.seller === 'string' && req.query.seller.trim()
          ? req.query.seller.trim()
          : undefined;
      const product =
        typeof req.query.product === 'string' && req.query.product.trim()
          ? req.query.product.trim()
          : undefined;
      const search =
        typeof req.query.search === 'string' && req.query.search.trim()
          ? req.query.search.trim()
          : undefined;

      const data = await getDashboardData({
        startDate,
        endDate,
        seller,
        product,
        search,
      });
      res.json(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao carregar indicadores.';
      res.status(500).json({ error: msg });
    }
  });

  // Frontend serving: Vite middleware in development, static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`QR Food Analytics 4.0 listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
