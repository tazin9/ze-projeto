import { useEffect, useState, type ReactNode } from 'react';
import {
  BarChart3,
  BookOpenCheck,
  Camera,
  History,
  LayoutDashboard,
  Menu,
  Moon,
  Package,
  RefreshCw,
  Settings,
  ShoppingBasket,
  Sun,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { NavTab } from '../../types';
import { CityFrontSelector } from '../ui/CityFrontSelector';
import { PinLockModal } from './PinLockModal';

interface NavItem {
  id: NavTab;
  label: string;
  mobileLabel: string;
  icon: typeof LayoutDashboard;
}

interface MenuGroup {
  title: string;
  items: NavItem[];
}

const MENU_GROUPS: MenuGroup[] = [
  {
    title: 'Operação',
    items: [
      { id: 'dashboard', label: 'Início', mobileLabel: 'Início', icon: LayoutDashboard },
      { id: 'entry', label: 'Lançar Nota / Venda', mobileLabel: 'Lançar', icon: Camera },
      { id: 'inventory', label: 'Estoque & Cestas', mobileLabel: 'Estoque', icon: Package },
      { id: 'credit', label: 'Fiado', mobileLabel: 'Fiado', icon: BookOpenCheck },
    ],
  },
  {
    title: 'Análises & Cadastros',
    items: [
      { id: 'summaries', label: 'Resumos & Comparações', mobileLabel: 'Resumos', icon: BarChart3 },
      { id: 'history', label: 'Histórico', mobileLabel: 'Histórico', icon: History },
      { id: 'clients', label: 'Clientes', mobileLabel: 'Clientes', icon: Users },
      { id: 'suppliers', label: 'Fornecedores', mobileLabel: 'Fornec.', icon: Truck },
    ],
  },
  {
    title: 'Sistema',
    items: [
      { id: 'settings', label: 'Configurações', mobileLabel: 'Config', icon: Settings },
    ],
  },
];

// Ordem explícita solicitada para a barra inferior: inicio, estoque, lancar, fiado, resumos, historico
const MOBILE_BOTTOM_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Início', mobileLabel: 'Início', icon: LayoutDashboard },
  { id: 'inventory', label: 'Estoque & Cestas', mobileLabel: 'Estoque', icon: Package },
  { id: 'entry', label: 'Lançar', mobileLabel: 'Lançar', icon: Camera },
  { id: 'credit', label: 'Fiado', mobileLabel: 'Fiado', icon: BookOpenCheck },
  { id: 'summaries', label: 'Resumos', mobileLabel: 'Resumos', icon: BarChart3 },
  { id: 'history', label: 'Histórico', mobileLabel: 'Histórico', icon: History },
];

