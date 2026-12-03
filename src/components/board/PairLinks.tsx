import { memo, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { bodyCells } from '@/game/rules';
import type { Ship } from '@/game/types';
import { PAIR_COLORS } from './ShipSprite';

type Props = {
  ships: readonly Ship[];
  /** Çıkmış gemilerin id'leri; çiftten biri çıkınca (ikisi birlikte çıkar) ip kaybolur. */
  removed: ReadonlySet<number>;
  cell: number;
};

/** Nokta çapı (hücre oranı) ve noktalar arası aralık (hücre oranı). */
const DOT = 0.17;
const GAP = 0.38;
/** İp, rozetin altında başlamasın: her uçtan bu kadar (hücre oranı) içeriden başlar. */
const END_INSET = 0.34;

type Dot = { key: string; x: number; y: number; color: string };

function centerOf(ship: Ship, cell: number) {
  const body = bodyCells(ship);
  return {
    x: (body.reduce((s, c) => s + c.x, 0) / body.length + 0.5) * cell,
    y: (body.reduce((s, c) => s + c.y, 0) / body.length + 0.5) * cell,
  };
}

/**
 * Bağlı gemi çiftlerinin merkezlerini, çiftin kendi renginde noktalı bir iple birleştirir.
 * Böylece eş uzakta olsa bile hangi iki geminin bağlı olduğu ve farklı çiftlerin karışmadığı görülür.
 */
function PairLinksImpl({ ships, removed, cell }: Props) {
  const dots = useMemo(() => {
    const groups = new Map<number, Ship[]>();
    for (const s of ships) {
      if (s.pair === undefined || removed.has(s.id)) continue;
      const g = groups.get(s.pair);
      if (g) g.push(s);
      else groups.set(s.pair, [s]);
    }
    const out: Dot[] = [];
    groups.forEach((g, pair) => {
      if (g.length !== 2) return;
      const a = centerOf(g[0], cell);
      const b = centerOf(g[1], cell);
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      const inset = END_INSET * cell;
      const usable = dist - inset * 2;
      if (usable <= 0) return;
      const count = Math.max(2, Math.round(usable / (GAP * cell)) + 1);
      const color = PAIR_COLORS[pair % PAIR_COLORS.length];
      for (let i = 0; i < count; i++) {
        const t = (inset + (usable * i) / (count - 1)) / dist;
        out.push({
          key: `${pair}-${i}`,
          x: a.x + (b.x - a.x) * t,
          y: a.y + (b.y - a.y) * t,
          color,
        });
      }
    });
    return out;
  }, [ships, removed, cell]);

  if (dots.length === 0) return null;
  const size = cell * DOT;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {dots.map((d) => (
        <View
          key={d.key}
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: d.x - size / 2,
            top: d.y - size / 2,
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: d.color,
            borderWidth: 1.5,
            borderColor: '#FFFFFF',
          }}
        />
      ))}
    </View>
  );
}

export const PairLinks = memo(PairLinksImpl);
