import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  KeyRound,
  Lock,
  Mail,
  RefreshCw,
  User,
} from 'lucide-react';
import { api } from '../lib/api';
import type { PublicUser, SystemStatus } from '../types';

interface AuthScreenProps {
  systemStatus: SystemStatus;
  onAuthenticated: (token: string, user: PublicUser) => void;
  onRefreshStatus: () => Promise<void>;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  systemStatus,
  onAuthenticated,
  onRefreshStatus,
}) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [setupKey, setSetupKey] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isSetup = systemStatus.needsSetup;
  const isMysqlError = systemStatus.mode === 'mysql_error';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isSetup) {
      if (password.length < 12) {
        setError('A senha do administrador deve ter pelo menos 12 caracteres.');
        return;
      }
      if (password !== confirmPassword) {
        setError('A confirmação de senha não confere.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = isSetup
        ? await api.setupAdmin({ name, email, password, setupKey })
        : await api.login({ email, password });
      onAuthenticated(res.token, res.user);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Não foi possível concluir a autenticação.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleReconnect = async () => {
    setReconnecting(true);
    try {
      await onRefreshStatus();
    } finally {
      setReconnecting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#1C1917] flex flex-col justify-between px-4 py-6 sm:px-8 sm:py-8">
      <header className="w-full max-w-[1040px] mx-auto flex items-center justify-between border-b border-[#E5DFD5] pb-4 gap-3">
        <span className="font-display text-lg sm:text-xl font-semibold tracking-tight text-[#1C1917]">
          QR Food Analytics 4.0
        </span>
        <span className="text-xs sm:text-sm text-[#78716C] truncate">
          Acesso Restrito
        </span>
      </header>

      <main className="w-full max-w-[960px] mx-auto my-auto py-8 sm:py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
        <section className="lg:col-span-6 space-y-5 pt-1 order-2 lg:order-1">
          <p className="text-sm font-medium text-[#B45309]">
            {isSetup ? 'Configuração Inicial' : 'Área Autenticada'}
          </p>
          <h1 className="font-display text-2xl sm:text-4xl font-semibold tracking-tight leading-[1.15] text-[#1C1917]">
            {isSetup
              ? 'Crie o administrador principal do sistema'
              : 'Painel financeiro e importação mensal do Garçom Web'}
          </h1>
          <p className="text-sm sm:text-[15px] leading-relaxed text-[#57534E]">
            {isSetup
              ? 'Este passo é realizado uma única vez em transação protegida. Após cadastrar o administrador, esta tela de configuração inicial é bloqueada permanentemente.'
              : 'Consulte faturamento mensal, vendas diárias, desempenho por vendedor e ranking de produtos com conciliação em centavos após autenticar sua conta.'}
          </p>

          <div className="border-t border-[#E5DFD5] pt-5 space-y-3 text-sm text-[#57534E]">
            <div className="flex items-start gap-3">
              <Database className="w-4 h-4 mt-0.5 text-[#B45309] shrink-0" />
              <div className="space-y-1 min-w-0">
                <p className="font-medium text-[#1C1917]">
                  {systemStatus.mode === 'hostinger_mysql'
                    ? 'Conectado ao MySQL da Hostinger'
                    : systemStatus.mysqlWarning
                    ? 'MySQL da Hostinger aguardando liberação · Modo local ativo'
                    : 'Banco local de pré-visualização ativo'}
                </p>
                <p className="text-xs leading-relaxed text-[#78716C]">
                  {systemStatus.mode === 'hostinger_mysql'
                    ? 'Persistência remota ativa em banco MySQL.'
                    : systemStatus.mysqlWarning
                    ? `O sistema iniciou no banco local temporário. Retorno do MySQL: ${systemStatus.mysqlWarning}`
                    : 'Para gravar diretamente no MySQL da Hostinger, configure MYSQL_HOST, MYSQL_DATABASE, MYSQL_USER e MYSQL_PASSWORD nos Secrets do servidor.'}
                </p>
                {systemStatus.mysqlWarning && (
                  <div className="mt-2 p-3 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#92400E] space-y-1">
                    <p className="font-medium">Como liberar o acesso na Hostinger:</p>
                    <p>
                      1. No hPanel → <strong>Bancos de Dados → MySQL Remoto</strong>, adicione{' '}
                      <span className="font-mono font-semibold">%</span> (Qualquer Host)
                      {systemStatus.outboundIp ? (
                        <>
                          {' '}
                          ou o IP{' '}
                          <span className="font-mono font-semibold">
                            {systemStatus.outboundIp}
                          </span>
                        </>
                      ) : null}
                      .
                    </p>
                    <p>
                      2. Confirme se <span className="font-mono">MYSQL_PASSWORD</span> nos
                      Secrets é idêntica à senha configurada no hPanel.
                    </p>
                  </div>
                )}
              </div>
            </div>

            {(isMysqlError || systemStatus.mysqlWarning) && (
              <button
                type="button"
                onClick={handleReconnect}
                disabled={reconnecting}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 text-xs font-medium border border-[#E5DFD5] bg-white hover:bg-[#F3EFE8] rounded-lg transition-colors cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${reconnecting ? 'animate-spin' : ''}`}
                />
                {reconnecting
                  ? 'Testando conexão...'
                  : 'Testar conexão MySQL novamente'}
              </button>
            )}
          </div>
        </section>

        <section className="lg:col-span-6 bg-white border border-[#E5DFD5] rounded-xl p-5 sm:p-8 order-1 lg:order-2">
          <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-5">
            <div className="border-b border-[#E5DFD5] pb-4">
              <h2 className="font-display text-xl font-semibold text-[#1C1917]">
                {isSetup ? 'Cadastrar administrador' : 'Entrar no sistema'}
              </h2>
              <p className="text-xs text-[#78716C] mt-1">
                {isSetup
                  ? 'Defina nome, e-mail e uma senha forte com no mínimo 12 caracteres.'
                  : 'Informe suas credenciais cadastradas para acessar o painel.'}
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3.5 text-sm text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {isSetup && systemStatus.setupKeyRequired && (
              <div>
                <label
                  htmlFor="setupKey"
                  className="block text-xs font-medium text-[#44403C] mb-1.5"
                >
                  Chave de instalação (SETUP_KEY)
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="setupKey"
                    type="password"
                    required
                    value={setupKey}
                    onChange={(e) => setSetupKey(e.target.value)}
                    placeholder="Digite a chave configurada no servidor"
                    className="w-full min-h-[44px] pl-9 pr-3 py-2.5 text-base sm:text-sm bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg focus:outline-none focus:border-[#B45309] focus:bg-white transition-colors"
                  />
                </div>
              </div>
            )}

            {isSetup && (
              <div>
                <label
                  htmlFor="adminName"
                  className="block text-xs font-medium text-[#44403C] mb-1.5"
                >
                  Nome completo
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="adminName"
                    type="text"
                    required
                    minLength={2}
                    maxLength={120}
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex.: Administrador Principal"
                    className="w-full min-h-[44px] pl-9 pr-3 py-2.5 text-base sm:text-sm bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg focus:outline-none focus:border-[#B45309] focus:bg-white transition-colors"
                  />
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="email"
                className="block text-xs font-medium text-[#44403C] mb-1.5"
              >
                E-mail
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="usuario@empresa.com.br"
                  className="w-full min-h-[44px] pl-9 pr-3 py-2.5 text-base sm:text-sm bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg focus:outline-none focus:border-[#B45309] focus:bg-white transition-colors"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="password"
                  className="block text-xs font-medium text-[#44403C]"
                >
                  Senha
                </label>
                {isSetup && (
                  <span
                    className={`text-xs font-mono tabular-nums ${
                      password.length >= 12 ? 'text-[#15803D]' : 'text-[#78716C]'
                    }`}
                  >
                    {password.length}/12 caracteres
                  </span>
                )}
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="password"
                  type="password"
                  required
                  minLength={isSetup ? 12 : 1}
                  autoComplete={isSetup ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={isSetup ? 'Mínimo 12 caracteres' : 'Digite sua senha'}
                  className="w-full min-h-[44px] pl-9 pr-3 py-2.5 text-base sm:text-sm bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg focus:outline-none focus:border-[#B45309] focus:bg-white transition-colors"
                />
              </div>
            </div>

            {isSetup && (
              <div>
                <label
                  htmlFor="confirmPassword"
                  className="block text-xs font-medium text-[#44403C] mb-1.5"
                >
                  Confirmar senha
                </label>
                <div className="relative">
                  <CheckCircle2 className="w-4 h-4 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="confirmPassword"
                    type="password"
                    required
                    minLength={12}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repita a senha escolhida"
                    className="w-full min-h-[44px] pl-9 pr-3 py-2.5 text-base sm:text-sm bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg focus:outline-none focus:border-[#B45309] focus:bg-white transition-colors"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[46px] py-2.5 px-4 text-sm font-medium text-white bg-[#B45309] hover:bg-[#92400E] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {submitting
                ? isSetup
                  ? 'Criando administrador...'
                  : 'Autenticando...'
                : isSetup
                ? 'Concluir configuração e entrar'
                : 'Entrar no painel'}
            </button>
          </form>
        </section>
      </main>

      <footer className="w-full max-w-[1040px] mx-auto border-t border-[#E5DFD5] pt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#78716C]">
        <span>QR Food Analytics 4.0 · Painel Comercial Privado</span>
        <span>Persistência transacional em centavos · Substituição por período</span>
      </footer>
    </div>
  );
};
