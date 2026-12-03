import { tNow, type TranslationKey } from '@/i18n';

export const LEVELS_PER_REGION = 10;

/** İlk 2 bölge MVP'de; sonrası palet varyasyonlarıyla döngü. */
export const REGION_NAMES = ['Sakin Koy', 'Buzul Koyu', 'Tropik Adalar', 'Gece Limanı', 'Sisli Boğaz'] as const;

/** Bölge adlarının çeviri anahtarları (REGION_NAMES ile aynı sırada, locales/*.json içinde). */
const REGION_KEYS = ['region.0', 'region.1', 'region.2', 'region.3', 'region.4'] as const satisfies readonly TranslationKey[];

/** 0 tabanlı bölge indeksi (sınırsız). */
export const regionIndexFor = (levelNo: number) => Math.floor((levelNo - 1) / LEVELS_PER_REGION);

/**
 * Bölge adı cihaz diline göre gelir. Ekranlarda `useT()` çıktısını ver (dil değişince yeniden çizilir);
 * vermezsen anlık çeviri (tNow) kullanılır.
 */
export const regionName = (
  regionIndex: number,
  t: (key: TranslationKey) => string = tNow,
) => {
  const base = t(REGION_KEYS[regionIndex % REGION_KEYS.length]);
  const lap = Math.floor(regionIndex / REGION_KEYS.length);
  return lap === 0 ? base : `${base} ${lap + 1}`;
};