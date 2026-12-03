// İpucu ve gemi çevirme paketleri: yıldızla satın alınır (gerçek para yok).
// Yeni paket eklemek için listeye bir satır + en.json/tr.json'a ad anahtarı yeterli.
// Dosya yeri: src/state/consumables.ts
import { useHarborStore } from '@/harbor/harborStore';
import type { TranslationKey } from '@/i18n';
import { useProgressStore } from '@/state/progressStore';

export type ConsumableKind = 'hints' | 'flips';

export type Consumable = {
  id: string;
  kind: ConsumableKind;
  /** Verilen hak sayısı. */
  amount: number;
  /** Yıldız cinsinden fiyat. */
  price: number;
  /** i18n anahtarı (en.json / tr.json). */
  nameKey: TranslationKey;
};

export const CONSUMABLES: Consumable[] = [
  { id: 'hints_5', kind: 'hints', amount: 5, price: 50, nameKey: 'shop.hints5' },
  { id: 'hints_15', kind: 'hints', amount: 15, price: 125, nameKey: 'shop.hints15' },
  { id: 'flips_3', kind: 'flips', amount: 3, price: 60, nameKey: 'shop.flips3' },
  { id: 'flips_10', kind: 'flips', amount: 10, price: 200, nameKey: 'shop.flips10' },
];

export const consumableById = (id: string): Consumable | undefined =>
  CONSUMABLES.find((c) => c.id === id);

/** Yeterli yıldız varsa düşer, hakkı verir ve true döner; yetersizse hiçbir şey yapmaz ve false döner. */
export function buyConsumable(id: string): boolean {
  const item = consumableById(id);
  if (!item) return false;
  if (!useHarborStore.getState().spendStars(item.price)) return false;
  const progress = useProgressStore.getState();
  if (item.kind === 'hints') progress.addHints(item.amount);
  else progress.addFlips(item.amount);
  return true;
}
