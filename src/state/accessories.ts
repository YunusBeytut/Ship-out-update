// Aksesuar kataloğu. Yeni aksesuar eklemek için listeye bir satır + en.json/tr.json'a ad anahtarı yeterli.
// Dosya yeri: src/state/accessories.ts  (harbors.ts ile aynı klasör, require yolları aynı)
import type { TranslationKey } from '@/i18n';

export type Accessory = {
  id: string;
  /** i18n anahtarı (en.json / tr.json). */
  nameKey: TranslationKey;
  /** Yıldız cinsinden fiyat. */
  price: number;
  source: number;
  /** Oyundaki cisim boyutu (dp). Verilmezse FloatingAccessory varsayılanı kullanılır. */
  size?: number;
};

export const ACCESSORIES: Accessory[] = [
  {
    id: 'duck',
    nameKey: 'accessory.duck',
    price: 200,
    source: require('../../assets/accessories/duck_ring.png'),
  },
  {
    id: 'pirate',
    nameKey: 'accessory.pirate',
    price: 200,
    source: require('../../assets/accessories/pirate_ship.png'),
    size: 76,
  },
  {
  id: 'bottle',
  nameKey: 'accessory.bottle',
  price: 200,
  source: require('../../assets/accessories/message_bottle.png'),
  size: 72,
},
];

export const accessoryById = (id: string): Accessory | undefined => ACCESSORIES.find((a) => a.id === id);