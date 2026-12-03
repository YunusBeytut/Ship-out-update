import { canExit } from '@/game/rules';
import type { Level, Rock, Ship } from '@/game/types';

/** Tutorial adımı: target = parlayıp el işaretiyle gösterilen gemi (null = oyuncu serbest seçer). */
export type TutorialStep = { target: number | null; textKey: string };

export type TutorialStage = {
  level: Omit<Level, 'levelNo'>;
  /** Adım sırası = o ana kadar çıkan gemi sayısı. Sayı adımdan fazlaysa son adım kalır. */
  steps: TutorialStep[];
};

const base = { rocks: [] as Rock[], difficulty: 0, seed: 0, generatorVersion: 0 };

/**
 * Not: ships dizisi geçerli bir çıkış sırasındadır (S1, S2, ...), id = dizi indeksi.
 * Baş hücre (x, y), gövde başın tersi yönde uzanır.
 */
export const TUTORIAL_STAGES: TutorialStage[] = [
  // 1) Tek gemi, yol açık: dokun, çıksın.
  {
    level: {
      ...base,
      size: 4,
      ships: [{ id: 0, x: 2, y: 2, len: 2, dir: 'E', kind: 'balikci' }],
    },
    steps: [{ target: 0, textKey: 'tutorial.s1' }],
  },
  // 2) Önü kapalı gemi: önce yolu kapatan gemi çıkar.
  {
    level: {
      ...base,
      size: 4,
      ships: [
        { id: 0, x: 2, y: 1, len: 2, dir: 'E', kind: 'romorkor' }, // (2,1) + (1,1), yolu açık
        { id: 1, x: 1, y: 2, len: 2, dir: 'N', kind: 'denizalti' }, // (1,2) + (1,3), önünde (1,1) var
      ],
    },
    steps: [
      { target: 0, textKey: 'tutorial.s2a' },
      { target: 1, textKey: 'tutorial.s2b' },
    ],
  },
  // 3) Küçük zincir, ipucu yok: oyuncu sırayı kendisi bulur.
  {
    level: {
      ...base,
      size: 5,
      ships: [
        { id: 0, x: 4, y: 1, len: 2, dir: 'E', kind: 'balikci' }, // (4,1) + (3,1), yolu açık
        { id: 1, x: 3, y: 2, len: 3, dir: 'N', kind: 'yelkenli' }, // (3,2)(3,3)(3,4), önünde (3,1)
        { id: 2, x: 2, y: 3, len: 2, dir: 'E', kind: 'denizalti' }, // (2,3) + (1,3), önünde (3,3)
        { id: 3, x: 0, y: 0, len: 2, dir: 'W', kind: 'romorkor' }, // (0,0) + (1,0), yolu açık
      ],
    },
    steps: [{ target: null, textKey: 'tutorial.s3' }],
  },
];

/** Oturumun hata saymaması için kopyalanmış, levelNo'su verilmiş tutorial leveli. */
export function makeTutorialLevel(stageIdx: number, levelNo: number): Level {
  const l = TUTORIAL_STAGES[stageIdx].level;
  return {
    ...l,
    levelNo,
    ships: l.ships.map((s) => ({ ...s })),
    rocks: l.rocks.map((r) => ({ ...r })),
  };
}

/** Gemi şu an çıkabilir mi? Oyunun kendi kuralını (rules.canExit) kullanır; tutorial'da kapalı dokunuş hata sayılmasın diye. */
export function isShipFree(
  ships: Ship[],
  removed: number[],
  rocks: Rock[],
  size: number,
  id: number,
): boolean {
  const ship = ships[id];
  if (!ship) return false;
  const remaining = ships.filter((s) => !removed.includes(s.id));
  return canExit(ship, remaining, rocks, size);
}