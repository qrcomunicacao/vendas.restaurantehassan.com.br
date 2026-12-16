import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { SaleRowInput } from './types.ts';

type RawTuple = [
  string, // 0: product_code
  string, // 1: product_name
  string, // 2: sale_date YYYY-MM-DD
  string, // 3: seller_name
  string, // 4: table_number
  number, // 5: quantity (float)
  number, // 6: gross_cents
  number, // 7: discount_cents
  number, // 8: extra/surcharge_cents
  number, // 9: net_cents
  number, // 10: service_fee_cents
  number, // 11: total_cents
];

export interface InitialSeedPayload {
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
}

const SEED_PATH = path.resolve(process.cwd(), 'server/seed/hassan-initial.json');

export function isInitialSeedAvailable(): boolean {
  return fs.existsSync(SEED_PATH);
}

export function loadInitialSeedPayload(): InitialSeedPayload {
  if (!fs.existsSync(SEED_PATH)) {
    throw new Error('Arquivo de dados iniciais do servidor não encontrado.');
  }

  const rawBuffer = fs.readFileSync(SEED_PATH);
  const fileHash = crypto.createHash('sha256').update(rawBuffer).digest('hex');
  const tuples = JSON.parse(rawBuffer.toString('utf8')) as RawTuple[];

  if (!Array.isArray(tuples) || tuples.length === 0) {
    throw new Error('Dados iniciais vazios ou inválidos.');
  }

  let minDate = tuples[0][2];
  let maxDate = tuples[0][2];
  let grossCents = 0;
  let discountCents = 0;
  let surchargeCents = 0;
  let netCents = 0;
  let serviceFeeCents = 0;
  let totalCents = 0;

  const rows: SaleRowInput[] = tuples.map((t) => {
    const qtyMillis = Math.round(Number(t[5] || 0) * 1000);
    const gross = Number(t[6] || 0);
    const discount = Number(t[7] || 0);
    const surcharge = Number(t[8] || 0);
    const net = Number(t[9] || 0);
    const service = Number(t[10] || 0);
    const total = Number(t[11] || 0);
    const unitCents = qtyMillis > 0 ? Math.round((gross * 1000) / qtyMillis) : 0;

    if (t[2] < minDate) minDate = t[2];
    if (t[2] > maxDate) maxDate = t[2];

    grossCents += gross;
    discountCents += discount;
    surchargeCents += surcharge;
    netCents += net;
    serviceFeeCents += service;
    totalCents += total;

    return {
      sale_date: t[2],
      product_code: String(t[0] ?? ''),
      product_name: String(t[1] ?? ''),
      cfop: '',
      seller_name: String(t[3] ?? 'Não informado'),
      table_number: String(t[4] ?? ''),
      unit: 'un',
      quantity_millis: qtyMillis,
      unit_cents: unitCents,
      gross_cents: gross,
      discount_cents: discount,
      surcharge_cents: surcharge,
      net_cents: net,
      service_fee_cents: service,
      total_cents: total,
      people: 1,
    };
  });

  const expectedNet = grossCents - discountCents + surchargeCents;
  const expectedTotal = expectedNet + serviceFeeCents;
  const divergenceCents = totalCents - expectedTotal;

  return {
    filename: 'base-inicial-hassan-2026.json',
    companyName: process.env.REPORT_COMPANY?.trim() || 'HASSAN COZINHA ARABE',
    periodStart: minDate,
    periodEnd: maxDate,
    rows,
    grossCents,
    discountCents,
    surchargeCents,
    netCents,
    serviceFeeCents,
    totalCents,
    divergenceCents,
    fileHash,
  };
}
