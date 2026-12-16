import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Database,
  History,
  LogOut,
  Menu,
  Package,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { CsvImportView } from './components/CsvImportView';
import { DashboardView } from './components/DashboardView';
import { DatabaseGuideView } from './components/DatabaseGuideView';
import { HistoryView } from './components/HistoryView';
import { ProductsView } from './components/ProductsView';
import { SellersView } from './components/SellersView';
import { ApiError, api } from './lib/api';
import { formatIntegerBR } from './lib/format';
import type {
  DashboardFilters,
  DashboardPayload,
  ImportRecord,
  PublicUser,
  SystemStatus,
} from './types';

type ActiveTab =
  | 'dashboard'
  | 'import'
  | 'products'
  | 'sellers'
  | 'history'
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
  database: 'Conexão MySQL',
};

export function App() {
  const [systemStatus, setSystemStatus] = useState<SystemStatus | null>(null);
  const [bootLoading, setBootLoading] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);

  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<PublicUser | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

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

  const handleAuthError = useCallback((err: unknown) => {
    if (err instanceof ApiError && err.status === 401) {
      setToken(null);
      setUser(null);
      return true;
    }
    return false;
  }, []);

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
    if (systemStatus && systemStatus.totalImports === 0) {
      setActiveTab('import');
    } else {
      setActiveTab('dashboard');
    }
    void fetchSystemStatus();
  };

  const handleLogout = () => {
    setToken(null);
    setUser(null);
    setDashboardData(null);
    setImportsHistory([]);
    setFilters(INITIAL_FILTERS);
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
            className="px-4 py-2 text-sm font-medium text-white bg-[#B45309] hover:bg-[#92400E] rounded-lg transition-colors cursor-pointer"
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

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'dashboard', label: 'Dashboard', icon: BarChart3 },
    { id: 'import', label: 'Importar CSV', icon: Upload },
    { id: 'products', label: 'Produtos', icon: Package },
    { id: 'sellers', label: 'Vendedores', icon: Users },
    { id: 'history', label: 'Histórico', icon: History },
    { id: 'database', label: 'Conexão MySQL', icon: Database },
  ];

  const selectTab = (tab: ActiveTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#1C1917] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-[252px] lg:shrink-0 lg:flex-col bg-white border-r border-[#E5DFD5]">
        <div className="px-6 py-5 border-b border-[#E5DFD5]">
          <span className="font-display text-lg font-semibold tracking-tight text-[#1C1917] block">
            QR Food Analytics
          </span>
          <span className="text-xs text-[#78716C] mt-0.5 block truncate">
            {systemStatus.restaurantName}
          </span>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1" aria-label="Navegação principal">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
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
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#E5DFD5] space-y-3 text-xs">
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

          <div className="pt-2 border-t border-[#E5DFD5] flex items-center justify-between gap-2">
            <span className="text-[#57534E] truncate">{user.email}</span>
            <button
              type="button"
              onClick={handleLogout}
              title="Sair"
              className="inline-flex items-center gap-1 text-[#78716C] hover:text-[#B91C1C] transition-colors shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sair</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/30"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-white h-full border-r border-[#E5DFD5] flex flex-col z-10">
            <div className="px-5 py-4 border-b border-[#E5DFD5] flex items-center justify-between">
              <div>
                <span className="font-display text-lg font-semibold text-[#1C1917] block">
                  QR Food Analytics
                </span>
                <span className="text-xs text-[#78716C]">
                  {systemStatus.restaurantName}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 text-[#57534E] hover:text-[#1C1917]"
                aria-label="Fechar menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectTab(item.id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm rounded-lg transition-colors ${
                      active
                        ? 'bg-[#FEF3C7]/60 text-[#92400E] font-medium'
                        : 'text-[#57534E] hover:bg-[#FAF8F5]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-[#E5DFD5] flex items-center justify-between text-xs">
              <span className="text-[#57534E] truncate">{user.email}</span>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1 text-[#B91C1C] font-medium"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sair
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white border-b border-[#E5DFD5] px-4 sm:px-8 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-[#57534E] hover:text-[#1C1917]"
              aria-label="Abrir navegação"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-[#78716C] hidden sm:inline whitespace-nowrap">
                {systemStatus.restaurantName}
              </span>
              <span className="text-[#D6CFC5] hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-medium text-[#1C1917] truncate">
                {TAB_TITLES[activeTab]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {activeTab !== 'import' && (
              <button
                type="button"
                onClick={() => selectTab('import')}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-[#B45309] hover:bg-[#92400E] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Importar CSV
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-[1360px] w-full mx-auto">
          {appError && (
            <div
              role="alert"
              className="mb-6 p-4 bg-[#FEF2F2] border border-[#FECACA] rounded-xl text-sm text-[#991B1B]"
            >
              {appError}
            </div>
          )}

          {activeTab === 'dashboard' && (
            <DashboardView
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
              onNavigateImport={() => selectTab('import')}
            />
          )}

          {activeTab === 'database' && (
            <DatabaseGuideView
              systemStatus={systemStatus}
              onReconnect={reconnectDatabase}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default App;
