import type { Level, LevelParams, ShipLen } from './types';
import { generateLevel, GENERATOR_VERSION } from './generator';
import { buildShapeLevel, isShapeLevel } from './shapes';
import { applyPairs } from './pairs';
import { applyHidden } from './hidden';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const lerpInt = (n: number, a: number, b: number, x: number, y: number) =>
  Math.round(x + (y - x) * clamp((n - a) / Math.max(1, b - a), 0, 1));

const LENS_2: ShipLen[] = [2];
const LENS_23: ShipLen[] = [2, 2, 3];
/** Kısa gemiler ağırlıklı: aynı alana daha çok gemi sığar, tahta referanstaki gibi sık görünür. */
const LENS_DENSE: ShipLen[] = [2, 2, 2, 2, 2, 2, 2, 3, 3, 4];
/** Uzun gemiler ağırlıklı: her gemi daha çok gemiyi kilitler, bağımlılık ağı sıklaşır. */
const LENS_LONG: ShipLen[] = [2, 2, 3, 3, 3, 4, 4];

/**
 * Izgara tavanı: 12×12'de hücre yaklaşık 29 dp (10×10'da 35 dp). Ekranda aşağıda boş yer kaldığı için
 * ızgara büyütülür, gemiler küçülür. Daha da büyütürsen dokunma hedefi çok küçülür.
 */
const MAX_SIZE = 12;

/** Zor modun başladığı ilk level (tutorial sonrası hemen başlar). */
const HARD_FROM = 2;

/** Bölge uzunluğu (regions.ts'deki LEVELS_PER_REGION ve hidden.ts'deki HIDDEN_BLOCK ile aynı olmalı). */
const BLOCK = 10;

/** Her bloğun başındaki kolay (rahat) level sayısı. */
const EASY_BLOCK_LEVELS = 2;

/** Aromalı bloklar bu levelden itibaren başlar (ızgara 8×8 ve üstü). */
const FLAVOR_FROM = 16;

/**
 * 10'luk blok ritmi (hedef çarpanı). Her blok aynı döngüyü tekrarlar:
 *  - bloğun ilk 2 leveli kolay (×0.85): yeni bölgeye yumuşak giriş,
 *  - aradaki leveller normal ve blok içi dalgayla (blockWave) yavaş yavaş sıkılaşır,
 *  - bloğun 10. leveli "orta boss" (×1.4), her 50. level büyük boss (×1.5).
 *    20'den itibaren 10'un katları zaten şekil leveli (shapes.ts).
 * Gizli "?" gemiler bu ritimden bağımsızdır: hangi levellerde çıktığı hidden.ts'de.
 * İlk 3 level normal (öğretici).
 */
function rhythm(n: number): number {
  if (n <= 3) return 1;
  if (n % 50 === 0) return 1.5;
  if (n % BLOCK === 0) return 1.4;
  if ((n - 1) % BLOCK < EASY_BLOCK_LEVELS) return 0.85;
  return 1;
}

/**
 * Ritmin gücü (ölçümle ayarlandı; kolay level'lar rahat ama "bedava" değil, zor level'lar belirgin sıkı).
 * Kolay: gemi sayısı çarpanı, baştan çıkabilen oran çarpanı ve tabanı, zincir derinliği çarpanı.
 * Zor: serbest oran r^HARD_FREE_POW'a bölünür (üs büyüdükçe baştan çıkabilen gemi azalır),
 * derinlik çarpanı en fazla HARD_DEPTH_CAP, ve en iyi tahtayı bulmak için HARD_TRIES deneme.
 */
const EASY_SHIPS = 0.8;
const EASY_FREE_MUL = 2.6;
const EASY_FREE_MIN = 0.4;
const EASY_DEPTH_MUL = 0.5;
const HARD_FREE_POW = 2;
const HARD_DEPTH_CAP = 1.7;
const HARD_TRIES = 40;

/**
 * Blok içi dalga: her 10'luk blokta -0.5 (ilk level) ile +0.5 (son level) arası yükselir,
 * sonraki blokta yeniden aşağıdan başlar. Böylece her bölgede küçük bir tırmanış ve nefes alma vardır.
 * 10. levelden önce (ilk bloklar) etkisiz.
 */
