import { useHarborStore } from '@/harbor/harborStore';
import { accessoryById } from '@/state/accessories';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

// Aksesuarlar: satın alınanlar (owned) ve oyunda yüzen tek aksesuar (equipped, yoksa null).
// Yıldızlar harborStore'da durur; satın alma oradan düşer.
type AccessoryStore = {
  owned: string[];
  /** Oyunda görünen aksesuarın id'si. Aynı anda tek aksesuar yüzer. */
  equipped: string | null;
  /** Yeterli yıldız varsa satın alır ve true döner. Satın alınca otomatik seçilmez. */
  buy: (id: string) => boolean;
  /** Satın alınmış aksesuarı seçer; zaten seçiliyse kaldırır. Yeni seçim eskisinin yerine geçer. */
  toggle: (id: string) => void;
};

export const useAccessoryStore = create<AccessoryStore>()(
  persist(
    (set, get) => ({
      owned: [],
      equipped: null,

      buy: (id) => {
        const item = accessoryById(id);
        if (!item || get().owned.includes(id)) return false;
        const stars = useHarborStore.getState().stars;
        if (stars < item.price) return false;
        useHarborStore.setState({ stars: stars - item.price });
        set({ owned: [...get().owned, id] });
        return true;
      },

      toggle: (id) => {
        const { owned, equipped } = get();
        if (!owned.includes(id)) return;
        set({ equipped: equipped === id ? null : id });
      },
    }),
    {
      name: 'accessories-v1',
      version: 2,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ owned: s.owned, equipped: s.equipped }),
      // Sürüm 1'de equipped bir listeydi; ilk elemanı tek seçili aksesuar olur.
      migrate: (persisted: any) => {
        const old = persisted?.equipped;
        return {
          ...persisted,
          equipped: Array.isArray(old) ? (old[0] ?? null) : (old ?? null),
        };
      },
    },
  ),
);