import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { findUserById } from './db.ts';
import type { PublicUser, UserRecord, UserRole } from './types.ts';

const BCRYPT_COST = 10;
const IN_MEMORY_SESSION_SECRET = crypto.randomBytes(32).toString('hex');
// Precomputed valid $2b$10$ dummy hash for constant-time anti-enumeration
const DUMMY_BCRYPT_HASH =
  '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';

// In-memory revocation list for logged-out tokens until their natural expiry
const revokedTokens = new Map<string, number>();

// Progressive account lockout tracker (applied identically to existing & non-existing emails)
interface FailedAttemptState {
  count: number;
  lockedUntil: number;
}
const accountFailures = new Map<string, FailedAttemptState>();

function pruneAuthMaps(): void {
  const now = Date.now();
  for (const [jti, exp] of revokedTokens.entries()) {
    if (exp < now) revokedTokens.delete(jti);
  }
  for (const [key, entry] of accountFailures.entries()) {
    if (entry.lockedUntil > 0 && entry.lockedUntil + 30 * 60 * 1000 < now) {
      accountFailures.delete(key);
    }
  }
}

function getSessionSecret(): string {
  return process.env.AUTH_SECRET?.trim() || process.env.SESSION_SECRET?.trim() || IN_MEMORY_SESSION_SECRET;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_COST);
}

function verifyLegacyScrypt(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const actualBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export async function verifyPasswordWithMigration(
  password: string,
  storedHash: string | null
): Promise<{ valid: boolean; needsRehash: boolean }> {
  if (!storedHash) {
    // Always execute bcrypt compare against valid dummy hash for constant-time anti-enumeration
    await bcrypt.compare(password, DUMMY_BCRYPT_HASH);
    return { valid: false, needsRehash: false };
  }

  if (storedHash.startsWith('$2')) {
    const normalized = storedHash.startsWith('$2y$')
      ? `$2b$${storedHash.slice(4)}`
      : storedHash;
    const valid = await bcrypt.compare(password, normalized);
    const needsRehash = valid && !storedHash.startsWith('$2b$10$');
    return { valid, needsRehash };
  }

  // Legacy scrypt hash compatibility -> migrate to bcryptjs cost 10 on next successful login
  const valid = verifyLegacyScrypt(password, storedHash);
  return { valid, needsRehash: valid };
}

export function checkAccountLockout(email: string): {
  blocked: boolean;
  retryAfterSec: number;
} {
  pruneAuthMaps();
  const key = email.trim().toLowerCase();
  const state = accountFailures.get(key);
  if (!state) return { blocked: false, retryAfterSec: 0 };
  const now = Date.now();
  if (state.lockedUntil > now) {
    return {
      blocked: true,
      retryAfterSec: Math.max(1, Math.ceil((state.lockedUntil - now) / 1000)),
    };
  }
  return { blocked: false, retryAfterSec: 0 };
}

export function recordFailedAttempt(email: string): void {
  const key = email.trim().toLowerCase();
  const prev = accountFailures.get(key) || { count: 0, lockedUntil: 0 };
  const nextCount = prev.count + 1;
  let lockedUntil = 0;

  if (nextCount >= 5) {
    const tier = Math.min(2, nextCount - 5); // 5 -> 5m, 6 -> 10m, 7+ -> 15m
    const minutes = [5, 10, 15][tier];
    lockedUntil = Date.now() + minutes * 60 * 1000;
  }

  accountFailures.set(key, { count: nextCount, lockedUntil });
}

export function clearFailedAttempts(email: string): void {
  accountFailures.delete(email.trim().toLowerCase());
}

export function verifySetupKey(providedKey: string): boolean {
  const configured = process.env.SETUP_KEY?.trim();
  if (!configured) {
    return true;
  }
  const actualHash = crypto.createHash('sha256').update(providedKey.trim()).digest();
  const expectedHash = crypto.createHash('sha256').update(configured).digest();
  return crypto.timingSafeEqual(actualHash, expectedHash);
}

interface TokenPayload {
  jti: string;
  uid: number;
  email: string;
  role: UserRole;
  tv: number;
  exp: number;
}

export function toPublicUser(u: UserRecord): PublicUser {
  return {
    id: u.id,
    name: u.name || u.email.split('@')[0],
    email: u.email,
    role: (u.role || 'admin') as UserRole,
    active: Number(u.active ?? 1) === 1,
    created_at: u.created_at,
    last_login_at: u.last_login_at ?? null,
  };
}

export function signAuthToken(user: {
  id: number;
  email: string;
  role: UserRole;
  token_version: number;
}): string {
  const payload: TokenPayload = {
    jti: crypto.randomUUID(),
    uid: user.id,
    email: user.email,
    role: user.role,
    tv: user.token_version,
    exp: Date.now() + 8 * 60 * 60 * 1000, // 8 hours short-lived token
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function revokeAuthToken(token: string): void {
  const parsed = verifyAuthTokenSignature(token);
  if (parsed) {
    revokedTokens.set(parsed.jti, parsed.exp);
  }
}

function verifyAuthTokenSignature(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as TokenPayload;
    if (!parsed.uid || !parsed.exp || !parsed.jti || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export interface AuthenticatedRequest extends Request {
  user?: PublicUser;
  authToken?: string;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sessão não autenticada. Faça login para continuar.' });
    return;
  }

  const token = authHeader.slice(7).trim();
  const payload = verifyAuthTokenSignature(token);
  if (!payload || revokedTokens.has(payload.jti)) {
    res.status(401).json({ error: 'Sessão expirada ou inválida. Faça login novamente.' });
    return;
  }

  try {
    const user = await findUserById(payload.uid);
    if (!user || Number(user.active ?? 1) !== 1 || Number(user.token_version ?? 1) !== payload.tv) {
      res.status(401).json({ error: 'Sessão inválida ou revogada.' });
      return;
    }
    req.user = toPublicUser(user);
    req.authToken = token;
    next();
  } catch {
    res.status(500).json({ error: 'Erro ao validar autenticação.' });
  }
}

export function requireRole(allowed: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Sessão não autenticada.' });
      return;
    }
    if (!allowed.includes(req.user.role)) {
      res.status(403).json({
        error: 'Seu perfil não possui permissão para esta operação.',
      });
      return;
    }
    next();
  };
}
