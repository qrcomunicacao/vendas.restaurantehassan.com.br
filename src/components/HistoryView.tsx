import React from 'react';
import { AlertTriangle, CheckCircle2, Upload } from 'lucide-react';
import {
  formatBrDate,
  formatCentsBRL,
  formatDateTimeBR,
  formatIntegerBR,
} from '../lib/format';
import type { ImportRecord, UserRole } from '../types';

interface HistoryViewProps {
  imports: ImportRecord[];
  loading: boolean;
  userRole: UserRole;
  onNavigateImport: () => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  imports,
  loading,
  userRole,
  onNavigateImport,
}) => {
  const canImport = userRole === 'admin' || userRole === 'manager';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5DFD5] pb-5">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#1C1917]">
            Histórico de importações
          </h1>
          <p className="text-sm text-[#57534E] mt-1">
            Registro auditável de cada arquivo gravado, período substituído, integridade SHA-256 e conferência financeira.
          </p>
        </div>

        {canImport && (
          <button
            type="button"
            onClick={onNavigateImport}
            className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#B45309] hover:bg-[#92400E] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            Nova importação
          </button>
        )}
      </div>

      {/* Mobile Cards (< md) */}
      <div className="space-y-3 md:hidden">
        {loading ? (
          <div className="bg-white border border-[#E5DFD5] rounded-xl p-8 text-center text-sm text-[#78716C]">
            Carregando histórico...
          </div>
        ) : imports.length === 0 ? (
          <div className="bg-white border border-[#E5DFD5] rounded-xl p-8 text-center text-sm text-[#78716C]">
            Nenhuma importação realizada ainda.
          </div>
        ) : (
          imports.map((imp) => (
            <article
              key={imp.id}
              className="bg-white border border-[#E5DFD5] rounded-xl p-4 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="font-medium text-sm text-[#1C1917] block truncate">
                    {imp.filename}
                  </span>
                  <span className="text-xs text-[#78716C] block">
                    {formatDateTimeBR(imp.created_at)} · {imp.imported_by}
                  </span>
                </div>
                <span className="font-mono tabular-nums text-sm font-semibold text-[#B45309] shrink-0">
                  {formatCentsBRL(imp.total_cents)}
                </span>
              </div>

              <div className="text-xs font-mono tabular-nums text-[#57534E]">
                Período: {formatBrDate(imp.period_start)} a {formatBrDate(imp.period_end)}
              </div>

              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#E5DFD5] text-xs">
                <div>
                  <span className="text-[#78716C] block">Gravados</span>
                  <span className="font-mono tabular-nums text-[#1C1917]">
                    {formatIntegerBR(imp.row_count)}
                  </span>
                </div>
                <div>
                  <span className="text-[#78716C] block">Subst.</span>
                  <span className="font-mono tabular-nums text-[#1C1917]">
                    {formatIntegerBR(imp.replaced_rows)}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[#78716C] block">Diverg.</span>
                  <span
                    className={`font-mono tabular-nums ${
                      imp.divergence_cents === 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                    }`}
                  >
                    {formatCentsBRL(imp.divergence_cents)}
                  </span>
                </div>
              </div>
            </article>
          ))
        )}
      </div>

      {/* Desktop Table (>= md) */}
      <div className="hidden md:block bg-white border border-[#E5DFD5] rounded-xl overflow-hidden">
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
                      <span className="text-xs text-[#78716C] block">
                        {imp.imported_by}
                        {imp.file_hash ? (
                          <span className="font-mono ml-2">· {imp.file_hash.slice(0, 10)}</span>
                        ) : null}
                      </span>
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
