import { Mic2, Music2, Sparkles, Theater, Trophy, Wrench, type LucideIcon } from 'lucide-react';
import type { EventCategory } from '../types/api';

export interface CategoryMeta {
  label: string;
  accentVar: string;
  tintVar: string;
  Icon: LucideIcon;
}

const CATEGORY_MAP: Record<EventCategory, CategoryMeta> = {
  CONCERT: {
    label: 'Concert',
    accentVar: 'var(--cat-concert)',
    tintVar: 'var(--cat-concert-tint)',
    Icon: Music2,
  },
  CONFERENCE: {
    label: 'Conference',
    accentVar: 'var(--cat-conference)',
    tintVar: 'var(--cat-conference-tint)',
    Icon: Mic2,
  },
  WORKSHOP: {
    label: 'Workshop',
    accentVar: 'var(--cat-workshop)',
    tintVar: 'var(--cat-workshop-tint)',
    Icon: Wrench,
  },
  SPORTS: {
    label: 'Sports',
    accentVar: 'var(--cat-sports)',
    tintVar: 'var(--cat-sports-tint)',
    Icon: Trophy,
  },
  THEATER: {
    label: 'Theater',
    accentVar: 'var(--cat-theater)',
    tintVar: 'var(--cat-theater-tint)',
    Icon: Theater,
  },
  OTHER: {
    label: 'Other',
    accentVar: 'var(--cat-other)',
    tintVar: 'var(--cat-other-tint)',
    Icon: Sparkles,
  },
};

export function getCategoryMeta(category: EventCategory): CategoryMeta {
  return CATEGORY_MAP[category];
}
