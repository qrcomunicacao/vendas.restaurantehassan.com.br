import crypto from 'crypto';
import iconv from 'iconv-lite';
import type { SaleRowInput } from './types.ts';

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function decodeCsvBuffer(buffer: Buffer): string {
  if (buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    return buffer.subarray(3).toString('utf8');
  }

  const utf8Text = buffer.toString('utf8');
  if (utf8Text.includes('\uFFFD')) {
    return iconv.decode(buffer, 'win1252');
  }

  return utf8Text;
}

export function parseMoneyToCents(raw: string | undefined | null): number {
  if (!raw) return 0;
  let cleaned = raw.trim().replace(/R\$/gi, '').replace(/\s+/g, '');
  if (!cleaned || cleaned === '-') return 0;

  let negative = false;
  if (cleaned.startsWith('(') && cleaned.endsWith(')')) {
    negative = true;
    cleaned = cleaned.slice(1, -1);
  }
  if (cleaned.startsWith('-')) {
    negative = true;
    cleaned = cleaned.slice(1);
  } else if (cleaned.startsWith('+')) {
    cleaned = cleaned.slice(1);
  }

  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');

  let intPart = '0';
  let fracPart = '00';

  if (lastComma > lastDot) {
    intPart = cleaned.slice(0, lastComma).replace(/\./g, '').replace(/\D/g, '') || '0';
    fracPart = cleaned.slice(lastComma + 1).replace(/\D/g, '');
  } else if (lastDot > lastComma) {
    const afterDot = cleaned.slice(lastDot + 1);
    if (afterDot.length === 3 && lastComma === -1 && !cleaned.includes(',')) {
      intPart = cleaned.replace(/\./g, '').replace(/\D/g, '') || '0';
      fracPart = '00';
    } else {
      intPart = cleaned.slice(0, lastDot).replace(/,/g, '').replace(/\D/g, '') || '0';
      fracPart = afterDot.replace(/\D/g, '');
    }
  } else {
    intPart = cleaned.replace(/\D/g, '') || '0';
    fracPart = '00';
  }

  const paddedFrac = (fracPart + '000').slice(0, 3);
  const baseCents = Number.parseInt(intPart, 10) * 100 + Number.parseInt(paddedFrac.slice(0, 2), 10);
  const roundUp = Number.parseInt(paddedFrac[2], 10) >= 5 ? 1 : 0;
  const total = baseCents + roundUp;
  return negative ? -total : total;
}

export function parseQuantityToMillis(raw: string | undefined | null): number {
  if (!raw) return 0;
  let cleaned = raw.trim().replace(/\s+/g, '');
  if (!cleaned) return 0;

  let negative = false;
  if (cleaned.startsWith('-')) {
    negative = true;
    cleaned = cleaned.slice(1);
  }

  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');

  let intPart = '0';
  let fracPart = '000';

  if (lastComma > lastDot) {
    intPart = cleaned.slice(0, lastComma).replace(/\./g, '').replace(/\D/g, '') || '0';
    fracPart = cleaned.slice(lastComma + 1).replace(/\D/g, '');
  } else if (lastDot > lastComma) {
    intPart = cleaned.slice(0, lastDot).replace(/,/g, '').replace(/\D/g, '') || '0';
    fracPart = cleaned.slice(lastDot + 1).replace(/\D/g, '');
  } else {
    intPart = cleaned.replace(/\D/g, '') || '0';
    fracPart = '000';
  }

  const paddedFrac = (fracPart + '000').slice(0, 3);
  const total = Number.parseInt(intPart, 10) * 1000 + Number.parseInt(paddedFrac, 10);
  return negative ? -total : total;
}

export function parseBrazilianDate(raw: string): string | null {
  const trimmed = raw.trim();
  const brMatch = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (brMatch) {
    const [, dd, mm, yyyy] = brMatch;
    return `${yyyy}-${mm}-${dd}`;
  }
  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }
  return null;
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function detectDelimiter(lines: string[]): string {
  let semicolonScore = 0;
  let commaScore = 0;
  for (const line of lines.slice(0, 25)) {
    semicolonScore += (line.match(/;/g) || []).length;
    commaScore += (line.match(/,/g) || []).length;
  }
  return semicolonScore >= commaScore ? ';' : ',';
}

