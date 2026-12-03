import { describe, it, expect } from 'vitest';
import { buildLevel, clearLevelCache, getParams, prefetchLevel } from '../src/game/levelConfig';
import { SHAPES, isShapeLevel, maskCells } from '../src/game/shapes';
import { metricsOf } from '../src/game/generator';
import { solve } from '../src/game/solver';

describe('generator parametreleri', () => {
  it('istenen gemi ve kaya sayısı tutuyor (sessiz düşüş yok)', () => {
    for (let n = 1; n <= 300; n++) {
      if (isShapeLevel(n)) continue;
      const p = getParams(n);
      const level = buildLevel(n);
      expect(level.ships.length, `level ${n} gemi`).toBeGreaterThanOrEqual(Math.ceil(p.shipCount * 0.8));
      expect(level.rocks.length, `level ${n} kaya`).toBe(p.rocks);
    }
  }, 60_000);

  it('şekil leveller çözülebilir ve maske tamamen dolu', () => {
    for (let n = 20; n <= 400; n += 10) {
      const level = buildLevel(n);
      expect(solve(level), `level ${n}`).not.toBeNull();
      expect(level.rocks.length).toBe(0);
    }
  });

  it('öğretici levellerde (1-3) tahta küçük (5×5), kayasız ve çözülebilir', () => {
    for (let n = 1; n <= 3; n++) {
      const level = buildLevel(n);
      expect(solve(level), `level ${n}`).not.toBeNull();
      expect(level.size, `level ${n} boyut`).toBe(5);
      expect(level.rocks.length, `level ${n} kaya`).toBe(0);
    }
  });

  it('şekil levellerde gemi sayısı yüksek (>= 22) ve rock yok', () => {
    for (let n = 20; n <= 400; n += 10) {
      const level = buildLevel(n);
      expect(level.ships.length, `level ${n} gemi`).toBeGreaterThanOrEqual(22);
      expect(level.rocks.length).toBe(0);
    }
  }, 60_000);

  it('şekil maskeleri geçerli: 10 genişlik, tek parça, yeterli hücre', () => {
    for (const d of SHAPES) {
      expect(d.rows.every((r) => r.length === 10), d.name).toBe(true);
      const cells = maskCells(d.rows);
      expect(cells.length, `${d.name} hücre`).toBeGreaterThanOrEqual(46);
      const key = (c: { x: number; y: number }) => c.y * 10 + c.x;
      const left = new Set(cells.map(key));
      const stack = [cells[0]];
      left.delete(key(cells[0]));
      while (stack.length) {
        const c = stack.pop()!;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const n = { x: c.x + dx, y: c.y + dy };
          if (left.delete(key(n))) stack.push(n);
        }
      }
      expect(left.size, `${d.name} tek parça`).toBe(0);
    }
  });

  it('önbellek: aynı level aynı nesne, prefetch sonrası anında, içerik deterministik', () => {
    clearLevelCache();
    const a = buildLevel(235);
    expect(buildLevel(235)).toBe(a);
    clearLevelCache();
    prefetchLevel(236);
    const t = Date.now();
    const b = buildLevel(236);
    expect(Date.now() - t).toBeLessThan(5);
    clearLevelCache();
    expect(buildLevel(236)).toEqual(b);
    expect(buildLevel(235)).toEqual(a);
  });

  it('zor mod: 101+ levellerde baştan çıkabilen gemi az, zincir uzun, boşluk az', () => {
    let free = 0, ships = 0, depth = 0, edge = 0, empty = 0, cells = 0, count = 0;
    for (let n = 101; n <= 400; n++) {
      // Bloğun kolay (ilk 2) ve boss (10.) levelleri bu ölçüme dahil değil: normal zor levelleri ölçülür.
      if (isShapeLevel(n) || n % 10 <= 2) continue;
      const l = buildLevel(n);
      const m = metricsOf(l);
      free += m.free; ships += m.n; depth += m.depth; edge += m.edgeOut; count++;
      cells += l.size * l.size;
      empty += l.size * l.size - l.ships.reduce((a, s) => a + s.len, 0);
    }
    expect(free / ships, 'serbest oran').toBeLessThan(0.18);
    expect(depth / count, 'ort. zincir').toBeGreaterThan(18);
    expect(edge / count, 'kenardan dışa bakan').toBeLessThan(4.5);
    expect(empty / cells, 'boş hücre oranı').toBeLessThan(0.14);
  }, 60_000);
});
