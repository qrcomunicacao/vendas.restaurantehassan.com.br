import React from 'react';
import {
  formatCentsBRL,
  formatIntegerBR,
  formatPercent,
} from '../lib/format';
import type { DashboardPayload } from '../types';

interface SellersViewProps {
  data: DashboardPayload | null;
  onSelectSeller: (sellerName: string) => void;
}

export const SellersView: React.FC<SellersViewProps> = ({
  data,
  onSelectSeller,
}) => {
  const sellers = data?.sellers || [];
  const totalNet = data?.summary.netCents || 0;

  return (
    <div className="space-y-6">
      <div className="border-b border-[#E5DFD5] pb-5">
        <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#1C1917]">
          Desempenho por vendedor
        </h1>
        <p className="text-sm text-[#57534E] mt-1">
          Receita gerada, descontos concedidos e taxa de serviço por atendente. Clique em um nome para filtrar a dashboard.
        </p>
      </div>

      <div className="bg-white border border-[#E5DFD5] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-[#FAF8F5] border-b border-[#E5DFD5] text-[#57534E]">
              <tr>
                <th className="py-3 px-4 font-medium">#</th>
                <th className="py-3 px-4 font-medium">Vendedor</th>
                <th className="py-3 px-4 font-medium text-right">Lançamentos</th>
                <th className="py-3 px-4 font-medium text-right">Vendas brutas</th>
                <th className="py-3 px-4 font-medium text-right">Descontos</th>
                <th className="py-3 px-4 font-medium text-right">Acréscimos</th>
                <th className="py-3 px-4 font-medium text-right">Após descontos</th>
                <th className="py-3 px-4 font-medium text-right">Taxa de serviço</th>
                <th className="py-3 px-4 font-medium text-right">Total c/ serviço</th>
                <th className="py-3 px-4 font-medium text-right">Part.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5DFD5]">
              {sellers.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-[#78716C]">
                    Nenhum dado de vendedor disponível.
                  </td>
                </tr>
              ) : (
                sellers.map((s, idx) => (
                  <tr key={s.sellerName} className="hover:bg-[#FAF8F5]">
                    <td className="py-3 px-4 font-mono tabular-nums text-xs text-[#78716C]">
                      {String(idx + 1).padStart(2, '0')}
                    </td>
                    <td className="py-3 px-4 font-medium text-[#1C1917]">
                      <button
                        type="button"
                        onClick={() => onSelectSeller(s.sellerName)}
                        className="text-left hover:text-[#B45309] transition-colors cursor-pointer"
                      >
                        {s.sellerName}
                      </button>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right text-[#57534E]">
                      {formatIntegerBR(s.rowCount)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right whitespace-nowrap">
                      {formatCentsBRL(s.grossCents)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right whitespace-nowrap text-[#B91C1C]">
                      {formatCentsBRL(s.discountCents)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right whitespace-nowrap text-[#57534E]">
                      {formatCentsBRL(s.surchargeCents)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right whitespace-nowrap font-medium text-[#1C1917]">
                      {formatCentsBRL(s.netCents)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right whitespace-nowrap text-[#57534E]">
                      {formatCentsBRL(s.serviceFeeCents)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right whitespace-nowrap font-semibold text-[#B45309]">
                      {formatCentsBRL(s.totalCents)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right text-[#78716C]">
                      {formatPercent(s.netCents, totalNet)}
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
