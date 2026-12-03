import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

type TutorialState = {
  /** Tutorial tamamlandı ya da atlandı. */
  done: boolean;
  /** Kayıt AsyncStorage'tan okundu mu (okunmadan level başlatılmaz). */
  hydrated: boolean;
  complete: () => void;
  /** Tutorial'ı baştan oynatmak için (ileride Ayarlar'a bağlanabilir). */
  reset: () => void;
};

export const useTutorialStore = create<TutorialState>()(
  persist(
    (set) => ({
      done: false,
      hydrated: false,
      complete: () => set({ done: true }),
      reset: () => set({ done: false }),
    }),
    {
      name: 'tutorial-v1',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ done: s.done }),
      onRehydrateStorage: () => () => {
        useTutorialStore.setState({ hydrated: true });
      },
    },
  ),
);
