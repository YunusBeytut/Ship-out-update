// Liman mağazası kataloğu. Yeni liman eklemek için listeye bir satır + en.json/tr.json'a ad anahtarı yeterli.
// Dosya yeri: src/state/harbors.ts  (require yolları buna göre; farklıysa ../ sayısını ayarla)
import type { TranslationKey } from '@/i18n';

export type HarborSkin = {
  id: string;
  /** i18n anahtarı (en.json / tr.json). */
  nameKey: TranslationKey;
  /** Yıldız cinsinden fiyat. 0 = baştan sahip. */
  price: number;
  source: number;
};

export const HARBORS: HarborSkin[] = [
  { id: 'classic', nameKey: 'harbor.classic', price: 0, source: require('../../assets/backgrounds/harbor.png') },
  { id: 'cliff', nameKey: 'harbor.cliff', price: 400, source: require('../../assets/backgrounds/bg_cliff.webp') },
  { id: 'modern', nameKey: 'harbor.modern', price: 600, source: require('../../assets/backgrounds/bg_modern.webp') },
  { id: 'factory', nameKey: 'harbor.factory', price: 800, source: require('../../assets/backgrounds/bg_factory.webp') },
];

export const DEFAULT_HARBOR = 'classic';

export const harborById = (id: string): HarborSkin => HARBORS.find((h) => h.id === id) ?? HARBORS[0];