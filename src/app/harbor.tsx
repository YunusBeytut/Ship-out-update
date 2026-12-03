import { MenuButton } from '@/components/ui/MenuButton';
import { Screen } from '@/components/ui/Screen';
import { useT, type TranslationKey } from '@/i18n';
import { haptic } from '@/services/haptics';
import { buyRemoveAds, buyStarPack, REMOVE_ADS_SKU, useAdsStore } from '@/services/iap';
import { useAccessoryStore } from '@/harbor/accessoryStore';
import { useHarborStore } from '@/harbor/harborStore';
import { ACCESSORIES } from '@/state/accessories';
import { buyConsumable, CONSUMABLES } from '@/state/consumables';
import { HARBORS } from '@/state/harbors';
import { useRouter } from 'expo-router';
import { useRef, useState, type ReactNode } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

// Görselin üstten ne kadarı gösterilsin: 0.5 = üst yarı (alt yarı düz deniz).
// Limanın alt kısmı kesiliyorsa büyüt (0.55), fazla deniz görünüyorsa küçült (0.45).
const VISIBLE_PART = 0.5;
// Yana kayan kartların genişliği (px). Büyütürsen ekranda daha az kart görünür.
const CARD_WIDTH = 190;
// Yıldız ve reklam kaldırma kartlarının genişliği (px): diğer kartlardan biraz dar.
const STORE_CARD_WIDTH = 150;
// Aksesuar kartlarında görselin kutu yüksekliği ve görsel boyutu (px).
const ACC_THUMB_HEIGHT = 130;
const ACC_IMAGE_SIZE = 96;
// Listeyi ekran kenarlarına kadar taşırır: kartlar sağda yarıda kesilmez, ekran kenarında kayarak kaybolur.
// Screen'in yatay boşluğundan büyük olması yeterli (tam eşit olması gerekmez); ilk kartın soldaki hizası değişmez.
const EDGE = 40;
// Liste ekranın altına kadar uzanır, Back butonu üstüne biner. Kartlar butonun altından kayıp geçer, kesilmez.
// BLEED: listenin Screen'in alt boşluğuna taşan kısmı. BACK_SPACE: butonun kapladığı yükseklik (son kart butonun üstüne çıkabilsin).
const BLEED = 40;
const BACK_SPACE = 90;

// Gerçek parayla satılan yıldız paketleri. Ürün ID'leri Play Console'dakiyle ve iap.ts'deki STAR_PACKS ile aynı olmalı.
const STAR_PACK_ITEMS: { sku: string; stars: number; nameKey: TranslationKey; best?: boolean }[] = [
  { sku: 'stars_500', stars: 500, nameKey: 'shop.stars500' },
  { sku: 'stars_1500', stars: 1500, nameKey: 'shop.stars1500', best: true },
];

// Bir mağaza kartının ortak biçimi: arka planlar, aksesuarlar, ipucu/çevirme ve yıldız paketleri aynı kartla çizilir.
type StoreItem = {
  id: string;
  nameKey: TranslationKey;
  price: number;
  /** Verilirse düğmede "⭐ fiyat" yerine bu yazılır (gerçek para fiyatı için). */
  priceLabel?: string;
  /** Verilirse kartın köşesinde küçük bir rozet çıkar (ör. EN AVANTAJLI). */
  badgeKey?: TranslationKey;
  /** Seçili durumda düğmede "SEÇİLİ" yerine bu yazılır (ör. SATIN ALINDI). */
  selectedLabelKey?: TranslationKey;
  /** true: yıldız yetmezken düğme pasif olmaz, basınca "yıldız yetmiyor" uyarısı çıkar. */
  promptStars?: boolean;
  thumb: ReactNode;
  isOwned: boolean;
  isSelected: boolean;
  /** true: seçili kart tekrar basılınca kapanır (aksesuar; aynı anda tek aksesuar seçili olur). false: seçili kart pasif (arka plan). */
  toggleable: boolean;
  onSelect: () => void;
  /** Satın alır; başarılıysa true. Mağaza (gerçek para) satın almalarında false döner, sonuç iap.ts'den gelir. */
  onBuy: () => boolean;
};

