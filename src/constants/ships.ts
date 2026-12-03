import type { ImageSourcePropType } from 'react-native';
import type { Dir, ShipKind } from '@/game/types';

/**
 * Her geminin 3 ayrı sprite'ı vardır: right (E), up (N), down (S).
 * Sola (W) bakan için right sprite'ı yatay çevrilir (scaleX: -1), ayrı dosya yok.
 *
 * ratio = UZUNLUK / KALINLIK (uzun kenar / kısa kenar). Yön fark etmez:
 *   right için genişlik / yükseklik, up ve down için yükseklik / genişlik.
 *
 * `source` ve `ratio` (üst düzey) right sprite'ının değerleridir; sadece tek bir
 * resim isteyen eski kodlar (koleksiyon, önizleme vb.) bozulmadan çalışmaya devam eder.
 *
 * Yol: assets klasörü proje kökündeyse '../../assets', src içindeyse '../assets'.
 * Metro require yollarını statik ister, bu yüzden 18 dosya tek tek yazıldı.
 */

export type SpriteView = 'right' | 'up' | 'down';

type Sprite = { source: ImageSourcePropType; ratio: number };
type ShipSet = Record<SpriteView, Sprite>;
export type ShipSprites = ShipSet & { source: ImageSourcePropType; ratio: number };

function withDefault(set: ShipSet): ShipSprites {
  return { ...set, source: set.right.source, ratio: set.right.ratio };
}

export const SHIP_SPRITES: Record<ShipKind, ShipSprites> = {
  balikci: withDefault({
    right: { source: require('../../assets/ships/balikci/right.png'), ratio: 2.09 },
    up: { source: require('../../assets/ships/balikci/up.png'), ratio: 1.978 },
    down: { source: require('../../assets/ships/balikci/down.png'), ratio: 2.057 },
  }),
  romorkor: withDefault({
    right: { source: require('../../assets/ships/romorkor/right.png'), ratio: 2.725 },
    up: { source: require('../../assets/ships/romorkor/up.png'), ratio: 1.97 },
    down: { source: require('../../assets/ships/romorkor/down.png'), ratio: 1.979 },
  }),
  yelkenli: withDefault({
    right: { source: require('../../assets/ships/yelkenli/right.png'), ratio: 3.663 },
    up: { source: require('../../assets/ships/yelkenli/up.png'), ratio: 3.144 },
    down: { source: require('../../assets/ships/yelkenli/down.png'), ratio: 3.144 },
  }),
  denizalti: withDefault({
    right: { source: require('../../assets/ships/denizalti/right.png'), ratio: 3.18 },
    up: { source: require('../../assets/ships/denizalti/up.png'), ratio: 2.307 },
    down: { source: require('../../assets/ships/denizalti/down.png'), ratio: 2.463 },
  }),
  feribot: withDefault({
    right: { source: require('../../assets/ships/feribot/right.png'), ratio: 3.545 },
    up: { source: require('../../assets/ships/feribot/up.png'), ratio: 2.503 },
    down: { source: require('../../assets/ships/feribot/down.png'), ratio: 2.492 },
  }),
  tanker: withDefault({
    right: { source: require('../../assets/ships/tanker/right.png'), ratio: 4.803 },
    up: { source: require('../../assets/ships/tanker/up.png'), ratio: 5.283 },
    down: { source: require('../../assets/ships/tanker/down.png'), ratio: 5.233 },
  }),
};

/** Geminin baktığı yöne göre hangi sprite kullanılır, yatay çevrilecek mi. */
export function spriteViewFor(dir: Dir): { view: SpriteView; flip: boolean } {
  switch (dir) {
    case 'E':
      return { view: 'right', flip: false };
    case 'W':
      return { view: 'right', flip: true };
    case 'N':
      return { view: 'up', flip: false };
    case 'S':
      return { view: 'down', flip: false };
  }
}