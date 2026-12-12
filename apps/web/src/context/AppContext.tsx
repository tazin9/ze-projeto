import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type {
  AppSettings,
  AppSnapshot,
  Basket,
  BasketItem,
  CityConfig,
  ClientRecord,
  ClientSyncHistoryMode,
  NavTab,
  NewConsignmentInput,
  NewPurchaseInput,
  NewSaleInput,
  OcrExtractionResult,
  PaySettlementInput,
  Product,
  ScheduleSettlementInput,
  Supplier,
} from '../types';
import {
  DEFAULT_SETTINGS,
  DUPLICATE_ENTRY_MESSAGE,
  fetchSnapshot,
  loadDemoSnapshot,
  loadSettings,
  persistBasket,
  persistCancelSettlement,
  persistConsignment,
  persistPaySettlement,
  persistScheduleSettlement,
  persistSupplier,
  persistCities,
  persistClient,
  persistInstallmentPayment,
  persistProduct,
  persistPurchase,
  persistSale,
  resetDemoSnapshot,
  runImageExtraction,
  saveSettings,
} from '../services/storageService';
import { findCityById } from '../lib/cities';

interface AppContextValue {
  settings: AppSettings;
  snapshot: AppSnapshot;
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  activeCity: string; // 'all' ou city.id único
  activeCityConfig: CityConfig | null;
  setActiveCity: (cityId: string) => void;
  isLoading: boolean;
  isSaving: boolean;
  errorMessage: string | null;
  clearError: () => void;
  toastMessage: string | null;
  showToast: (msg: string) => void;
  isPinLocked: boolean;
  unlockWithPin: (pin: string) => Promise<boolean>;
  updateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  refreshData: () => Promise<void>;
  saveProduct: (product: Product) => Promise<void>;
  saveBasket: (basket: Basket, items: BasketItem[]) => Promise<void>;
  saveClient: (
    client: ClientRecord,
    syncHistoryMode?: ClientSyncHistoryMode,
    previousName?: string
  ) => Promise<void>;
  saveCities: (cities: CityConfig[]) => Promise<void>;
  recordPurchase: (input: NewPurchaseInput) => Promise<void>;
  recordSale: (input: NewSaleInput) => Promise<void>;
  payInstallment: (
    installmentId: string,
    amountPaidNow: number,
    paymentDateISO: string
  ) => Promise<void>;
  extractFromImage: (
    mode: 'venda' | 'compra',
    base64: string,
    mimeType: string
  ) => Promise<OcrExtractionResult>;
  resetDemo: () => void;
  saveSupplier: (supplier: Supplier) => Promise<void>;
  recordConsignment: (input: NewConsignmentInput) => Promise<void>;
  scheduleSettlement: (input: ScheduleSettlementInput) => Promise<void>;
  paySettlement: (input: PaySettlementInput) => Promise<void>;
  cancelSettlement: (settlementId: string) => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [snapshot, setSnapshot] = useState<AppSnapshot>(() => loadDemoSnapshot());
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [activeCity, setActiveCity] = useState<string>('all');
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isPinLocked, setIsPinLocked] = useState<boolean>(() => {
    const initial = loadSettings();
    return initial.mode === 'sheets' && !initial.pin;
  });

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [activeTab]);

  useEffect(() => {
    const root = document.documentElement;
    if (settings.darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [settings.darkMode]);

  const activeCityConfig = useMemo(
    () => (activeCity === 'all' ? null : findCityById(activeCity, snapshot.cities) ?? null),
    [activeCity, snapshot.cities]
  );

  useEffect(() => {
    if (activeCity === 'all') return;
    const stillActive = snapshot.cities.some(
      (c) => c.ativa && c.id === activeCity
    );
    if (!stillActive) {
      setActiveCity('all');
    }
  }, [activeCity, snapshot.cities]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3600);
  }, []);

  const clearError = useCallback(() => setErrorMessage(null), []);

  const refreshDataWith = useCallback(async (targetSettings: AppSettings) => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const data = await fetchSnapshot(targetSettings);
      setSnapshot(data);
      setIsPinLocked(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao carregar dados.';
      setErrorMessage(msg);
      if (targetSettings.mode === 'sheets' && msg.toLowerCase().includes('pin')) {
        setIsPinLocked(true);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (settings.mode === 'sheets' && settings.appsScriptUrl && settings.pin) {
      void refreshDataWith(settings);
    }
  }, []);

  const refreshData = useCallback(async () => {
    await refreshDataWith(settings);
  }, [refreshDataWith, settings]);

  const unlockWithPin = useCallback(
    async (pin: string): Promise<boolean> => {
      const next = { ...settings, pin };
      setIsLoading(true);
      setErrorMessage(null);
      try {
        const data = await fetchSnapshot(next);
        setSettings(next);
        saveSettings(next);
        setSnapshot(data);
        setIsPinLocked(false);
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'PIN inválido.';
        setErrorMessage(msg);
        return false;
      } finally {
        setIsLoading(false);
      }
    },
    [settings]
  );

  const updateSettings = useCallback(
    async (partial: Partial<AppSettings>) => {
      const next: AppSettings = { ...DEFAULT_SETTINGS, ...settings, ...partial };
      setSettings(next);
      saveSettings(next);
      if (partial.mode !== undefined || partial.appsScriptUrl !== undefined || partial.pin !== undefined) {
        if (next.mode === 'demo') {
          setIsPinLocked(false);
          setSnapshot(loadDemoSnapshot());
        } else if (next.appsScriptUrl && next.pin) {
          await refreshDataWith(next);
        }
      }
    },
    [refreshDataWith, settings]
  );

  const saveProduct = useCallback(
    async (product: Product) => {
      setIsSaving(true);
      setErrorMessage(null);
      try {
        const next = await persistProduct(settings, snapshot, product);
        setSnapshot(next);
        showToast('Produto salvo com sucesso.');
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Erro ao salvar produto.');
        throw err;
      } finally {
        setIsSaving(false);
      }
    },
    [settings, snapshot, showToast]
  );

  const saveBasket = useCallback(
    async (basket: Basket, items: BasketItem[]) => {
      setIsSaving(true);
      setErrorMessage(null);
      try {
        const next = await persistBasket(settings, snapshot, basket, items);
        setSnapshot(next);
        showToast('Cesta básica salva com sucesso.');
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Erro ao salvar cesta.');
        throw err;
      } finally {
        setIsSaving(false);
      }
    },
    [settings, snapshot, showToast]
  );

  const saveClient = useCallback(
    async (
      client: ClientRecord,
      syncHistoryMode: ClientSyncHistoryMode = 'none',
      previousName?: string
    ) => {
      setIsSaving(true);
      setErrorMessage(null);
      try {
        const next = await persistClient(
          settings,
          snapshot,
          client,
          syncHistoryMode,
          previousName
        );
        setSnapshot(next);
        showToast('Cliente salvo com sucesso.');
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Erro ao salvar cliente.');
        throw err;
      } finally {
        setIsSaving(false);
      }
    },
    [settings, snapshot, showToast]
  );

  const saveCities = useCallback(
    async (cities: CityConfig[]) => {
      setIsSaving(true);
      setErrorMessage(null);
      try {
        const next = await persistCities(settings, snapshot, cities);
        setSnapshot(next);
        showToast('Cidades atualizadas com sucesso.');
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Erro ao salvar cidades.');
        throw err;
      } finally {
        setIsSaving(false);
      }
    },
    [settings, snapshot, showToast]
  );

  const recordPurchase = useCallback(
    async (input: NewPurchaseInput) => {
      setIsSaving(true);
      setErrorMessage(null);
      try {
        let duplicate = false;
        const next = await persistPurchase(settings, snapshot, input, {
          onDuplicate: () => {
            duplicate = true;
          },
        });
        setSnapshot(next);
        showToast(duplicate ? DUPLICATE_ENTRY_MESSAGE : 'Compra registrada e estoque atualizado.');
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Erro ao registrar compra.');
        throw err;
      } finally {
        setIsSaving(false);
      }
    },
    [settings, snapshot, showToast]
  );

  const recordSale = useCallback(
    async (input: NewSaleInput) => {
      setIsSaving(true);
      setErrorMessage(null);
      try {
        let duplicate = false;
        const next = await persistSale(settings, snapshot, input, {
          onDuplicate: () => {
            duplicate = true;
          },
        });
        setSnapshot(next);
        showToast(duplicate ? DUPLICATE_ENTRY_MESSAGE : 'Venda registrada e estoque atualizado.');
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Erro ao registrar venda.');
        throw err;
      } finally {
        setIsSaving(false);
      }
    },
    [settings, snapshot, showToast]
  );

  const payInstallment = useCallback(
    async (installmentId: string, amountPaidNow: number, paymentDateISO: string) => {
      setIsSaving(true);
      setErrorMessage(null);
      try {
        const next = await persistInstallmentPayment(
          settings,
          snapshot,
          installmentId,
          amountPaidNow,
          paymentDateISO
        );
        setSnapshot(next);
        showToast('Pagamento registrado no fiado.');
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Erro ao registrar pagamento.');
        throw err;
      } finally {
        setIsSaving(false);
      }
    },
    [settings, snapshot, showToast]
  );

  const extractFromImage = useCallback(
    async (mode: 'venda' | 'compra', base64: string, mimeType: string) => {
      setErrorMessage(null);
      return runImageExtraction(settings, snapshot, mode, base64, mimeType);
    },
    [settings, snapshot]
  );

  /** Executa uma gravação do consignado com o mesmo tratamento de loading/erro/toast. */
  const runConsignmentMutation = useCallback(
    async (
      run: (onDuplicate: () => void) => Promise<typeof snapshot>,
      successMsg: string,
      errorMsg: string
    ) => {
      setIsSaving(true);
      setErrorMessage(null);
      try {
        let duplicate = false;
        const next = await run(() => {
          duplicate = true;
        });
        setSnapshot(next);
        showToast(duplicate ? DUPLICATE_ENTRY_MESSAGE : successMsg);
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : errorMsg);
        throw err;
      } finally {
        setIsSaving(false);
      }
    },
    [showToast]
  );

  const saveSupplier = useCallback(
    (supplier: Supplier) =>
      runConsignmentMutation(
        () => persistSupplier(settings, snapshot, supplier),
        'Fornecedor salvo.',
        'Erro ao salvar fornecedor.'
      ),
    [runConsignmentMutation, settings, snapshot]
  );

  const recordConsignment = useCallback(
    (input: NewConsignmentInput) =>
      runConsignmentMutation(
        (onDuplicate) => persistConsignment(settings, snapshot, input, { onDuplicate }),
        input.tipo === 'retirada'
          ? 'Retirada consignada registrada.'
          : 'Devolução ao fornecedor registrada.',
        'Erro ao registrar o consignado.'
      ),
    [runConsignmentMutation, settings, snapshot]
  );

  const scheduleSettlement = useCallback(
    (input: ScheduleSettlementInput) =>
      runConsignmentMutation(
        () => persistScheduleSettlement(settings, snapshot, input),
        'Acerto agendado.',
        'Erro ao agendar acerto.'
      ),
    [runConsignmentMutation, settings, snapshot]
  );

  const paySettlement = useCallback(
    (input: PaySettlementInput) =>
      runConsignmentMutation(
        () => persistPaySettlement(settings, snapshot, input),
        'Pagamento ao fornecedor registrado.',
        'Erro ao registrar pagamento ao fornecedor.'
      ),
    [runConsignmentMutation, settings, snapshot]
  );

  const cancelSettlement = useCallback(
    (settlementId: string) =>
      runConsignmentMutation(
        () => persistCancelSettlement(settings, snapshot, settlementId),
        'Acerto cancelado.',
        'Erro ao cancelar acerto.'
      ),
    [runConsignmentMutation, settings, snapshot]
  );

  const resetDemo = useCallback(() => {
    const fresh = resetDemoSnapshot();
    setSnapshot(fresh);
    showToast('Dados de demonstração restaurados.');
  }, [showToast]);

  return (
    <AppContext.Provider
      value={{
        settings,
        snapshot,
        activeTab,
        setActiveTab,
        activeCity,
        activeCityConfig,
        setActiveCity,
        isLoading,
        isSaving,
        errorMessage,
        clearError,
        toastMessage,
        showToast,
        isPinLocked,
        unlockWithPin,
        updateSettings,
        refreshData,
        saveProduct,
        saveBasket,
        saveClient,
        saveCities,
        recordPurchase,
        recordSale,
        payInstallment,
        extractFromImage,
        resetDemo,
        saveSupplier,
        recordConsignment,
        scheduleSettlement,
        paySettlement,
        cancelSettlement,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp deve ser usado dentro de AppProvider');
  return ctx;
}
