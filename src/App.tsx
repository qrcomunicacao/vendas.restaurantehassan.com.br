import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Database,
  History,
  LogOut,
  MoreHorizontal,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Shield,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { ApiError, api } from './lib/api';
import { formatIntegerBR } from './lib/format';
import type {
  DashboardFilters,
  DashboardPayload,
  ImportRecord,
  PublicUser,
  SystemStatus,
} from './types';

// Lazy-load all authenticated views so public bundle only includes AuthScreen
const DashboardView = lazy(() =>
  import('./components/DashboardView').then((m) => ({ default: m.DashboardView }))
);
const CsvImportView = lazy(() =>
  import('./components/CsvImportView').then((m) => ({ default: m.CsvImportView }))
);
const ProductsView = lazy(() =>
  import('./components/ProductsView').then((m) => ({ default: m.ProductsView }))
);
const SellersView = lazy(() =>
  import('./components/SellersView').then((m) => ({ default: m.SellersView }))
);
const HistoryView = lazy(() =>
  import('./components/HistoryView').then((m) => ({ default: m.HistoryView }))
);
const UsersView = lazy(() =>
  import('./components/UsersView').then((m) => ({ default: m.UsersView }))
);
const DatabaseGuideView = lazy(() =>
  import('./components/DatabaseGuideView').then((m) => ({
    default: m.DatabaseGuideView,
  }))
);

type ActiveTab =
  | 'dashboard'
  | 'import'
  | 'products'
  | 'sellers'
  | 'history'
  | 'users'
  | 'database';

const INITIAL_FILTERS: DashboardFilters = {
  startDate: '',
  endDate: '',
  seller: '',
  product: '',
  search: '',
};

const TAB_TITLES: Record<ActiveTab, string> = {
  dashboard: 'Visão Geral',
  import: 'Importar CSV',
  products: 'Produtos',
  sellers: 'Vendedores',
  history: 'Histórico',
  users: 'Usuários & Conta',
  database: 'Conexão MySQL',
};

const ROLE_BADGE_LABELS: Record<PublicUser['role'], string> = {
  admin: 'Admin',
  manager: 'Gerente',
  viewer: 'Leitura',
};

