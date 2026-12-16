import React, { useMemo, useState } from 'react';
import { ArrowDownUp, Search } from 'lucide-react';
import {
  formatCentsBRL,
  formatIntegerBR,
  formatMillisQty,
  formatPercent,
} from '../lib/format';
import type { DashboardPayload } from '../types';

interface ProductsViewProps {
  data: DashboardPayload | null;
  onSelectProduct: (productName: string) => void;
}

type SortKey = 'netCents' | 'quantityMillis' | 'discountCents' | 'grossCents';

export const ProductsView: React.FC<ProductsViewProps> = ({
  data,
  onSelectProduct,
}) => {
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('netCents');
  const [sortAsc, setSortAsc] = useState(false);

  const products = useMemo(() => {
    const list = data?.topProducts || [];
    const q = query.trim().toLowerCase();
    const filtered = q
      ? list.filter(
          (p) =>
            p.productName.toLowerCase().includes(q) ||
            p.productCode.toLowerCase().includes(q)
        )
      : list;

    return [...filtered].sort((a, b) => {
      const diff = a[sortBy] - b[sortBy];
      return sortAsc ? diff : -diff;
    });
  }, [data, query, sortBy, sortAsc]);

  const totalNet = data?.summary.netCents || 0;

  const toggleSort = (key: SortKey) => {
    if (sortBy === key) {
      setSortAsc(!sortAsc);
    } else {
      setSortBy(key);
      setSortAsc(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5DFD5] pb-5">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#1C1917]">
            Ranking completo de produtos
          </h1>
          <p className="text-sm text-[#57534E] mt-1">
            Quantidades agrupadas separadamente por unidade (un, kg). Toque em um produto para filtrar toda a dashboard.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-72">
            <Search className="w-4 h-4 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar produto ou código..."
              className="w-full min-h-[44px] pl-9 pr-3 py-2 text-base sm:text-sm bg-white border border-[#E5DFD5] rounded-lg focus:outline-none focus:border-[#B45309]"
            />
          </div>
          <select
            aria-label="Ordenar produtos por"
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value as SortKey);
              setSortAsc(false);
            }}
            className="md:hidden min-h-[44px] px-3 py-2 text-sm bg-white border border-[#E5DFD5] rounded-lg"
          >
            <option value="netCents">Maior líquido</option>
            <option value="quantityMillis">Maior quantidade</option>
            <option value="grossCents">Maior bruto</option>
            <option value="discountCents">Maior desconto</option>
          </select>
        </div>
      </div>

      {/* Mobile Card List (< md) */}
      <div className="space-y-3 md:hidden">
        {products.length === 0 ? (
          <div className="bg-white border border-[#E5DFD5] rounded-xl p-8 text-center text-sm text-[#78716C]">
            Nenhum produto encontrado.
          </div>
        ) : (
          products.map((p, idx) => (
            <button
              key={`${p.productCode}-${p.productName}-${p.unit}`}
              type="button"
              onClick={() => onSelectProduct(p.productName)}
              className="w-full text-left bg-white border border-[#E5DFD5] rounded-xl p-4 space-y-2.5 hover:border-[#B45309] transition-colors cursor-pointer"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="font-mono tabular-nums text-[11px] text-[#78716C] block">
                    #{String(idx + 1).padStart(2, '0')} · Cód. {p.productCode || '—'}
                  </span>
                  <span className="font-medium text-sm text-[#1C1917] block">
                    {p.productName}
                  </span>
                </div>
                <span className="font-mono tabular-nums text-sm font-semibold text-[#B45309] shrink-0">
                  {formatCentsBRL(p.netCents)}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#E5DFD5] text-xs">
                <div>
                  <span className="text-[#78716C] block">Qtde</span>
                  <span className="font-mono tabular-nums text-[#1C1917]">
                    {formatMillisQty(p.quantityMillis, p.unit)}
                  </span>
                </div>
                <div>
                  <span className="text-[#78716C] block">Descontos</span>
                  <span className="font-mono tabular-nums text-[#B91C1C]">
                    {formatCentsBRL(p.discountCents)}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[#78716C] block">Part.</span>
                  <span className="font-mono tabular-nums text-[#1C1917]">
                    {formatPercent(p.netCents, totalNet)}
                  </span>
                </div>
              </div>
            </button>
          ))
        )}
      </div>

      {/* Desktop Table (>= md) */}
      <div className="hidden md:block bg-white border border-[#E5DFD5] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-[#FAF8F5] border-b border-[#E5DFD5] text-[#57534E]">
              <tr>
                <th className="py-3 px-4 font-medium">#</th>
                <th className="py-3 px-4 font-medium">Código</th>
                <th className="py-3 px-4 font-medium">Produto</th>
                <th className="py-3 px-4 font-medium text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('quantityMillis')}
                    className="inline-flex items-center gap-1 hover:text-[#1C1917] cursor-pointer"
                  >
                    Quantidade
                    <ArrowDownUp className="w-3.5 h-3.5" />
                  </button>
                </th>
                <th className="py-3 px-4 font-medium text-right">Lanç.</th>
                <th className="py-3 px-4 font-medium text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('grossCents')}
                    className="inline-flex items-center gap-1 hover:text-[#1C1917] cursor-pointer"
                  >
                    Bruto
                    <ArrowDownUp className="w-3.5 h-3.5" />
                  </button>
                </th>
                <th className="py-3 px-4 font-medium text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('discountCents')}
                    className="inline-flex items-center gap-1 hover:text-[#1C1917] cursor-pointer"
                  >
                    Descontos
                    <ArrowDownUp className="w-3.5 h-3.5" />
                  </button>
                </th>
                <th className="py-3 px-4 font-medium text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('netCents')}
                    className="inline-flex items-center gap-1 hover:text-[#1C1917] cursor-pointer"
                  >
                    Líquido
                    <ArrowDownUp className="w-3.5 h-3.5" />
                  </button>
                </th>
                <th className="py-3 px-4 font-medium text-right">Part.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5DFD5]">
              {products.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-[#78716C]">
                    Nenhum produto encontrado.
                  </td>
                </tr>
              ) : (
                products.map((p, idx) => (
                  <tr
                    key={`${p.productCode}-${p.productName}-${p.unit}`}
                    className="hover:bg-[#FAF8F5]"
                  >
                    <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-[#78716C]">
                      {String(idx + 1).padStart(2, '0')}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-[#78716C]">
                      {p.productCode || '—'}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-[#1C1917]">
                      <button
                        type="button"
                        onClick={() => onSelectProduct(p.productName)}
                        className="text-left hover:text-[#B45309] transition-colors cursor-pointer"
                      >
                        {p.productName}
                      </button>
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-right whitespace-nowrap text-[#57534E]">
                      {formatMillisQty(p.quantityMillis, p.unit)}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-right text-[#57534E]">
                      {formatIntegerBR(p.rowCount)}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-right whitespace-nowrap">
                      {formatCentsBRL(p.grossCents)}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-right whitespace-nowrap text-[#B91C1C]">
                      {formatCentsBRL(p.discountCents)}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-right whitespace-nowrap font-semibold text-[#1C1917]">
                      {formatCentsBRL(p.netCents)}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-right text-[#78716C]">
                      {formatPercent(p.netCents, totalNet)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
