import type { Dir, Level, Ship, ShipLen } from './types';
import { SHIP_KINDS_BY_LEN } from './types';
import { seededRng, type Rng } from './rng';
import { DIR_VEC, bodyCells, cellIndex, inBounds } from './rules';
import { analyze } from './difficulty';

/**
 * Şekil leveller: ızgaranın bir kısmı (maske) gemilerle tamamen doldurulur, böylece gemiler
 * birlikte bir resim (kalp, balık...) oluşturur. Oyuncu gemileri dıştan içe doğru soyar.
 *
 * Yöntem:
 *  1) Maskeyi 2-4 hücrelik yatay/dikey parçalarla rastgele döşe (geri izlemeli).
 *  2) Soyma: ışını kalan gemilere değmeyen bir (gemi, yön) seç, çıkar, tekrarla.
 *     Soyma sırası = çıkış sırası (S1...SN). Takılırsa başka bir döşeme dene.
 */

export type ShapeDef = {
  name: string;
  /** '#' dolu, '.' boş. Satırlar eşit uzunlukta olmalı. */
  rows: string[];
  /** Ters çevrilince anlamını yitiren şekiller (kalp, balık) false. */
  rotatable: boolean;
};

export const SHAPES: ShapeDef[] = [
  {
    name: 'kalp',
    rotatable: false,
    rows: [
      '.###..###.',
      '##########',
      '##########',
      '##########',
      '.########.',
      '..######..',
      '...####...',
      '....##....',
    ],
  },
  {
    name: 'elmas',
    rotatable: true,
    rows: [
      '....##....',
      '...####...',
      '..######..',
      '.########.',
      '##########',
      '##########',
      '.########.',
      '..######..',
      '...####...',
      '....##....',
    ],
  },
  {
    name: 'balik',
    rotatable: false,
    rows: [
      '...####..#',
      '.#######.#',
      '##########',
      '##########',
      '##########',
      '.#######.#',
      '...####..#',
    ],
  },
  {
    name: 'ok',
    rotatable: true,
    rows: [
      '....##....',
      '...####...',
      '..######..',
      '.########.',
      '##########',
      '##########',
      '...####...',
      '...####...',
      '...####...',
      '...####...',
    ],
  },
  {
    name: 'carpi',
    rotatable: true,
    rows: [
      '...####...',
      '...####...',
      '...####...',
      '##########',
      '##########',
      '##########',
      '##########',
      '...####...',
      '...####...',
      '...####...',
    ],
  },
  {
    name: 'ev',
    rotatable: false,
    rows: [
      '.......##.',
      '....#####.',
      '...#######',
      '..########',
      '.#########',
      '##########',
      '.########.',
      '.###..###.',
      '.###..###.',
      '.###..###.',
    ],
  },
  {
    name: 'yildiz',
    rotatable: false,
    rows: [
      '....##....',
      '...####...',
      '...####...',
      '##########',
      '##########',
      '.########.',
      '..######..',
      '.###..###.',
      '.##....##.',
      '##......##',
    ],
  },
  {
    name: 'agac',
    rotatable: false,
    rows: [
      '....##....',
      '...####...',
      '..######..',
      '...######.',
      '..########',
      '.#########',
      '##########',
      '....##....',
      '....##....',
      '....##....',
    ],
  },
  {
    name: 'daire',
    rotatable: true,
    rows: [
      '...####...',
      '.########.',
      '##########',
      '##########',
      '##########',
      '##########',
      '##########',
      '##########',
      '.########.',
      '...####...',
    ],
  },
  {
    name: 'mantar',
    rotatable: false,
    rows: [
      '.#######..',
      '#########.',
      '##########',
      '##########',
      '.########.',
      '...####...',
      '....###...',
      '....###...',
      '....###...',
      '....###...',
    ],
  },
  {
    name: 'kalkan',
    rotatable: false,
    rows: [
      '##########',
      '##########',
      '##########',
      '##########',
      '.########.',
      '.########.',
      '..######..',
      '...####...',
      '....##....',
    ],
  },
  {
    name: 'kale',
    rotatable: false,
    rows: [
      '##........',
      '##........',
      '##..##..##',
      '##########',
      '.########.',
      '.########.',
      '.########.',
      '.###..###.',
      '.###..###.',
      '.###..###.',
    ],
  },
  {
    name: 'ay',
    rotatable: true,
    rows: [
      '...######.',
      '..#######.',
      '.#######..',
      '.######...',
      '.######...',
      '.######...',
      '.######...',
      '.#######..',
      '..#######.',
      '...######.',
    ],
  },
  {
    name: 'bayrak',
    rotatable: true,
    rows: [
      '#########.',
      '#########.',
      '#########.',
      '#########.',
      '#########.',
      '###.......',
      '###.......',
      '###.......',
      '###.......',
      '###.......',
    ],
  },
  {
    name: 'bot',
    rotatable: false,
    rows: [
      '.#####....',
      '.#####....',
      '.#####....',
      '.#####....',
      '.#####....',
      '##########',
      '##########',
      '##########',
    ],
  },
  {
    name: 'merdiven',
    rotatable: true,
    rows: [
      '####......',
      '####......',
      '######....',
      '######....',
      '########..',
      '########..',
      '##########',
      '##########',
    ],
  },
  {
    name: 'harfF',
    rotatable: true,
    rows: [
      '##########',
      '##########',
      '####......',
      '####......',
      '########..',
      '########..',
      '####......',
      '####......',
      '####......',
      '####......',
    ],
  },
  {
    name: 'dalga',
    rotatable: true,
    rows: [
      '....######',
      '....######',
      '..######..',
      '..######..',
      '######....',
      '######....',
      '..######..',
      '..######..',
      '....######',
      '....######',
    ],
  },
];

