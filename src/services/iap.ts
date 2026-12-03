// src/services/iap.ts — RevenueCat (react-native-purchases)
//
// Ürünler (Play Console ve RevenueCat'te AYNI ID'ler):
//   remove_ads  → kalıcı (non-consumable). RevenueCat'te "remove_ads" entitlement'ına bağlanır.
//   stars_500   → tüketilebilir (consumable). Entitlement'a BAĞLANMAZ, RevenueCat'te Consumable işaretlenir.
//   stars_1500  → tüketilebilir (consumable). Entitlement'a BAĞLANMAZ, RevenueCat'te Consumable işaretlenir.
//
// Dışarıya açılan API eskisiyle aynı: useAdsStore, whenAdsStateReady, isAdsRemoved,
// buyRemoveAds, buyStarPack, restorePurchases, useIapManager. Diğer dosyalar değişmeden çalışır.

import { showIapModal } from '@/components/IapModal';
import { useHarborStore } from '@/harbor/harborStore';
import { useT } from '@/i18n';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import Purchases, {
  LOG_LEVEL,
  PURCHASE_TYPE,
  PURCHASES_ERROR_CODE,
  type CustomerInfo,
  type PurchasesStoreProduct,
} from 'react-native-purchases';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

// RevenueCat paneli → Project settings → API keys → Google Play (goog_ ile başlar).
// Bu anahtar "public SDK key"dir, uygulamaya gömülmesi güvenlidir.
const RC_ANDROID_API_KEY = 'goog_ZYbkUyMraDnOsbgtrzSZRemJAwG';

export const REMOVE_ADS_SKU = 'remove_ads';
/** RevenueCat panelinde oluşturacağın entitlement'ın adı. */
const REMOVE_ADS_ENTITLEMENT = 'remove_ads';

/** Yıldız paketi ürün ID'si → verdiği yıldız. */
export const STAR_PACKS: Record<string, number> = {
  stars_500: 500,
  stars_1500: 1500,
};
export const STAR_PACK_SKUS = Object.keys(STAR_PACKS);

const ALL_SKUS = [REMOVE_ADS_SKU, ...STAR_PACK_SKUS];

type AdsState = {
  adsRemoved: boolean; // cihazda saklanır
  price: string | null; // remove_ads fiyatı (saklanmaz)
  productReady: boolean; // remove_ads mağazadan çekildi mi (saklanmaz)
  prices: Record<string, string>; // tüm ürünlerin fiyatı, SKU → fiyat (saklanmaz)
  /** Teslim edilmiş yıldız paketi işlemleri (aynı satın alma iki kez yıldız vermesin). Saklanır. */
  deliveredTx: string[];
  /** Bu cihazda eski yıldız işlemleri "teslim edildi" diye işaretlendi mi. Saklanır. */
  starsBaselined: boolean;
  setAdsRemoved: (v: boolean) => void;
  setStore: (price: string | null, ready: boolean) => void;
  setPrices: (prices: Record<string, string>) => void;
  markDelivered: (ids: string[]) => void;
  setBaselined: () => void;
};

export const useAdsStore = create<AdsState>()(
  persist(
    (set) => ({
      adsRemoved: false,
      price: null,
      productReady: false,
      prices: {},
      deliveredTx: [],
      starsBaselined: false,
      setAdsRemoved: (adsRemoved) => set({ adsRemoved }),
      setStore: (price, productReady) => set({ price, productReady }),
      setPrices: (prices) => set({ prices }),
      markDelivered: (ids) =>
        set((s) => ({ deliveredTx: Array.from(new Set([...s.deliveredTx, ...ids])) })),
      setBaselined: () => set({ starsBaselined: true }),
    }),
    {
      name: 'gemi-ads-state', // eski kayıt korunur: adsRemoved aynen gelir
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({
        adsRemoved: s.adsRemoved,
        deliveredTx: s.deliveredTx,
        starsBaselined: s.starsBaselined,
      }),
    },
  ),
);

// Saklanan durum diskten okunana kadar bekler (ads.ts açılışta kullanır).
export function whenAdsStateReady(): Promise<void> {
  if (useAdsStore.persist.hasHydrated()) return Promise.resolve();
  return new Promise((resolve) => {
    const unsub = useAdsStore.persist.onFinishHydration(() => {
      unsub();
      resolve();
    });
  });
}

