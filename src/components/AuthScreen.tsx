import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  KeyRound,
  Lock,
  Mail,
  RefreshCw,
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
        ? await api.setupAdmin({ email, password, setupKey })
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
    <div className="min-h-screen bg-[#FAF8F5] text-[#1C1917] flex flex-col justify-between px-4 py-8 sm:px-8">
      <div className="w-full max-w-[1040px] mx-auto flex items-center justify-between border-b border-[#E5DFD5] pb-4">
        <span className="font-display text-xl font-semibold tracking-tight text-[#1C1917]">
          QR Food Analytics 4.0
        </span>
        <span className="text-sm text-[#78716C]">{systemStatus.restaurantName}</span>
      </div>

      <main className="w-full max-w-[960px] mx-auto my-auto py-10 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        <section className="lg:col-span-6 space-y-6 pt-2">
          <p className="text-sm font-medium text-[#B45309]">
            {isSetup ? 'Configuração Inicial' : 'Acesso Administrativo'}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight leading-[1.15] text-[#1C1917]">
            {isSetup
              ? 'Crie o administrador principal do restaurante'
              : 'Painel financeiro e importação mensal do Garçom Web'}
          </h1>
          <p className="text-[15px] leading-relaxed text-[#57534E]">
            {isSetup
              ? 'Este passo é realizado uma única vez. Após criar o primeiro administrador, a tela de configuração inicial é bloqueada permanentemente.'
              : `Consulte faturamento mensal, vendas diárias, desempenho por vendedor e ranking de produtos do ${systemStatus.restaurantName} com validação financeira em centavos.`}
          </p>

          <div className="border-t border-[#E5DFD5] pt-5 space-y-3 text-sm text-[#57534E]">
            <div className="flex items-start gap-3">
              <Database className="w-4 h-4 mt-0.5 text-[#B45309] shrink-0" />
              <div className="space-y-1">
                <p className="font-medium text-[#1C1917]">
                  {systemStatus.mode === 'hostinger_mysql'
                    ? 'Conectado ao MySQL da Hostinger'
                    : systemStatus.mode === 'mysql_error'
                    ? 'Erro de conexão com o MySQL da Hostinger'
                    : 'Banco local de pré-visualização ativo'}
                </p>
                <p className="text-xs leading-relaxed text-[#78716C]">
                  {systemStatus.mode === 'hostinger_mysql'
                    ? `${systemStatus.databaseLabel} · Persistência remota ativa`
                    : systemStatus.mode === 'mysql_error'
                    ? systemStatus.errorMessage
                    : 'Para gravar diretamente no MySQL da Hostinger, configure MYSQL_HOST, MYSQL_DATABASE, MYSQL_USER e MYSQL_PASSWORD nos Secrets do servidor.'}
                </p>
              </div>
            </div>

            {isMysqlError && (
              <button
                type="button"
                onClick={handleReconnect}
                disabled={reconnecting}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium border border-[#E5DFD5] bg-white hover:bg-[#F3EFE8] rounded-md transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${reconnecting ? 'animate-spin' : ''}`} />
                {reconnecting ? 'Testando conexão...' : 'Testar conexão MySQL novamente'}
              </button>
            )}
          </div>
        </section>

        <section className="lg:col-span-6 bg-white border border-[#E5DFD5] rounded-xl p-6 sm:p-8">
          {isMysqlError ? (
            <div className="space-y-4">
              <div className="flex items-start gap-3 text-[#B91C1C]">
                <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
                <div>
                  <h2 className="font-display text-lg font-semibold text-[#1C1917]">
                    Não foi possível conectar ao MySQL da Hostinger
                  </h2>
                  <p className="text-sm text-[#57534E] mt-1">
                    {systemStatus.errorMessage || 'Verifique o host, usuário, senha e liberação do MySQL Remoto no hPanel.'}
                  </p>
                </div>
              </div>
              <div className="border-t border-[#E5DFD5] pt-4 text-xs text-[#57534E] space-y-2 leading-relaxed">
                <p>1. No hPanel da Hostinger, abra Bancos de Dados → MySQL Remoto e autorize o acesso externo.</p>
                <p>2. Confira se MYSQL_HOST, MYSQL_DATABASE, MYSQL_USER e MYSQL_PASSWORD estão corretos nos Secrets.</p>
              </div>
              <button
                type="button"
                onClick={handleReconnect}
                disabled={reconnecting}
                className="w-full py-2.5 px-4 text-sm font-medium text-white bg-[#B45309] hover:bg-[#92400E] rounded-lg transition-colors"
              >
                {reconnecting ? 'Reconectando...' : 'Tentar conectar novamente'}
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="border-b border-[#E5DFD5] pb-4">
                <h2 className="font-display text-xl font-semibold text-[#1C1917]">
                  {isSetup ? 'Cadastrar administrador' : 'Entrar no sistema'}
                </h2>
                <p className="text-xs text-[#78716C] mt-1">
                  {isSetup
                    ? 'Defina o e-mail e uma senha forte com no mínimo 12 caracteres.'
                    : 'Informe suas credenciais de administrador para acessar os relatórios.'}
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
                      className="w-full pl-9 pr-3 py-2.5 text-sm bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg focus:outline-none focus:border-[#B45309] focus:bg-white transition-colors"
                    />
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="email"
                  className="block text-xs font-medium text-[#44403C] mb-1.5"
                >
                  E-mail do administrador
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
                    placeholder="atendimento@qrcomunicacao.com.br"
                    className="w-full pl-9 pr-3 py-2.5 text-sm bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg focus:outline-none focus:border-[#B45309] focus:bg-white transition-colors"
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
                    className="w-full pl-9 pr-3 py-2.5 text-sm bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg focus:outline-none focus:border-[#B45309] focus:bg-white transition-colors"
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
                      className="w-full pl-9 pr-3 py-2.5 text-sm bg-[#FAF8F5] border border-[#E5DFD5] rounded-lg focus:outline-none focus:border-[#B45309] focus:bg-white transition-colors"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 text-sm font-medium text-white bg-[#B45309] hover:bg-[#92400E] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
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
          )}
        </section>
      </main>

      <footer className="w-full max-w-[1040px] mx-auto border-t border-[#E5DFD5] pt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#78716C]">
        <span>QR Food Analytics 4.0 · Dedicado a {systemStatus.restaurantName}</span>
        <span>Persistência transacional em centavos · Substituição por período</span>
      </footer>
    </div>
  );
};
