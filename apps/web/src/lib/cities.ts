import type { CityColor, CityConfig, CreditInstallment, Sale, SaleItem } from '../types';

export const DEFAULT_CITIES: CityConfig[] = [
  { id: 'cid_cassia', nome: 'Cássia', cor: 'emerald', ativa: true },
  { id: 'cid_ibiraci', nome: 'Ibiraci', cor: 'blue', ativa: true },
  { id: 'cid_delfinopolis', nome: 'Delfinópolis', cor: 'amber', ativa: true },
  { id: 'cid_pratapolis', nome: 'Pratápolis', cor: 'purple', ativa: true },
];

export const CITY_COLOR_META: Record<
  CityColor,
  {
    label: string;
    hex: string;
    dotClass: string;
    pillActiveClass: string;
    pillIdleClass: string;
    badgeClass: string;
  }
> = {
  emerald: {
    label: 'Esmeralda',
    hex: '#059669',
    dotClass: 'bg-emerald-500',
    pillActiveClass:
      'bg-emerald-600 text-white border-emerald-600 shadow-xs',
    pillIdleClass:
      'border-slate-200 bg-white text-slate-700 hover:border-emerald-300 hover:bg-emerald-50/60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800',
    badgeClass:
      'bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-500/30',
  },
  blue: {
    label: 'Azul',
    hex: '#0284c7',
    dotClass: 'bg-sky-500',
    pillActiveClass: 'bg-sky-600 text-white border-sky-600 shadow-xs',
    pillIdleClass:
      'border-slate-200 bg-white text-slate-700 hover:border-sky-300 hover:bg-sky-50/60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800',
    badgeClass:
      'bg-sky-50 text-sky-700 ring-sky-600/20 dark:bg-sky-950/60 dark:text-sky-300 dark:ring-sky-500/30',
  },
  amber: {
    label: 'Âmbar',
    hex: '#d97706',
    dotClass: 'bg-amber-500',
    pillActiveClass: 'bg-amber-600 text-white border-amber-600 shadow-xs',
    pillIdleClass:
      'border-slate-200 bg-white text-slate-700 hover:border-amber-300 hover:bg-amber-50/60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800',
    badgeClass:
      'bg-amber-50 text-amber-700 ring-amber-600/20 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-500/30',
  },
  purple: {
    label: 'Roxo',
    hex: '#7c3aed',
    dotClass: 'bg-violet-500',
    pillActiveClass: 'bg-violet-600 text-white border-violet-600 shadow-xs',
    pillIdleClass:
      'border-slate-200 bg-white text-slate-700 hover:border-violet-300 hover:bg-violet-50/60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800',
    badgeClass:
      'bg-violet-50 text-violet-700 ring-violet-600/20 dark:bg-violet-950/60 dark:text-violet-300 dark:ring-violet-500/30',
  },
  rose: {
    label: 'Rosa',
    hex: '#e11d48',
    dotClass: 'bg-rose-500',
    pillActiveClass: 'bg-rose-600 text-white border-rose-600 shadow-xs',
    pillIdleClass:
      'border-slate-200 bg-white text-slate-700 hover:border-rose-300 hover:bg-rose-50/60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800',
    badgeClass:
      'bg-rose-50 text-rose-700 ring-rose-600/20 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-500/30',
  },
  teal: {
    label: 'Turquesa',
    hex: '#0d9488',
    dotClass: 'bg-teal-500',
    pillActiveClass: 'bg-teal-600 text-white border-teal-600 shadow-xs',
    pillIdleClass:
      'border-slate-200 bg-white text-slate-700 hover:border-teal-300 hover:bg-teal-50/60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800',
    badgeClass:
      'bg-teal-50 text-teal-700 ring-teal-600/20 dark:bg-teal-950/60 dark:text-teal-300 dark:ring-teal-500/30',
  },
  indigo: {
    label: 'Índigo',
    hex: '#4f46e5',
    dotClass: 'bg-indigo-500',
    pillActiveClass: 'bg-indigo-600 text-white border-indigo-600 shadow-xs',
    pillIdleClass:
      'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800',
    badgeClass:
      'bg-indigo-50 text-indigo-700 ring-indigo-600/20 dark:bg-indigo-950/60 dark:text-indigo-300 dark:ring-indigo-500/30',
  },
  slate: {
    label: 'Cinza',
    hex: '#64748b',
    dotClass: 'bg-slate-400',
    pillActiveClass:
      'bg-slate-800 text-white border-slate-800 shadow-xs dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100',
    pillIdleClass:
      'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800',
    badgeClass:
      'bg-slate-100 text-slate-700 ring-slate-500/20 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-600/30',
  },
};

