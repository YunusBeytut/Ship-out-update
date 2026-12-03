import { makeMutable } from 'react-native-reanimated';

/**
 * Suya düşen dalga olayları. Board ekleme yapar, Water okur.
 *
 * 1) Halka dalgaları: her biri 4 sayı: x, y (Water tuvaline göre piksel), başlangıç zamanı (sn), güç.
 * 2) Gemi izi (V şeklinde): iki dizi. a: x, y, başlangıç zamanı, güç. b: yön x, yön y, yol uzunluğu (px), 0.
 *
 * Zaman, bu modülün yüklendiği andan itibaren geçen saniyedir (Water da aynı saat tabanını kullanır).
 * Her olay kendi başına başlar ve biter; yeni olay için önce süresi dolmuş bir yuva aranır,
 * yoksa en eski olanın yuvası kullanılır.
 */
/** Gemi halkaları için yuva sayısı. */
export const SHIP_RIPPLES = 12;
/** Ördeğin minik halkaları için ayrı yuvalar (gemi halkalarının yerini almasın diye). */
export const MINI_RIPPLES = 10;
export const MAX_RIPPLES = SHIP_RIPPLES + MINI_RIPPLES;
export const MAX_WAKES = 4;
export const EPOCH = Date.now();

/** Bir halka dalgasının yuvasını tutma süresi (sn). Shader'daki RING_TIME (2.8) + son sönüm payından büyük olmalı. */
const RIPPLE_LIFE = 3.8;
/** Bir gemi izinin yuvasını tutma süresi (sn). Shader'daki WAKE_LIFE'tan büyük olmalı. */
const WAKE_LIFE = 5.0;

const emptyRipples = () => {
  const a: number[] = [];
  for (let i = 0; i < MAX_RIPPLES; i++) a.push(0, 0, -1000, 0);
  return a;
};

const emptyWakes = () => {
  const a: number[] = [];
  const b: number[] = [];
  for (let i = 0; i < MAX_WAKES; i++) {
    a.push(0, 0, -1000, 0);
    b.push(1, 0, 1, 0);
  }
  return { a, b };
};

export const rippleData = makeMutable<number[]>(emptyRipples());
export const wakeData = makeMutable<{ a: number[]; b: number[] }>(emptyWakes());

const origin = { x: 0, y: 0 };

/** Water tuvalinin pencere içindeki sol üst köşesi (measureInWindow ile). */
export function setWaterOrigin(x: number, y: number) {
  origin.x = x;
  origin.y = y;
}

/** Süresi dolmuş ilk yuvayı, yoksa en eskisini seçer. t0Index: her kaydın 3. sayısı başlangıç zamanı. */
function pickSlot(data: number[], count: number, now: number, life: number, from = 0): number {
  let slot = from;
  let oldestAge = -Infinity;
  for (let i = from; i < count; i++) {
    const age = now - data[i * 4 + 2];
    if (age > life) return i;
    if (age > oldestAge) {
      oldestAge = age;
      slot = i;
    }
  }
  return slot;
}

/** Pencere koordinatında (measureInWindow ile aynı uzay) bir halka dalgası başlatır. */
export function addRipple(windowX: number, windowY: number, strength = 1, delayMs = 0) {
  const push = () => {
    const d = rippleData.value.slice();
    const now = (Date.now() - EPOCH) / 1000;
    const slot = pickSlot(d, SHIP_RIPPLES, now, RIPPLE_LIFE);
    d[slot * 4] = windowX - origin.x;
    d[slot * 4 + 1] = windowY - origin.y;
    d[slot * 4 + 2] = now;
    d[slot * 4 + 3] = strength;
    rippleData.value = d;
  };
  if (delayMs > 0) setTimeout(push, delayMs);
  else push();
}

/**
 * Hareket eden geminin V şeklindeki izini başlatır.
 * (windowX, windowY): geminin başlangıç noktası, (dirX, dirY): birim yön, totalPx: gemiyi götürecek yol.
 */
export function addWake(
  windowX: number,
  windowY: number,
  dirX: number,
  dirY: number,
  totalPx: number,
  strength = 1,
) {
  const cur = wakeData.value;
  const a = cur.a.slice();
  const b = cur.b.slice();
  const now = (Date.now() - EPOCH) / 1000;
  const slot = pickSlot(a, MAX_WAKES, now, WAKE_LIFE);
  a[slot * 4] = windowX - origin.x;
  a[slot * 4 + 1] = windowY - origin.y;
  a[slot * 4 + 2] = now;
  a[slot * 4 + 3] = strength;
  b[slot * 4] = dirX;
  b[slot * 4 + 1] = dirY;
  b[slot * 4 + 2] = Math.max(totalPx, 1);
  b[slot * 4 + 3] = 0;
  wakeData.value = { a, b };
}

/** Minik halka (ördek vb.). Güç negatif yazılır: shader bunu "küçük halka" diye okur. */
const MINI_STRENGTH = 0.5;

/**
 * Water tuvaline göre piksel koordinatında (pencere değil) minik bir halka başlatır.
 * Gemi halkalarından ayrı yuvaları kullanır, onların yerini almaz.
 */
export function addMiniRipple(localX: number, localY: number) {
  const d = rippleData.value.slice();
  const now = (Date.now() - EPOCH) / 1000;
  const slot = pickSlot(d, MAX_RIPPLES, now, RIPPLE_LIFE, SHIP_RIPPLES);
  d[slot * 4] = localX;
  d[slot * 4 + 1] = localY;
  d[slot * 4 + 2] = now;
  d[slot * 4 + 3] = -MINI_STRENGTH;
  rippleData.value = d;
}