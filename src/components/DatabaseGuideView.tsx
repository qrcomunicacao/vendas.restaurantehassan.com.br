import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  RefreshCw,
} from 'lucide-react';
import { formatIntegerBR } from '../lib/format';
import type { SystemStatus } from '../types';

interface DatabaseGuideViewProps {
  systemStatus: SystemStatus;
  onReconnect: () => Promise<void>;
}

export const DatabaseGuideView: React.FC<DatabaseGuideViewProps> = ({
  systemStatus,
  onReconnect,
}) => {
  const [testing, setTesting] = useState(false);

  const handleTest = async () => {
    setTesting(true);
    try {
      await onReconnect();
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E5DFD5] pb-5">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#1C1917]">
            Conexão MySQL Hostinger e rotina mensal
          </h1>
          <p className="text-sm text-[#57534E] mt-1">
            Diagnóstico do banco de dados remoto e guia rápido de operação para o Hassan Cozinha Árabe.
          </p>
        </div>

        <button
          type="button"
          onClick={handleTest}
          disabled={testing}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#1C1917] bg-white hover:bg-[#F3EFE8] border border-[#E5DFD5] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${testing ? 'animate-spin' : ''}`} />
          {testing ? 'Verificando...' : 'Verificar conexão agora'}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-6 bg-white border border-[#E5DFD5] rounded-xl p-6 space-y-5">
          <div className="flex items-start gap-3">
            <Database className="w-5 h-5 text-[#B45309] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="font-display text-lg font-semibold text-[#1C1917]">
                Estado atual do banco de dados
              </h2>
              <p className="text-sm text-[#57534E]">{systemStatus.databaseLabel}</p>
            </div>
          </div>

          <div className="border-t border-[#E5DFD5] pt-4 space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-[#57534E]">Modo de operação</span>
              {systemStatus.mode === 'hostinger_mysql' ? (
                <span className="inline-flex items-center gap-1.5 font-medium text-[#15803D]">
                  <CheckCircle2 className="w-4 h-4" />
                  MySQL Hostinger ativo
                </span>
              ) : systemStatus.mode === 'mysql_error' ? (
                <span className="inline-flex items-center gap-1.5 font-medium text-[#B91C1C]">
                  <AlertTriangle className="w-4 h-4" />
                  Erro ao conectar no MySQL
                </span>
              ) : (
                <span className="font-medium text-[#B45309]">
                  Banco local de pré-visualização
                </span>
              )}
            </div>

            <div className="flex items-center justify-between">
              <span className="text-[#57534E]">Empresa validada no CSV</span>
              <span className="font-mono text-xs text-[#1C1917]">
                {systemStatus.reportCompany}
              </span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-[#57534E]">Lançamentos armazenados</span>
              <span className="font-mono tabular-nums font-medium text-[#1C1917]">
                {formatIntegerBR(systemStatus.totalSalesRows)}
              </span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-[#57534E]">Importações registradas</span>
              <span className="font-mono tabular-nums font-medium text-[#1C1917]">
                {formatIntegerBR(systemStatus.totalImports)}
              </span>
            </div>
          </div>

          {systemStatus.mode !== 'hostinger_mysql' && (
            <div className="border-t border-[#E5DFD5] pt-4 text-xs text-[#57534E] space-y-2 leading-relaxed">
              <p className="font-semibold text-[#1C1917]">
                Como ativar o MySQL da Hostinger nesta aplicação:
              </p>
              <p>
                1. No hPanel da Hostinger, acesse <strong>Bancos de Dados → MySQL Remoto</strong> e habilite o acesso remoto (ou adicione o host/IP permitido).
              </p>
              <p>
                2. Nas configurações de <strong>Secrets</strong> deste ambiente, adicione as variáveis de servidor: <span className="font-mono">MYSQL_HOST</span>, <span className="font-mono">MYSQL_PORT</span> (3306), <span className="font-mono">MYSQL_DATABASE</span>, <span className="font-mono">MYSQL_USER</span> e <span className="font-mono">MYSQL_PASSWORD</span>.
              </p>
              <p>
                3. As tabelas <span className="font-mono">users</span>, <span className="font-mono">sales</span>, <span className="font-mono">imports</span> e <span className="font-mono">import_lock</span> são criadas automaticamente na primeira conexão bem-sucedida.
              </p>
            </div>
          )}
        </section>

        <section className="lg:col-span-6 bg-white border border-[#E5DFD5] rounded-xl p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold text-[#1C1917]">
            Rotina mensal recomendada
          </h2>
          <ol className="space-y-3 text-sm text-[#57534E] leading-relaxed">
            <li className="border-b border-[#E5DFD5] pb-3">
              <strong className="text-[#1C1917] block">
                1. Exportar no Garçom Web (Hassan)
              </strong>
              Gere a <strong>Listagem de Venda Avulso</strong> para o mês inteiro, sem aplicar filtros de produto, vendedor ou mesa.
            </li>
            <li className="border-b border-[#E5DFD5] pb-3">
              <strong className="text-[#1C1917] block">
                2. Enviar o CSV e conferir a prévia
              </strong>
              O sistema extrai o período de dentro do cabeçalho do relatório e calcula a divergência financeira antes de tocar no banco.
            </li>
            <li className="border-b border-[#E5DFD5] pb-3">
              <strong className="text-[#1C1917] block">
                3. Confirmar substituição segura do período
              </strong>
              Apenas os lançamentos entre a data inicial e final do arquivo são substituídos, preservando os demais meses.
            </li>
            <li>
              <strong className="text-[#1C1917] block">
                4. Consultar indicadores em qualquer dispositivo
              </strong>
              Filtre por datas, garçom ou produto e acompanhe faturamento bruto, descontos, acréscimos e taxas de serviço.
            </li>
          </ol>
        </section>
      </div>
    </div>
  );
};