interface ColumnMap {
  isGuardiaoLayout: boolean;
  dateIdx: number;
  codeIdx: number;
  productIdx: number;
  cfopIdx: number;
  unitPriceIdx: number;
  sellerIdx: number;
  tableIdx: number;
  unitIdx: number;
  qtyIdx: number;
  grossIdx: number;
  discountIdx: number;
  surchargeIdx: number;
  netIdx: number;
  serviceIdx: number;
  peopleIdx: number;
  totalIdx: number;
  hasHourColumn: boolean;
}

function matchHeaderColumns(cells: string[]): ColumnMap | null {
  const norm = cells.map(normalizeText);
  const findExact = (candidates: string[]): number => {
    for (const candidate of candidates) {
      const idx = norm.findIndex((c) => c === candidate);
      if (idx !== -1) return idx;
    }
    return -1;
  };
  const findCol = (candidates: string[]): number => {
    const exact = findExact(candidates);
    if (exact !== -1) return exact;
    for (const candidate of candidates) {
      const idx = norm.findIndex((c) => c.includes(candidate));
      if (idx !== -1) return idx;
    }
    return -1;
  };

  // Detect exact Guardião/Garçom Web homologated layout from parser.php
  const hasSubtotal = findExact(['subtotal']) !== -1;
  const hasTotalComServico = findCol(['t.com servico', 't. com servico', 'total com servico', 'total c/ servico']) !== -1;
  const hasGuardiaoTotalAsNet = hasSubtotal && hasTotalComServico && findExact(['total']) !== -1;

  const dateIdx = findCol(['data', 'dt. venda', 'dt venda', 'data venda', 'emissao']);
  const productIdx = findCol(['produto', 'descricao', 'item', 'mercadoria']);
  const qtyIdx = findCol(['qtd', 'qtde', 'quantidade']);

  if (dateIdx === -1 || productIdx === -1) {
    return null;
  }

  return {
    isGuardiaoLayout: hasGuardiaoTotalAsNet,
    dateIdx,
    codeIdx: findCol(['codigo', 'cod.', 'cod produto', 'cod']),
    productIdx,
    cfopIdx: findExact(['cfop']),
    unitPriceIdx: findCol(['valor unitario', 'vl. unitario', 'preco unitario']),
    sellerIdx: findCol(['vendedor', 'garcom', 'atendente', 'funcionario']),
    tableIdx: findCol(['mesa / cartao', 'mesa/comanda', 'mesa', 'comanda', 'cartao']),
    unitIdx: findCol(['und', 'un', 'unidade', 'medida']),
    qtyIdx,
    grossIdx: hasGuardiaoTotalAsNet
      ? findExact(['subtotal'])
      : findCol(['vendas brutas', 'valor bruto', 'vl. bruto', 'vl bruto', 'bruto', 'subtotal', 'valor']),
    discountIdx: findCol(['descontos', 'desconto', 'desc.', 'desc']),
    surchargeIdx: findCol(['acrescimos', 'acrescimo', 'acresc.', 'acresc']),
    netIdx: hasGuardiaoTotalAsNet
      ? findExact(['total'])
      : findCol(['apos descontos', 'vendas apos descontos', 'valor liquido', 'vl. liquido', 'liquido']),
    serviceIdx: findCol(['taxa de servico', 'taxas de servico', 'tx. servico', 'servico', '10%']),
    peopleIdx: findCol(['nº pessoas', 'n pessoas', 'pessoas']),
    totalIdx: hasGuardiaoTotalAsNet
      ? findCol(['t.com servico', 't. com servico', 'total com servico', 'total c/ servico'])
      : findCol(['total com servico', 'total c/ servico', 'total geral', 'valor total', 'total']),
    hasHourColumn: norm.some((c) => c === 'hora' || c === 'horario'),
  };
}

export interface ParsedCsvResult {
  companyName: string;
  companyMatches: boolean;
  periodStart: string;
  periodEnd: string;
  periodSource: 'header' | 'rows';
  rows: SaleRowInput[];
  grossCents: number;
  discountCents: number;
  surchargeCents: number;
  netCents: number;
  serviceFeeCents: number;
  totalCents: number;
  footerTotalCents: number | null;
  divergenceCents: number;
  fileHash: string;
  warnings: string[];
}