function blockWave(n: number): number {
  if (n <= BLOCK) return 0;
  return ((n - 1) % BLOCK) / (BLOCK - 1) - 0.5;
}

/**
 * Baştan çıkabilen gemi oranı: üstel azalır, 0.04'e yaklaşır (pürüzsüz, sıçrama yok).
 * level 11: ~%35, 30: %25, 60: %15, 100: %8, 150+: ~%5.
 * Bu eğri bir noktada tabana (2 gemi) yatar; sonrası zorluk derinlik, uzunluk ve aromadan gelir.
 */
function freeFracFor(n: number): number {
  return 0.4 * Math.exp(-Math.max(0, n - 1) / 45) + 0.04;
}

/** Hedef zincir derinliği (gemi sayısına oranı): %38'den %60'a yavaşça tırmanır, tavanı yok sayma. */
function depthFracFor(n: number): number {
  return 0.38 + 0.22 * (1 - Math.exp(-n / 150));
}

/**
 * Blok aroması: aynı sayı/ızgara bile olsa her bloğun bir karakteri olsun (monotonluğu kırar).
 *  0 klasik: eğriler olduğu gibi.
 *  1 uzun gemiler: 3-4'lük gemiler çok, bağımlılık ağı sık.
 *  2 derin zincir: zincirler %25 daha uzun, kesme eğilimi yüksek.
 *  3 yoğun: %8 daha fazla gemi, kısa gemiler.
 */
type Flavor = { lens: ShipLen[] | null; depthMul: number; cutAdd: number; countMul: number };
const FLAVORS: Flavor[] = [
  { lens: null, depthMul: 1, cutAdd: 0, countMul: 1 },
  { lens: LENS_LONG, depthMul: 0.95, cutAdd: 0.05, countMul: 0.95 },
  { lens: null, depthMul: 1.25, cutAdd: 0.1, countMul: 1 },
  { lens: LENS_DENSE, depthMul: 1, cutAdd: 0, countMul: 1.08 },
];
function flavorFor(n: number): Flavor {
  if (n < FLAVOR_FROM) return FLAVORS[0];
  return FLAVORS[Math.floor((n - 1) / BLOCK) % FLAVORS.length];
}

/**
 * Doluluk hedefi yaklaşık %50-60 (gemi hücresi / ızgara hücresi). Daha yüksek gemi sayısı
 * istersen önce ızgarayı büyüt; generator yer kalmazsa az gemiyle devam eder.
 */
