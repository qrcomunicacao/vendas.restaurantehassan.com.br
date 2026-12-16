import type {
  CsvPreviewSummary,
  DashboardFilters,
  DashboardPayload,
  ImportRecord,
  PublicUser,
  SystemStatus,
} from '../types';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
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
    throw new ApiError(
      typeof data?.error === 'string' ? data.error : 'Falha na requisição ao servidor.',
      response.status
    );
  }
  return data as T;
}

export const api = {
  getSystemStatus: () => requestJson<SystemStatus>('/api/system/status'),
  reconnectDatabase: () =>
    requestJson<SystemStatus>('/api/system/reconnect', { method: 'POST' }),

  setupAdmin: (payload: { email: string; password: string; setupKey: string }) =>
    requestJson<{ token: string; user: PublicUser }>('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    requestJson<{ token: string; user: PublicUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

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

  commitImport: (token: string, previewId: string) =>
    requestJson<ImportRecord>(
      '/api/imports/commit',
      { method: 'POST', body: JSON.stringify({ previewId }) },
      token
    ),

  getImportHistory: (token: string) =>
    requestJson<{ imports: ImportRecord[] }>('/api/imports/history', {}, token),

  getDashboard: (token: string, filters: DashboardFilters) => {
    const params = new URLSearchParams();
    if (filters.startDate) params.set('startDate', filters.startDate);
    if (filters.endDate) params.set('endDate', filters.endDate);
    if (filters.seller) params.set('seller', filters.seller);
    if (filters.product) params.set('product', filters.product);
    if (filters.search) params.set('search', filters.search);
    const qs = params.toString();
    return requestJson<DashboardPayload>(
      `/api/dashboard${qs ? `?${qs}` : ''}`,
      {},
      token
    );
  },
};
