import { Globe, MapPin } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { CITY_COLOR_META } from '../../lib/cities';

export function CityFrontSelector() {
  const { snapshot, activeCity, setActiveCity } = useApp();
  const activeCities = snapshot.cities.filter((c) => c.ativa);

  if (activeCities.length === 0) return null;

  const isAll = activeCity === 'all';

  return (
    <div className="mb-4 flex items-center gap-2 overflow-x-auto pb-1">
      <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
        <MapPin className="h-3 w-3" />
        Frente:
      </span>

      <button
        type="button"
        onClick={() => setActiveCity('all')}
        aria-pressed={isAll}
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
          isAll
            ? 'border-slate-900 bg-slate-900 text-white shadow-xs dark:border-emerald-500 dark:bg-emerald-600 dark:text-white'
            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
        }`}
      >
        <Globe className="h-3.5 w-3.5" />
        Todas
      </button>

      {activeCities.map((city) => {
        const selected = !isAll && activeCity === city.id;
        const meta = CITY_COLOR_META[city.cor] ?? CITY_COLOR_META.slate;
        return (
          <button
            key={city.id}
            type="button"
            onClick={() => setActiveCity(city.id)}
            aria-pressed={selected}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
              selected ? meta.pillActiveClass : meta.pillIdleClass
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                selected ? 'bg-white/90' : meta.dotClass
              }`}
            />
            {city.nome}
          </button>
        );
      })}
    </div>
  );
}
