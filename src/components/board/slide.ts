/** Kapalı yola dokunan geminin ileri-geri kayma süreleri (ms). Gemi ve dalga aynı süreleri kullanır. */
export const slideForwardMs = (cells: number) => Math.min(420, 110 + 55 * cells);
export const slideBackMs = (cells: number) => Math.min(420, 150 + 45 * cells);

/**
 * Çarpma sesi, gemi engele değdiği andan bu kadar ms ÖNCE başlatılır: ses çaları başlatma gecikmesi
 * (Android'de yaklaşık 40-80 ms) yüzünden ses tam çarpma anında duyulur. Duyduğuna göre ayarla.
 */
export const BUMP_SOUND_LEAD_MS = 50;