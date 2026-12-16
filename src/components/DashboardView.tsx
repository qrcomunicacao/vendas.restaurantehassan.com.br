import React, { useMemo, useState } from 'react';
import {
  Download,
  FileJson,
  FileSpreadsheet,
  Filter,
  RotateCcw,
  Search,
  Upload,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  formatBrDate,
  formatCentsBRL,
  formatIntegerBR,
  formatMillisQty,
  formatMonthLabel,
  formatPercent,
} from '../lib/format';
import type { DashboardFilters, DashboardPayload, UserRole } from '../types';
import { DailyRevenueChart, MonthlyRevenueChart, WeekdayChart } from './Charts';

interface DashboardViewProps {
  token: string;
  userRole: UserRole;
  data: DashboardPayload | null;
  loading: boolean;
  filters: DashboardFilters;
  onChangeFilters: (next: DashboardFilters) => void;
  onResetFilters: () => void;
  onNavigateImport: () => void;
  onNavigateProducts: () => void;
  onNavigateSellers: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  token,
  userRole,
  data,
  loading,
  filters,
  onChangeFilters,
  onResetFilters,
  onNavigateImport,
  onNavigateProducts,
  onNavigateSellers,
}) => {
  const [productQuery, setProductQuery] = useState('');
  const [exportingCsv, setExportingCsv] = useState(false);
  const [exportingJson, setExportingJson] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const hasActiveFilters = Boolean(
    filters.startDate ||
      filters.endDate ||
      filters.seller ||
      filters.product ||
      filters.search
  );

  const filteredTopProducts = useMemo(() => {
    if (!data) return [];
    const q = productQuery.trim().toLowerCase();
    const list = q
      ? data.topProducts.filter(
          (p) =>
            p.productName.toLowerCase().includes(q) ||
            p.productCode.toLowerCase().includes(q)
        )
      : data.topProducts;
    return list.slice(0, 12);
  }, [data, productQuery]);

  const handleExportCsv = async () => {
    setExportError(null);
    setExportingCsv(true);
    try {
      await api.exportFilteredCsv(token, filters);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Falha ao exportar seleção CSV.'
      );
    } finally {
      setExportingCsv(false);
    }
  };

  const handleExportJson = async () => {
    setExportError(null);
    setExportingJson(true);
    try {
      await api.exportBackupJson(token);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Falha ao gerar backup JSON.'
      );
    } finally {
      setExportingJson(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="h-12 bg-white border border-[#E5DFD5] rounded-xl animate-pulse" />
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-24 bg-white border border-[#E5DFD5] rounded-xl animate-pulse"
            />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 h-80 bg-white border border-[#E5DFD5] rounded-xl animate-pulse" />
          <div className="lg:col-span-5 h-80 bg-white border border-[#E5DFD5] rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  const isEmptyDatabase =
    data && data.summary.rowCount === 0 && !hasActiveFilters && !data.dateBounds.minDate;

  if (isEmptyDatabase) {
    return (
      <div className="bg-white border border-[#E5DFD5] rounded-xl p-6 sm:p-12 max-w-3xl mx-auto my-6 text-center space-y-5">
        <div className="w-12 h-12 mx-auto rounded-xl bg-[#FAF8F5] border border-[#E5DFD5] flex items-center justify-center text-[#B45309]">
          <FileSpreadsheet className="w-6 h-6" />
        </div>
        <div className="space-y-2">
          <h1 className="font-display text-2xl font-semibold text-[#1C1917]">
            Nenhum relatório importado ainda
          </h1>
          <p className="text-sm text-[#57534E] max-w-lg mx-auto leading-relaxed">
            O banco está limpo e pronto para receber a primeira Listagem de Venda Avulso do Garçom Web.
          </p>
        </div>
        <div className="pt-2">
          <button
            type="button"
            onClick={onNavigateImport}
            className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#B45309] hover:bg-[#92400E] rounded-lg transition-colors cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            Ir para Importar CSV
          </button>
        </div>
      </div>
    );
  }

  const summary = data?.summary;
  const maxProductNet = Math.max(
    ...(filteredTopProducts.map((p) => p.netCents) || [1]),
    1
  );

  const selectMonthRange = (ym: string) => {
    const [year, month] = ym.split('-');
    const lastDay = new Date(Number(year), Number(month), 0).getDate();
    onChangeFilters({
      ...filters,
      startDate: `${ym}-01`,
      endDate: `${ym}-${String(lastDay).padStart(2, '0')}`,
    });
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Header & Filter Bar */}
      <section className="bg-white border border-[#E5DFD5] rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-[#1C1917]">
            <Filter className="w-4 h-4 text-[#B45309]" />
            <span>Filtros analíticos</span>
            {data?.dateBounds.minDate && data?.dateBounds.maxDate && (
              <span className="text-xs font-normal text-[#78716C] sm:ml-1 font-mono tabular-nums">
                {formatBrDate(data.dateBounds.minDate)} –{' '}
                {formatBrDate(data.dateBounds.maxDate)}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={exportingCsv}
              onClick={() => void handleExportCsv()}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1C1917] bg-[#FAF8F5] hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#B45309]" />
              {exportingCsv ? 'Exportando...' : 'Exportar CSV'}
            </button>

            {(userRole === 'admin' || userRole === 'manager') && (
              <button
                type="button"
                disabled={exportingJson}
                onClick={() => void handleExportJson()}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#57534E] bg-[#FAF8F5] hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileJson className="w-3.5 h-3.5" />
                {exportingJson ? 'Gerando...' : 'Backup JSON'}
              </button>
            )}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={onResetFilters}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#92400E] bg-[#FEF3C7]/40 hover:bg-[#FEF3C7]/70 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Limpar filtros
              </button>
            )}
          </div>
        </div>

        {exportError && (
          <p className="text-xs text-[#991B1B]" role="alert">
            {exportError}
          </p>
        )}

        {/* Quick month pills / chips strip scrollable horizontally on mobile */}
        {data && data.monthly.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1">
            {data.monthly.slice(-6).map((m) => {
              const [y, mo] = m.month.split('-');
              const lastDay = new Date(Number(y), Number(mo), 0).getDate();
              const isSelected =
                filters.startDate === `${m.month}-01` &&
                filters.endDate === `${m.month}-${String(lastDay).padStart(2, '0')}`;
              return (
                <button
                  key={m.month}
                  type="button"
                  onClick={() => selectMonthRange(m.month)}
                  className={`min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isSelected
                      ? 'bg-[#B45309] text-white'
                      : 'bg-[#FAF8F5] text-[#57534E] hover:bg-[#F3EFE8] border border-[#E5DFD5]'
                  }`}
                >
                  {formatMonthLabel(m.month)}
                </button>
              );
            })}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label
              htmlFor="filter-start"
              className="block text-[11px] font-medium text-[#78716C] mb-1"
            >
              Data inicial
            </label>
            <input
              id="filter-start"
              type="date"
              value={filters.startDate}
              onChange={(e) =>
                onChangeFilters({ ...filters, startDate: e.target.value })
              }
              className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 text-base sm:text-xs bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg focus:outline-none focus:border-[#B45309] focus:bg-white"
            />
          </div>

          <div>
            <label
              htmlFor="filter-end"
              className="block text-[11px] font-medium text-[#78716C] mb-1"
            >
              Data final
            </label>
            <input
              id="filter-end"
              type="date"
              value={filters.endDate}
              onChange={(e) =>
                onChangeFilters({ ...filters, endDate: e.target.value })
              }
              className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 text-base sm:text-xs bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg focus:outline-none focus:border-[#B45309] focus:bg-white"
            />
          </div>

          <div>
            <label
              htmlFor="filter-seller"
              className="block text-[11px] font-medium text-[#78716C] mb-1"
            >
              Vendedor / Garçom
            </label>
            <select
              id="filter-seller"
              value={filters.seller}
              onChange={(e) =>
                onChangeFilters({ ...filters, seller: e.target.value })
              }
              className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 text-base sm:text-xs bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg focus:outline-none focus:border-[#B45309] focus:bg-white"
            >
              <option value="">Todos os vendedores</option>
              {data?.filterOptions.sellers.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-product"
              className="block text-[11px] font-medium text-[#78716C] mb-1"
            >
              Produto
            </label>
            <select
              id="filter-product"
              value={filters.product}
              onChange={(e) =>
                onChangeFilters({ ...filters, product: e.target.value })
              }
              className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 text-base sm:text-xs bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg focus:outline-none focus:border-[#B45309] focus:bg-white"
            >
              <option value="">Todos os produtos</option>
              {data?.filterOptions.products.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-search"
              className="block text-[11px] font-medium text-[#78716C] mb-1"
            >
              Busca rápida
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#78716C] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                id="filter-search"
                type="text"
                value={filters.search}
                onChange={(e) =>
                  onChangeFilters({ ...filters, search: e.target.value })
                }
                placeholder="Produto, código ou garçom"
                className="w-full min-h-[44px] sm:min-h-[38px] pl-8 pr-3 py-2 text-base sm:text-xs bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg focus:outline-none focus:border-[#B45309] focus:bg-white"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Primary KPI Strip */}
      <section className="bg-white border border-[#E5DFD5] rounded-xl grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 divide-y md:divide-y-0 md:divide-x divide-[#E5DFD5] overflow-hidden">
        <div className="p-4 sm:p-5 space-y-1 border-r border-[#E5DFD5] md:border-r-0">
          <span className="text-xs text-[#78716C] block">Vendas brutas</span>
          <span className="font-mono tabular-nums text-lg sm:text-xl font-semibold text-[#1C1917] block">
            {formatCentsBRL(summary?.grossCents || 0)}
          </span>
          <span className="text-[11px] font-mono tabular-nums text-[#78716C] block">
            {formatIntegerBR(summary?.rowCount || 0)} lançamentos
          </span>
        </div>

        <div className="p-4 sm:p-5 space-y-1">
          <span className="text-xs text-[#78716C] block">Descontos</span>
          <span className="font-mono tabular-nums text-lg sm:text-xl font-semibold text-[#B91C1C] block">
            {formatCentsBRL(summary?.discountCents || 0)}
          </span>
          <span className="text-[11px] font-mono tabular-nums text-[#78716C] block">
            {formatPercent(summary?.discountCents || 0, summary?.grossCents || 0)} do bruto
          </span>
        </div>

        <div className="p-4 sm:p-5 space-y-1 border-r border-[#E5DFD5] md:border-r-0">
          <span className="text-xs text-[#78716C] block">Acréscimos</span>
          <span className="font-mono tabular-nums text-lg sm:text-xl font-semibold text-[#1C1917] block">
            {formatCentsBRL(summary?.surchargeCents || 0)}
          </span>
          <span className="text-[11px] font-mono tabular-nums text-[#78716C] block">
            {formatIntegerBR(summary?.productCodesCount || 0)} produtos únicos
          </span>
        </div>

        <div className="p-4 sm:p-5 space-y-1">
          <span className="text-xs text-[#78716C] block">Após descontos</span>
          <span className="font-mono tabular-nums text-lg sm:text-xl font-semibold text-[#1C1917] block">
            {formatCentsBRL(summary?.netCents || 0)}
          </span>
          <span className="text-[11px] font-mono tabular-nums text-[#78716C] block">
            {formatIntegerBR(summary?.activeDays || 0)} dias com venda
          </span>
        </div>

        <div className="p-4 sm:p-5 space-y-1 border-r border-[#E5DFD5] md:border-r-0">
          <span className="text-xs text-[#78716C] block">Taxas de serviço</span>
          <span className="font-mono tabular-nums text-lg sm:text-xl font-semibold text-[#1C1917] block">
            {formatCentsBRL(summary?.serviceFeeCents || 0)}
          </span>
          <span className="text-[11px] font-mono tabular-nums text-[#78716C] block">
            {formatPercent(summary?.serviceFeeCents || 0, summary?.netCents || 0)} do líquido
          </span>
        </div>

        <div className="p-4 sm:p-5 space-y-1 bg-[#FAF8F5]/60">
          <span className="text-xs font-medium text-[#92400E] block">
            Total com serviço
          </span>
          <span className="font-mono tabular-nums text-lg sm:text-xl font-semibold text-[#B45309] block">
            {formatCentsBRL(summary?.totalCents || 0)}
          </span>
          <span className="text-[11px] font-mono tabular-nums text-[#57534E] block truncate">
            {summary?.unitsBreakdown
              .slice(0, 2)
              .map((u) => formatMillisQty(u.quantityMillis, u.unit))
              .join(' · ') || '0 un'}
          </span>
        </div>
      </section>

      {/* Row 1: Monthly Revenue + Financial Adjustments Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-8 bg-white border border-[#E5DFD5] rounded-xl p-4 sm:p-6 flex flex-col justify-between">
          <div className="mb-3">
            <h2 className="font-display text-lg font-semibold text-[#1C1917]">
              Faturamento mensal
            </h2>
            <p className="text-xs text-[#78716C]">
              Composição entre vendas após descontos e taxa de serviço por competência
            </p>
          </div>
          <MonthlyRevenueChart data={data?.monthly || []} />
        </section>

        <section className="lg:col-span-4 bg-white border border-[#E5DFD5] rounded-xl p-4 sm:p-6 space-y-4">
          <div className="border-b border-[#E5DFD5] pb-3">
            <h2 className="font-display text-lg font-semibold text-[#1C1917]">
              Descontos, acréscimos e serviço
            </h2>
            <p className="text-xs text-[#78716C]">
              Conciliação financeira do recorte filtrado
            </p>
          </div>

          <dl className="divide-y divide-[#E5DFD5] text-sm">
            <div className="py-2.5 flex items-center justify-between gap-2">
              <dt className="text-[#57534E]">Vendas brutas</dt>
              <dd className="font-mono tabular-nums font-medium text-[#1C1917]">
                {formatCentsBRL(summary?.grossCents || 0)}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <dt className="text-[#57534E]">(-) Descontos concedidos</dt>
              <dd className="font-mono tabular-nums font-medium text-[#B91C1C]">
                -{formatCentsBRL(summary?.discountCents || 0)}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <dt className="text-[#57534E]">(+) Acréscimos lançados</dt>
              <dd className="font-mono tabular-nums font-medium text-[#1C1917]">
                +{formatCentsBRL(summary?.surchargeCents || 0)}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <dt className="font-medium text-[#1C1917]">(=) Vendas após descontos</dt>
              <dd className="font-mono tabular-nums font-semibold text-[#1C1917]">
                {formatCentsBRL(summary?.netCents || 0)}
              </dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <dt className="text-[#57534E]">(+) Taxas de serviço</dt>
              <dd className="font-mono tabular-nums font-medium text-[#1C1917]">
                +{formatCentsBRL(summary?.serviceFeeCents || 0)}
              </dd>
            </div>
            <div className="pt-3 flex items-center justify-between gap-2">
              <dt className="font-semibold text-[#1C1917]">(=) Total com serviço</dt>
              <dd className="font-mono tabular-nums text-base font-semibold text-[#B45309]">
                {formatCentsBRL(summary?.totalCents || 0)}
              </dd>
            </div>
          </dl>
        </section>
      </div>

      {/* Row 2: Daily Revenue (last 31 active days) + Weekdays */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-7 bg-white border border-[#E5DFD5] rounded-xl p-4 sm:p-6">
          <div className="mb-3">
            <h2 className="font-display text-lg font-semibold text-[#1C1917]">
              Faturamento diário
            </h2>
            <p className="text-xs text-[#78716C]">
              Últimos 31 dias com lançamentos dentro dos filtros ativos
            </p>
          </div>
          <DailyRevenueChart data={data?.daily || []} />
        </section>

        <section className="lg:col-span-5 bg-white border border-[#E5DFD5] rounded-xl p-4 sm:p-6">
          <div className="mb-4">
            <h2 className="font-display text-lg font-semibold text-[#1C1917]">
              Vendas por dia da semana
            </h2>
            <p className="text-xs text-[#78716C]">
              Distribuição semanal do faturamento com serviço
            </p>
          </div>
          <WeekdayChart data={data?.weekdays || []} />
        </section>
      </div>

      {/* Row 3: Top Products + Seller Performance */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 bg-white border border-[#E5DFD5] rounded-xl p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#1C1917]">
                Ranking de produtos vendidos
              </h2>
              <p className="text-xs text-[#78716C]">
                Quantidades separadas por unidade · Top 12 no recorte
              </p>
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:flex-initial">
                <Search className="w-3.5 h-3.5 text-[#78716C] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={productQuery}
                  onChange={(e) => setProductQuery(e.target.value)}
                  placeholder="Filtrar ranking..."
                  className="w-full min-h-[40px] sm:min-h-[34px] pl-8 pr-3 py-1.5 text-base sm:text-xs bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg focus:outline-none focus:border-[#B45309]"
                />
              </div>
              <button
                type="button"
                onClick={onNavigateProducts}
                className="min-h-[40px] sm:min-h-[34px] px-2 text-xs font-medium text-[#B45309] hover:underline whitespace-nowrap cursor-pointer"
              >
                Ver todos
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E5DFD5] text-[#78716C]">
                <tr>
                  <th className="py-2 pr-3 font-medium">Produto</th>
                  <th className="py-2 px-2 font-medium text-right">Qtde</th>
                  <th className="py-2 px-2 font-medium text-right">Líquido</th>
                  <th className="py-2 pl-2 font-medium text-right">Part.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5DFD5]">
                {filteredTopProducts.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-[#78716C]">
                      Nenhum produto encontrado para o filtro atual.
                    </td>
                  </tr>
                ) : (
                  filteredTopProducts.map((p, idx) => {
                    const barPct = Math.max(
                      3,
                      Math.round((p.netCents / maxProductNet) * 100)
                    );
                    return (
                      <tr
                        key={`${p.productCode}-${p.productName}-${p.unit}`}
                        className="hover:bg-[#FAF8F5]"
                      >
                        <td className="py-2.5 pr-3">
                          <div className="flex items-baseline gap-2">
                            <span className="font-mono tabular-nums text-[11px] text-[#78716C] w-5 shrink-0">
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                            <div className="min-w-0 flex-1">
                              <span className="font-medium text-[#1C1917] block truncate max-w-[190px] sm:max-w-[260px]">
                                {p.productName}
                              </span>
                              <div className="h-1 w-full max-w-[180px] bg-[#F3EFE8] rounded-xs mt-1 overflow-hidden">
                                <div
                                  className="h-full bg-[#B45309]/80"
                                  style={{ width: `${barPct}%` }}
                                />
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-2 font-mono tabular-nums text-right whitespace-nowrap text-[#57534E]">
                          {formatMillisQty(p.quantityMillis, p.unit)}
                        </td>
                        <td className="py-2.5 px-2 font-mono tabular-nums text-right whitespace-nowrap font-medium text-[#1C1917]">
                          {formatCentsBRL(p.netCents)}
                        </td>
                        <td className="py-2.5 pl-2 font-mono tabular-nums text-right whitespace-nowrap text-[#78716C]">
                          {formatPercent(p.netCents, summary?.netCents || 0)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="lg:col-span-5 bg-white border border-[#E5DFD5] rounded-xl p-4 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#1C1917]">
                Desempenho por vendedor
              </h2>
              <p className="text-xs text-[#78716C]">
                Lançamentos, descontos aplicados e taxa de serviço gerada
              </p>
            </div>
            <button
              type="button"
              onClick={onNavigateSellers}
              className="min-h-[40px] sm:min-h-[34px] px-2 text-xs font-medium text-[#B45309] hover:underline whitespace-nowrap cursor-pointer"
            >
              Detalhar
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E5DFD5] text-[#78716C]">
                <tr>
                  <th className="py-2 pr-2 font-medium">Vendedor</th>
                  <th className="py-2 px-2 font-medium text-right">Itens</th>
                  <th className="py-2 px-2 font-medium text-right">Serviço</th>
                  <th className="py-2 pl-2 font-medium text-right">Líquido</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5DFD5]">
                {(data?.sellers || []).length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-[#78716C]">
                      Nenhum vendedor no filtro atual.
                    </td>
                  </tr>
                ) : (
                  (data?.sellers || []).slice(0, 10).map((s) => (
                    <tr key={s.sellerName} className="hover:bg-[#FAF8F5]">
                      <td className="py-2.5 pr-2 font-medium text-[#1C1917]">
                        <button
                          type="button"
                          onClick={() =>
                            onChangeFilters({
                              ...filters,
                              seller: filters.seller === s.sellerName ? '' : s.sellerName,
                            })
                          }
                          className="text-left hover:text-[#B45309] transition-colors cursor-pointer py-1"
                        >
                          {s.sellerName}
                        </button>
                      </td>
                      <td className="py-2.5 px-2 font-mono tabular-nums text-right text-[#57534E]">
                        {formatIntegerBR(s.rowCount)}
                      </td>
                      <td className="py-2.5 px-2 font-mono tabular-nums text-right text-[#57534E]">
                        {formatCentsBRL(s.serviceFeeCents)}
                      </td>
                      <td className="py-2.5 pl-2 font-mono tabular-nums text-right font-medium text-[#1C1917]">
                        {formatCentsBRL(s.netCents)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
};