export function AppShell({ children }: { children: ReactNode }) {
  const {
    settings,
    activeTab,
    setActiveTab,
    activeCity,
    activeCityConfig,
    updateSettings,
    refreshData,
    isLoading,
    errorMessage,
    clearError,
    toastMessage,
  } = useApp();

  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  useEffect(() => {
    if (!isDrawerOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setIsDrawerOpen(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isDrawerOpen]);

  function navigateTo(tab: NavTab) {
    setActiveTab(tab);
    setIsDrawerOpen(false);
  }

  function renderGroupedNav(compact = false) {
    return (
      <div className="space-y-4">
        {MENU_GROUPS.map((group) => (
          <div key={group.title}>
            <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              {group.title}
            </p>
            <div className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => navigateTo(item.id)}
                    className={`flex w-full items-center gap-3 rounded-xl px-3.5 ${
                      compact ? 'py-2.5' : 'py-2.5'
                    } text-sm font-medium transition ${
                      active
                        ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/15 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-500/25'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="min-h-screen text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-slate-200/90 bg-white/95 backdrop-blur-sm lg:flex dark:border-slate-800 dark:bg-slate-900/95">
        <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-emerald-700 text-white shadow-sm">
            <ShoppingBasket className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-50">
              {settings.companyName || 'CestaGestão'}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {settings.mode === 'demo' ? 'Modo Demo Local' : 'Google Sheets Conectado'}
            </p>
          </div>
        </div>

        <div className="px-4 pt-4">
          <button
            type="button"
            onClick={() => navigateTo('entry')}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.99]"
          >
            <Camera className="h-4 w-4" />
            Lançar Nota / Foto
          </button>
        </div>

        <nav aria-label="Menu principal" className="mt-4 flex-1 overflow-y-auto px-3 pb-4">
          {renderGroupedNav()}
        </nav>

        <div className="border-t border-slate-100 p-4 dark:border-slate-800">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => void updateSettings({ darkMode: !settings.darkMode })}
              aria-label="Alternar tema claro e escuro"
              className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {settings.darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              {settings.darkMode ? 'Tema Claro' : 'Tema Escuro'}
            </button>
            <button
              type="button"
              onClick={() => void refreshData()}
              disabled={isLoading}
              aria-label="Sincronizar dados"
              title="Sincronizar dados"
              className="flex items-center justify-center rounded-xl border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Top Header with Hidden Menu Trigger */}
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-200/80 bg-white/90 px-4 py-2.5 backdrop-blur-md lg:hidden dark:border-slate-800 dark:bg-slate-900/90">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setIsDrawerOpen(true)}
            aria-label="Abrir menu completo"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-2xs transition hover:bg-slate-100 active:scale-95 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Menu className="h-4 w-4" />
          </button>
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500 to-emerald-700 text-white">
            <ShoppingBasket className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-50">
              {settings.companyName || 'CestaGestão'}
            </p>
            <p className="text-[10px] text-slate-500 dark:text-slate-400">
              {settings.mode === 'demo' ? 'Modo Demo' : 'Google Sheets'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void refreshData()}
            disabled={isLoading}
            aria-label="Sincronizar"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => void updateSettings({ darkMode: !settings.darkMode })}
            aria-label="Alternar tema"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
          >
            {settings.darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Hidden Slide-out Drawer Menu (All Functions) */}
      {isDrawerOpen ? (
        <div
          className="fixed inset-0 z-50 flex bg-slate-950/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Menu completo do aplicativo"
          onClick={() => setIsDrawerOpen(false)}
        >
          <div
            className="flex h-full w-72 max-w-[85vw] flex-col border-r border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-4 dark:border-slate-800">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-emerald-700 text-white">
                  <ShoppingBasket className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-50">
                    {settings.companyName || 'CestaGestão'}
                  </p>
                  <p className="text-[11px] text-slate-500">Menu Completo</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsDrawerOpen(false)}
                aria-label="Fechar menu"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <nav aria-label="Todas as funções" className="flex-1 overflow-y-auto p-3">
              {renderGroupedNav(true)}
            </nav>

            <div className="border-t border-slate-100 p-4 dark:border-slate-800">
              <button
                type="button"
                onClick={() => void updateSettings({ darkMode: !settings.darkMode })}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {settings.darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                {settings.darkMode ? 'Mudar para Tema Claro' : 'Mudar para Tema Escuro'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Main Content */}
      <main className="pb-24 lg:pb-10 lg:pl-64">
        <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6 lg:py-7">
          {settings.mode === 'demo' ? (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2 text-[11px] text-amber-900 sm:text-xs dark:border-amber-900/50 dark:bg-amber-950/35 dark:text-amber-200">
              <span>
                <strong>Modo Demo:</strong> dados salvos localmente para apresentação.
              </span>
              <button
                type="button"
                onClick={() => navigateTo('settings')}
                className="font-semibold underline underline-offset-2 hover:text-amber-700 dark:hover:text-amber-100"
              >
                Conectar Google Sheets
              </button>
            </div>
          ) : null}

          {errorMessage ? (
            <div
              role="alert"
              className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/50 dark:text-rose-200"
            >
              <span>{errorMessage}</span>
              <button
                type="button"
                onClick={clearError}
                className="font-semibold underline"
              >
                Fechar
              </button>
            </div>
          ) : null}

          <CityFrontSelector />

          {activeCity !== 'all' &&
          (activeTab === 'inventory' || activeTab === 'suppliers') ? (
            <div className="mb-4 rounded-xl border border-sky-200/80 bg-sky-50/70 px-3.5 py-2 text-[11px] text-sky-900 sm:text-xs dark:border-sky-900/50 dark:bg-sky-950/30 dark:text-sky-200">
              <strong>Estoque e compras centralizados:</strong> o catálogo, saldos e fornecedores atendem todas as cidades em conjunto (frente ativa: <strong>{activeCityConfig?.nome ?? activeCity}</strong>).
            </div>
          ) : null}

          <div key={activeTab} className="animate-fade-in">
            {children}
          </div>
        </div>
      </main>

      {/* Mobile Bottom Navigation (Ordem: inicio, estoque, lancar, fiado, resumos, historico) */}
      <nav
        aria-label="Navegação mobile"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t border-slate-200/90 bg-white/95 px-1 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden dark:border-slate-800 dark:bg-slate-900/95"
      >
        {MOBILE_BOTTOM_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          const isEntry = item.id === 'entry';
          return (
            <button
              key={item.id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => navigateTo(item.id)}
              className={`flex min-h-[46px] flex-col items-center justify-center gap-0.5 rounded-xl py-1 text-[10px] font-medium transition ${
                active
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                  : isEntry
                  ? 'text-emerald-700/85 hover:bg-slate-100/80 dark:text-emerald-400/85'
                  : 'text-slate-500 hover:bg-slate-100/80 dark:text-slate-400'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className="truncate">{item.mobileLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Toast Feedback */}
      {toastMessage ? (
        <div
          role="status"
          className="fixed right-4 bottom-20 z-40 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-medium text-white shadow-lg lg:bottom-6 dark:bg-emerald-600"
        >
          {toastMessage}
        </div>
      ) : null}

      <PinLockModal />
    </div>
  );
}