export function parseGarcomWebCsv(
  buffer: Buffer,
  expectedCompany: string
): ParsedCsvResult {
  const fileHash = crypto.createHash('sha256').update(buffer).digest('hex');
  const text = decodeCsvBuffer(buffer);
  const rawLines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (rawLines.length < 2) {
    throw new Error('O arquivo CSV está vazio ou não possui linhas suficientes.');
  }

  const delimiter = detectDelimiter(rawLines);
  const warnings: string[] = [];

  let headerIndex = -1;
  let colMap: ColumnMap | null = null;

  for (let i = 0; i < Math.min(rawLines.length, 35); i++) {
    const cells = splitCsvLine(rawLines[i], delimiter);
    const matched = matchHeaderColumns(cells);
    if (matched) {
      headerIndex = i;
      colMap = matched;
      break;
    }
  }

  if (headerIndex === -1 || !colMap) {
    throw new Error(
      'Cabeçalho da Listagem de Venda Avulso não reconhecido. Verifique se o arquivo possui as colunas Data e Descrição/Produto.'
    );
  }

  if (colMap.hasHourColumn) {
    warnings.push('Coluna "Hora" detectada e ignorada conforme especificação da versão 4.0.');
  }

  const headerMetaLines = rawLines.slice(0, headerIndex);
  let detectedCompany = '';
  let headerPeriodStart: string | null = null;
  let headerPeriodEnd: string | null = null;

  for (const line of headerMetaLines) {
    const flat = line.replace(new RegExp(delimiter === ';' ? ';' : ',', 'g'), ' ').replace(/\s+/g, ' ').trim();
    const normFlat = normalizeText(flat);

    const companyMatch = flat.match(/Empresa:\s*(.+?)(?=\s{2,}|Per[ií]odo|$)/i);
    if (companyMatch && companyMatch[1]) {
      detectedCompany = companyMatch[1].trim();
    } else if (expectedCompany && normFlat.includes(normalizeText(expectedCompany))) {
      detectedCompany = expectedCompany;
    }

    const rangeMatch = flat.match(
      /(\d{2}\/\d{2}\/\d{4})\s*(?:a|à|ate|até|-|–)\s*(\d{2}\/\d{2}\/\d{4})/i
    );
    if (rangeMatch) {
      headerPeriodStart = parseBrazilianDate(rangeMatch[1]);
      headerPeriodEnd = parseBrazilianDate(rangeMatch[2]);
    } else {
      const datesInLine = flat.match(/\d{2}\/\d{2}\/\d{4}/g);
      if (datesInLine && datesInLine.length >= 2) {
        headerPeriodStart = parseBrazilianDate(datesInLine[0]);
        headerPeriodEnd = parseBrazilianDate(datesInLine[1]);
      }
    }
  }

  const rows: SaleRowInput[] = [];
  const footerLines: string[] = [];

  for (let i = headerIndex + 1; i < rawLines.length; i++) {
    const line = rawLines[i];
    if (line.startsWith('Guardião Web Versão:') || line.startsWith('Guardiao Web Versao:')) {
      continue;
    }

    const cells = splitCsvLine(line, delimiter);
    const rawDate = cells[colMap.dateIdx] ?? '';
    const parsedDate = parseBrazilianDate(rawDate);

    if (!parsedDate) {
      // Check if it is the Guardião Web closing footer line (empty code cell + numeric qty/totals)
      if ((cells[0] ?? '') === '' && ((colMap.qtyIdx >= 0 && cells[colMap.qtyIdx]) || (colMap.totalIdx >= 0 && cells[colMap.totalIdx]))) {
        footerLines.push(line);
      } else if (normalizeText(line).includes('total')) {
        footerLines.push(line);
      }
      continue;
    }

    const productName = (cells[colMap.productIdx] ?? '').trim();
    if (!productName) {
      continue;
    }

    const productCode = colMap.codeIdx >= 0 ? (cells[colMap.codeIdx] ?? '').trim() : '';
    const cfop = colMap.cfopIdx >= 0 ? (cells[colMap.cfopIdx] ?? '').trim() : '';
    const sellerName = colMap.sellerIdx >= 0 ? (cells[colMap.sellerIdx] ?? '').trim() || 'Não informado' : 'Não informado';
    const tableNumber = colMap.tableIdx >= 0 ? (cells[colMap.tableIdx] ?? '').trim() : '';
    const unit = colMap.unitIdx >= 0 ? ((cells[colMap.unitIdx] ?? '').trim().toLowerCase() || 'un') : 'un';
    const quantityMillis = colMap.qtyIdx >= 0 ? parseQuantityToMillis(cells[colMap.qtyIdx]) : 1000;
    const unitCents = colMap.unitPriceIdx >= 0 ? parseMoneyToCents(cells[colMap.unitPriceIdx]) : 0;
    const peopleRaw = colMap.peopleIdx >= 0 ? (cells[colMap.peopleIdx] ?? '').trim() : '';
    const people = /^\d+$/.test(peopleRaw) ? Number.parseInt(peopleRaw, 10) : 1;

    let grossCents = colMap.grossIdx >= 0 ? parseMoneyToCents(cells[colMap.grossIdx]) : 0;
    const discountCents = colMap.discountIdx >= 0 ? Math.abs(parseMoneyToCents(cells[colMap.discountIdx])) : 0;
    const surchargeCents = colMap.surchargeIdx >= 0 ? parseMoneyToCents(cells[colMap.surchargeIdx]) : 0;
    let netCents = colMap.netIdx >= 0 ? parseMoneyToCents(cells[colMap.netIdx]) : 0;
    const serviceFeeCents = colMap.serviceIdx >= 0 ? parseMoneyToCents(cells[colMap.serviceIdx]) : 0;
    let totalCents = colMap.totalIdx >= 0 ? parseMoneyToCents(cells[colMap.totalIdx]) : 0;

    if (colMap.netIdx === -1) {
      netCents = grossCents - discountCents + surchargeCents;
    }
    if (colMap.grossIdx === -1 && netCents > 0) {
      grossCents = netCents + discountCents - surchargeCents;
    }
    if (colMap.totalIdx === -1) {
      totalCents = netCents + serviceFeeCents;
    }

    rows.push({
      sale_date: parsedDate,
      product_code: productCode,
      product_name: productName,
      cfop,
      seller_name: sellerName,
      table_number: tableNumber,
      unit,
      quantity_millis: quantityMillis,
      unit_cents: unitCents,
      gross_cents: grossCents,
      discount_cents: discountCents,
      surcharge_cents: surchargeCents,
      net_cents: netCents,
      service_fee_cents: serviceFeeCents,
      total_cents: totalCents,
      people,
    });
  }

  if (rows.length === 0) {
    throw new Error('Nenhum lançamento de venda válido foi encontrado no CSV.');
  }

  let grossCents = 0;
  let discountCents = 0;
  let surchargeCents = 0;
  let netCents = 0;
  let serviceFeeCents = 0;
  let totalCents = 0;
  let minRowDate = rows[0].sale_date;
  let maxRowDate = rows[0].sale_date;

  for (const row of rows) {
    grossCents += row.gross_cents;
    discountCents += row.discount_cents;
    surchargeCents += row.surcharge_cents;
    netCents += row.net_cents;
    serviceFeeCents += row.service_fee_cents;
    totalCents += row.total_cents;
    if (row.sale_date < minRowDate) minRowDate = row.sale_date;
    if (row.sale_date > maxRowDate) maxRowDate = row.sale_date;
  }

  const periodStart = headerPeriodStart || minRowDate;
  const periodEnd = headerPeriodEnd || maxRowDate;
  const periodSource: 'header' | 'rows' = headerPeriodStart && headerPeriodEnd ? 'header' : 'rows';

  if (periodSource === 'rows') {
    warnings.push('Período não encontrado no cabeçalho interno; utilizado o intervalo das datas dos lançamentos.');
  }

  let footerTotalCents: number | null = null;
  for (const fline of footerLines) {
    const cells = splitCsvLine(fline, delimiter);
    if (colMap.totalIdx >= 0 && cells[colMap.totalIdx] && /\d/.test(cells[colMap.totalIdx])) {
      const candidate = parseMoneyToCents(cells[colMap.totalIdx]);
      if (candidate > 0) footerTotalCents = candidate;
    } else {
      for (let c = cells.length - 1; c >= 0; c--) {
        if (/\d+[,.]\d{2}/.test(cells[c])) {
          footerTotalCents = parseMoneyToCents(cells[c]);
          break;
        }
      }
    }
  }

  const accountingCheck = grossCents - discountCents + surchargeCents + serviceFeeCents;
  const internalDivergence = totalCents - accountingCheck;
  const footerDivergence = footerTotalCents !== null ? footerTotalCents - totalCents : 0;
  const divergenceCents = footerTotalCents !== null ? footerDivergence : internalDivergence;

  const companyName = detectedCompany || expectedCompany;
  const companyMatches =
    !expectedCompany ||
    !detectedCompany ||
    normalizeText(detectedCompany).includes(normalizeText(expectedCompany)) ||
    normalizeText(expectedCompany).includes(normalizeText(detectedCompany));

  if (!companyMatches) {
    warnings.push(
      `Empresa no arquivo ("${detectedCompany}") difere da configurada ("${expectedCompany}").`
    );
  }

  if (divergenceCents !== 0) {
    warnings.push(
      'Divergência financeira detectada entre os lançamentos e o total conferido. Revise o CSV antes de confirmar.'
    );
  }

  return {
    companyName,
    companyMatches,
    periodStart,
    periodEnd,
    periodSource,
    rows,
    grossCents,
    discountCents,
    surchargeCents,
    netCents,
    serviceFeeCents,
    totalCents,
    footerTotalCents,
    divergenceCents,
    fileHash,
    warnings,
  };
}

