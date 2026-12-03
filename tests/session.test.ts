import { describe, it, expect } from 'vitest';
import type { Level, Ship } from '../src/game/types';
import {
  addLife, hintShipId, startSession, starsFor, tapShip, MAX_LIVES,
} from '../src/game/session';

const mk = (id: number, x: number, y: number, dir: Ship['dir']): Ship => ({
  id, x, y, len: 2, dir, kind: 'balikci',
});
// A serbest, C serbest, B yalnızca C çıkınca çıkar.
const level: Level = {
  levelNo: 0, size: 4, rocks: [], difficulty: 0, seed: 0, generatorVersion: 1,
  ships: [mk(0, 3, 3, 'E'), mk(1, 1, 1, 'N'), mk(2, 1, 0, 'W')],
};

describe('session', () => {
  it('kapalı gemi: hata + can kaybı; doğru sırayla kazanılır, 2 yıldız', () => {
    let s = startSession(level);
    let r = tapShip(s, 1);
    expect(r.result).toBe('blocked');
    s = r.session;
    expect(s).toMatchObject({ mistakes: 1, lives: MAX_LIVES - 1, status: 'playing' });
    expect(s.blocked).toEqual({ id: 1, n: 1, cells: 0 });

    for (const id of [2, 1, 0]) {
      r = tapShip(s, id);
      expect(r.result).toBe('exit');
      s = r.session;
    }
    expect(s.status).toBe('won');
    expect(starsFor(s.mistakes)).toBe(2);
  });

  it('çıkmış gemiye ve bitmiş oyunda dokunmak yok sayılır', () => {
    let s = tapShip(startSession(level), 0).session;
    expect(tapShip(s, 0).result).toBe('ignored');
    s = { ...s, status: 'won' };
    expect(tapShip(s, 2).result).toBe('ignored');
  });

  it('can modunda 3 hatada kaybeder; +1 can 1 canla devam ettirir', () => {
    let s = startSession(level);
    for (let i = 0; i < 3; i++) s = tapShip(s, 1).session;
    expect(s.status).toBe('lost');
    expect(s.blocked?.n).toBe(3);
    s = addLife(s);
    expect(s).toMatchObject({ status: 'playing', lives: 1 });
  });

  it('serbest modda kaybetmez, hata sadece yıldızı düşürür', () => {
    let s = startSession(level, 'free');
    for (let i = 0; i < 5; i++) s = tapShip(s, 1).session;
    expect(s.status).toBe('playing');
    expect(s.lives).toBe(MAX_LIVES);
    expect(starsFor(s.mistakes)).toBe(1);
    expect(addLife(s)).toBe(s);
  });

  it('ipucu çıkabilen bir gemiyi gösterir', () => {
    const s = startSession(level);
    const id = hintShipId(s)!;
    expect(tapShip(s, id).result).toBe('exit');
    expect(hintShipId({ ...s, status: 'won' })).toBeNull();
  });

  it('yıldız eşikleri', () => {
    expect([0, 1, 2, 7].map(starsFor)).toEqual([3, 2, 1, 1]);
  });

  it('kapalı dokunuşta gemi engele kadar kaç hücre ilerleyebildiğini bildirir', () => {
    const lv: Level = {
      levelNo: 0, size: 6, rocks: [], difficulty: 0, seed: 0, generatorVersion: 1,
      // A: (2,3)'ten doğuya bakar, önünde (3,3),(4,3) boş, (5,3)'te B'nin başı var.
      ships: [mk(0, 2, 3, 'E'), mk(1, 5, 3, 'N')],
    };
    const r = tapShip(startSession(lv), 0);
    expect(r.result).toBe('blocked');
    expect(r.session.blocked).toEqual({ id: 0, n: 1, cells: 2 });
  });
});