// Yıldız bakiyesi diskten okunmadan yıldız eklenirse sonradan üzerine yazılır; o yüzden beklenir.
function whenHarborReady(): Promise<void> {
  const p = useHarborStore.persist;
  if (p.hasHydrated()) return Promise.resolve();
  return new Promise((resolve) => {
    const unsub = p.onFinishHydration(() => {
      unsub();
      resolve();
    });
  });
}

export const isAdsRemoved = () => useAdsStore.getState().adsRemoved;

// Çeviri fonksiyonu: useIapManager içinde her render'da güncellenir; hook dışındaki kodlar (uyarılar) bunu kullanır.
type Translate = ReturnType<typeof useT>;
let translate: Translate | null = null;
const tr = (key: Parameters<Translate>[0], params?: Parameters<Translate>[1]) =>
  translate ? translate(key, params) : String(key);

// ---------------------------------------------------------------------------
// RevenueCat
// ---------------------------------------------------------------------------

const productsBySku: Record<string, PurchasesStoreProduct> = {};
let configured = false;
let initStarted = false;

const hasRemoveAds = (info: CustomerInfo) =>
  !!info.entitlements.active[REMOVE_ADS_ENTITLEMENT] ||
  info.allPurchasedProductIdentifiers.includes(REMOVE_ADS_SKU);

// Reklam kaldırma hakkını verir. Hakkı asla geri almaz (iade durumunu bilerek yok sayıyoruz).
function applyAds(info: CustomerInfo) {
  if (hasRemoveAds(info)) useAdsStore.getState().setAdsRemoved(true);
}

// Bir işlemin benzersiz anahtarı.
function txKey(t: CustomerInfo['nonSubscriptionTransactions'][number]): string {
  const x = t as unknown as {
    transactionIdentifier?: string;
    revenueCatId?: string;
    productIdentifier: string;
    purchaseDate: string;
  };
  return x.transactionIdentifier || x.revenueCatId || `${x.productIdentifier}@${x.purchaseDate}`;
}

const starTransactions = (info: CustomerInfo) =>
  info.nonSubscriptionTransactions.filter((t) => t.productIdentifier in STAR_PACKS);

// Henüz teslim edilmemiş yıldız paketlerini teslim eder. Senkron çalışır (arada await yok),
// bu yüzden dinleyici ile satın alma sonucu aynı anda gelse bile aynı işlem iki kez teslim edilmez.
function syncStars(info: CustomerInfo) {
  const store = useAdsStore.getState();
  const seen = new Set(store.deliveredTx);
  const fresh = starTransactions(info).filter((t) => !seen.has(txKey(t)));
  if (!fresh.length) return;
  const total = fresh.reduce((sum, t) => sum + STAR_PACKS[t.productIdentifier], 0);
  store.markDelivered(fresh.map(txKey)); // önce kaydet, sonra ver
  useHarborStore.getState().addStars(total);
}

// Bu cihazda ilk açılışta: hesapta zaten görünen eski yıldız işlemlerini teslim edilmiş sayar,
// böylece yeniden kurulumda geçmiş satın almalar tekrar yıldız vermez.
function baselineStars(info: CustomerInfo) {
  const store = useAdsStore.getState();
  store.markDelivered(starTransactions(info).map(txKey));
  store.setBaselined();
}

// Güncel müşteri bilgisini çeker: reklam hakkını uygular, yıldızları teslim eder (ya da ilk seferde işaretler).
async function refreshCustomerInfo(): Promise<boolean> {
  try {
    const info = await Purchases.getCustomerInfo();
    applyAds(info);
    if (useAdsStore.getState().starsBaselined) syncStars(info);
    else baselineStars(info);
    return true;
  } catch {
    return false;
  }
}

// RevenueCat her müşteri bilgisi değiştiğinde (satın alma, bekleyen ödemenin tamamlanması, geri yükleme) çağırır.
function onCustomerInfo(info: CustomerInfo) {
  applyAds(info);
  // İlk işaretleme bitmeden yıldız verme: kayıtlı eski işlemler yeni satın alma sanılmasın.
  if (useAdsStore.getState().starsBaselined) syncStars(info);
}

async function loadProducts() {
  try {
    const list = await Purchases.getProducts(ALL_SKUS, PURCHASE_TYPE.INAPP);
    const prices: Record<string, string> = {};
    for (const p of list) {
      productsBySku[p.identifier] = p;
      prices[p.identifier] = p.priceString;
    }
    const store = useAdsStore.getState();
    store.setPrices(prices);
    store.setStore(prices[REMOVE_ADS_SKU] ?? null, REMOVE_ADS_SKU in prices);
  } catch {
    // Ürünler alınamadı: satın alma sırasında tekrar denenir.
  }
}

