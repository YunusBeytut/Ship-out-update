import type { Level } from './types';
import { seededRng } from './rng';

/** Bölüm uzunluğu (levelConfig.ts'deki BLOCK ile aynı olmalı). */
export const HIDDEN_BLOCK = 10;

/** İlk gizli ("?") level. İlk 5 level sade kalır: oyuncu önce temel kuralı öğrenir. */
export const HIDDEN_FROM = 6;

/**
 * Bölümün hangi sıradaki levelleri "?" taşısın: 3., 6. ve 9. level.
 * Sonuç: 6, 9, 13, 16, 19, 23, 26, 29, 33... (aralar hep 3-4 level).
 * Bölümün 10. leveli (20'den itibaren şekil levelleri, 10 ise normal boss) ve bölümün ilk 2 leveli (rahat)
 * hiç "?" almaz: onlar olduğu gibi kalır.
 */
const HIDDEN_SLOTS = [3, 6, 9];

export const isHiddenLevel = (n: number): boolean =>
  n >= HIDDEN_FROM && HIDDEN_SLOTS.includes(n % HIDDEN_BLOCK);

/**
 * Gizli levelde kaç geminin yönü gizli ("?") olsun? Level sık geldiği için sayı küçük başlar:
 * 6-14: 2, 15-59: 3, 60-119: 4, 120 ve sonrası: 5.
 */
export const hiddenCountFor = (n: number): number => (n < 15 ? 2 : n < 60 ? 3 : n < 120 ? 4 : 5);

/**
 * Gizli levellerde bazı gemilerin yönünü gizler. Seed'li: aynı level herkeste aynı gemileri gizler.
 * Level'ın gemileri, konumları ve çözümü değişmez; sadece `hidden` işareti eklenir.
 * Bağlı (pair) gemiler gizlenmez, çiftin görsel dili karışmasın.
 */
export function applyHidden(level: Level): Level {
  if (!isHiddenLevel(level.levelNo)) return level;
  const rng = seededRng(level.levelNo * 15485863 + 31);
  const candidates = level.ships.filter((s) => s.pair === undefined).map((s) => s.id);
  rng.shuffle(candidates);
  const want = Math.min(hiddenCountFor(level.levelNo), candidates.length);
  if (want === 0) return level;
  const pick = new Set(candidates.slice(0, want));
  return {
    ...level,
    ships: level.ships.map((s) => (pick.has(s.id) ? { ...s, hidden: true } : s)),
  };
}
