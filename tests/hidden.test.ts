import { describe, it, expect } from 'vitest';
import { buildLevel, clearLevelCache } from '../src/game/levelConfig';
import { hiddenCountFor, isHiddenLevel } from '../src/game/hidden';
import { isShapeLevel } from '../src/game/shapes';
import { solve } from '../src/game/solver';
import { HIDDEN_BLOCKED_TAP_FREE, flipShip, startSession, tapShip } from '../src/game/session';
import type { Level, Ship } from '../src/game/types';

const mk = (id: number, x: number, y: number, dir: Ship['dir'], hidden = false): Ship => ({
  id, x, y, len: 2, dir, kind: 'balikci', ...(hidden ? { hidden: true } : {}),
});
// session.test.ts ile aynı düzen: A serbest, C serbest, B yalnızca C çıkınca çıkar. hiddenId = gizlenen gemi.
const mkLevel = (hiddenId: number): Level => ({
  levelNo: 0, size: 4, rocks: [], difficulty: 0, seed: 0, generatorVersion: 1,
  ships: [
    mk(0, 3, 3, 'E', hiddenId === 0),
    mk(1, 1, 1, 'N', hiddenId === 1),
    mk(2, 1, 0, 'W', hiddenId === 2),
  ],
});

describe('gizli (?) gemili leveller', () => {
  it('sadece takvimdeki levellerde gizli gemi var, sayısı hiddenCountFor kadar, bağlı gemi gizlenmez', () => {
    for (let n = 1; n <= 120; n++) {
      const hidden = buildLevel(n).ships.filter((s) => s.hidden);
      if (isHiddenLevel(n)) {
        expect(hidden.length, `level ${n}`).toBe(hiddenCountFor(n));
        expect(hidden.every((s) => s.pair === undefined), `level ${n} pair`).toBe(true);
      } else {
        expect(hidden.length, `level ${n}`).toBe(0);
      }
    }
  }, 60_000);

  it('10\'un katları (şekil/boss), bloğun ilk 2 leveli ve ilk 5 level hiç gizli gemi almaz', () => {
    for (let n = 1; n <= 300; n++) {
      if (n % 10 === 0 || n % 10 === 1 || n % 10 === 2 || n < 6) {
        expect(isHiddenLevel(n), `level ${n}`).toBe(false);
      }
      if (isShapeLevel(n)) expect(isHiddenLevel(n), `şekil level ${n}`).toBe(false);
    }
  });

  it('gizli leveller 3-4 level arayla gelir', () => {
    const levels: number[] = [];
    for (let n = 1; n <= 300; n++) if (isHiddenLevel(n)) levels.push(n);
    expect(levels.slice(0, 6)).toEqual([6, 9, 13, 16, 19, 23]);
    for (let i = 1; i < levels.length; i++) {
      const gap = levels[i] - levels[i - 1];
      expect(gap, `${levels[i - 1]} -> ${levels[i]}`).toBeGreaterThanOrEqual(3);
      expect(gap, `${levels[i - 1]} -> ${levels[i]}`).toBeLessThanOrEqual(4);
    }
  });

  it('seed\'li: aynı level aynı gemileri gizler', () => {
    clearLevelCache();
    const a = buildLevel(36).ships.filter((s) => s.hidden).map((s) => s.id);
    clearLevelCache();
    const b = buildLevel(36).ships.filter((s) => s.hidden).map((s) => s.id);
    expect(a.length).toBeGreaterThan(0);
    expect(b).toEqual(a);
  });

  it('gizli leveller çözülebilir kalır', () => {
    for (const n of [6, 9, 13, 36, 59, 103]) {
      expect(solve(buildLevel(n)), `level ${n}`).not.toBeNull();
    }
  }, 60_000);
});

describe('gizli gemi oturumu', () => {
  it('kapalı gizli gemiye dokunmak yönünü açar; hata sayımı sabite bağlı', () => {
    const r = tapShip(startSession(mkLevel(1)), 1);
    expect(r.session.revealed).toContain(1);
    if (HIDDEN_BLOCKED_TAP_FREE) {
      expect(r.result).toBe('revealed');
      expect(r.session.mistakes).toBe(0);
    } else {
      expect(r.result).toBe('blocked');
      expect(r.session.mistakes).toBe(1);
    }
  });

  it('çıkabilen gizli gemi normal çıkar', () => {
    const r = tapShip(startSession(mkLevel(0)), 0);
    expect(r.result).toBe('exit');
    expect(r.session.removed).toContain(0);
    expect(r.session.mistakes).toBe(0);
  });

  it('çevirme gizli gemiyi sadece açar: yön değişmez, hak harcanmaz', () => {
    const r = flipShip(startSession(mkLevel(1)), 1);
    expect(r.result).toBe('revealed');
    expect(r.session.revealed).toContain(1);
    expect(r.session.ships[1].dir).toBe('N');
    expect(r.session.flipsUsed).toBe(0);
  });
});