type Category = { id: string; titleKey: TranslationKey; items: StoreItem[]; /** Verilirse bu kategorinin kartları bu genişlikte olur. */ cardWidth?: number };

// Görselin tam genişliği kutuya sığar, yükseklik gerçek orandan hesaplanır (hepsi piksel).
// Resim büyütülmez; sadece alt kısmı kırpılır.
function Thumb({ source }: { source: number }) {
  const [w, setW] = useState(0);
  const info = Image.resolveAssetSource(source);
  const ratio = info && info.width && info.height ? info.width / info.height : 9 / 20;
  const fullH = w / ratio;
  return (
    <View
      style={[s.thumbWrap, { height: fullH * VISIBLE_PART }]}
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
    >
      {w > 0 ? (
        <Image
          source={source}
          style={{ position: 'absolute', left: 0, top: 0, width: w, height: fullH }}
          resizeMode="stretch"
        />
      ) : null}
    </View>
  );
}

// Aksesuar önizlemesi: su renginde zemin üzerinde ortalanmış görsel.
function AccessoryThumb({ source }: { source: number }) {
  return (
    <View style={s.accThumb}>
      <Image source={source} style={s.accImage} resizeMode="contain" />
    </View>
  );
}

// İpucu / çevirme / yıldız paketi önizlemesi: renkli zemin üzerinde büyük emoji ve miktar.
function EmojiThumb({
  emoji,
  label,
  color,
  small,
}: {
  emoji: string;
  label: string;
  color: string;
  /** Küçük kart: daha alçak kutu ve daha küçük emoji/yazı. */
  small?: boolean;
}) {
  return (
    <View style={[s.accThumb, small && s.accThumbSmall, { backgroundColor: color }]}>
      <Text style={[s.emoji, small && s.emojiSmall]}>{emoji}</Text>
      <Text style={[s.emojiLabel, small && s.emojiLabelSmall]}>{label}</Text>
    </View>
  );
}