function formatCentsToBrl(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const reais = Math.floor(abs / 100);
  const centavos = String(abs % 100).padStart(2, '0');
  const reaisFormatted = reais.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}${reaisFormatted},${centavos}`;
}

function formatMillisToBr(millis: number): string {
  const intPart = Math.floor(millis / 1000);
  const fracPart = String(millis % 1000).padStart(3, '0');
  return `${intPart},${fracPart}`;
}

export function generateSampleHassanCsv(mode: 'quarter' | 'march_replacement' = 'quarter'): {
  filename: string;
  buffer: Buffer;
} {
  const products = [
    { code: '101', name: 'Esfiha Aberta de Carne', unit: 'un', priceCents: 990 },
    { code: '102', name: 'Esfiha Aberta de Queijo', unit: 'un', priceCents: 990 },
    { code: '105', name: 'Kibe Frito Tradicional', unit: 'un', priceCents: 1350 },
    { code: '112', name: 'Shawarma de Frango', unit: 'un', priceCents: 3890 },
    { code: '114', name: 'Shawarma Misto', unit: 'un', priceCents: 4490 },
    { code: '201', name: 'Homus Tahine com Pão Sírio', unit: 'un', priceCents: 3200 },
    { code: '204', name: 'Tabule Clássico', unit: 'un', priceCents: 2900 },
    { code: '208', name: 'Kafta na Brasa', unit: 'un', priceCents: 5890 },
    { code: '215', name: 'Prato Executivo Árabe', unit: 'un', priceCents: 6490 },
    { code: '220', name: 'Kibe Cru Especial', unit: 'kg', priceCents: 11800 },
    { code: '301', name: 'Suco Natural de Laranja', unit: 'un', priceCents: 1290 },
    { code: '305', name: 'Chá de Hortelã Fresco', unit: 'un', priceCents: 1090 },
    { code: '309', name: 'Água Mineral com Gás', unit: 'un', priceCents: 750 },
    { code: '401', name: 'Baklava de Pistache', unit: 'un', priceCents: 2150 },
  ];

  const sellers = [
    'Carlos Eduardo',
    'Mariane Silva',
    'Ahmed Hassan',
    'Lucas Oliveira',
    'Beatriz Santos',
  ];

  const startDate = mode === 'quarter' ? new Date('2026-01-01T12:00:00Z') : new Date('2026-03-01T12:00:00Z');
  const endDate = new Date('2026-03-31T12:00:00Z');

  const lines: string[] = [];
  const startLabel = mode === 'quarter' ? '01/01/2026' : '01/03/2026';
  const endLabel = '31/03/2026';

  lines.push('Empresa: HASSAN COZINHA ARABE');
  lines.push('Listagem de Venda Avulso');
  lines.push(`Período ${startLabel} à ${endLabel}`);
  lines.push('Código;Descrição;;Cfop;Valor Unitário;Qtd;Und;Vendedor;Data;SubTotal;Desconto;Acréscimo;Total;Serviço;Nº Pessoas;;T.com Serviço;Mesa / Cartao;;%');

  let totalQty = 0;
  let totalGross = 0;
  let totalDiscount = 0;
  let totalSurcharge = 0;
  let totalNet = 0;
  let totalService = 0;
  let grandTotal = 0;

  let seed = mode === 'quarter' ? 42 : 108;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  for (let d = new Date(startDate); d <= endDate; d.setUTCDate(d.getUTCDate() + 1)) {
    const dayOfWeek = d.getUTCDay();
    const isWeekend = dayOfWeek === 5 || dayOfWeek === 6 || dayOfWeek === 0;
    const entriesCount = isWeekend ? 14 : 8;

    const dd = String(d.getUTCDate()).padStart(2, '0');
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const yyyy = d.getUTCFullYear();
    const brDate = `${dd}/${mm}/${yyyy}`;

    for (let k = 0; k < entriesCount; k++) {
      const product = products[Math.floor(nextRand() * products.length)];
      const seller = sellers[Math.floor(nextRand() * sellers.length)];
      const table = String(1 + Math.floor(nextRand() * 24)).padStart(2, '0');

      const qtyMillis =
        product.unit === 'kg'
          ? (350 + Math.floor(nextRand() * 900))
          : (1 + Math.floor(nextRand() * 4)) * 1000;

      const grossCents = Math.round((product.priceCents * qtyMillis) / 1000);
      const hasDiscount = nextRand() < 0.14;
      const discountCents = hasDiscount ? Math.round(grossCents * 0.08) : 0;
      const hasSurcharge = !hasDiscount && nextRand() < 0.05;
      const surchargeCents = hasSurcharge ? 250 : 0;
      const netCents = grossCents - discountCents + surchargeCents;
      const hasService = nextRand() < 0.92;
      const serviceCents = hasService ? Math.round(netCents * 0.1) : 0;
      const totalCents = netCents + serviceCents;

      totalQty += qtyMillis;
      totalGross += grossCents;
      totalDiscount += discountCents;
      totalSurcharge += surchargeCents;
      totalNet += netCents;
      totalService += serviceCents;
      grandTotal += totalCents;

      lines.push(
        [
          product.code,
          product.name,
          '',
          '5102',
          formatCentsToBrl(product.priceCents),
          formatMillisToBr(qtyMillis),
          product.unit,
          seller,
          brDate,
          formatCentsToBrl(grossCents),
          formatCentsToBrl(discountCents),
          formatCentsToBrl(surchargeCents),
          formatCentsToBrl(netCents),
          formatCentsToBrl(serviceCents),
          '1',
          '',
          formatCentsToBrl(totalCents),
          table,
          '',
          '0,00',
        ].join(';')
      );
    }
  }

  lines.push(
    [
      '',
      '',
      '',
      '',
      '',
      formatMillisToBr(totalQty),
      '',
      '',
      '',
      formatCentsToBrl(totalGross),
      formatCentsToBrl(totalDiscount),
      formatCentsToBrl(totalSurcharge),
      formatCentsToBrl(totalNet),
      formatCentsToBrl(totalService),
      '',
      '',
      formatCentsToBrl(grandTotal),
      '',
      '',
      '',
    ].join(';')
  );

  const filename =
    mode === 'quarter'
      ? 'hassan-vendas-2026-01-a-03-teste.csv'
      : 'hassan-vendas-2026-03-reposicao-teste.csv';

  return {
    filename,
    buffer: Buffer.from(lines.join('\n'), 'utf8'),
  };
}
