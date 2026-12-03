import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { setMusicEnabled, setSoundEnabled } from '@/audio/sounds';
import { setHapticsEnabled } from '@/services/haptics';

type SettingsState = {
  soundOn: boolean;
  musicOn: boolean;
  hapticsOn: boolean;
  setSound: (on: boolean) => void;
  setMusic: (on: boolean) => void;
  setHaptics: (on: boolean) => void;
};

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      soundOn: true,
      musicOn: true,
      hapticsOn: true,
      setSound: (on) => {
        setSoundEnabled(on);
        set({ soundOn: on });
      },
      setMusic: (on) => {
        setMusicEnabled(on);
        set({ musicOn: on });
      },
      setHaptics: (on) => {
        setHapticsEnabled(on);
        set({ hapticsOn: on });
      },
    }),
    {
      name: 'settings-v1',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ soundOn: s.soundOn, musicOn: s.musicOn, hapticsOn: s.hapticsOn }),
      // Kayıtlı ses ve titreşim tercihlerini ilgili sistemlere uygula.
      // (Eski kayıtlarda hapticsOn yoksa varsayılan olan açık gelir.)
      onRehydrateStorage: () => (state) => {
        if (state) {
          setSoundEnabled(state.soundOn);
          setMusicEnabled(state.musicOn ?? true);
          setHapticsEnabled(state.hapticsOn);
        }
      },
    },
  ),
);