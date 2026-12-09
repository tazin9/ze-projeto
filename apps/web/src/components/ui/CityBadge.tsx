import { MapPin } from 'lucide-react';
import { CITY_COLOR_META, getCityColor } from '../../lib/cities';
import type { CityConfig } from '../../types';

interface CityBadgeProps {
  city: string | undefined | null;
  cities: CityConfig[];
  compact?: boolean;
}

export function CityBadge({ city, cities, compact = false }: CityBadgeProps) {
  const trimmed = String(city ?? '').trim();
  const color = trimmed ? getCityColor(trimmed, cities) : 'slate';
  const meta = CITY_COLOR_META[color];

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full ring-1 ring-inset font-medium ${
        compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-0.5 text-[11px]'
      } ${meta.badgeClass}`}
    >
      <MapPin className={compact ? 'h-2.5 w-2.5' : 'h-3 w-3'} />
      {trimmed || 'Sem cidade'}
    </span>
  );
}