export function App() {
  const [systemStatus, setSystemStatus] = useState<SystemStatus | null>(null);
  const [bootLoading, setBootLoading] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);

  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<PublicUser | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  const [filters, setFilters] = useState<DashboardFilters>(INITIAL_FILTERS);
  const [dashboardData, setDashboardData] = useState<DashboardPayload | null>(null);
  const [dashboardLoading, setDashboardLoading] = useState(false);

  const [importsHistory, setImportsHistory] = useState<ImportRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [appError, setAppError] = useState<string | null>(null);

  const fetchSystemStatus = useCallback(async () => {
    try {
      setBootError(null);
      const status = await api.getSystemStatus();
      setSystemStatus(status);
      return status;
    } catch (err) {
      setBootError(
        err instanceof Error ? err.message : 'Falha ao comunicar com o servidor.'
      );
      return null;
    } finally {
      setBootLoading(false);
    }
  }, []);

  const reconnectDatabase = useCallback(async () => {
    const status = await api.reconnectDatabase();
    setSystemStatus(status);
  }, []);

  useEffect(() => {
    void fetchSystemStatus();
  }, [fetchSystemStatus]);

  const clearSessionState = useCallback(() => {
    setToken(null);
    setUser(null);
    setDashboardData(null);
    setImportsHistory([]);
    setFilters(INITIAL_FILTERS);
    setMobileMoreOpen(false);
  }, []);

  const handleAuthError = useCallback(
    (err: unknown) => {
      if (err instanceof ApiError && err.status === 401) {
        clearSessionState();
        return true;
      }
      return false;
    },
    [clearSessionState]
  );

  const loadDashboard = useCallback(
    async (authToken: string, activeFilters: DashboardFilters) => {
      setDashboardLoading(true);
      setAppError(null);
      try {
        const data = await api.getDashboard(authToken, activeFilters);
        setDashboardData(data);
      } catch (err) {
        if (!handleAuthError(err)) {
          setAppError(
            err instanceof Error ? err.message : 'Erro ao carregar dashboard.'
          );
        }
      } finally {
        setDashboardLoading(false);
      }
    },
    [handleAuthError]
  );

  const loadHistory = useCallback(
    async (authToken: string) => {
      setHistoryLoading(true);
      try {
        const res = await api.getImportHistory(authToken);
        setImportsHistory(res.imports);
      } catch (err) {
        handleAuthError(err);
      } finally {
        setHistoryLoading(false);
      }
    },
    [handleAuthError]
  );

  useEffect(() => {
    if (!token) return;
    void loadDashboard(token, filters);
  }, [token, filters, loadDashboard]);

  useEffect(() => {
    if (!token) return;
    void loadHistory(token);
  }, [token, loadHistory]);

  const handleAuthenticated = (newToken: string, authedUser: PublicUser) => {
    setToken(newToken);
    setUser(authedUser);
    if (
      systemStatus &&
      systemStatus.totalImports === 0 &&
      authedUser.role !== 'viewer'
    ) {
      setActiveTab('import');
    } else {
      setActiveTab('dashboard');
    }
    void fetchSystemStatus();
  };

  const handleLogout = () => {
    const activeToken = token;
    clearSessionState();
    if (activeToken) {
      void api.logout(activeToken).catch(() => {});
    }
  };

  const handleImportCommitted = async () => {
    if (!token) return;
    await Promise.all([
      fetchSystemStatus(),
      loadDashboard(token, filters),
      loadHistory(token),
    ]);
  };

  if (bootLoading) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center p-6">
        <div className="text-sm text-[#78716C]">Carregando QR Food Analytics 4.0...</div>
      </div>
    );
  }

  if (bootError || !systemStatus) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center p-6">
        <div className="bg-white border border-[#E5DFD5] rounded-xl p-6 max-w-md w-full space-y-4 text-center">
          <h1 className="font-display text-xl font-semibold text-[#1C1917]">
            Servidor indisponível
          </h1>
          <p className="text-sm text-[#57534E]">
            {bootError || 'Não foi possível carregar o status do sistema.'}
          </p>
          <button
            type="button"
            onClick={() => void fetchSystemStatus()}
            className="min-h-[44px] px-4 py-2 text-sm font-medium text-white bg-[#B45309] hover:bg-[#92400E] rounded-lg transition-colors cursor-pointer"
          >
            Tentar novamente
          </button>
        </div>
      </div>
    );
  }

  if (!token || !user) {
    return (
      <AuthScreen
        systemStatus={systemStatus}
        onAuthenticated={handleAuthenticated}
        onRefreshStatus={reconnectDatabase}
      />
    );
  }

  const canImport = user.role === 'admin' || user.role === 'manager';

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'dashboard', label: 'Visão Geral', icon: BarChart3 },
    ...(canImport ? [{ id: 'import' as ActiveTab, label: 'Importar CSV', icon: Upload }] : []),
    { id: 'products', label: 'Produtos', icon: Package },
    { id: 'sellers', label: 'Vendedores', icon: Users },
    { id: 'history', label: 'Histórico', icon: History },
    {
      id: 'users',
      label: user.role === 'admin' ? 'Usuários' : 'Minha Conta',
      icon: Shield,
    },
    { id: 'database', label: 'Conexão MySQL', icon: Database },
  ];

  const selectTab = (tab: ActiveTab) => {
    setActiveTab(tab);
    setMobileMoreOpen(false);
  };

  const isMoreTabActive =
    activeTab === 'history' ||
    activeTab === 'users' ||
    activeTab === 'database' ||
    (!canImport && activeTab === 'import');

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#1C1917] flex">
      {/* Collapsible Desktop Sidebar */}
      <aside
        className={`hidden lg:flex lg:shrink-0 lg:flex-col bg-white border-r border-[#E5DFD5] transition-[width] duration-200 ${
          sidebarCollapsed ? 'lg:w-[72px]' : 'lg:w-[252px]'
        }`}
      >
        <div
          className={`py-4 border-b border-[#E5DFD5] flex items-center ${
            sidebarCollapsed ? 'px-3 justify-center' : 'px-5 justify-between gap-2'
          }`}
        >
          {!sidebarCollapsed && (
            <div className="min-w-0">
              <span className="font-display text-lg font-semibold tracking-tight text-[#1C1917] block truncate">
                QR Food Analytics
              </span>
              <span className="text-xs text-[#78716C] mt-0.5 block truncate">
                {systemStatus.restaurantName}
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            title={sidebarCollapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'}
            aria-label={sidebarCollapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'}
            className="p-2 rounded-lg text-[#57534E] hover:bg-[#FAF8F5] hover:text-[#1C1917] transition-colors shrink-0 cursor-pointer"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 px-2.5 py-4 space-y-1" aria-label="Navegação principal">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectTab(item.id)}
                title={sidebarCollapsed ? item.label : undefined}
                aria-label={item.label}
                className={`w-full flex items-center ${
                  sidebarCollapsed ? 'justify-center px-2' : 'gap-3 px-3.5'
                } py-2.5 text-sm rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#FEF3C7]/60 text-[#92400E] font-medium'
                    : 'text-[#57534E] hover:bg-[#FAF8F5] hover:text-[#1C1917]'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-[#B45309]' : 'text-[#78716C]'
                  }`}
                />
                {!sidebarCollapsed && <span>{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="p-3.5 border-t border-[#E5DFD5] space-y-3 text-xs">
          {!sidebarCollapsed && (
            <div className="space-y-0.5">
              <span className="text-[#78716C] block">Base conectada</span>
              <span className="font-medium text-[#1C1917] block truncate">
                {systemStatus.mode === 'hostinger_mysql'
                  ? 'Hostinger MySQL'
                  : 'Pré-visualização local'}
              </span>
              <span className="font-mono tabular-nums text-[#78716C] block">
                {formatIntegerBR(systemStatus.totalSalesRows)} lançamentos
              </span>
            </div>
          )}

          <div
            className={`${
              !sidebarCollapsed ? 'pt-2 border-t border-[#E5DFD5]' : ''
            } flex items-center ${
              sidebarCollapsed ? 'justify-center' : 'justify-between gap-2'
            }`}
          >
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <span className="text-[#1C1917] font-medium block truncate">
                  {user.name}
                </span>
                <span className="text-[#78716C] block truncate">
                  {ROLE_BADGE_LABELS[user.role]}
                </span>
              </div>
            )}
            <button
              type="button"
              onClick={handleLogout}
              title="Sair"
              aria-label="Sair"
              className="inline-flex items-center gap-1 p-1.5 text-[#78716C] hover:text-[#B91C1C] transition-colors shrink-0 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              {!sidebarCollapsed && <span>Sair</span>}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white border-b border-[#E5DFD5] px-4 sm:px-8 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm min-w-0">
            <span className="font-display font-semibold text-[#1C1917] lg:hidden whitespace-nowrap">
              QR Food
            </span>
            <span className="text-[#D6CFC5] lg:hidden" aria-hidden="true">
              /
            </span>
            <span className="text-[#78716C] hidden lg:inline whitespace-nowrap">
              {systemStatus.restaurantName}
            </span>
            <span className="text-[#D6CFC5] hidden lg:inline" aria-hidden="true">
              /
            </span>
            <span className="font-medium text-[#1C1917] truncate">
              {TAB_TITLES[activeTab]}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span className="hidden sm:inline text-xs text-[#78716C]">
              {user.name} ({ROLE_BADGE_LABELS[user.role]})
            </span>
            {canImport && activeTab !== 'import' && (
              <button
                type="button"
                onClick={() => selectTab('import')}
                className="min-h-[38px] inline-flex items-center gap-2 px-3 sm:px-3.5 py-1.5 text-xs font-medium text-white bg-[#B45309] hover:bg-[#92400E] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Importar CSV</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-10 max-w-[1360px] w-full mx-auto">
          {appError && (
            <div
              role="alert"
              className="mb-5 p-4 bg-[#FEF2F2] border border-[#FECACA] rounded-xl text-sm text-[#991B1B]"
            >
              {appError}
            </div>
          )}

          <Suspense
            fallback={
              <div className="bg-white border border-[#E5DFD5] rounded-xl p-8 text-center text-sm text-[#78716C]">
                Carregando módulo...
              </div>
            }
          >
            {activeTab === 'dashboard' && (
              <DashboardView
                token={token}
                userRole={user.role}
                data={dashboardData}
                loading={dashboardLoading}
                filters={filters}
                onChangeFilters={setFilters}
                onResetFilters={() => setFilters(INITIAL_FILTERS)}
                onNavigateImport={() => selectTab('import')}
                onNavigateProducts={() => selectTab('products')}
                onNavigateSellers={() => selectTab('sellers')}
              />
            )}

            {activeTab === 'import' && (
              <CsvImportView
                token={token}
                userRole={user.role}
                systemStatus={systemStatus}
                hasExistingData={systemStatus.totalSalesRows > 0}
                onImportCommitted={handleImportCommitted}
                onNavigateDashboard={() => selectTab('dashboard')}
              />
            )}

            {activeTab === 'products' && (
              <ProductsView
                data={dashboardData}
                onSelectProduct={(productName) => {
                  setFilters({ ...filters, product: productName });
                  selectTab('dashboard');
                }}
              />
            )}

            {activeTab === 'sellers' && (
              <SellersView
                data={dashboardData}
                onSelectSeller={(sellerName) => {
                  setFilters({ ...filters, seller: sellerName });
                  selectTab('dashboard');
                }}
              />
            )}

            {activeTab === 'history' && (
              <HistoryView
                imports={importsHistory}
                loading={historyLoading}
                userRole={user.role}
                onNavigateImport={() => selectTab('import')}
              />
            )}

            {activeTab === 'users' && (
              <UsersView
                token={token}
                currentUser={user}
                onAuthRefreshed={(nextToken, nextUser) => {
                  setToken(nextToken);
                  setUser(nextUser);
                }}
                onAuthExpired={clearSessionState}
              />
            )}

            {activeTab === 'database' && (
              <DatabaseGuideView
                systemStatus={systemStatus}
                onReconnect={reconnectDatabase}
              />
            )}
          </Suspense>
        </main>
      </div>

      {/* Mobile Bottom Sheet ("Mais" menu) */}
      {mobileMoreOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex flex-col justify-end">
          <div
            className="fixed inset-0 bg-black/35"
            onClick={() => setMobileMoreOpen(false)}
          />
          <div className="relative bg-white border-t border-[#E5DFD5] rounded-t-2xl p-4 pb-6 space-y-2 z-10">
            <div className="flex items-center justify-between pb-3 border-b border-[#E5DFD5]">
              <div>
                <p className="font-display text-base font-semibold text-[#1C1917]">
                  {user.name}
                </p>
                <p className="text-xs text-[#78716C]">
                  {user.email} · {ROLE_BADGE_LABELS[user.role]}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-[#57534E]"
                aria-label="Fechar menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => selectTab('history')}
              className={`w-full min-h-[48px] flex items-center gap-3 px-3 rounded-lg text-sm ${
                activeTab === 'history'
                  ? 'bg-[#FEF3C7]/60 text-[#92400E] font-medium'
                  : 'text-[#1C1917]'
              }`}
            >
              <History className="w-4 h-4 text-[#B45309]" />
              <span>Histórico de importações</span>
            </button>

            <button
              type="button"
              onClick={() => selectTab('users')}
              className={`w-full min-h-[48px] flex items-center gap-3 px-3 rounded-lg text-sm ${
                activeTab === 'users'
                  ? 'bg-[#FEF3C7]/60 text-[#92400E] font-medium'
                  : 'text-[#1C1917]'
              }`}
            >
              <Shield className="w-4 h-4 text-[#B45309]" />
              <span>{user.role === 'admin' ? 'Gestão de usuários' : 'Minha conta e senha'}</span>
            </button>

            <button
              type="button"
              onClick={() => selectTab('database')}
              className={`w-full min-h-[48px] flex items-center gap-3 px-3 rounded-lg text-sm ${
                activeTab === 'database'
                  ? 'bg-[#FEF3C7]/60 text-[#92400E] font-medium'
                  : 'text-[#1C1917]'
              }`}
            >
              <Database className="w-4 h-4 text-[#B45309]" />
              <span>Conexão MySQL Hostinger</span>
            </button>

            <div className="pt-2 border-t border-[#E5DFD5]">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full min-h-[48px] flex items-center gap-3 px-3 rounded-lg text-sm font-medium text-[#B91C1C]"
              >
                <LogOut className="w-4 h-4" />
                <span>Sair da conta</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Tab Bar (Thumb Zone, compact height <=15% viewport) */}
      <nav
        aria-label="Navegação rápida móvel"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-[#E5DFD5] px-1 py-1 grid grid-cols-5"
      >
        <button
          type="button"
          onClick={() => selectTab('dashboard')}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[11px] rounded-lg ${
            activeTab === 'dashboard'
              ? 'text-[#B45309] font-semibold'
              : 'text-[#57534E]'
          }`}
        >
          <BarChart3 className="w-4 h-4" />
          <span>Visão</span>
        </button>

        {canImport ? (
          <button
            type="button"
            onClick={() => selectTab('import')}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[11px] rounded-lg ${
              activeTab === 'import'
                ? 'text-[#B45309] font-semibold'
                : 'text-[#57534E]'
            }`}
          >
            <Upload className="w-4 h-4" />
            <span>Importar</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => selectTab('history')}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[11px] rounded-lg ${
              activeTab === 'history'
                ? 'text-[#B45309] font-semibold'
                : 'text-[#57534E]'
            }`}
          >
            <History className="w-4 h-4" />
            <span>Histórico</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => selectTab('products')}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[11px] rounded-lg ${
            activeTab === 'products'
              ? 'text-[#B45309] font-semibold'
              : 'text-[#57534E]'
          }`}
        >
          <Package className="w-4 h-4" />
          <span>Produtos</span>
        </button>

        <button
          type="button"
          onClick={() => selectTab('sellers')}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[11px] rounded-lg ${
            activeTab === 'sellers'
              ? 'text-[#B45309] font-semibold'
              : 'text-[#57534E]'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Equipe</span>
        </button>

        <button
          type="button"
          onClick={() => setMobileMoreOpen(true)}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[11px] rounded-lg ${
            isMoreTabActive || mobileMoreOpen
              ? 'text-[#B45309] font-semibold'
              : 'text-[#57534E]'
          }`}
        >
          <MoreHorizontal className="w-4 h-4" />
          <span>Mais</span>
        </button>
      </nav>
    </div>
  );
}

export default App;
