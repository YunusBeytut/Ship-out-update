import { tNow, type TranslationKey } from '@/i18n';

export const LEVELS_PER_REGION = 10;

export const REGION_NAMES = ['Sakin Koy', 'Buzul Koyu', 'Tropik Adalar', 'Gece Limanı', 'Sisli Boğaz'] as const;

/** 0 tabanlı bölge indeksi (sınırsız). */
export const regionIndexFor = (levelNo: number) => Math.floor((levelNo - 1) / LEVELS_PER_REGION);

/** Görsel tema beş bölge sonra yeniden başlar. */
export const regionThemeFor = (levelNo: number) => regionIndexFor(levelNo) % REGION_NAMES.length;

/** Yeni bölge, önceki bölgenin boss levelinden sonra başlar. */
export const isRegionEntryLevel = (levelNo: number) =>
  levelNo > 1 && (levelNo - 1) % LEVELS_PER_REGION === 0;

/** Bölge adlarının çeviri anahtarları (REGION_NAMES ile aynı sırada, locales/*.json içinde). */
const REGION_KEYS = ['region.0', 'region.1', 'region.2', 'region.3', 'region.4'] as const satisfies readonly TranslationKey[];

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