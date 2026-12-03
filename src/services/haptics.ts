import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

// Titreşim açık/kapalı. Ayarlar ekranına anahtar eklenirse setHapticsEnabled ile bağlanır.
let enabled = true;

export function setHapticsEnabled(value: boolean) {
    enabled = value;
}

export function isHapticsEnabled() {
    return enabled;
}

// Titreşim hiçbir zaman oyunu bozmasın: hata olursa sessizce yut.
function run(fn: () => Promise<void>) {
    if (!enabled || Platform.OS === 'web') return;
    try {
        fn().catch(() => { });
    } catch {
        // desteklenmeyen cihaz
    }
}

export const haptic = {
    /** Menü/buton tıklaması: çok hafif. */
    select: () => run(() => Haptics.selectionAsync()),
    /** Hafif vuruş: ipucu gösterildi. */
    light: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
    /** Orta vuruş: gemi çevrildi. */
    medium: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
    /** Sert vuruş: can kaybı (kapalı gemiye dokunuş). */
    heavy: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy)),
    /** Başarı: level bitti, can/ipucu kazanıldı. */
    success: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
    /** Uyarı: çevrilemeyen gemi. */
    warning: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
    /** Hata: canlar bitti. */
    error: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
};