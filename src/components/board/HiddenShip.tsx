import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { bodyCells } from '@/game/rules';
import type { Ship } from '@/game/types';
import { colors } from '@/constants/theme';

/**
 * Yönü gizli ("?") gemi: burnu belli olmayan, iki ucu da aynı koyu kapsül + ortada "?".
 * Gerçek sprite, köpük çizgisinin sivri ucu, burna süzülme ve kıç köpükleri BİLEREK yok:
 * hepsi yönü ele verirdi. Yön, gemi kapalı yola dokununca ya da çıkarken açılır (Board gerçek ShipSprite'a geçer).
 */

const BODY_COLOR = '#2E5F82';
const BODY_BORDER = '#CDEBFF';
const SHADOW_COLOR = '#0A3C6E';
const WAKE_FILL = 'rgba(190,245,255,0.22)';
const WAKE_BORDER = 'rgba(255,255,255,0.38)';
const ARMED_RING = '#7CF7FF';

type Props = {
  /** 'shadow': köpük + gölge (tüm gemilerin altında); 'hull': kapsül + dokunma. */
  layer: 'shadow' | 'hull';
  ship: Ship;
  cell: number;
  hinted: boolean;
  /** Çevirme modu açık: gizli gemiye dokunmak önce yönünü açar. */
  armed: boolean;
  /** Kimliği sabit olmalı (memo). */
  onTap: (id: number) => void;
};

function HiddenShipImpl({ layer, ship, cell, hinted, armed, onTap }: Props) {
  const cells = bodyCells(ship);
  const minX = Math.min(...cells.map((c) => c.x));
  const minY = Math.min(...cells.map((c) => c.y));
  const horizontal = ship.dir === 'E' || ship.dir === 'W';
  const w = (horizontal ? ship.len : 1) * cell;
  const h = (horizontal ? 1 : ship.len) * cell;
  const pad = Math.max(3, cell * 0.08);

  const thick = cell * 0.66;
  const long = ship.len * cell - pad * 2;
  const bodyW = horizontal ? long : thick;
  const bodyH = horizontal ? thick : long;
  const left = (w - bodyW) / 2;
  const top = (h - bodyH) / 2;
  const radius = thick / 2;
  const wakeW = bodyW + pad * 1.4;
  const wakeH = bodyH + pad * 1.4;

  return (
    <View
      pointerEvents={layer === 'shadow' ? 'none' : 'auto'}
      style={{ position: 'absolute', left: minX * cell, top: minY * cell, width: w, height: h }}
    >
      {layer === 'shadow' ? (
        <>
          {/* Simetrik köpük halkası: burun/kıç ayrımı yok. */}
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: (w - wakeW) / 2,
              top: (h - wakeH) / 2,
              width: wakeW,
              height: wakeH,
              borderRadius: Math.min(wakeW, wakeH) / 2,
              backgroundColor: WAKE_FILL,
              borderWidth: 2,
              borderColor: WAKE_BORDER,
            }}
          />
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: left + cell * 0.05,
              top: top + cell * 0.07,
              width: bodyW,
              height: bodyH,
              borderRadius: radius,
              backgroundColor: SHADOW_COLOR,
              opacity: 0.3,
            }}
          />
        </>
      ) : (
        <Pressable
          // Parmak değdiği an tetikle (ShipSprite ile aynı his).
          onPressIn={() => onTap(ship.id)}
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
        >
          {hinted && (
            <View
              pointerEvents="none"
              style={[styles.hint, { left: pad / 2, top: pad / 2, right: pad / 2, bottom: pad / 2 }]}
            />
          )}
          {armed && !hinted && (
            <View
              pointerEvents="none"
              style={[styles.armed, { left: pad / 2, top: pad / 2, right: pad / 2, bottom: pad / 2 }]}
            />
          )}
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left,
              top,
              width: bodyW,
              height: bodyH,
              borderRadius: radius,
              backgroundColor: BODY_COLOR,
              borderWidth: 2.5,
              borderColor: BODY_BORDER,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text
              style={{
                fontSize: thick * 0.78,
                lineHeight: thick * 0.95,
                fontWeight: '900',
                color: '#FFFFFF',
                includeFontPadding: false,
                textAlign: 'center',
                textShadowColor: 'rgba(0,30,60,0.6)',
                textShadowOffset: { width: 0, height: 1 },
                textShadowRadius: 2,
              }}
            >
              ?
            </Text>
          </View>
        </Pressable>
      )}
    </View>
  );
}

/** Sadece değişen gemi yeniden çizilir (ShipSprite ile aynı mantık). */
export const HiddenShip = memo(HiddenShipImpl);

const styles = StyleSheet.create({
  hint: {
    position: 'absolute',
    borderWidth: 3,
    borderColor: colors.hint,
    borderRadius: 14,
  },
  armed: {
    position: 'absolute',
    borderWidth: 2.5,
    borderColor: ARMED_RING,
    backgroundColor: 'rgba(124,247,255,0.12)',
    borderRadius: 14,
  },
});
