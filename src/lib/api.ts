import type {
  CsvPreviewSummary,
  DashboardFilters,
  DashboardPayload,
  ImportRecord,
  PublicUser,
  SystemStatus,
  UserRole,
} from '../types';

export class ApiError extends Error {
  status: number;
  retryAfterSec?: number;
  constructor(message: string, status: number, retryAfterSec?: number) {
    super(message);
    this.status = status;
    this.retryAfterSec = retryAfterSec;
  }
}

async function requestJson<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const retryHeader = response.headers.get('Retry-After');
    const retryAfterSec = retryHeader ? Number.parseInt(retryHeader, 10) : undefined;
    throw new ApiError(
      typeof data?.error === 'string' ? data.error : 'Falha na requisição ao servidor.',
      response.status,
      Number.isFinite(retryAfterSec) ? retryAfterSec : undefined
    );
  }
  return data as T;
}

function buildFilterQueryString(filters: DashboardFilters): string {
  const params = new URLSearchParams();
  if (filters.startDate) params.set('startDate', filters.startDate);
  if (filters.endDate) params.set('endDate', filters.endDate);
  if (filters.seller) params.set('seller', filters.seller);
  if (filters.product) params.set('product', filters.product);
  if (filters.search) params.set('search', filters.search);
  return params.toString();
}

async function downloadAuthenticatedFile(
  url: string,
  token: string,
  fallbackFilename: string
): Promise<void> {
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new ApiError(
      typeof data?.error === 'string' ? data.error : 'Erro ao exportar arquivo.',
      response.status
    );
  }

  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = fallbackFilename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export const api = {
  getSystemStatus: () => requestJson<SystemStatus>('/api/system/status'),
  reconnectDatabase: () =>
    requestJson<SystemStatus>('/api/system/reconnect', { method: 'POST' }),

  setupAdmin: (payload: {
    name?: string;
    email: string;
    password: string;
    setupKey: string;
  }) =>
    requestJson<{ token: string; user: PublicUser }>('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    requestJson<{ token: string; user: PublicUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logout: (token: string) =>
    requestJson<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }, token),

  changePassword: (
    token: string,
    payload: { currentPassword: string; newPassword: string }
  ) =>
    requestJson<{ ok: boolean; token: string; user: PublicUser }>(
      '/api/auth/change-password',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),

  getUsers: (token: string) =>
    requestJson<{ users: PublicUser[] }>('/api/users', {}, token),

  createUser: (
    token: string,
    payload: { name: string; email: string; password: string; role: UserRole }
  ) =>
    requestJson<{ user: PublicUser }>(
      '/api/users',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),

  updateUser: (
    token: string,
    id: number,
    payload: { name?: string; role?: UserRole; active?: boolean; password?: string }
  ) =>
    requestJson<{ user: PublicUser }>(
      `/api/users/${id}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      token
    ),

  deleteUser: (token: string, id: number) =>
    requestJson<{ ok: boolean }>(
      `/api/users/${id}`,
      { method: 'DELETE' },
      token
    ),

  previewCsv: (token: string, file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return requestJson<CsvPreviewSummary>(
      '/api/imports/preview',
      { method: 'POST', body: formData },
      token
    );
  },

  previewSampleCsv: (token: string, mode: 'quarter' | 'march_replacement') =>
    requestJson<CsvPreviewSummary>(
      '/api/imports/sample-preview',
      { method: 'POST', body: JSON.stringify({ mode }) },
      token
    ),

  commitImport: (token: string, previewId: string, confirmed: boolean) =>
    requestJson<ImportRecord>(
      '/api/imports/commit',
      { method: 'POST', body: JSON.stringify({ previewId, confirmed }) },
      token
    ),

  seedInitialBase: (token: string) =>
    requestJson<ImportRecord>(
      '/api/imports/seed-initial',
      { method: 'POST' },
      token
    ),

  getImportHistory: (token: string) =>
    requestJson<{ imports: ImportRecord[] }>('/api/imports/history', {}, token),

  getDashboard: (token: string, filters: DashboardFilters) => {
    const qs = buildFilterQueryString(filters);
    return requestJson<DashboardPayload>(
      `/api/dashboard${qs ? `?${qs}` : ''}`,
      {},
      token
    );
  },

  exportFilteredCsv: (token: string, filters: DashboardFilters) => {
    const qs = buildFilterQueryString(filters);
    return downloadAuthenticatedFile(
      `/api/exports/sales.csv${qs ? `?${qs}` : ''}`,
      token,
      'qrfood-selecao.csv'
    );
  },

  exportBackupJson: (token: string) =>
    downloadAuthenticatedFile(
      '/api/exports/backup.json',
      token,
      'qrfood-backup.json'
    ),
};
