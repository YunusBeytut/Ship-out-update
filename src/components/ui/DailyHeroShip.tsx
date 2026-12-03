import { SHIP_SPRITES } from '@/constants/ships';
import { SHIP_KINDS_BY_LEN, type ShipKind } from '@/game/types';
import { useEffect, useState } from 'react';
import { AppState, Image, StyleSheet, View } from 'react-native';

/**
 * Ana menüdeki gemi her gün bir sonrakine geçer. Sıra, oyundaki bütün gemi türleridir;
 * sonuncudan sonra başa döner (loop). Gün sayısı yerel takvim gününe göre hesaplanır,
 * yani gece yarısı değişir ve herkes aynı gün aynı gemiyi görür.
 */
const ORDER: ShipKind[] = [
  ...SHIP_KINDS_BY_LEN[2],
  ...SHIP_KINDS_BY_LEN[3],
  ...SHIP_KINDS_BY_LEN[4],
];

/** Gemi kutusu: uzun gemiler genişlikten, kısa/tombul olanlar yükseklikten sınırlanır. */
const MAX_W = 250;
const MAX_H = 120;

const SHADOW_COLOR = '#0A3C6E';

/** Yerel takvim gününün sıra numarası (saat dilimi/yaz saati kaymasından etkilenmez). */
function dayNumber(d = new Date()): number {
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
}

export function dailyShipKind(d = new Date()): ShipKind {
  return ORDER[dayNumber(d) % ORDER.length];
}

export function DailyHeroShip() {
  const [kind, setKind] = useState<ShipKind>(() => dailyShipKind());

  // Uygulama gece yarısını geçip arka plandan dönerse gemi güncellensin.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') setKind(dailyShipKind());
    });
    return () => sub.remove();
  }, []);

  const sprite = SHIP_SPRITES[kind].right;
  let w = MAX_W;
  let h = w / sprite.ratio;
  if (h > MAX_H) {
    h = MAX_H;
    w = h * sprite.ratio;
  }

  return (
    <View style={{ width: MAX_W, height: MAX_H, alignItems: 'center', justifyContent: 'center' }}>
      <Image
        source={sprite.source}
        resizeMode="stretch"
        style={[styles.abs, { width: w, height: h, tintColor: SHADOW_COLOR, opacity: 0.28, transform: [{ translateX: 5 }, { translateY: 7 }] }]}
      />
      <Image source={sprite.source} resizeMode="stretch" style={{ width: w, height: h }} />
    </View>
  );
}

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
});
