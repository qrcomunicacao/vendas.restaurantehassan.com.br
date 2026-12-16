import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  DatabaseBackup,
  FileSpreadsheet,
  FlaskConical,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  formatBrDate,
  formatCentsBRL,
  formatIntegerBR,
  formatMillisQty,
} from '../lib/format';
import type {
  CsvPreviewSummary,
  ImportRecord,
  SystemStatus,
  UserRole,
} from '../types';

interface CsvImportViewProps {
  token: string;
  userRole: UserRole;
  systemStatus: SystemStatus;
  hasExistingData: boolean;
  onImportCommitted: (record: ImportRecord) => Promise<void>;
  onNavigateDashboard: () => void;
}

export const CsvImportView: React.FC<CsvImportViewProps> = ({
  token,
  userRole,
  systemStatus,
  hasExistingData,
  onImportCommitted,
  onNavigateDashboard,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [restoringSeed, setRestoringSeed] = useState(false);
  const [confirmSeedRestore, setConfirmSeedRestore] = useState(false);
  const [confirmedUpload, setConfirmedUpload] = useState(false);
  const [preview, setPreview] = useState<CsvPreviewSummary | null>(null);
  const [committedRecord, setCommittedRecord] = useState<ImportRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canImport = userRole === 'admin' || userRole === 'manager';

  const handleFile = async (file: File) => {
    setError(null);
    setCommittedRecord(null);
    setConfirmedUpload(false);
    setLoadingPreview(true);
    try {
      const result = await api.previewCsv(token, file);
      setPreview(result);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao validar o arquivo CSV.'
      );
      setPreview(null);
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleSampleLoad = async (mode: 'quarter' | 'march_replacement') => {
    setError(null);
    setCommittedRecord(null);
    setConfirmedUpload(false);
    setLoadingPreview(true);
    try {
      const result = await api.previewSampleCsv(token, mode);
      setPreview(result);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao gerar dados de teste.'
      );
      setPreview(null);
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!preview || !confirmedUpload) return;
    setError(null);
    setCommitting(true);
    try {
      const record = await api.commitImport(token, preview.previewId, confirmedUpload);
      setCommittedRecord(record);
      setPreview(null);
      setConfirmedUpload(false);
      await onImportCommitted(record);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao gravar registros no banco.'
      );
    } finally {
      setCommitting(false);
    }
  };

  const handleRestoreInitialSeed = async () => {
    setError(null);
    setCommittedRecord(null);
    setRestoringSeed(true);
    try {
      const record = await api.seedInitialBase(token);
      setCommittedRecord(record);
      setConfirmSeedRestore(false);
      await onImportCommitted(record);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Erro ao restaurar base inicial no banco.'
      );
    } finally {
      setRestoringSeed(false);
    }
  };

  if (!canImport) {
    return (
      <div className="bg-white border border-[#E5DFD5] rounded-xl p-6 sm:p-10 max-w-2xl mx-auto text-center space-y-4">
        <h1 className="font-display text-2xl font-semibold text-[#1C1917]">
          Acesso somente leitura
        </h1>
        <p className="text-sm text-[#57534E]">
          Seu perfil de visualizador permite consultar todos os indicadores e exportar seleções, mas apenas administradores e gerentes podem importar novos CSVs.
        </p>
        <button
          type="button"
          onClick={onNavigateDashboard}
          className="min-h-[44px] px-5 py-2 text-sm font-medium text-white bg-[#B45309] hover:bg-[#92400E] rounded-lg cursor-pointer"
        >
          Voltar para Visão Geral
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5DFD5] pb-5">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#1C1917]">
            Importar relatório CSV do Garçom Web
          </h1>
          <p className="text-sm text-[#57534E] mt-1">
            Envie a Listagem de Venda Avulso completa do período. O sistema valida os centavos antes de gravar e substitui apenas as datas do arquivo.
          </p>
        </div>
        <div className="text-xs text-[#78716C]">
          <span>Destino: </span>
          <span className="font-medium text-[#1C1917]">{systemStatus.databaseLabel}</span>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 p-4 bg-[#FEF2F2] border border-[#FECACA] rounded-xl text-sm text-[#991B1B]"
        >
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <p className="font-medium">Falha na validação ou gravação</p>
            <p className="mt-0.5 text-[#7F1D1D]">{error}</p>
          </div>
        </div>
      )}

      {committedRecord && (
        <div className="bg-white border border-[#BBF7D0] rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-[#15803D] shrink-0 mt-0.5" />
              <div>
                <h2 className="font-display text-lg font-semibold text-[#1C1917]">
                  Importação gravada com sucesso
                </h2>
                <p className="text-sm text-[#57534E] mt-0.5">
                  Arquivo <span className="font-medium text-[#1C1917]">{committedRecord.filename}</span> · Período{' '}
                  <span className="font-mono tabular-nums">
                    {formatBrDate(committedRecord.period_start)} a {formatBrDate(committedRecord.period_end)}
                  </span>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onNavigateDashboard}
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#B45309] hover:bg-[#92400E] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Abrir Dashboard
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-t border-[#E5DFD5] pt-4 text-xs">
            <div>
              <span className="text-[#78716C] block">Registros gravados</span>
              <span className="font-mono tabular-nums text-base font-semibold text-[#1C1917]">
                {formatIntegerBR(committedRecord.row_count)}
              </span>
            </div>
            <div>
              <span className="text-[#78716C] block">Registros substituídos</span>
              <span className="font-mono tabular-nums text-base font-semibold text-[#1C1917]">
                {formatIntegerBR(committedRecord.replaced_rows)}
              </span>
            </div>
            <div>
              <span className="text-[#78716C] block">Total com serviço</span>
              <span className="font-mono tabular-nums text-base font-semibold text-[#1C1917]">
                {formatCentsBRL(committedRecord.total_cents)}
              </span>
            </div>
            <div>
              <span className="text-[#78716C] block">Divergência financeira</span>
              <span
                className={`font-mono tabular-nums text-base font-semibold ${
                  committedRecord.divergence_cents === 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                }`}
              >
                {formatCentsBRL(committedRecord.divergence_cents)}
              </span>
            </div>
          </div>
        </div>
      )}

      {!preview ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 bg-white border border-[#E5DFD5] rounded-xl p-5 sm:p-6 space-y-6">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const dropped = e.dataTransfer.files?.[0];
                if (dropped) void handleFile(dropped);
              }}
              className={`border border-dashed rounded-xl p-6 sm:p-12 text-center transition-colors ${
                dragging
                  ? 'border-[#B45309] bg-[#FEF3C7]/25'
                  : 'border-[#D6CFC5] bg-[#FAF8F5]'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  const chosen = e.target.files?.[0];
                  if (chosen) void handleFile(chosen);
                  e.target.value = '';
                }}
              />

              <div className="max-w-md mx-auto space-y-4">
                <div className="w-11 h-11 mx-auto rounded-lg bg-white border border-[#E5DFD5] flex items-center justify-center text-[#B45309]">
                  {loadingPreview ? (
                    <RefreshCw className="w-5 h-5 animate-spin" />
                  ) : (
                    <Upload className="w-5 h-5" />
                  )}
                </div>

                <div className="space-y-1.5">
                  <h2 className="font-display text-lg font-semibold text-[#1C1917]">
                    {loadingPreview
                      ? 'Validando estrutura e somando centavos...'
                      : 'Envie ou arraste o CSV do Garçom Web'}
                  </h2>
                  <p className="text-sm text-[#78716C]">
                    Listagem de Venda Avulso (.csv até 15 MiB, UTF-8 ou Windows-1252).
                  </p>
                </div>

                <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    disabled={loadingPreview}
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#B45309] hover:bg-[#92400E] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    Selecionar arquivo CSV
                  </button>
                </div>
              </div>
            </div>

            {systemStatus.initialSeedAvailable && (
              <div className="border-t border-[#E5DFD5] pt-5 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-0.5 max-w-md">
                  <p className="text-sm font-medium text-[#1C1917]">
                    Base inicial histórica (21.529 lançamentos)
                  </p>
                  <p className="text-xs text-[#78716C]">
                    Regrava os registros históricos originais armazenados no servidor para o período de 2026 sem depender do CSV local.
                  </p>
                </div>

                {!confirmSeedRestore ? (
                  <button
                    type="button"
                    disabled={restoringSeed || loadingPreview}
                    onClick={() => setConfirmSeedRestore(true)}
                    className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-[#1C1917] bg-[#FAF8F5] hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <DatabaseBackup className="w-4 h-4 text-[#B45309]" />
                    Restaurar base inicial (21.529 lançamentos)
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={restoringSeed}
                      onClick={() => setConfirmSeedRestore(false)}
                      className="min-h-[44px] px-3.5 py-2 text-xs text-[#57534E] bg-white border border-[#E5DFD5] rounded-lg cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={restoringSeed}
                      onClick={() => void handleRestoreInitialSeed()}
                      className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#B45309] hover:bg-[#92400E] rounded-lg cursor-pointer"
                    >
                      {restoringSeed ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          Gravando 21.529 registros...
                        </>
                      ) : (
                        'Confirmar restauração no banco'
                      )}
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="border-t border-[#E5DFD5] pt-5 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-0.5 max-w-md">
                <p className="text-sm font-medium text-[#1C1917]">
                  Simulação em dados sintéticos de teste
                </p>
                <p className="text-xs text-[#78716C]">
                  Gere um CSV sintético no layout homologado de 20 colunas para testar o fluxo de validação sem tocar em arquivos reais.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
                <button
                  type="button"
                  disabled={loadingPreview || restoringSeed}
                  onClick={() => void handleSampleLoad('quarter')}
                  className="flex-1 sm:flex-initial min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-[#1C1917] bg-[#FAF8F5] hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <FlaskConical className="w-3.5 h-3.5 text-[#B45309]" />
                  Simular Jan–Mar 2026
                </button>
                {hasExistingData && (
                  <button
                    type="button"
                    disabled={loadingPreview || restoringSeed}
                    onClick={() => void handleSampleLoad('march_replacement')}
                    className="flex-1 sm:flex-initial min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-[#1C1917] bg-[#FAF8F5] hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Simular Março 2026
                  </button>
                )}
              </div>
            </div>
          </div>

          <aside className="lg:col-span-4 bg-white border border-[#E5DFD5] rounded-xl p-5 sm:p-6 space-y-4">
            <h3 className="font-display text-base font-semibold text-[#1C1917]">
              Regras de prevenção de duplicidade
            </h3>
            <ul className="space-y-3 text-xs leading-relaxed text-[#57534E]">
              <li className="border-b border-[#E5DFD5] pb-3">
                <strong className="text-[#1C1917] block mb-0.5">
                  Período lido dentro do CSV
                </strong>
                O nome do arquivo não altera as datas. O intervalo é extraído do cabeçalho interno do relatório.
              </li>
              <li className="border-b border-[#E5DFD5] pb-3">
                <strong className="text-[#1C1917] block mb-0.5">
                  Substituição exata do intervalo
                </strong>
                Reimportar fevereiro atualiza apenas fevereiro e preserva janeiro e março intactos.
              </li>
              <li>
                <strong className="text-[#1C1917] block mb-0.5">
                  Exporte o período sem filtros
                </strong>
                No Garçom Web, gere a Listagem de Venda Avulso para o mês inteiro sem filtrar mesa, produto ou garçom.
              </li>
            </ul>
          </aside>
        </div>
      ) : (
        <div className="bg-white border border-[#E5DFD5] rounded-xl p-5 sm:p-6 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E5DFD5] pb-5">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#78716C]">
                <span>Pré-validação concluída</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{preview.filename}</span>
                <span aria-hidden="true">·</span>
                <span>{preview.companyName}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">SHA-256: {preview.fileHash.slice(0, 12)}</span>
              </div>
              <h2 className="font-display text-xl font-semibold text-[#1C1917]">
                Conferência financeira antes da gravação
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
              <button
                type="button"
                disabled={committing}
                onClick={() => {
                  setPreview(null);
                  setConfirmedUpload(false);
                }}
                className="flex-1 sm:flex-initial min-h-[44px] px-4 py-2 text-sm font-medium text-[#57534E] bg-[#FAF8F5] hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={committing || !confirmedUpload}
                onClick={() => void handleConfirmImport()}
                className="flex-1 sm:flex-initial min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2 text-sm font-medium text-white bg-[#B45309] hover:bg-[#92400E] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                {committing ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    Gravando no banco...
                  </>
                ) : (
                  'Confirmar importação no banco'
                )}
              </button>
            </div>
          </div>

          {/* Mandatory confirmation checkbox */}
          <label className="flex items-start gap-3 p-4 rounded-lg bg-[#FAF8F5] border border-[#E5DFD5] cursor-pointer">
            <input
              type="checkbox"
              checked={confirmedUpload}
              onChange={(e) => setConfirmedUpload(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[#B45309] shrink-0"
            />
            <span className="text-xs sm:text-sm text-[#1C1917] leading-relaxed">
              Confirmo que este CSV pertence ao restaurante configurado e contém{' '}
              <strong>todos os lançamentos completos do período</strong> (sem filtros de produto, vendedor ou mesa).
            </span>
          </label>

          {/* Period & Replacement Banner */}
          <div
            className={`p-4 rounded-lg border flex flex-wrap items-center justify-between gap-4 text-sm ${
              preview.existingRowsInPeriod > 0
                ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
                : 'bg-[#FAF8F5] border-[#E5DFD5] text-[#1C1917]'
            }`}
          >
            <div className="flex items-center gap-3">
              <Calendar className="w-4 h-4 shrink-0" />
              <div>
                <span className="font-medium">
                  Período detectado ({preview.periodSource === 'header' ? 'cabeçalho do relatório' : 'datas dos lançamentos'}):{' '}
                </span>
                <span className="font-mono tabular-nums font-semibold">
                  {formatBrDate(preview.periodStart)} a {formatBrDate(preview.periodEnd)}
                </span>
              </div>
            </div>
            <div className="font-mono tabular-nums text-xs sm:text-sm">
              {preview.existingRowsInPeriod > 0 ? (
                <span>
                  Substituirá <strong>{formatIntegerBR(preview.existingRowsInPeriod)}</strong> lançamentos existentes nesse intervalo
                </span>
              ) : (
                <span className="text-[#15803D] font-sans font-medium">
                  Período novo · Nenhum registro anterior será sobrescrito
                </span>
              )}
            </div>
          </div>

          {preview.warnings.length > 0 && (
            <div className="p-4 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#92400E] space-y-1">
              {preview.warnings.map((w, i) => (
                <p key={i} className="flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </p>
              ))}
            </div>
          )}

          {/* Validation Financial Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-4 border-y border-[#E5DFD5] py-5">
            <div>
              <span className="text-xs text-[#78716C] block">Registros</span>
              <span className="font-mono tabular-nums text-lg font-semibold text-[#1C1917]">
                {formatIntegerBR(preview.rowCount)}
              </span>
            </div>
            <div>
              <span className="text-xs text-[#78716C] block">Divergência</span>
              <span
                className={`font-mono tabular-nums text-lg font-semibold inline-flex items-center gap-1.5 ${
                  preview.divergenceCents === 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                }`}
              >
                {formatCentsBRL(preview.divergenceCents)}
              </span>
            </div>
            <div>
              <span className="text-xs text-[#78716C] block">Vendas brutas</span>
              <span className="font-mono tabular-nums text-base font-medium text-[#1C1917]">
                {formatCentsBRL(preview.grossCents)}
              </span>
            </div>
            <div>
              <span className="text-xs text-[#78716C] block">Descontos</span>
              <span className="font-mono tabular-nums text-base font-medium text-[#B91C1C]">
                {formatCentsBRL(preview.discountCents)}
              </span>
            </div>
            <div>
              <span className="text-xs text-[#78716C] block">Acréscimos</span>
              <span className="font-mono tabular-nums text-base font-medium text-[#1C1917]">
                {formatCentsBRL(preview.surchargeCents)}
              </span>
            </div>
            <div>
              <span className="text-xs text-[#78716C] block">Após descontos</span>
              <span className="font-mono tabular-nums text-base font-medium text-[#1C1917]">
                {formatCentsBRL(preview.netCents)}
              </span>
            </div>
            <div>
              <span className="text-xs text-[#78716C] block">Taxa de serviço</span>
              <span className="font-mono tabular-nums text-base font-medium text-[#1C1917]">
                {formatCentsBRL(preview.serviceFeeCents)}
              </span>
            </div>
            <div>
              <span className="text-xs text-[#78716C] block">Total c/ serviço</span>
              <span className="font-mono tabular-nums text-base font-semibold text-[#B45309]">
                {formatCentsBRL(preview.totalCents)}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-[#57534E]">
            <span>Quantidades por unidade:</span>
            {preview.unitsBreakdown.map((u) => (
              <span key={u.unit} className="font-mono tabular-nums text-[#1C1917]">
                {formatMillisQty(u.quantityMillis, u.unit)}
              </span>
            ))}
          </div>

          {/* Sample Rows */}
          <div className="space-y-2">
            <h3 className="text-sm font-medium text-[#1C1917]">
              Amostra dos primeiros lançamentos validados
            </h3>
            <div className="overflow-x-auto border border-[#E5DFD5] rounded-lg">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF8F5] border-b border-[#E5DFD5] text-[#57534E]">
                  <tr>
                    <th className="py-2.5 px-3 font-medium">Data</th>
                    <th className="py-2.5 px-3 font-medium">Produto</th>
                    <th className="py-2.5 px-3 font-medium">Vendedor</th>
                    <th className="py-2.5 px-3 font-medium text-right">Qtde</th>
                    <th className="py-2.5 px-3 font-medium text-right">Bruto</th>
                    <th className="py-2.5 px-3 font-medium text-right">Desc.</th>
                    <th className="py-2.5 px-3 font-medium text-right">Serviço</th>
                    <th className="py-2.5 px-3 font-medium text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5DFD5]">
                  {preview.sampleRows.map((row, idx) => (
                    <tr key={idx} className="hover:bg-[#FAF8F5]/70">
                      <td className="py-2 px-3 font-mono tabular-nums whitespace-nowrap">
                        {formatBrDate(row.sale_date)}
                      </td>
                      <td className="py-2 px-3 font-medium text-[#1C1917] max-w-[240px] truncate">
                        {row.product_name}
                      </td>
                      <td className="py-2 px-3 text-[#57534E] whitespace-nowrap">
                        {row.seller_name}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-right whitespace-nowrap">
                        {formatMillisQty(row.quantity_millis, row.unit)}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-right whitespace-nowrap">
                        {formatCentsBRL(row.gross_cents)}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-right whitespace-nowrap text-[#B91C1C]">
                        {formatCentsBRL(row.discount_cents)}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-right whitespace-nowrap">
                        {formatCentsBRL(row.service_fee_cents)}
                      </td>
                      <td className="py-2 px-3 font-mono tabular-nums text-right whitespace-nowrap font-medium text-[#1C1917]">
                        {formatCentsBRL(row.total_cents)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
