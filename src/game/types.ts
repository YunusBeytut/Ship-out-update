export type Dir = 'N' | 'E' | 'S' | 'W';
export type ShipLen = 2 | 3 | 4;

export type ShipKind =
  | 'balikci'
  | 'romorkor'
  | 'yelkenli'
  | 'denizalti'
  | 'feribot'
  | 'tanker';

export const SHIP_KINDS_BY_LEN: Record<ShipLen, readonly ShipKind[]> = {
  2: ['balikci', 'romorkor', 'denizalti'],
  3: ['yelkenli', 'feribot'],
  4: ['tanker'],
};

export type Ship = {
  /** Level.ships dizisindeki indeks. Dizi çıkış sırasındadır: ships[0] = S1. */
  id: number;
  x: number; // baş hücre
  y: number;
  len: ShipLen;
  dir: Dir; // baktığı yön; gövde başın tersi yönde uzanır
  kind: ShipKind;
  /** Bağlı gemi çifti: aynı sayıyı taşıyan iki gemi birlikte çıkar. Yoksa bağsız. Sayı aynı zamanda renk indeksidir. */
  pair?: number;
  /**
   * Gizli ("?") levellerde: yönü gizli gemi (hidden.ts takvimi). Yön, geminin kapalı yola ilk dokunuşunda
   * (ya da çıkarken) görünür olur. Bulmacanın çözümünü değiştirmez, sadece bilgiyi saklar.
   */
  hidden?: boolean;
};

export type Rock = { x: number; y: number };

export type Level = {
  levelNo: number;
  size: number; // kare ızgara
  ships: Ship[]; // çıkış sırasına göre: S1, S2, ... SN
  rocks: Rock[];
  difficulty: number;
  seed: number;
  generatorVersion: number;
};

export type LevelParams = {
  levelNo: number;
  size: number;
  shipCount: number;
  /** Tekrarlı olabilir; tekrar sayısı o uzunluğun ağırlığıdır. */
  lens: ShipLen[];
  rocks: number;
  targetScore: number;
  /** 0 = bağımlılık üretme (kolay), 1 = çok üret (zor) */
  cutBias: number;
  /**
   * Zor mod (level > 10): baştan çıkabilen gemi oranı hedefi (0.1 = gemilerin %10'u).
   * Tanımlıysa generator serbest sayısını bu hedefe yönlendirir ve tahtadaki boşlukları doldurur.
   */
  freeFrac?: number;
  /** Zor mod: kenardan dışarı bakan (asla kapanamayan) gemi sayısı için yumuşak üst sınır. */
  edgeMax?: number;
  /** Zor mod: hedef zincir derinliği = depthFrac × gemi sayısı. */
  depthFrac?: number;
  /** Zor mod: en iyi tahtayı seçmek için deneme sayısı (yoksa varsayılan). Sadece zor/patron levellerde verilir. */
  tries?: number;
};
