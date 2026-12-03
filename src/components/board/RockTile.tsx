import { colors } from '@/constants/theme';
import { View } from 'react-native';

type Props = { x: number; y: number; cell: number };

const EDGE = 'rgba(0,0,0,0.35)';

export function RockTile({ x, y, cell }: Props) {
  const inset = Math.max(3, cell * 0.1);
  const S = cell - inset * 2;
  const foam = S + inset * 1.2;

  // Yardımcı: S'ye oranla konumlanan blok.
  const blob = (l: number, t: number, w: number, h: number, r: number, rot: string, bg: string, extra = {}) => ({
    position: 'absolute' as const,
    left: S * l,
    top: S * t,
    width: S * w,
    height: S * h,
    borderRadius: S * r,
    backgroundColor: bg,
    transform: [{ rotate: rot }],
    ...extra,
  });

  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', left: x * cell + inset, top: y * cell + inset, width: S, height: S }}
    >
      {/* suyun kayaya çarpıp köpürmesi */}
      <View
        style={{
          position: 'absolute',
          left: -(foam - S) / 2,
          top: -(foam - S) / 2,
          width: foam,
          height: foam,
          borderRadius: foam * 0.4,
          backgroundColor: 'rgba(255,255,255,0.35)',
        }}
      />
      {/* gölge */}
      <View style={blob(0.04, 0.12, 0.94, 0.9, 0.3, '0deg', 'rgba(0,30,50,0.45)')} />

      {/* girintili çıkıntılı gövde: iki üst üste blok */}
      <View style={blob(0.04, 0.06, 0.88, 0.82, 0.22, '8deg', colors.rock, { borderWidth: 2, borderColor: EDGE })} />
      <View style={blob(0.14, 0.0, 0.62, 0.55, 0.18, '-14deg', colors.rock, { borderWidth: 2, borderColor: EDGE })} />

      {/* alt taraf gölgesi (hacim) */}
      <View style={blob(0.14, 0.66, 0.66, 0.2, 0.1, '4deg', 'rgba(0,0,0,0.22)')} />
      {/* ışık vuran yüzey */}
      <View style={blob(0.22, 0.1, 0.3, 0.16, 0.08, '-14deg', 'rgba(255,255,255,0.3)')} />

      {/* çatlaklar */}
      <View style={blob(0.5, 0.3, 0.05, 0.3, 0.02, '25deg', EDGE)} />
      <View style={blob(0.42, 0.52, 0.2, 0.04, 0.02, '-20deg', EDGE)} />
      <View style={blob(0.66, 0.5, 0.04, 0.2, 0.02, '-30deg', EDGE)} />
    </View>
  );
}