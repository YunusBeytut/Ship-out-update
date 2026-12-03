import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback } from 'react';
import { AppState } from 'react-native';
import { create } from 'zustand';
import en from './locales/en.json';
import tr from './locales/tr.json';
import fr from './locales/fr.json';
import de from './locales/de.json';
import es from './locales/es.json';
import it from './locales/it.json';

export type Lang = 'tr' | 'en' | 'fr' | 'de' | 'es' | 'it';
export type TranslationKey = keyof typeof tr;
type Params = Record<string, string | number>;

// Yeni dil eklemek için: locales/xx.json oluştur, Lang tipine, dictionaries'e ve SUPPORTED listesine ekle.
const dictionaries: Record<Lang, Record<string, string>> = { tr, en, fr, de, es, it };
const SUPPORTED: Lang[] = ['tr', 'en', 'fr', 'de', 'es', 'it'];
const FALLBACK: Lang = 'en';

// Eski sürümlerde ayarlardan seçilen dilin saklandığı anahtar. Artık kullanılmıyor, temizleniyor.
const LEGACY_STORAGE_KEY = 'app.language';

/** Cihaz dili desteklenenlerden biriyse onu, değilse İngilizce'yi döndürür. */
function detectDeviceLang(): Lang {
  try {
    const locale = Intl.DateTimeFormat().resolvedOptions().locale ?? '';
    const code = locale.toLowerCase().split(/[-_]/)[0] as Lang;
    return SUPPORTED.includes(code) ? code : FALLBACK;
  } catch {
    return FALLBACK;
  }
}

type LanguageState = {
  lang: Lang;
};

export const useLanguageStore = create<LanguageState>(() => ({
  lang: detectDeviceLang(),
}));

// Önceki sürümde kaydedilmiş bir dil seçimi varsa sil; dil her zaman cihazdan gelsin.
AsyncStorage.removeItem(LEGACY_STORAGE_KEY).catch(() => {});

// Kullanıcı oyun arka plandayken cihaz dilini değiştirirse geri dönünce güncelle.
AppState.addEventListener('change', (state) => {
  if (state !== 'active') return;
  const next = detectDeviceLang();
  if (next !== useLanguageStore.getState().lang) {
    useLanguageStore.setState({ lang: next });
  }
});

function translate(lang: Lang, key: TranslationKey, params?: Params): string {
  let text = dictionaries[lang][key] ?? dictionaries[FALLBACK][key] ?? key;
  if (params) {
    text = text.replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(params[name] ?? ''));
  }
  return text;
}

/** Bileşen içinde kullan: dil değişince ekran kendiliğinden yeniden çizilir. */
export function useT() {
  const lang = useLanguageStore((s) => s.lang);
  return useCallback((key: TranslationKey, params?: Params) => translate(lang, key, params), [lang]);
}

/** Bileşen dışında (olay işleyici, servis, Alert) anlık çeviri için. */
export function tNow(key: TranslationKey, params?: Params): string {
  return translate(useLanguageStore.getState().lang, key, params);
}