// Liman mağazası (/harbor rotası): kategoriler alt alta, her kategorinin ürünleri yana kayar.
// Seçilen liman Water bileşeni üzerinden menüde ve oyunda arka plan olur.
// Aksesuarlar satın alınıp seçilirse oyunda görünür.
// İpucu/çevirme paketleri yıldızla, yıldız paketleri gerçek parayla (Google Play) satın alınır.
export default function Harbor() {
  const router = useRouter();
  const t = useT();
  const stars = useHarborStore((s) => s.stars);
  const owned = useHarborStore((s) => s.owned);
  const selected = useHarborStore((s) => s.selected);
  const buy = useHarborStore((s) => s.buy);
  const select = useHarborStore((s) => s.select);

  const accOwned = useAccessoryStore((s) => s.owned);
  const accEquipped = useAccessoryStore((s) => s.equipped);
  const buyAccessory = useAccessoryStore((s) => s.buy);
  const toggleAccessory = useAccessoryStore((s) => s.toggle);

  // Mağazadan gelen fiyatlar (SKU → "₺34,99" gibi). Gelene kadar "…" görünür.
  const prices = useAdsStore((s) => s.prices);
  const adsRemoved = useAdsStore((s) => s.adsRemoved);

  // "Yıldız yetmiyor" uyarısındaki "Yıldız al" düğmesi listeyi yıldız paketlerinin olduğu kategoriye kaydırır.
  // Tip bilerek gevşek: ScrollView ref tipi, projedeki @types/react ve react-native sürümlerine göre derleme hatası verebiliyor.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const listRef = useRef<any>(null);
  const starsSectionY = useRef(0);
  const askForStars = () => {
    Alert.alert(t('shop.notEnoughTitle'), t('shop.notEnoughBody'), [
      { text: t('common.dismiss'), style: 'cancel' },
      {
        text: t('shop.getStars'),
        onPress: () => listRef.current?.scrollTo({ y: starsSectionY.current, animated: true }),
      },
    ]);
  };

  // Mağaza kategorileri. Yeni kategori eklemek için listeye bir satır ekle (başlık anahtarı en.json/tr.json'da olmalı).
  const categories: Category[] = [
    {
      id: 'backgrounds',
      titleKey: 'harbor.catBackgrounds',
      items: HARBORS.map((h) => ({
        id: h.id,
        nameKey: h.nameKey,
        price: h.price,
        thumb: <Thumb source={h.source} />,
        isOwned: owned.includes(h.id),
        isSelected: selected === h.id,
        toggleable: false,
        onSelect: () => select(h.id),
        onBuy: () => buy(h.id),
      })),
    },
    {
      id: 'accessories',
      titleKey: 'harbor.catAccessories',
      items: ACCESSORIES.map((a) => ({
        id: a.id,
        nameKey: a.nameKey,
        price: a.price,
        thumb: <AccessoryThumb source={a.source} />,
        isOwned: accOwned.includes(a.id),
        isSelected: accEquipped === a.id,
        toggleable: true,
        onSelect: () => toggleAccessory(a.id),
        onBuy: () => buyAccessory(a.id),
      })),
    },
    {
      id: 'supplies',
      titleKey: 'harbor.catSupplies',
      items: CONSUMABLES.map((c) => ({
        id: c.id,
        nameKey: c.nameKey,
        price: c.price,
        promptStars: true,
        thumb: (
          <EmojiThumb
            emoji={c.kind === 'hints' ? '💡' : '🔄'}
            label={`+${c.amount}`}
            color={c.kind === 'hints' ? '#2EA6A0' : '#7B5CD6'}
          />
        ),
        // Tüketilebilir: asla "sahip olundu" olmaz, her zaman tekrar alınabilir.
        isOwned: false,
        isSelected: false,
        toggleable: false,
        onSelect: () => {},
        onBuy: () => buyConsumable(c.id),
      })),
    },
    {
      id: 'stars',
      titleKey: 'harbor.catStars',
      cardWidth: STORE_CARD_WIDTH,
      items: [
        // Reklam kaldırma başta; satın alınmışsa kart yeşil ve pasif görünür (seçili kart gibi).
        {
          id: REMOVE_ADS_SKU,
          nameKey: 'menu.removeAds',
          price: 0,
          priceLabel: prices[REMOVE_ADS_SKU] ?? '…',
          selectedLabelKey: 'shop.purchased',
          thumb: <EmojiThumb small emoji="🚫" label="ADS" color="#D6455D" />,
          isOwned: false,
          isSelected: adsRemoved,
          toggleable: false,
          onSelect: () => {},
          onBuy: () => {
            void buyRemoveAds();
            return false;
          },
        },
        ...STAR_PACK_ITEMS.map((p) => ({
          id: p.sku,
          nameKey: p.nameKey,
          price: 0,
          priceLabel: prices[p.sku] ?? '…',
          badgeKey: p.best ? ('shop.bestValue' as TranslationKey) : undefined,
          thumb: <EmojiThumb small emoji="⭐" label={`${p.stars}`} color="#E8A317" />,
          isOwned: false,
          isSelected: false,
          toggleable: false,
          onSelect: () => {},
          // Satın alma Google Play ekranında olur; teslim iap.ts'de yapılır. Burada haptic çalmasın diye false döner.
          onBuy: () => {
            void buyStarPack(p.sku);
            return false;
          },
        })),
      ],
    },
  ];

  return (
    <Screen title={t('harbor.title')} subtitle={`⭐ ${stars}`} hideLogo>
      <View style={s.body}>
      <ScrollView
        ref={listRef}
        style={s.list}
        contentContainerStyle={s.listContent}
        showsVerticalScrollIndicator={false}
      >
        {categories.map((cat) => (
          <View
            key={cat.id}
            style={s.section}
            onLayout={(e) => {
              if (cat.id === 'stars') starsSectionY.current = e.nativeEvent.layout.y;
            }}
          >
            <View style={s.sectionHead}>
              <Text style={s.sectionTitle}>{t(cat.titleKey)}</Text>
            </View>
            <ScrollView
              horizontal
              nestedScrollEnabled
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={s.row}
            >
              {cat.items.map((h) => {
                const canBuy = stars >= h.price;
                const label = h.isSelected
                  ? t(h.selectedLabelKey ?? 'harbor.selected')
                  : h.isOwned
                    ? t('harbor.select')
                    : (h.priceLabel ?? `⭐ ${h.price}`);
                const bg = h.isSelected ? '#2EB872' : h.isOwned ? '#FFB020' : canBuy ? '#8E2DE2' : '#5C7A8C';
                const disabled = (h.isSelected && !h.toggleable) || (!h.isOwned && !canBuy && !h.promptStars);
                return (
                  <View
                    key={h.id}
                    style={[s.card, cat.cardWidth ? { width: cat.cardWidth } : null, h.isSelected && s.cardSelected]}
                  >
                    {h.thumb}
                    {h.badgeKey ? (
                      <View style={s.badge}>
                        <Text style={s.badgeText}>{t(h.badgeKey)}</Text>
                      </View>
                    ) : null}
                    <Text style={s.name} numberOfLines={1}>
                      {t(h.nameKey)}
                    </Text>
                    <Pressable
                      disabled={disabled}
                      onPress={() => {
                        if (h.isOwned) h.onSelect();
                        else if (!canBuy && h.promptStars) {
                          askForStars();
                          return;
                        } else if (!h.onBuy()) return;
                        haptic.medium();
                      }}
                      style={({ pressed }) => [s.btn, { backgroundColor: bg }, pressed && { opacity: 0.8 }]}
                    >
                      <Text style={s.btnText}>{label}</Text>
                    </Pressable>
                  </View>
                );
              })}
            </ScrollView>
          </View>
        ))}
      </ScrollView>
      {/* Back butonu listenin üstünde durur; boş yerlere dokunuş listeye geçer. */}
      <View style={s.backWrap} pointerEvents="box-none">
        <MenuButton variant="secondary" label={t('common.back')} onPress={() => router.back()} />
      </View>
      </View>
    </Screen>
  );
}