export const AVAILABLE_CITY_COLORS: CityColor[] = [
  'emerald',
  'blue',
  'amber',
  'purple',
  'rose',
  'teal',
  'indigo',
  'slate',
];

export function normalizeCityKey(name: string | undefined | null): string {
  return String(name ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function sameCity(
  a: string | undefined | null,
  b: string | undefined | null
): boolean {
  return normalizeCityKey(a) === normalizeCityKey(b);
}

export function findCityById(
  cityId: string | undefined | null,
  cities: CityConfig[]
): CityConfig | undefined {
  const cleanId = String(cityId ?? '').trim();
  if (!cleanId) return undefined;
  return cities.find((c) => c.id === cleanId);
}

export function findCityConfig(
  cityName: string | undefined | null,
  cities: CityConfig[]
): CityConfig | undefined {
  const key = normalizeCityKey(cityName);
  if (!key) return undefined;
  return cities.find((c) => normalizeCityKey(c.nome) === key);
}

export function resolveCityId(
  cidadeId: string | undefined | null,
  cidadeNome: string | undefined | null,
  cities: CityConfig[]
): string {
  const cleanId = String(cidadeId ?? '').trim();
  if (cleanId && findCityById(cleanId, cities)) {
    return cleanId;
  }
  const byName = findCityConfig(cidadeNome, cities);
  if (byName) return byName.id;
  if (cleanId) return cleanId;
  const key = normalizeCityKey(cidadeNome);
  return key ? `name:${key}` : '';
}

export function resolveCityName(
  cidadeId: string | undefined | null,
  cidadeNome: string | undefined | null,
  cities: CityConfig[]
): string {
  const byId = findCityById(cidadeId, cities);
  if (byId) return byId.nome;
  const trimmed = String(cidadeNome ?? '').trim();
  if (trimmed) {
    const byName = findCityConfig(trimmed, cities);
    return byName ? byName.nome : trimmed;
  }
  return '';
}

export function getCityColor(
  cityIdOrName: string | undefined | null,
  cities: CityConfig[]
): CityColor {
  const found =
    findCityById(cityIdOrName, cities) ?? findCityConfig(cityIdOrName, cities);
  if (found && found.cor in CITY_COLOR_META) {
    return found.cor;
  }
  return 'slate';
}

export function filterSalesByCity(
  sales: Sale[],
  activeCityId: string,
  cities: CityConfig[] = DEFAULT_CITIES
): Sale[] {
  if (!activeCityId || activeCityId === 'all') return sales;
  if (activeCityId === '__untagged__') {
    return sales.filter((s) => !resolveCityId(s.cidadeId, s.cidade, cities));
  }
  return sales.filter(
    (s) => resolveCityId(s.cidadeId, s.cidade, cities) === activeCityId
  );
}

export function filterSaleItemsBySales(
  saleItems: SaleItem[],
  filteredSales: Sale[]
): SaleItem[] {
  const ids = new Set(filteredSales.map((s) => s.id));
  return saleItems.filter((item) => ids.has(item.vendaId));
}

export function resolveInstallmentCityId(
  inst: CreditInstallment,
  saleById: Map<string, Sale>,
  cities: CityConfig[]
): string {
  const direct = resolveCityId(inst.cidadeId, inst.cidade, cities);
  if (direct) return direct;
  const parent = saleById.get(inst.vendaId);
  if (!parent) return '';
  return resolveCityId(parent.cidadeId, parent.cidade, cities);
}

export function resolveInstallmentCityName(
  inst: CreditInstallment,
  saleById: Map<string, Sale>,
  cities: CityConfig[]
): string {
  const direct = resolveCityName(inst.cidadeId, inst.cidade, cities);
  if (direct) return direct;
  const parent = saleById.get(inst.vendaId);
  if (!parent) return '';
  return resolveCityName(parent.cidadeId, parent.cidade, cities);
}

export function resolveInstallmentCity(
  inst: CreditInstallment,
  saleCityById: Map<string, string>
): string {
  return inst.cidade.trim() || saleCityById.get(inst.vendaId)?.trim() || '';
}

export function filterInstallmentsByCity(
  installments: CreditInstallment[],
  sales: Sale[],
  activeCityId: string,
  cities: CityConfig[] = DEFAULT_CITIES
): CreditInstallment[] {
  if (!activeCityId || activeCityId === 'all') return installments;
  const saleById = new Map(sales.map((s) => [s.id, s]));
  if (activeCityId === '__untagged__') {
    return installments.filter(
      (inst) => !resolveInstallmentCityId(inst, saleById, cities)
    );
  }
  return installments.filter(
    (inst) => resolveInstallmentCityId(inst, saleById, cities) === activeCityId
  );
}
