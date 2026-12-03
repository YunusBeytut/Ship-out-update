import type { Dir, Rock, Ship } from './types';

export type Cell = { x: number; y: number };

export const DIR_VEC: Record<Dir, { dx: number; dy: number }> = {
  N: { dx: 0, dy: -1 },
  E: { dx: 1, dy: 0 },
  S: { dx: 0, dy: 1 },
  W: { dx: -1, dy: 0 },
};

export const inBounds = (x: number, y: number, size: number) =>
  x >= 0 && y >= 0 && x < size && y < size;

export const cellIndex = (x: number, y: number, size: number) => y * size + x;

/** Baş hücre + başın tersi yönde uzanan gövde. */
export function bodyCells(ship: Ship): Cell[] {
  const { dx, dy } = DIR_VEC[ship.dir];
  const cells: Cell[] = [];
  for (let k = 0; k < ship.len; k++) {
    cells.push({ x: ship.x - dx * k, y: ship.y - dy * k });
  }
  return cells;
}

/** Baş hücrenin önünden ızgara kenarına kadar olan hücreler. */
export function rayCells(ship: Ship, size: number): Cell[] {
  const { dx, dy } = DIR_VEC[ship.dir];
  const cells: Cell[] = [];
  let x = ship.x + dx;
  let y = ship.y + dy;
  while (inBounds(x, y, size)) {
    cells.push({ x, y });
    x += dx;
    y += dy;
  }
  return cells;
}

export function fitsInGrid(ship: Ship, size: number): boolean {
  return bodyCells(ship).every((c) => inBounds(c.x, c.y, size));
}

/**
 * Tek doğruluk kaynağı: oyun, generator ve çözücü aynı kuralı kullanır.
 * `ships` = şu an tahtada kalan gemiler (kendisi dahil olabilir).
 */
export function canExit(
  ship: Ship,
  ships: readonly Ship[],
  rocks: readonly Rock[],
  size: number,
): boolean {
  const blocked = new Set<number>();
  for (const s of ships) {
    if (s.id === ship.id) continue;
    for (const c of bodyCells(s)) blocked.add(cellIndex(c.x, c.y, size));
  }
  for (const r of rocks) blocked.add(cellIndex(r.x, r.y, size));
  return rayCells(ship, size).every((c) => !blocked.has(cellIndex(c.x, c.y, size)));
}

/**
 * Geminin önünde, ilk engele (başka gemi veya kaya) kadar kaç boş hücre var.
 * Işın tamamen boşsa ızgara kenarına kadar olan hücre sayısını döner (canExit ile tutarlı).
 * Kapalı yola dokunulunca gemi görsel olarak bu kadar ilerleyip çarpar ve geri döner.
 */
export function freeAhead(
  ship: Ship,
  ships: readonly Ship[],
  rocks: readonly Rock[],
  size: number,
): number {
  const blocked = new Set<number>();
  for (const s of ships) {
    if (s.id === ship.id) continue;
    for (const c of bodyCells(s)) blocked.add(cellIndex(c.x, c.y, size));
  }
  for (const r of rocks) blocked.add(cellIndex(r.x, r.y, size));
  let n = 0;
  for (const c of rayCells(ship, size)) {
    if (blocked.has(cellIndex(c.x, c.y, size))) break;
    n++;
  }
  return n;
}