async function initPurchases() {
  if (initStarted) return; // dev'de effect iki kez çalışırsa tekrar kurma
  initStarted = true;
  if (Platform.OS !== 'android') return; // şimdilik yalnızca Android
  if (RC_ANDROID_API_KEY.includes('XXXX')) {
    console.warn('[iap] RC_ANDROID_API_KEY ayarlanmamış, satın alma kapalı.');
    return;
  }
  if (__DEV__) Purchases.setLogLevel(LOG_LEVEL.DEBUG);
  Purchases.configure({ apiKey: RC_ANDROID_API_KEY });
  configured = true;

  await Promise.all([whenAdsStateReady(), whenHarborReady()]);
  Purchases.addCustomerInfoUpdateListener(onCustomerInfo);
  await loadProducts();
  await refreshCustomerInfo();
}

const notReady = () => showIapModal(tr('iap.notReadyTitle'), tr('common.tryAgainSoon'), 'info');

async function purchase(sku: string) {
  if (!configured) return notReady();

  if (sku === REMOVE_ADS_SKU && isAdsRemoved()) {
    showIapModal(tr('iap.alreadyTitle'), tr('iap.alreadyBody'), 'info');
    return;
  }

  if (!productsBySku[sku]) await loadProducts();
  const product = productsBySku[sku];
  if (!product) {
    showIapModal(tr('iap.productFailedTitle'), tr('iap.checkConnection'), 'error');
    return;
  }

  // Yıldız paketinden önce eski işlemlerin işaretlenmiş olması gerekir (bkz. baselineStars).
  if (sku in STAR_PACKS && !useAdsStore.getState().starsBaselined && !(await refreshCustomerInfo())) {
    showIapModal(tr('iap.productFailedTitle'), tr('iap.checkConnection'), 'error');
    return;
  }

  try {
    const { customerInfo } = await Purchases.purchaseStoreProduct(product);
    if (sku === REMOVE_ADS_SKU) {
      // Satın alma başarılı döndüyse hak verilir (entitlement ayarı eksik olsa bile).
      useAdsStore.getState().setAdsRemoved(true);
      showIapModal(tr('iap.thanksTitle'), tr('iap.adsRemoved'), 'success');
    } else {
      syncStars(customerInfo); // dinleyici önce teslim ettiyse hiçbir şey yapmaz
      showIapModal(tr('iap.thanksTitle'), tr('iap.starsAdded', { n: STAR_PACKS[sku] }), 'success');
    }
  } catch (e) {
    const err = e as { userCancelled?: boolean; code?: string };
    if (err.userCancelled) return; // kullanıcı vazgeçti, uyarı gösterme
    if (err.code === PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR) {
      // Ödeme onay bekliyor; tamamlanınca dinleyici teslimi yapar.
      showIapModal(tr('iap.pendingTitle'), tr('iap.pendingBody'), 'info');
      return;
    }
    showIapModal(tr('iap.failedTitle'), tr('iap.pleaseRetry'), 'error');
  }
}

export async function buyRemoveAds() {
  await purchase(REMOVE_ADS_SKU);
}

/** sku: 'stars_500' | 'stars_1500' */
export async function buyStarPack(sku: string) {
  if (!(sku in STAR_PACKS)) return;
  await purchase(sku);
}

// Geri yükleme sadece kalıcı ürün (reklam kaldırma) içindir; yıldız paketleri geri yüklenmez.
export async function restorePurchases() {
  if (!configured) return notReady();
  try {
    const info = await Purchases.restorePurchases();
    if (hasRemoveAds(info)) {
      useAdsStore.getState().setAdsRemoved(true);
      showIapModal(tr('iap.restoredTitle'), tr('iap.restoredBody'), 'success');
    } else {
      showIapModal(tr('iap.nothingTitle'), tr('iap.nothingBody'), 'info');
    }
  } catch {
    showIapModal(tr('iap.restoreFailedTitle'), tr('iap.pleaseRetry'), 'error');
  }
}

// app/_layout.tsx içinde BİR KEZ çağır. RevenueCat'i kurar, ürünleri ve müşteri bilgisini yükler.
export function useIapManager() {
  translate = useT();

  useEffect(() => {
    void initPurchases();
  }, []);
}