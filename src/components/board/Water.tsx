import {
  Canvas,
  ImageShader,
  LinearGradient,
  Rect,
  Shader,
  Skia,
  useImage,
  vec,
} from '@shopify/react-native-skia';
import { useRef, type ComponentRef } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { useDerivedValue, useFrameCallback, useSharedValue } from 'react-native-reanimated';
import { useHarborStore } from '@/harbor/harborStore';
import { harborById } from '@/state/harbors';
import { regionThemeFor } from '@/constants/regions';
import { EPOCH, MAX_RIPPLES, MAX_WAKES, rippleData, setWaterOrigin, wakeData } from './ripples';

/**
 * Tam ekran arka plan: resim + sadece SU kısmına hareket. Liman, fener, iskele sabit kalır.
 * Gemiler çıkarken suda 3B görünümlü dalgalar oluşur (ripples.ts).
 *
 * Kullanım: game.tsx'te kök View'ın ilk çocuğu olarak <Water />.
 * Resim: seçili limandan gelir (harborStore.selected, katalog: src/state/harbors.ts).
 * İstenirse `source` prop'u ile bu seçim ezilebilir.
 *
 * Maske: "mavi - kırmızı" farkı büyük pikseller su sayılır. Kıyıda hareket sızıyorsa
 * MASK_LO / MASK_HI değerlerini yükselt, DEBUG_MASK = 1.0 yapıp maskeyi gözle kontrol et.
 *
 * Gemi dalgası, bir damla suya düşmüş gibi evrilir:
 *   1. Yavaşça büyür (genlik yükselir), 2. yayılırken genişler, dalga boyu uzar ve zayıflar,
 *   3. merkez bir süre sallanır (sönümlü), 4. her şey yumuşakça sıfıra iner: su düzleşir.
 * Ayar noktaları (shader başında):
 *   RING_MAX / RING_TIME  dalganın büyüklüğü (px) ve toplam süresi (sn).
 *   RING_SOFT     dalga genişliği (büyük = daha yumuşak ve geniş).
 *   RIPPLE_K      dalga sıklığı (büyük = daha çok tepe).
 *   CORE_GAIN / CORE_FREQ  merkezdeki sönümlü sallanmanın gücü ve hızı.
 *   NORMAL_SCALE  eğimin dikliği (derinlik hissi).
 *   SHADE_GAIN    yamaçların aydınlık/karanlık farkı (3B hissinin ana ayarı).
 *   SPEC_GAIN / SPEC_POW  yumuşak parıltı gücü / genişliği (küçük POW = geniş).
 *   CREST_GAIN    tepelerdeki açık iz.
 *   REFRACT_AMP   yamaçların arkadaki resmi kaydırması (px).
 *
 * PERFORMANS (görünümü değiştirmez):
 *   - Shader suda olmayan pikseller (liman, iskele) için hemen çıkar.
 *   - Dalga yokken ışıklandırma hesabı atlanır (sonuç zaten sıfırdı).
 *   - Ekran yenileme hızı düşükse su kendiliğinden 30 kare/sn'ye iner (aşağıdaki sabitler).
 */

/** Su animasyonu bir kare çizmek için en az bu kadar ms bekler. 0 = her ekran karesi. */
const FRAME_MS_FULL = 0;
/** Yavaş cihazlarda: 33 ms = saniyede 30 kare. Su yavaş aktığı için gözle fark edilmez. */
const FRAME_MS_LOW = 33;
/** Cihaz yavaşsa otomatik düşük moda geç. Kapatmak için false. */
const AUTO_LOW = true;
/** Test için: true yapınca her cihazda 30 kare/sn'de çalışır (eski cihazı taklit etmek için). */
const FORCE_LOW = false;
/** Kare aralığı bu değerden (ms) uzunsa o kare "yavaş" sayılır: 24 ms ≈ 42 kare/sn altı. */
const SLOW_FRAME_MS = 24;
/** Bu kadar yavaş kare birikirse düşük moda geçilir (≈ 1,5 sn). */
const SLOW_FRAMES_TO_LOW = 45;