const s = StyleSheet.create({
  body: { flex: 1 },
  list: { flex: 1, marginHorizontal: -EDGE, marginBottom: -BLEED },
  listContent: { gap: 16, paddingTop: 8, paddingBottom: BACK_SPACE + BLEED },
  backWrap: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  section: { gap: 8 },
  sectionHead: {
    alignSelf: 'flex-start',
    marginLeft: EDGE,
    paddingHorizontal: 16,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: '#0B3C5D',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.35)',
    borderBottomWidth: 4,
    borderBottomColor: '#06263D',
  },
  sectionTitle: { color: '#FFE9C7', fontSize: 15, fontWeight: '900', letterSpacing: 0.4 },
  row: { gap: 12, paddingHorizontal: EDGE },
  card: {
    width: CARD_WIDTH,
    borderRadius: 16,
    padding: 6,
    backgroundColor: '#0B3C5D',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.35)',
    borderBottomWidth: 4,
    borderBottomColor: '#06263D',
  },
  cardSelected: {
    borderColor: '#2EB872',
    borderBottomColor: '#1C7A4C',
  },
  thumbWrap: {
    width: '100%',
    borderRadius: 10,
    overflow: 'hidden',
  },
  accThumb: {
    width: '100%',
    height: ACC_THUMB_HEIGHT,
    borderRadius: 10,
    backgroundColor: '#1E8FE6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  accImage: { width: ACC_IMAGE_SIZE, height: ACC_IMAGE_SIZE },
  accThumbSmall: { height: 92 },
  emoji: { fontSize: 44 },
  emojiSmall: { fontSize: 32 },
  emojiLabel: { color: '#FFFFFF', fontSize: 24, fontWeight: '900', marginTop: 2 },
  emojiLabelSmall: { fontSize: 18 },
  badge: {
    position: 'absolute',
    top: 12,
    left: 12,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: '#FF4D4F',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  badgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900', letterSpacing: 0.3 },
  name: {
    color: '#FFE9C7',
    fontSize: 15,
    fontWeight: '800',
    textAlign: 'center',
    marginTop: 8,
  },
  btn: {
    marginTop: 6,
    paddingVertical: 8,
    borderRadius: 12,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  btnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '900' },
});