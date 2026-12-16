import React, { useState } from 'react';
import {
  formatBrDate,
  formatCentsBRL,
  formatCentsCompactBRL,
  formatIntegerBR,
  formatMonthLabel,
  formatPercent,
  formatShortDay,
} from '../lib/format';
import type { DashboardPayload } from '../types';

interface MonthlyChartProps {
  data: DashboardPayload['monthly'];
}

export const MonthlyRevenueChart: React.FC<MonthlyChartProps> = ({ data }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (data.length === 0) {
    return (
      <div className="h-64 flex items-center justify-center text-sm text-[#78716C]">
        Nenhum faturamento mensal disponível para os filtros atuais.
      </div>
    );
  }

  const maxTotal = Math.max(...data.map((m) => m.totalCents), 1);
  const active = hoveredIdx !== null ? data[hoveredIdx] : data[data.length - 1];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-[#E5DFD5] pb-3 text-xs">
        <div className="flex items-center gap-4 text-[#57534E]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#B45309] inline-block" />
            Líquido de descontos
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#E7D3B8] inline-block" />
            Taxa de serviço
          </span>
        </div>
        {active && (
          <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-[#1C1917]">
            <span className="font-sans font-medium text-[#78716C]">
              {formatMonthLabel(active.month)}:
            </span>
            <span>Bruto {formatCentsBRL(active.grossCents)}</span>
            <span aria-hidden="true" className="text-[#D6CFC5]">·</span>
            <span>Líquido {formatCentsBRL(active.netCents)}</span>
            <span aria-hidden="true" className="text-[#D6CFC5]">·</span>
            <span className="font-semibold text-[#B45309]">
              Total {formatCentsBRL(active.totalCents)}
            </span>
          </div>
        )}
      </div>

      <div className="h-56 flex items-end gap-3 pt-4">
        {data.map((item, idx) => {
          const netPct = Math.max(4, Math.round((item.netCents / maxTotal) * 100));
          const srvPct = Math.round((item.serviceFeeCents / maxTotal) * 100);
          const isHovered = hoveredIdx === idx;
          return (
            <button
              key={item.month}
              type="button"
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              onFocus={() => setHoveredIdx(idx)}
              className="flex-1 min-w-[44px] h-full flex flex-col justify-end items-center group cursor-pointer focus:outline-none"
            >
              <span className="text-[11px] font-mono tabular-nums text-[#57534E] mb-1.5">
                {formatCentsCompactBRL(item.totalCents)}
              </span>
              <div
                className={`w-full max-w-[64px] flex flex-col justify-end rounded-t-md overflow-hidden transition-opacity ${
                  hoveredIdx !== null && !isHovered ? 'opacity-65' : 'opacity-100'
                }`}
                style={{ height: `${Math.min(100, netPct + srvPct)}%` }}
              >
                {srvPct > 0 && (
                  <div
                    className="w-full bg-[#E7D3B8]"
                    style={{ height: `${(srvPct / (netPct + srvPct)) * 100}%` }}
                  />
                )}
                <div
                  className="w-full bg-[#B45309]"
                  style={{ height: `${(netPct / (netPct + srvPct)) * 100}%` }}
                />
              </div>
              <span className="mt-2 text-xs font-medium text-[#44403C] whitespace-nowrap">
                {formatMonthLabel(item.month)}
              </span>
              <span className="text-[11px] font-mono tabular-nums text-[#78716C]">
                {formatIntegerBR(item.rowCount)} itens
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

interface DailyChartProps {
  data: DashboardPayload['daily'];
}

export const DailyRevenueChart: React.FC<DailyChartProps> = ({ data }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (data.length === 0) {
    return (
      <div className="h-64 flex items-center justify-center text-sm text-[#78716C]">
        Sem lançamentos diários no período selecionado.
      </div>
    );
  }

  const maxTotal = Math.max(...data.map((d) => d.totalCents), 1);
  const avgTotal = Math.round(
    data.reduce((acc, d) => acc + d.totalCents, 0) / data.length
  );
  const avgLineBottomPct = Math.round((avgTotal / maxTotal) * 100);
  const active = hoveredIdx !== null ? data[hoveredIdx] : data[data.length - 1];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-[#E5DFD5] pb-3 text-xs">
        <div className="text-[#57534E]">
          Média diária no recorte:{' '}
          <span className="font-mono tabular-nums font-medium text-[#1C1917]">
            {formatCentsBRL(avgTotal)}
          </span>
        </div>
        {active && (
          <div className="flex flex-wrap items-center gap-2.5 font-mono tabular-nums text-[#1C1917]">
            <span className="font-sans font-medium text-[#78716C]">
              {formatBrDate(active.date)}
            </span>
            <span aria-hidden="true" className="text-[#D6CFC5]">·</span>
            <span>{formatIntegerBR(active.rowCount)} lanç.</span>
            <span aria-hidden="true" className="text-[#D6CFC5]">·</span>
            <span className="font-semibold text-[#B45309]">
              {formatCentsBRL(active.totalCents)}
            </span>
          </div>
        )}
      </div>

      <div className="relative h-52 pt-4">
        <div
          className="absolute left-0 right-0 border-t border-dashed border-[#B45309]/45 pointer-events-none"
          style={{ bottom: `calc(${avgLineBottomPct}% * 0.8 + 24px)` }}
        />

        <div className="h-full flex items-end gap-1">
          {data.map((day, idx) => {
            const heightPct = Math.max(4, Math.round((day.totalCents / maxTotal) * 100));
            const isHovered = hoveredIdx === idx;
            const showLabel =
              idx === 0 ||
              idx === data.length - 1 ||
              idx % Math.max(1, Math.floor(data.length / 6)) === 0;

            return (
              <button
                key={day.date}
                type="button"
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                onFocus={() => setHoveredIdx(idx)}
                aria-label={`${formatBrDate(day.date)}: ${formatCentsBRL(day.totalCents)}`}
                className="flex-1 min-w-[6px] h-full flex flex-col justify-end items-center cursor-pointer focus:outline-none"
              >
                <div className="w-full flex-1 flex items-end justify-center">
                  <div
                    className={`w-full max-w-[18px] rounded-t-xs transition-colors ${
                      isHovered
                        ? 'bg-[#92400E]'
                        : 'bg-[#C26A27]/85 hover:bg-[#B45309]'
                    }`}
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
                <span className="mt-2 h-4 text-[10px] font-mono tabular-nums text-[#78716C] whitespace-nowrap">
                  {showLabel ? formatShortDay(day.date) : ''}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

interface WeekdayChartProps {
  data: DashboardPayload['weekdays'];
}

export const WeekdayChart: React.FC<WeekdayChartProps> = ({ data }) => {
  const totalAll = data.reduce((acc, w) => acc + w.totalCents, 0);
  const maxDay = Math.max(...data.map((w) => w.totalCents), 1);

  if (totalAll === 0) {
    return (
      <div className="h-52 flex items-center justify-center text-sm text-[#78716C]">
        Sem dados por dia da semana.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {data.map((day) => {
        const widthPct = Math.round((day.totalCents / maxDay) * 100);
        return (
          <div key={day.weekdayIndex} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#1C1917] w-20">{day.label}</span>
              <div className="flex items-center gap-3 font-mono tabular-nums text-[#57534E]">
                <span>{formatIntegerBR(day.rowCount)} lanç.</span>
                <span className="w-12 text-right text-[#78716C]">
                  {formatPercent(day.totalCents, totalAll)}
                </span>
                <span className="w-28 text-right font-medium text-[#1C1917]">
                  {formatCentsBRL(day.totalCents)}
                </span>
              </div>
            </div>
            <div className="h-2 w-full bg-[#F3EFE8] rounded-xs overflow-hidden">
              <div
                className="h-full bg-[#B45309] rounded-xs transition-all"
                style={{ width: `${Math.max(day.totalCents > 0 ? 2 : 0, widthPct)}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};
