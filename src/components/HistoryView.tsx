import React from 'react';
import { CheckCircle2, AlertTriangle, Upload } from 'lucide-react';
import {
  formatBrDate,
  formatCentsBRL,
  formatDateTimeBR,
  formatIntegerBR,
} from '../lib/format';
import type { ImportRecord } from '../types';

interface HistoryViewProps {
  imports: ImportRecord[];
  loading: boolean;
  onNavigateImport: () => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  imports,
  loading,
  onNavigateImport,
}) => {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5DFD5] pb-5">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#1C1917]">
            Histórico de importações
          </h1>
          <p className="text-sm text-[#57534E] mt-1">
            Registro auditável de cada arquivo CSV gravado, período substituído e conferência financeira.
          </p>
        </div>

        <button
          type="button"
          onClick={onNavigateImport}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#B45309] hover:bg-[#92400E] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Upload className="w-4 h-4" />
          Nova importação
        </button>
      </div>

      <div className="bg-white border border-[#E5DFD5] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-[#FAF8F5] border-b border-[#E5DFD5] text-[#57534E]">
              <tr>
                <th className="py-3 px-4 font-medium">Data / Hora</th>
                <th className="py-3 px-4 font-medium">Arquivo</th>
                <th className="py-3 px-4 font-medium">Período</th>
                <th className="py-3 px-4 font-medium text-right">Gravados</th>
                <th className="py-3 px-4 font-medium text-right">Substituídos</th>
                <th className="py-3 px-4 font-medium text-right">Bruto</th>
                <th className="py-3 px-4 font-medium text-right">Líquido</th>
                <th className="py-3 px-4 font-medium text-right">Serviço</th>
                <th className="py-3 px-4 font-medium text-right">Total c/ Serviço</th>
                <th className="py-3 px-4 font-medium text-right">Divergência</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5DFD5]">
              {loading ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-[#78716C]">
                    Carregando histórico...
                  </td>
                </tr>
              ) : imports.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-[#78716C]">
                    Nenhuma importação realizada ainda.
                  </td>
                </tr>
              ) : (
                imports.map((imp) => (
                  <tr key={imp.id} className="hover:bg-[#FAF8F5]">
                    <td className="py-3 px-4 font-mono tabular-nums text-xs whitespace-nowrap text-[#57534E]">
                      {formatDateTimeBR(imp.created_at)}
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-medium text-[#1C1917] block">
                        {imp.filename}
                      </span>
                      <span className="text-xs text-[#78716C]">{imp.imported_by}</span>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-xs whitespace-nowrap">
                      {formatBrDate(imp.period_start)} a {formatBrDate(imp.period_end)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right">
                      {formatIntegerBR(imp.row_count)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right text-[#78716C]">
                      {formatIntegerBR(imp.replaced_rows)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right whitespace-nowrap">
                      {formatCentsBRL(imp.gross_cents)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right whitespace-nowrap">
                      {formatCentsBRL(imp.net_cents)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right whitespace-nowrap">
                      {formatCentsBRL(imp.service_fee_cents)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right whitespace-nowrap font-semibold text-[#1C1917]">
                      {formatCentsBRL(imp.total_cents)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right whitespace-nowrap">
                      {imp.divergence_cents === 0 ? (
                        <span className="inline-flex items-center gap-1 text-[#15803D] font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {formatCentsBRL(0)}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[#B91C1C] font-medium">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          {formatCentsBRL(imp.divergence_cents)}
                        </span>
                      )}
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
