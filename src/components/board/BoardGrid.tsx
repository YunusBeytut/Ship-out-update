import { Canvas, Circle } from '@shopify/react-native-skia';

type Props = { size: number; cells: number };

/**
 * Izgara çizgisi yok: boş hücrelerin merkezinde çok silik noktalar var.
 * Tahta cam levha gibi durmaz, ama oyuncu hücreleri yine okuyabilir.
 * Noktaları tamamen kapatmak için DOT_OPACITY = 0 yap.
 */
const DOT_OPACITY = 0.14;
const DOT_RADIUS = 0.05; // hücre boyunun oranı

export function BoardGrid({ size, cells }: Props) {
  const cell = size / cells;
  const dots = [];
  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      dots.push(
        <Circle
          key={`${x}-${y}`}
          cx={(x + 0.5) * cell}
          cy={(y + 0.5) * cell}
          r={cell * DOT_RADIUS}
          color={`rgba(255,255,255,${DOT_OPACITY})`}
        />,
      );
    }
  }
  return (
    <Canvas style={{ position: 'absolute', left: 0, top: 0, width: size, height: size }} pointerEvents="none">
      {dots}
    </Canvas>
  );
}