type Cell = { x: number; y: number };
type Piece = { cells: Cell[]; horizontal: boolean };

export function maskCells(rows: string[]): Cell[] {
  const out: Cell[] = [];
  rows.forEach((r, y) => [...r].forEach((ch, x) => ch === '#' && out.push({ x, y })));
  return out;
}

/** Maskeyi döndür/aynala; sonuç size×size ızgaraya ortalanır. */
export function transform(cells: Cell[], size: number, rot: number, flip: boolean): Cell[] {
  let pts = cells.map((c) => ({ ...c }));
  if (flip) pts = pts.map((c) => ({ x: -c.x, y: c.y }));
  for (let r = 0; r < rot; r++) pts = pts.map((c) => ({ x: -c.y, y: c.x }));
  const minX = Math.min(...pts.map((c) => c.x));
  const minY = Math.min(...pts.map((c) => c.y));
  pts = pts.map((c) => ({ x: c.x - minX, y: c.y - minY }));
  const w = Math.max(...pts.map((c) => c.x)) + 1;
  const h = Math.max(...pts.map((c) => c.y)) + 1;
  const ox = Math.floor((size - w) / 2);
  const oy = Math.floor((size - h) / 2);
  return pts.map((c) => ({ x: c.x + ox, y: c.y + oy }));
}

/** Parça yerleşince komşuluğunda tek başına kalan (komşusuz) boş hücre var mı? Varsa döşeme imkânsız. */
function hasIsolated(free: Uint8Array, size: number, placed: Cell[]): boolean {
  for (const c of placed) {
    for (const d of Object.values(DIR_VEC)) {
      const x = c.x + d.dx;
      const y = c.y + d.dy;
      if (!inBounds(x, y, size) || !free[cellIndex(x, y, size)]) continue;
      let n = 0;
      for (const e of Object.values(DIR_VEC)) {
        const nx = x + e.dx;
        const ny = y + e.dy;
        if (inBounds(nx, ny, size) && free[cellIndex(nx, ny, size)]) n++;
      }
      if (n === 0) return true;
    }
  }
  return false;
}

/** Satır-satır ilk boş hücreden başlayan geri izlemeli rastgele döşeme. */
export function tile(cells: Cell[], size: number, lens: ShipLen[], rng: Rng): Piece[] | null {
  const free = new Uint8Array(size * size);
  for (const c of cells) free[cellIndex(c.x, c.y, size)] = 1;
  const order = [...cells].sort((a, b) => a.y - b.y || a.x - b.x);
  const pieces: Piece[] = [];
  let budget = 3000;

  const run = (from: number): boolean => {
    if (budget-- <= 0) return false;
    let i = from;
    while (i < order.length && !free[cellIndex(order[i].x, order[i].y, size)]) i++;
    if (i === order.length) return true;
    const { x, y } = order[i];
    const opts: { len: ShipLen; horizontal: boolean }[] = [];
    for (const len of lens) {
      opts.push({ len, horizontal: true }, { len, horizontal: false });
    }
    rng.shuffle(opts);
    for (const { len, horizontal } of opts) {
      const cs: Cell[] = [];
      let ok = true;
      for (let k = 0; k < len; k++) {
        const cx = horizontal ? x + k : x;
        const cy = horizontal ? y : y + k;
        if (!inBounds(cx, cy, size) || !free[cellIndex(cx, cy, size)]) { ok = false; break; }
        cs.push({ x: cx, y: cy });
      }
      if (!ok) continue;
      for (const c of cs) free[cellIndex(c.x, c.y, size)] = 0;
      if (hasIsolated(free, size, cs)) {
        for (const c of cs) free[cellIndex(c.x, c.y, size)] = 1;
        continue;
      }
      pieces.push({ cells: cs, horizontal });
      if (run(i + 1)) return true;
      pieces.pop();
      for (const c of cs) free[cellIndex(c.x, c.y, size)] = 1;
    }
    return false;
  };
  return run(0) ? pieces : null;
}

