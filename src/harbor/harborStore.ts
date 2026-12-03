import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_HARBOR, HARBORS } from '../state/harbors';

// Yıldız bakiyesi (level sonu ödülü vb.) + liman mağazası: sahip olunan ve seçili liman.
// Kayıt anahtarı ve sürüm aynı: eski kayıttaki yıldızlar korunur, yeni alanlar varsayılanla gelir.
type HarborStore = {
  stars: number;
  owned: string[];
  selected: string;
  addStars: (n: number) => void;
  /** n yıldız harcar; yeterli bakiye varsa true döner, yoksa hiçbir şey yapmaz ve false döner. */
  spendStars: (n: number) => boolean;
  /** Satın alır ve seçer. Yetersiz yıldız ya da zaten sahipse false döner. */
  buy: (id: string) => boolean;
  select: (id: string) => void;
};

export const useHarborStore = create<HarborStore>()(
  persist(
    (set, get) => ({
      stars: 0,
      owned: [DEFAULT_HARBOR],
      selected: DEFAULT_HARBOR,
      addStars: (n) => set({ stars: get().stars + n }),
      spendStars: (n) => {
        const stars = get().stars;
        if (n <= 0 || stars < n) return false;
        set({ stars: stars - n });
        return true;
      },
      buy: (id) => {
        const { stars, owned } = get();
        const h = HARBORS.find((x) => x.id === id);
        if (!h || owned.includes(id) || stars < h.price) return false;
        set({ stars: stars - h.price, owned: [...owned, id], selected: id });
        return true;
      },
      select: (id) => {
        if (get().owned.includes(id)) set({ selected: id });
      },
    }),
    {
      name: 'harbor-v1',
      version: 2,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ stars: s.stars, owned: s.owned, selected: s.selected }),
    },
  ),
);