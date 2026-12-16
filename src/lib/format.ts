export function formatCentsBRL(cents: number): string {
  const value = cents / 100;
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatCentsCompactBRL(cents: number): string {
  const value = cents / 100;
  if (Math.abs(value) >= 1_000_000) {
    return `R$ ${(value / 1_000_000).toFixed(1).replace('.', ',')}M`;
  }
  if (Math.abs(value) >= 1_000) {
    return `R$ ${(value / 1_000).toFixed(0)}k`;
  }
  return formatCentsBRL(cents);
}

export function formatIntegerBR(value: number): string {
  return new Intl.NumberFormat('pt-BR').format(value);
}

export function formatMillisQty(millis: number, unit?: string): string {
  const value = millis / 1000;
  const isWhole = millis % 1000 === 0;
  const formatted = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: isWhole ? 0 : 3,
    maximumFractionDigits: 3,
  }).format(value);
  return unit ? `${formatted} ${unit}` : formatted;
}

export function formatPercent(part: number, total: number): string {
  if (!total || total <= 0) return '0,0%';
  const pct = (part / total) * 100;
  return `${pct.toFixed(1).replace('.', ',')}%`;
}

export function formatBrDate(isoDate: string | null | undefined): string {
  if (!isoDate) return '—';
  const clean = isoDate.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatShortDay(isoDate: string): string {
  const clean = isoDate.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}`;
}

const MONTH_NAMES_PT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

export function formatMonthLabel(ym: string): string {
  const [year, month] = ym.split('-');
  const idx = Number.parseInt(month, 10) - 1;
  if (!year || Number.isNaN(idx) || idx < 0 || idx > 11) return ym;
  return `${MONTH_NAMES_PT[idx]}/${year.slice(2)}`;
}

export function formatDateTimeBR(isoDateTime: string): string {
  if (!isoDateTime) return '—';
  const normalized = isoDateTime.includes('T')
    ? isoDateTime
    : `${isoDateTime.replace(' ', 'T')}Z`;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return isoDateTime;
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}
