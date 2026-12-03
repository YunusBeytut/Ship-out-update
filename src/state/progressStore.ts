import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { GENERATOR_VERSION } from '@/game/generator';

export type Stars = 1 | 2 | 3;

/** İlk kurulumda verilen ipucu hakkı. */
export const INITIAL_HINTS = 5;
/** İlk kurulumda verilen çevirme hakkı. Eski kayıtlarda alan yoksa varsayılan olarak bu değer gelir. */
export const INITIAL_FLIPS = 2;

/** Telefonun yerel saatine göre bugünün anahtarı (YYYY-MM-DD). Günlük oyun hakkı bununla kontrol edilir. */
export function todayKey(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

type ProgressState = {
  /** Ulaşılan en yüksek level (oynanacak sıradaki level). */
  currentLevel: number;
  /** levelNo → en iyi yıldız. */
  stars: Record<number, Stars>;
  /** Kaydın yazıldığı generator sürümü. */
  generatorVersion: number;
  /** Kalan ipucu hakkı. */
  hints: number;
  /** Kalan çevirme hakkı. */
  flips: number;
  /** Günlük oyunun en son başlatıldığı gün (todayKey). Bugünse ücretsiz ilk deneme kullanılmıştır. */
  dailyDate: string | null;
  /** Günlük oyunun ödülünün alındığı en son gün. Bugünse o gün için oyun biter (reklamla bile tekrar yok). */
  dailyWonDate: string | null;
  /** AsyncStorage'dan okuma bitti mi (UI ilk açılışta bekler). */
  hydrated: boolean;
  /**
   * Kazanımı kaydeder. Dönen sayı, bu level'ın önceki en iyi sonucuna göre KAZANILAN YENİ yıldız farkıdır
   * (ilk geçişte 1-3, iyileştirmede fark, aynı ya da kötü sonuçta 0). Liman yıldızı bu farkla verilir.
   */
  recordWin: (levelNo: number, stars: Stars) => number;
  /** 1 ipucu hakkı harcar; hak varsa true döner. */
  consumeHint: () => boolean;
  addHints: (n: number) => void;
  /** 1 çevirme hakkı harcar; hak varsa true döner. */
  consumeFlip: () => boolean;
  addFlips: (n: number) => void;
  /** Günlük oyun başlayınca çağrılır: bugünkü ücretsiz deneme kullanıldı olarak işaretlenir. */
  markDailyPlayed: () => void;
  /** Günlük oyun kazanılınca çağrılır: bugünkü ödül alındı, gün biter. */
  markDailyWon: () => void;
  reset: () => void;
};

export const useProgressStore = create<ProgressState>()(
  persist(
    (set, get) => ({
      currentLevel: 1,
      stars: {},
      generatorVersion: GENERATOR_VERSION,
      hints: INITIAL_HINTS,
      flips: INITIAL_FLIPS,
      dailyDate: null,
      dailyWonDate: null,
      hydrated: false,

      recordWin: (levelNo, stars) => {
        const prev = get().stars[levelNo] ?? 0;
        const best = Math.max(prev, stars) as Stars;
        set((s) => ({
          currentLevel: Math.max(s.currentLevel, levelNo + 1),
          stars: { ...s.stars, [levelNo]: best },
        }));
        return best - prev;
      },

      consumeHint: () => {
        if (get().hints <= 0) return false;
        set((s) => ({ hints: s.hints - 1 }));
        return true;
      },

      addHints: (n) => set((s) => ({ hints: s.hints + n })),

      consumeFlip: () => {
        if (get().flips <= 0) return false;
        set((s) => ({ flips: s.flips - 1 }));
        return true;
      },

      addFlips: (n) => set((s) => ({ flips: s.flips + n })),

      markDailyPlayed: () => set({ dailyDate: todayKey() }),

      markDailyWon: () => set({ dailyWonDate: todayKey() }),

      // İlerlemeyi sıfırlar ama ipucu, çevirme haklarını ve günlük oyun durumunu geri vermez
      // (sıfırlayıp hak kazanma hilesi olmasın).
      reset: () =>
        set((s) => ({
          currentLevel: 1,
          stars: {},
          generatorVersion: GENERATOR_VERSION,
          hints: s.hints,
          flips: s.flips,
          dailyDate: s.dailyDate,
          dailyWonDate: s.dailyWonDate,
        })),
    }),
    {
      name: 'progress-v1',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({
        currentLevel: s.currentLevel,
        stars: s.stars,
        generatorVersion: s.generatorVersion,
        hints: s.hints,
        flips: s.flips,
        dailyDate: s.dailyDate,
        dailyWonDate: s.dailyWonDate,
      }),
      onRehydrateStorage: () => () => {
        // Generator sürümü değiştiyse level düzenleri değişmiş olabilir; ilerleme (level no + yıldız)
        // korunur, sadece sürüm güncellenir. Sert sıfırlama gerekirse burada reset() çağır.
        useProgressStore.setState({ hydrated: true, generatorVersion: GENERATOR_VERSION });
      },
    },
  ),
);