const WATER_SHADER = `
uniform shader image;
uniform float time;
uniform float region;
uniform float2 resolution;
uniform float4 rip[${MAX_RIPPLES}];
uniform float4 wa[${MAX_WAKES}];
uniform float4 wb[${MAX_WAKES}];

const float WAVE_AMP = 2.6;
const float GLINT_GAIN = 0.07;
const float RIPPLE_GAIN = 0.018;
const float SPEED = 0.7;
const float RING_MAX = 230.0;
const float RING_TIME = 2.8;
const float RING_SOFT = 1.0;
const float RIPPLE_K = 0.09;
const float MINI_SIZE = 0.22;
const float CORE_GAIN = 2.5;
const float CORE_FREQ = 6.0;
const float REFRACT_AMP = 55.0;
const float NORMAL_SCALE = 7.0;
const float SHADE_GAIN = 0.30;
const float SPEC_GAIN = 0.28;
const float SPEC_POW = 14.0;
const float CREST_GAIN = 0.10;
const float WAKE_TM = 0.48;
const float WAKE_LMAX = 130.0;
const float WAKE_GAIN = 1.1;
const float WAKE_FOAM = 0.5;
const float WAKE_LIFE = 4.5;
const float MASK_LO = 0.22;
const float MASK_HI = 0.42;
const float DEBUG_MASK = 0.0;

float hash(float2 p) {
  float3 p3 = fract(float3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float noise(float2 p) {
  float2 i = floor(p);
  float2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + float2(1.0, 0.0));
  float c = hash(i + float2(0.0, 1.0));
  float d = hash(i + float2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float waterMask(half4 c) {
  return smoothstep(MASK_LO, MASK_HI, float(c.b) - float(c.r));
}

float ovalMask(float2 p, float2 center, float2 radius) {
  float d = length((p - center) / radius);
  return 1.0 - smoothstep(0.88, 1.0, d);
}

float segmentDistance(float2 p, float2 a, float2 b) {
  float2 ab = b - a;
  float u = clamp(dot(p - a, ab) / max(dot(ab, ab), 0.000001), 0.0, 1.0);
  return length(p - (a + u * ab));
}

// Geminin V şeklindeki izi. A = (başlangıç x, y, zaman, güç), B = (yön x, yön y, yol uzunluğu, -).
// Gemi yolda (a ekseni) kare kare ilerler; yolun her noktası geminin oradan geçtiği anda (te) bir bozulma
// bırakır ve bozulma yanlara (b ekseni) yayılır. Eski noktaların bozulması daha çok yayılmış olduğu için
// kollar gemiden uzaklaştıkça açılır: V. Kollar yayıldıkça genişler, yumuşar ve söner.
// Dönüş: x = yükseklik, y = köpük.
float2 wakeEval(float2 p, float4 A, float4 B) {
  float age = time - A.z;
  float2 rel = p - A.xy;
  float a = dot(rel, B.xy);
  float b = dot(rel, float2(-B.y, B.x));
  float total = B.z;
  float u = clamp(age / WAKE_TM, 0.0, 1.0);
  float sNow = total * u * u;
  if (age <= 0.0 || a < -20.0 || a > sNow + 10.0) {
    return float2(0.0);
  }
  float ac = clamp(a, 0.0, total);
  float te = WAKE_TM * sqrt(ac / total);
  float ageE = max(age - te, 0.0);
  // Yanlara yayılma doyar: kollar sonsuza açılmaz, gittikçe yavaşlar.
  float L = WAKE_LMAX * (1.0 - exp(-2.2 * ageE));
  float dte = WAKE_TM * 0.5 / sqrt(max(ac, 6.0) * total);
  float slope = WAKE_LMAX * 2.2 * exp(-2.2 * ageE) * dte;
  float dperp = (abs(b) - L) / sqrt(1.0 + slope * slope);
  float w = 9.0 + 22.0 * clamp(ageE / 2.5, 0.0, 1.0);
  float arm = exp(-(dperp / w) * (dperp / w));
  float ends = smoothstep(-20.0, 10.0, a) * (1.0 - smoothstep(sNow - 30.0, sNow + 10.0, a));
  float rise = smoothstep(0.0, 0.12, age);
  float decay = 1.0 - smoothstep(1.2, 3.6, age);
  float amp = rise * decay * decay * exp(-ageE * 0.8) * A.w * WAKE_GAIN;
  // Kollar boyunca yumuşak tepeler (düz çizgi gibi durmasın).
  float scallop = 0.75 + 0.25 * sin(a * 0.11 - ageE * 3.0);
  // Orta hat: pervanenin açtığı hafif çukur, kollar arasında kalan karışık su.
  float cw = 16.0 + 10.0 * ageE;
  float trough = 0.30 * exp(-(b / cw) * (b / cw));
  float h = amp * ends * (arm * scallop - trough);
  float foam = amp * ends * (0.55 * exp(-(dperp / (w * 0.55)) * (dperp / (w * 0.55)))
                            + 0.7 * exp(-(b / 12.0) * (b / 12.0)));
  return float2(h, foam);
}

half4 main(float2 xy) {
  float t = time * SPEED;
  half4 c0 = image.eval(xy);
  float m0 = waterMask(c0);

  if (DEBUG_MASK > 0.5) {
    return half4(half3(m0), 1.0);
  }

  // Su olmayan piksel (liman, fener, iskele): aşağıdaki her terim m0 ile çarpılıyor ve kırılma
  // karışımı da m0'a bağlı, yani sonuç zaten bu resim rengidir. Pahalı hesaba hiç girme.
  if (m0 < 0.002) {
    return half4(c0.rgb, 1.0);
  }

  // Sürekli dalga: örnekleme noktasını hafifçe kaydır.
  float2 off = float2(
    sin(xy.y * 0.045 + t * 1.3) + 0.5 * sin(xy.y * 0.11 - t * 0.9),
    0.7 * cos(xy.x * 0.040 + t * 1.1) + 0.4 * sin(xy.x * 0.09 + t * 0.8)
  ) * WAVE_AMP;

  // Gemi dalgaları. Her olay bir YÜKSEKLİK (H) ve eğim (G) üretir; eğimden normal çıkarılıp ışıklandırılır.
  float H = 0.0;
  float2 G = float2(0.0);
  bool hit = false; // bu pikselde herhangi bir gemi dalgası/izi var mı
  for (int i = 0; i < ${MAX_RIPPLES}; i++) {
    float age = time - rip[i].z;
    if (age > 0.0 && age < RING_TIME + 0.9) {
      float2 dv = xy - rip[i].xy;
      float d = length(dv);
      float2 dir = dv / max(d, 1.0);
      float str = rip[i].w;
      // Negatif güç = ördeğin minik halkası: aynı dalga, çok daha küçük ve ince (MINI_SIZE).
      float sz = 1.0;
      if (str < 0.0) {
        str = -str;
        sz = MINI_SIZE;
      }
      float maxR = RING_MAX * (0.5 + 0.5 * str) * sz;

      // Yayılan dalga treni: 3 paket, her biri biraz geriden gelir (tek halka yerine su gibi çoklu dalga).
      for (int k = 0; k < 3; k++) {
        float a = age - float(k) * 0.28;
        if (a > 0.0 && a < RING_TIME) {
          float p = a / RING_TIME;
          // Yayılma yavaşlar (dalga ilerledikçe hızını kaybeder).
          float r = maxR * (1.0 - pow(1.0 - p, 1.6));
          // Yavaşça yükselir (gemi suyu iter), sonra yumuşakça sönüp sıfıra iner.
          float rise = smoothstep(0.0, 0.22, p);
          float decay = 1.0 - smoothstep(0.25, 1.0, p);
          float spread = 1.0 / sqrt(1.0 + r / (60.0 * sz)); // dairesel yayılmada enerji seyrelir
          float fade = rise * decay * decay * spread * (1.0 - 0.32 * float(k)) * str * 2.2;
          // Dalga yayıldıkça zarf genişler, dalga boyu uzar: şekil sürekli evrilir, aynı kalmaz.
          float width = mix(26.0, 85.0, p) * RING_SOFT * sz;
          float e = (d - r) / width;
          if (abs(e) < 3.2) {
            float env = exp(-e * e);
            float K = RIPPLE_K * mix(1.0, 0.55, p) / sz;
            float ph = (r - d) * K;
            float s = sin(ph);
            H += s * env * fade;
            G += dir * (fade * env * (-K * cos(ph) - s * 2.0 * e / width));
            hit = true;
          }
        }
      }

      // Merkez: su çökünce sönümlü olarak aşağı yukarı sallanır (damla düşünce ortada kalan kıpırtı).
      float sigma = mix(30.0, 75.0, clamp(age / RING_TIME, 0.0, 1.0)) * sz;
      if (d < sigma * 3.0) {
        float osc = cos(age * CORE_FREQ) * exp(-age * 1.5) * smoothstep(0.0, 0.18, age);
        float g = exp(-(d / sigma) * (d / sigma));
        float amp = osc * str * CORE_GAIN;
        H += amp * g;
        G += dir * (amp * g * (-2.0 * d / (sigma * sigma)));
        hit = true;
      }
    }
  }
  // Gemi izleri (V). Yükseklik farkından eğim bulunur (sonlu fark), halka dalgalarıyla aynı ışıklandırmayı paylaşır.
  float foamW = 0.0;
  for (int j = 0; j < ${MAX_WAKES}; j++) {
    float4 A = wa[j];
    float4 B = wb[j];
    float wAge = time - A.z;
    if (wAge > 0.0 && wAge < WAKE_LIFE) {
      float2 rel = xy - A.xy;
      float pa = dot(rel, B.xy);
      float pb = dot(rel, float2(-B.y, B.x));
      if (abs(pb) < WAKE_LMAX + 70.0 && pa > -30.0 && pa < B.z + 20.0) {
        float2 v0 = wakeEval(xy, A, B);
        float hx = wakeEval(xy + float2(1.5, 0.0), A, B).x;
        float hy = wakeEval(xy + float2(0.0, 1.5), A, B).x;
        H += v0.x;
        G += float2(hx - v0.x, hy - v0.x) / 1.5;
        foamW += v0.y;
        hit = true;
      }
    }
  }

  // Kırılma: yamaçlar arkadaki resmi eğime göre kaydırır (suyun içinde mercek gibi).
  off -= G * REFRACT_AMP;

  half4 cd = image.eval(xy + off);
  float m1 = waterMask(cd);
  // Kaydırılan nokta kıyıya/limana denk gelirse oradaki rengi suya karıştırma.
  float k2 = m0 * m1;
  half4 col = mix(c0, cd, half(k2));
  float3 rgb = float3(col.rgb);

  float aspect = resolution.x / max(resolution.y, 1.0);
  float2 uv = xy / resolution;
  float2 p = float2(uv.x * aspect, uv.y);
  float3 tint = region < 0.5 ? float3(0.10, 0.43, 0.58)
             : region < 1.5 ? float3(0.37, 0.75, 0.82)
             : region < 2.5 ? float3(0.08, 0.57, 0.39)
             : region < 3.5 ? float3(0.04, 0.12, 0.34)
             : float3(0.38, 0.51, 0.57);
  rgb = mix(rgb, rgb * 0.48 + tint * 0.52, m0 * 0.64);

  if (region > 0.5 && region < 1.5) {
    float ice = max(ovalMask(p, float2(aspect * 0.22, 0.72), float2(0.04, 0.02)),
                    ovalMask(p, float2(aspect * 0.72, 0.62), float2(0.03, 0.016)));
    rgb = mix(rgb, float3(0.82, 0.97, 1.0), ice * m0);
  } else if (region > 1.5 && region < 2.5) {
    float2 island = float2(aspect * 0.28, 0.70);
    float sand = ovalMask(p, island, float2(0.055, 0.025)) * m0;
    float land = ovalMask(p, island, float2(0.04, 0.018)) * m0;
    float palm = 1.0 - smoothstep(0.002, 0.004,
      segmentDistance(p, island + float2(0.0, -0.006), island + float2(0.0, -0.045)));
    float fronds = max(
      1.0 - smoothstep(0.002, 0.004, segmentDistance(p, island + float2(0.0, -0.045), island + float2(-0.02, -0.052))),
      1.0 - smoothstep(0.002, 0.004, segmentDistance(p, island + float2(0.0, -0.045), island + float2(0.02, -0.052)))
    );
    rgb = mix(rgb, float3(0.87, 0.72, 0.42), sand);
    rgb = mix(rgb, float3(0.17, 0.48, 0.27), land);
    rgb = mix(rgb, float3(0.12, 0.35, 0.19), palm * m0);
    rgb = mix(rgb, float3(0.21, 0.55, 0.30), fronds * m0);
  } else if (region > 2.5 && region < 3.5) {
    float2 lamp1 = p - float2(aspect * 0.22, 0.62);
    float2 lamp2 = p - float2(aspect * 0.72, 0.72);
    float2 lamp3 = p - float2(aspect * 0.88, 0.50);
    float glow = (exp(-dot(lamp1, lamp1) * 5200.0)
                + exp(-dot(lamp2, lamp2) * 5200.0)
                + exp(-dot(lamp3, lamp3) * 5200.0)) * m0;
    rgb += float3(1.0, 0.65, 0.24) * glow * 0.35;
  } else if (region > 3.5) {
    float fog = smoothstep(0.48, 0.82, noise(xy / 190.0 + float2(t * 0.025, 0.0))) * 0.3 * m0;
    rgb = mix(rgb, float3(0.72, 0.81, 0.84), fog);
  }

  // Işık lekeleri ve ince dalga gölgesi, sadece suda.
  float n = noise(xy / 75.0 + float2(t * 0.20, -t * 0.12));
  float glint = pow(smoothstep(0.60, 0.92, n), 2.0) * GLINT_GAIN;
  float ripple = sin((xy.x * 0.6 + xy.y) * 0.05 + t * 1.6) * RIPPLE_GAIN;
  rgb += float3(0.55, 0.9, 1.0) * glint * m0;
  rgb += float3(ripple) * m0;

  // Dalga ışığı ve iz köpüğü: sadece bu pikselde dalga varsa. Düz suda (G = 0, H = 0) üçü de
  // matematiksel olarak sıfır çıkıyordu, o yüzden atlamak görüntüyü değiştirmez.
  if (hit) {
    // Sol üstten gelen ışık (gemi gölgeleriyle aynı yön).
    float3 nrm = normalize(float3(-G * NORMAL_SCALE, 1.0));
    float3 Ldir = normalize(float3(-0.5, -0.6, 0.65));
    float3 Hv = normalize(Ldir + float3(0.0, 0.0, 1.0));
    float shade = dot(nrm, Ldir) - Ldir.z;
    float spec = max(pow(max(dot(nrm, Hv), 0.0), SPEC_POW) - pow(Hv.z, SPEC_POW), 0.0);
    float crest = smoothstep(0.55, 0.95, H) * CREST_GAIN;
    float3 waveLight = float3(shade * SHADE_GAIN)
                     + float3(0.85, 0.97, 1.0) * spec * SPEC_GAIN
                     + float3(crest);
    rgb += waveLight * m0;
    // İz köpüğü: kol tepelerinde ve orta hatta yumuşak beyaz.
    rgb += float3(0.92, 0.98, 1.0) * clamp(foamW, 0.0, 1.0) * WAKE_FOAM * m0;
  }

  return half4(half3(clamp(rgb, 0.0, 1.0)), 1.0);
}
`;