type Placed = { piece: Piece; dir: Dir; head: Cell };

function facings(p: Piece): Placed[] {
  const first = p.cells[0];
  const last = p.cells[p.cells.length - 1];
  return p.horizontal
    ? [{ piece: p, dir: 'E', head: last }, { piece: p, dir: 'W', head: first }]
    : [{ piece: p, dir: 'S', head: last }, { piece: p, dir: 'N', head: first }];
}

/** Soyma sırasını bul. Işın kalan gemilere değiyorsa o yön kapalıdır. */
export function peel(pieces: Piece[], size: number, rng: Rng): Placed[] | null {
  const owner = new Int16Array(size * size).fill(-1);
  pieces.forEach((p, i) => p.cells.forEach((c) => (owner[cellIndex(c.x, c.y, size)] = i)));
  const alive = new Set(pieces.map((_, i) => i));
  const out: Placed[] = [];

  while (alive.size) {
    const cands: { i: number; f: Placed }[] = [];
    for (const i of alive) {
      for (const f of facings(pieces[i])) {
        const { dx, dy } = DIR_VEC[f.dir];
        let x = f.head.x + dx;
        let y = f.head.y + dy;
        let clear = true;
        while (inBounds(x, y, size)) {
          const o = owner[cellIndex(x, y, size)];
          if (o >= 0 && alive.has(o)) { clear = false; break; }
          x += dx;
          y += dy;
        }
        if (clear) cands.push({ i, f });
      }
    }
    if (!cands.length) return null;
    const pick = rng.pick(cands);
    alive.delete(pick.i);
    out.push(pick.f);
  }
  return out;
}

export function isShapeLevel(n: number): boolean {
  return n >= SHAPE_FIRST && n % SHAPE_EVERY === 0;
}
/** İlk şekil level. 20 öncesinde ızgara 10×10'dan küçük, şekil sığmaz. */
export const SHAPE_FIRST = 20;
export const SHAPE_EVERY = 10;
export const SHAPE_SIZE = 10;
/** Kısa gemiler ağırlıklı: aynı şekil daha çok gemiyle (≈30-40) çizilir. */
const SHAPE_LENS: ShipLen[] = [2, 2, 2, 2, 3];
/** Üçlü parçalar bazı maskelerde döşemeyi imkânsız kılar: denemeler ilerledikçe sadece 2'liklere yaklaş. */
function lensForAttempt(t: number): ShipLen[] {
  return t < 120 ? SHAPE_LENS : t < 260 ? [2, 2, 2, 2, 2, 2, 3] : [2];
}

/** 10×10 maskeyi size×size ızgaraya en yakın komşu ile büyütür (silüet korunur, hücre sayısı artar). */
function resample(cells: Cell[], from: number, to: number): Cell[] {
  if (to === from) return cells;
  const on = new Set(cells.map((c) => c.y * from + c.x));
  const out: Cell[] = [];
  for (let y = 0; y < to; y++) {
    for (let x = 0; x < to; x++) {
      if (on.has(Math.floor((y * from) / to) * from + Math.floor((x * from) / to))) out.push({ x, y });
    }
  }
  return out;
}

export function buildShapeLevel(n: number, generatorVersion: number, size: number = SHAPE_SIZE): Level {
  const rng = seededRng(n * 7919 + 13);
  const idx = Math.floor((n - SHAPE_FIRST) / SHAPE_EVERY);
  const def = SHAPES[idx % SHAPES.length];
  const rot = def.rotatable ? rng.int(4) : 0;
  const flip = rng.int(2) === 1;
  const cells = resample(transform(maskCells(def.rows), SHAPE_SIZE, rot, flip), SHAPE_SIZE, size);

  for (let t = 0; t < 400; t++) {
    const pieces = tile(cells, size, lensForAttempt(t), rng);
    if (!pieces) continue;
    const order = peel(pieces, size, rng);
    if (!order) continue;
    const ships: Ship[] = order.map((o, id) => {
      const len = o.piece.cells.length as ShipLen;
      return { id, x: o.head.x, y: o.head.y, len, dir: o.dir, kind: rng.pick(SHIP_KINDS_BY_LEN[len]) };
    });
    // Gövde kontrolü: baş + ters yön gövdesi döşeme hücreleriyle çakışmalı.
    const ok = ships.every((s, i) => {
      const a = new Set(bodyCells(s).map((c) => `${c.x},${c.y}`));
      return order[i].piece.cells.every((c) => a.has(`${c.x},${c.y}`));
    });
    if (!ok) continue;
    const board = { size, ships, rocks: [] };
    return {
      levelNo: n,
      ...board,
      difficulty: analyze(board).score,
      seed: n,
      generatorVersion,
    };
  }
  throw new Error(`buildShapeLevel: level ${n} (${def.name}) üretilemedi`);
}