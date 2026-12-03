import { create } from 'zustand';
import type { Level } from '@/game/types';
import {
  addLife,
  flipShip,
  hintShipId,
  startSession,
  tapShip,
  type FlipResult,
  type Mode,
  type Session,
  type TapResult,
} from '@/game/session';

type GameStore = {
  mode: Mode;
  session: Session | null;
  hintId: number | null;
  /** Çevirme modu açık mı: sıradaki gemi dokunuşu çıkış yerine çevirme yapar. */
  flipArmed: boolean;
  /** Art arda hatasız çıkış sayısı (hata yapınca, yeni levelde ve yeniden başlayınca sıfırlanır). */
  combo: number;
  setMode: (mode: Mode) => void;
  startLevel: (level: Level) => void;
  tap: (id: number) => TapResult;
  restart: () => void;
  addLife: () => void;
  showHint: () => void;
  setFlipArmed: (armed: boolean) => void;
  flip: (id: number) => FlipResult;
};

export const useGameStore = create<GameStore>((set, get) => ({
  mode: 'lives',
  session: null,
  hintId: null,
  flipArmed: false,
  combo: 0,

  setMode: (mode) => set({ mode }),

  startLevel: (level) =>
    set({ session: startSession(level, get().mode), hintId: null, flipArmed: false, combo: 0 }),

  tap: (id) => {
    const s = get().session;
    if (!s) return 'ignored';
    const { session, result } = tapShip(s, id);
    if (result !== 'ignored') {
      // İpucu, işaretli gemi limandan çıkana kadar durur. Başka bir gemiye dokunmak
      // ya da hatalı dokunuş ipucunu silmez. Gemi çıktı = o gemiye dokunuldu ve hata artmadı.
      const { hintId } = get();
      const hintDone = hintId != null && id === hintId && session.mistakes === s.mistakes;

      // Kombo: hata yapılırsa sıfırlanır, gemi çıktıysa bir artar.
      const mistaken = session.mistakes > s.mistakes;
      const exited = session.removed.length > s.removed.length;
      const combo = mistaken ? 0 : exited ? get().combo + 1 : get().combo;

      set({ session, hintId: hintDone ? null : hintId, combo });
    }
    return result;
  },

  restart: () => {
    const s = get().session;
    if (s) set({ session: startSession(s.level, get().mode), hintId: null, flipArmed: false, combo: 0 });
  },

  addLife: () => {
    const s = get().session;
    if (s) set({ session: addLife(s) });
  },

  showHint: () => {
    const s = get().session;
    if (s) set({ hintId: hintShipId(s) });
  },

  setFlipArmed: (armed) => set({ flipArmed: armed }),

  flip: (id) => {
    const s = get().session;
    if (!s) return 'ignored';
    const { session, result } = flipShip(s, id);
    if (result === 'ignored') return result;
    if (result === 'flipped') {
      // Başarılı çevirme: mod kapanır, eski ipucu geçersiz olabilir (gemilerin yönleri değişti).
      set({ session, hintId: null, flipArmed: false });
    } else {
      // Reddedilen çevirme: mod açık kalır, oyuncu başka gemi seçebilir.
      set({ session });
    }
    return result;
  },
}));