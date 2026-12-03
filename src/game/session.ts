import type { Dir, Level, Ship } from './types';
import { bodyCells, canExit, freeAhead } from './rules';
import { isSolvable } from './solver';

export const MAX_LIVES = 3;

/**
 * Gizli ("?") geminin ilk kapalı dokunuşu:
 *  false = normal hata sayılır (can gider) ve yön açılır. Gizli gemi gerçek bir risk olur.
 *  true  = hata sayılmaz, sadece yön açılır. Ama oyuncu tüm "?" leri bedavaya açabilir, mekanik anlamsızlaşır.
 */
export const HIDDEN_BLOCKED_TAP_FREE = false;

/** 'lives': 3 hata hakkı, bitince kaybedilir. 'free': kaybetme yok, hata sadece yıldızı düşürür. */
export type Mode = 'lives' | 'free';
export type Status = 'playing' | 'won' | 'lost';
/** revealed: gizli geminin yönü açıldı (hata sayılmadı; sadece HIDDEN_BLOCKED_TAP_FREE açıkken). */
export type TapResult = 'exit' | 'blocked' | 'ignored' | 'revealed';
/** flipped: gemi çevrildi. unsolvable: çevrilirse level çözülemez olurdu, reddedildi. revealed: gizli geminin yönü açıldı, çevrilmedi. */
export type FlipResult = 'flipped' | 'unsolvable' | 'linked' | 'ignored' | 'revealed';

export type Session = {
  level: Level;
  /**
   * Oyundaki gemiler: level.ships'in KOPYASI. Çevirme gücü yönü burada değiştirir;
   * level (ve önbellekteki hali) asla değişmez, "Yeniden" her zaman orijinal tahtayı getirir.
   * id = bu dizideki indeks.
   */
  ships: Ship[];
  mode: Mode;
  /** Çıkmış gemilerin id'leri. */
  removed: number[];
  /** Yönü açılmış gizli ("?") gemilerin id'leri. */
  revealed?: number[];
  lives: number;
  mistakes: number;
  status: Status;
  /** Son kapalı dokunuş. n her olayda artar; UI sarsılmayı bununla tetikler. */
  blocked: {
    id: number;
    n: number;
    /** Gemi çarpmadan önce kaç hücre ilerleyebildi (animasyon için). */
    cells: number;
    /** Bağlı eş de aynı anda çarpar. */
    pair?: { id: number; cells: number };
  } | null;
  /** Bu oturumda başarıyla çevrilen gemi sayısı. */
  flipsUsed: number;
  /** Son çevirme denemesi. n her olayda artar; ok=false ise çevirme reddedildi. */
  flipEvent: { id: number; n: number; ok: boolean } | null;
};

const OPPOSITE: Record<Dir, Dir> = { N: 'S', S: 'N', E: 'W', W: 'E' };

export function startSession(level: Level, mode: Mode = 'lives'): Session {
  return {
    level,
    ships: level.ships.map((s) => ({ ...s })),
    mode,
    removed: [],
    revealed: [],
    lives: MAX_LIVES,
    mistakes: 0,
    status: 'playing',
    blocked: null,
    flipsUsed: 0,
    flipEvent: null,
  };
}

export const remainingShips = (s: Session): Ship[] =>
  s.ships.filter((sh) => !s.removed.includes(sh.id));

/** Yönü hâlâ gizli mi? (Boss levelin "?" gemisi: henüz açılmamış ve çıkmamış.) */
export const isCloaked = (s: Session, ship: Ship): boolean =>
  ship.hidden === true && !(s.revealed ?? []).includes(ship.id) && !s.removed.includes(ship.id);

/** Geminin bağlı eşi (tahtada kaldıysa). */
export function partnerOf(s: Session, ship: Ship): Ship | undefined {
  if (ship.pair === undefined) return undefined;
  return remainingShips(s).find((o) => o.pair === ship.pair && o.id !== ship.id);
}

/** Gemi (bağlıysa eşiyle birlikte) şu an çıkabilir mi? Eş, birbirinin yolunu kapatmaz. */
function canGo(s: Session, ship: Ship): boolean {
  const rem = remainingShips(s);
  const p = partnerOf(s, ship);
  if (!p) return canExit(ship, rem, s.level.rocks, s.level.size);
  return (
    canExit(ship, rem.filter((o) => o.id !== p.id), s.level.rocks, s.level.size) &&
    canExit(p, rem.filter((o) => o.id !== ship.id), s.level.rocks, s.level.size)
  );
}