const effect = Skia.RuntimeEffect.Make(WATER_SHADER);
if (!effect) {
  console.warn('Water: shader derlenemedi, resim hareketsiz çizilecek.');
}

const FALLBACK_WATER_COLORS: string[][] = [
  ['#0A66D8', '#00DDFF'],
  ['#397D9B', '#D6FAFF'],
  ['#087F64', '#5DF4B0'],
  ['#061434', '#223A81'],
  ['#637F8A', '#C0D3D7'],
];

type Props = { source?: number | string; levelNo?: number };

/** Tam ekran resimli, suyu hareketli arka plan. Dokunmayı yutmaz. */
export function Water({ source, levelNo = 1 }: Props) {
  const { width, height } = useWindowDimensions();
  const selected = useHarborStore((s) => s.selected);
  const image = useImage(source ?? harborById(selected).source);
  const rootRef = useRef<ComponentRef<typeof View>>(null);
  const region = regionThemeFor(levelNo);

  // Zaman: duvar saatinden okunur. Dalgaların başlangıç zamanı (ripples.ts) de aynı saatten
  // damgalanır, yani iki taraf aynı tabanı kullanır ve aralarında sapma olmaz.
  const time = useSharedValue((Date.now() - EPOCH) / 1000);

  // Kare sınırı: 0 = her ekran karesinde çiz. Cihaz yavaşsa kendiliğinden FRAME_MS_LOW'a iner.
  // Uniform sadece zaman değişince değiştiği için, zamanı daha seyrek güncellemek = su daha az çizilir.
  const capMs = useSharedValue(FORCE_LOW ? FRAME_MS_LOW : FRAME_MS_FULL);
  const lastDraw = useSharedValue(0);
  const lastFrame = useSharedValue(0);
  const slowFrames = useSharedValue(0);

  useFrameCallback(() => {
    const now = Date.now();
    const dt = now - lastFrame.value;
    lastFrame.value = now;

    // Yavaşlık tespiti: ekran kareleri art arda uzun sürüyorsa (ilk kare ve uzun duraklamalar sayılmaz).
    if (AUTO_LOW && capMs.value === FRAME_MS_FULL && dt > 0 && dt < 200) {
      slowFrames.value = dt > SLOW_FRAME_MS ? slowFrames.value + 1 : Math.max(0, slowFrames.value - 1);
      if (slowFrames.value >= SLOW_FRAMES_TO_LOW) capMs.value = FRAME_MS_LOW;
    }

    // Çizim sınırı: iki kare arası 33 ms'ye yakınsa bir sonraki ekran karesinde çizer (≈30 kare/sn).
    if (now - lastDraw.value >= capMs.value - 2) {
      lastDraw.value = now;
      time.value = (now - EPOCH) / 1000;
    }
  });

  const uniforms = useDerivedValue(() => ({
    time: time.value,
    region,
    resolution: vec(width, height),
    rip: rippleData.value,
    wa: wakeData.value.a,
    wb: wakeData.value.b,
  }));

  // Resim, ekranı dolduracak şekilde ölçeklenir ve ÜSTE hizalanır: kırpılan yer alttaki düz sudur.
  let x = 0;
  let w = width;
  let h = height;
  if (image) {
    const scale = Math.max(width / image.width(), height / image.height());
    w = image.width() * scale;
    h = image.height() * scale;
    x = (width - w) / 2;
  }

  return (
    <View
      ref={rootRef}
      style={[styles.root, { width, height }]}
      pointerEvents="none"
      onLayout={() => rootRef.current?.measureInWindow((px, py) => setWaterOrigin(px, py))}
    >
      <Canvas style={{ width, height }} pointerEvents="none">
        <Rect x={0} y={0} width={width} height={height}>
          {image && effect ? (
            <Shader source={effect} uniforms={uniforms}>
              <ImageShader image={image} fit="fill" x={x} y={0} width={w} height={h} />
            </Shader>
          ) : (
            <LinearGradient start={vec(0, 0)} end={vec(0, height)} colors={FALLBACK_WATER_COLORS[region]} />
          )}
        </Rect>
      </Canvas>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { position: 'absolute', left: 0, top: 0 },
});