export function getParams(n: number): LevelParams {
  let size: number, shipCount: number, rocks: number, lens: ShipLen[];
  if (n <= 3) {
    size = 5; shipCount = lerpInt(n, 1, 3, 6, 9); rocks = 0; lens = LENS_2;
  } else if (n <= 6) {
    size = 6; shipCount = lerpInt(n, 4, 6, 10, 13); rocks = 0; lens = LENS_2;
  } else if (n <= 9) {
    size = 7; shipCount = lerpInt(n, 7, 9, 14, 17); rocks = 0; lens = LENS_23;
  } else if (n <= 15) {
    size = 8; shipCount = lerpInt(n, 10, 15, 17, 19); rocks = 0; lens = LENS_DENSE;
  } else if (n <= 29) {
    size = 9; shipCount = lerpInt(n, 16, 29, 18, 23);
    rocks = 0; lens = LENS_DENSE;
  } else if (n <= 59) {
    size = 9; shipCount = lerpInt(n, 30, 59, 19, 26);
    rocks = 0; lens = LENS_DENSE;
  } else if (n <= 99) {
    size = 10; shipCount = lerpInt(n, 60, 99, 28, 33);
    rocks = 0; lens = LENS_DENSE;
  } else if (n <= 179) {
    size = 11; shipCount = lerpInt(n, 100, 179, 36, 42);
    rocks = 0; lens = LENS_DENSE;
  } else {
    size = MAX_SIZE; shipCount = lerpInt(n, 180, 400, 44, 46);
    rocks = 0; lens = LENS_DENSE;
  }

  const r = rhythm(n);
  const easy = r < 1;
  const hard = n >= HARD_FROM;
  const fl = flavorFor(n);

  if (fl.lens) lens = fl.lens;
  if (fl.countMul !== 1) shipCount = Math.round(shipCount * fl.countMul);
  // Bloğun ilk 2 levelinde (kolay) biraz daha az gemi: bölge girişi rahat hissettirsin ama oyun yine de zorlu kalsın.
  if (n > 3 && easy) shipCount = Math.round(shipCount * EASY_SHIPS);

  // Skor gemi sayısıyla büyür (skor = 3·derinlik + 2·(N−baştaÇıkabilen) + N), hedef de gemi başına verilir.
  const perShip = n <= 3 ? 2.2 : clamp(2.0 + n * 0.012, 2.0, 3.2);
  const baseBias = clamp(0.35 + n / 80, 0, 1);

  // Zor mod: serbest oran blok dalgasıyla ±%12 oynar (blok başı rahat, blok sonu sıkı);
  // zor/patron levellerde (r > 1) oran r'ye bölünerek düşer; kolay levellerde yükselir.
  let freeFrac: number | undefined;
  let depthFrac: number | undefined;
  if (hard) {
    const wave = blockWave(n);
    let ff = freeFracFor(n) * (1 - 0.25 * wave);
    if (easy) ff = Math.max(ff * EASY_FREE_MUL, EASY_FREE_MIN);
    else if (r > 1) ff = ff / Math.pow(r, HARD_FREE_POW);
    freeFrac = clamp(ff, 0.03, 0.8);

    let df = depthFracFor(n) * fl.depthMul * (1 + 0.2 * wave);
    if (easy) df *= EASY_DEPTH_MUL;
    else if (r > 1) df *= Math.min(r, HARD_DEPTH_CAP);
    depthFrac = clamp(df, 0.2, 0.75);
  }

  return {
    levelNo: n,
    size,
    shipCount,
    lens,
    rocks,
    targetScore: Math.min(shipCount * perShip, 100) * r,
    cutBias: clamp(baseBias * Math.min(r, 1.2) + fl.cutAdd, 0, 1),
    freeFrac,
    // Kenardan dışarı bakan gemiler hep serbesttir; sayısını kısarak "bedava" hamleleri azaltır.
    edgeMax: hard ? (n <= 8 ? 1 : n <= 30 ? 2 : 1) : undefined,
    depthFrac,
    // Zor ve patron levellerde en iyi tahtayı seçmek için daha çok deneme (diğer levellere dokunmaz).
    tries: hard && r > 1 ? HARD_TRIES : undefined,
  };
}

/** Son üretilen levelleri tutar: "Yeniden", geri dönüş ve önceden üretme (prefetch) için anında cevap. */
const CACHE_MAX = 8;
const cache = new Map<number, Level>();

function remember(levelNo: number, level: Level): Level {
  cache.delete(levelNo);
  cache.set(levelNo, level);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as number);
  return level;
}

/**
 * Seed = levelNo: aynı level herkeste aynı üretilir. Aynı numara tekrar istenirse önbellekten gelir.
 * Gizli ("?") gemiler: hidden.ts takvimine göre bazı levellerde bazı gemilerin yönü gizlenir (applyHidden);
 * gemi konumları ve çözüm değişmez.
 */
export function buildLevel(levelNo: number): Level {
  const hit = cache.get(levelNo);
  if (hit) return remember(levelNo, hit);
  const built = isShapeLevel(levelNo)
    ? buildShapeLevel(levelNo, GENERATOR_VERSION, Math.max(10, getParams(levelNo).size))
    : applyPairs(generateLevel(getParams(levelNo), levelNo));
  return remember(levelNo, applyHidden(built));
}

/** Level'ı şimdi üretmeden önbelleğe alır (sonraki level için). Zaten varsa hiçbir şey yapmaz. */
export function prefetchLevel(levelNo: number): void {
  if (levelNo < 1 || cache.has(levelNo)) return;
  try {
    buildLevel(levelNo);
  } catch {
    // Önceden üretme başarısızsa sorun değil: level istendiğinde tekrar denenir ve hata orada görünür.
  }
}

/** Test ve sürüm değişiminde önbelleği temizlemek için. */
export function clearLevelCache(): void {
  cache.clear();
}
