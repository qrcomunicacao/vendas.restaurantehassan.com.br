export type UserRole = 'admin' | 'manager' | 'viewer';

export interface UserRecord {
  id: number;
  name: string;
  email: string;
  password_hash: string;
  role: UserRole;
  active: number;
  token_version: number;
  created_at: string;
  last_login_at: string | null;
}

export interface PublicUser {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
  created_at: string;
  last_login_at: string | null;
}

export interface SaleRowInput {
  sale_date: string; // YYYY-MM-DD
  product_code: string;
  product_name: string;
  cfop?: string;
  seller_name: string;
  table_number: string;
  unit: string;
  quantity_millis: number;
  unit_cents?: number;
  gross_cents: number;
  discount_cents: number;
  surcharge_cents: number;
  net_cents: number;
  service_fee_cents: number;
  total_cents: number;
  people?: number;
}

export interface ImportRecord {
  id: number;
  filename: string;
  company_name: string;
  period_start: string;
  period_end: string;
  row_count: number;
  replaced_rows: number;
  gross_cents: number;
  discount_cents: number;
  surcharge_cents: number;
  net_cents: number;
  service_fee_cents: number;
  total_cents: number;
  divergence_cents: number;
  file_hash?: string;
  status: string;
  imported_by: string;
  created_at: string;
}

export interface CsvPreviewSummary {
  previewId: string;
  filename: string;
  companyName: string;
  companyMatches: boolean;
  expectedCompany: string;
  periodStart: string;
  periodEnd: string;
  periodSource: 'header' | 'rows';
  rowCount: number;
  existingRowsInPeriod: number;
  grossCents: number;
  discountCents: number;
  surchargeCents: number;
  netCents: number;
  serviceFeeCents: number;
  totalCents: number;
  footerTotalCents: number | null;
  divergenceCents: number;
  fileHash: string;
  unitsBreakdown: Array<{ unit: string; quantityMillis: number }>;
  warnings: string[];
  sampleRows: SaleRowInput[];
  createdAt: number;
}

export interface DashboardFilters {
  startDate?: string;
  endDate?: string;
  seller?: string;
  product?: string;
  search?: string;
}

export interface DashboardPayload {
  summary: {
    rowCount: number;
    productCodesCount: number;
    grossCents: number;
    discountCents: number;
    surchargeCents: number;
    netCents: number;
    serviceFeeCents: number;
    totalCents: number;
    activeDays: number;
    unitsBreakdown: Array<{ unit: string; quantityMillis: number }>;
  };
  dateBounds: {
    minDate: string | null;
    maxDate: string | null;
  };
  filterOptions: {
    sellers: string[];
    products: string[];
  };
  monthly: Array<{
    month: string; // YYYY-MM
    rowCount: number;
    grossCents: number;
    discountCents: number;
    surchargeCents: number;
    netCents: number;
    serviceFeeCents: number;
    totalCents: number;
  }>;
  daily: Array<{
    date: string; // YYYY-MM-DD
    rowCount: number;
    grossCents: number;
    netCents: number;
    serviceFeeCents: number;
    totalCents: number;
  }>;
  weekdays: Array<{
    weekdayIndex: number; // 0=Sun..6=Sat
    label: string;
    rowCount: number;
    grossCents: number;
    netCents: number;
    serviceFeeCents: number;
    totalCents: number;
  }>;
  topProducts: Array<{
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
  }>;
  sellers: Array<{
    sellerName: string;
    rowCount: number;
    quantityMillis: number;
    grossCents: number;
    discountCents: number;
    surchargeCents: number;
    netCents: number;
    serviceFeeCents: number;
    totalCents: number;
  }>;
}

export interface SystemStatus {
  mode: 'hostinger_mysql' | 'local_preview' | 'mysql_error';
  databaseLabel: string;
  hostingerConfigured: boolean;
  connected: boolean;
  errorMessage?: string;
  mysqlWarning?: string;
  outboundIp?: string;
  restaurantName: string;
  reportCompany: string;
  needsSetup: boolean;
  setupKeyRequired: boolean;
  totalSalesRows: number;
  totalImports: number;
  initialSeedAvailable: boolean;
}