/** Saf fonksiyon: yeni oturumu ve sonucu döner, girdiyi değiştirmez. */
export function tapShip(s: Session, id: number): { session: Session; result: TapResult } {
  const ship = s.ships[id];
  if (!ship || s.status !== 'playing' || s.removed.includes(id)) {
    return { session: s, result: 'ignored' };
  }
  const p = partnerOf(s, ship);

  if (canGo(s, ship)) {
    const removed = p ? [...s.removed, id, p.id] : [...s.removed, id];
    const won = removed.length === s.ships.length;
    return { session: { ...s, removed, status: won ? 'won' : 'playing' }, result: 'exit' };
  }

  // Gizli gemi kapalı yola dokununca yönü açılır (gemi çarparken sprite görünür olur).
  const cloaked = isCloaked(s, ship);
  const revealed = cloaked ? [...(s.revealed ?? []), id] : undefined;
  if (cloaked && HIDDEN_BLOCKED_TAP_FREE) {
    return { session: { ...s, revealed }, result: 'revealed' };
  }

  const rem = remainingShips(s);
  const { rocks, size } = s.level;
  const lives = s.mode === 'lives' ? s.lives - 1 : s.lives;
  return {
    session: {
      ...s,
      ...(revealed ? { revealed } : {}),
      mistakes: s.mistakes + 1,
      lives,
      status: s.mode === 'lives' && lives <= 0 ? 'lost' : 'playing',
      blocked: {
        id,
        n: (s.blocked?.n ?? 0) + 1,
        cells: freeAhead(ship, p ? rem.filter((o) => o.id !== p.id) : rem, rocks, size),
        pair: p
          ? { id: p.id, cells: freeAhead(p, rem.filter((o) => o.id !== id), rocks, size) }
          : undefined,
      },
    },
    result: 'blocked',
  };
}

/**
 * Çevirme gücü: geminin yönünü tersine çevirir. Gövde hücreleri aynı kalır, baş eski kuyruğa geçer.
 * Çevirmeden sonra kalan gemilerle tahta çözülemez olacaksa (ör. iki gemi birbirinin yoluna bakarsa)
 * çevirme reddedilir ve hiçbir şey değişmez. Hata sayılmaz, can götürmez.
 * Gizli ("?") gemiye dokunmak önce sadece yönünü açar (çevirme hakkı harcanmaz), ikinci dokunuş çevirir.
 */
export function flipShip(s: Session, id: number): { session: Session; result: FlipResult } {
  const ship = s.ships[id];
  if (!ship || s.status !== 'playing' || s.removed.includes(id)) {
    return { session: s, result: 'ignored' };
  }
  if (isCloaked(s, ship)) {
    return { session: { ...s, revealed: [...(s.revealed ?? []), id] }, result: 'revealed' };
  }
  if (ship.pair !== undefined) return { session: s, result: 'linked' };
  const body = bodyCells(ship);
  const tail = body[body.length - 1];
  const flipped: Ship = { ...ship, x: tail.x, y: tail.y, dir: OPPOSITE[ship.dir] };
  const ships = s.ships.map((sh, i) => (i === id ? flipped : sh));
  const n = (s.flipEvent?.n ?? 0) + 1;

  const remaining = ships.filter((sh) => !s.removed.includes(sh.id));
  if (!isSolvable({ size: s.level.size, ships: remaining, rocks: s.level.rocks })) {
    return { session: { ...s, flipEvent: { id, n, ok: false } }, result: 'unsolvable' };
  }
  return {
    session: { ...s, ships, flipsUsed: s.flipsUsed + 1, flipEvent: { id, n, ok: true } },
    result: 'flipped',
  };
}

/** 0 hata = 3 yıldız, 1 hata = 2 yıldız, 2+ hata = 1 yıldız. */
export const starsFor = (mistakes: number): 1 | 2 | 3 =>
  mistakes === 0 ? 3 : mistakes === 1 ? 2 : 1;

/** İpucu: şu an çıkabilen ilk gemi. */
export function hintShipId(s: Session): number | null {
  if (s.status !== 'playing') return null;
  const found = remainingShips(s).find((sh) => canGo(s, sh));
  return found ? found.id : null;
}

/** Ödüllü reklamla +1 can: kaybedilmişse 1 canla devam, oyundaysa can ekler (en fazla MAX_LIVES). */
export function addLife(s: Session): Session {
  if (s.mode !== 'lives') return s;
  if (s.status === 'lost') return { ...s, lives: 1, status: 'playing' };
  if (s.status === 'playing' && s.lives < MAX_LIVES) return { ...s, lives: s.lives + 1 };
  return s;
}
