// src/ads.ts — AdMob helper (react-native-google-mobile-ads)
// Kurulum:
//   npx expo install react-native-google-mobile-ads
//   (Expo Go çalışmaz; development build gerekir: npx expo prebuild / eas build)
//
// app.json -> plugins içine ekle:
//   ["react-native-google-mobile-ads", {
//     "androidAppId": "ca-app-pub-4166860490841357~7022042565",
//     "iosAppId":     "ca-app-pub-XXXXXXXXXXXXXXXX~ZZZZZZZZZZ"
//   }]

import { Platform } from 'react-native';
import mobileAds, {
  AdsConsent,
  InterstitialAd,
  RewardedAd,
  AdEventType,
  RewardedAdEventType,
  TestIds,
} from 'react-native-google-mobile-ads';
import { isAdsRemoved, whenAdsStateReady } from './iap';

// Gerçek unit ID'lerini AdMob panelinden alıp buraya yaz.
const IDS = {
  interstitial: Platform.select({
    android: 'ca-app-pub-4166860490841357/2145295417',
    ios: 'ca-app-pub-XXXXXXXXXXXXXXXX/2222222222',
  })!,
  rewarded: Platform.select({
    android: 'ca-app-pub-4166860490841357/4579887068',
    ios: 'ca-app-pub-XXXXXXXXXXXXXXXX/4444444444',
  })!,
};

// Geliştirmede her zaman test ID'si kullan (hesap banı riski).
const interstitialId = __DEV__ ? TestIds.INTERSTITIAL : IDS.interstitial;
const rewardedId = __DEV__ ? TestIds.REWARDED : IDS.rewarded;

let interstitial = InterstitialAd.createForAdRequest(interstitialId);
let rewarded = RewardedAd.createForAdRequest(rewardedId);
let interstitialLoaded = false;
let rewardedLoaded = false;

function wireInterstitial() {
  interstitial.addAdEventListener(AdEventType.LOADED, () => (interstitialLoaded = true));
  interstitial.addAdEventListener(AdEventType.CLOSED, () => {
    interstitialLoaded = false;
    interstitial = InterstitialAd.createForAdRequest(interstitialId);
    wireInterstitial();
    if (!isAdsRemoved()) interstitial.load();
  });
  interstitial.addAdEventListener(AdEventType.ERROR, () => (interstitialLoaded = false));
}

function wireRewarded() {
  rewarded.addAdEventListener(RewardedAdEventType.LOADED, () => (rewardedLoaded = true));
  rewarded.addAdEventListener(AdEventType.CLOSED, () => {
    rewardedLoaded = false;
    rewarded = RewardedAd.createForAdRequest(rewardedId);
    wireRewarded();
    rewarded.load();
  });
  rewarded.addAdEventListener(AdEventType.ERROR, () => (rewardedLoaded = false));
}

let initialized = false;

export async function initAds() {
  if (initialized) return; // dev'de effect iki kez çalışırsa tekrar kurma
  initialized = true;
  // GDPR/UMP onayı (AB/UK + Türkiye için de önerilir)
  try {
    await AdsConsent.requestInfoUpdate();
    await AdsConsent.loadAndShowConsentFormIfRequired();
  } catch {}

  await mobileAds().initialize();
  await whenAdsStateReady(); // "reklamları kaldır" durumu diskten okunsun

  wireInterstitial();
  wireRewarded();
  if (!isAdsRemoved()) interstitial.load(); // reklamsız alındıysa yükleme bile
  rewarded.load(); // ödüllü reklam kullanıcı isteğiyle çıkar, açık kalır
}

const FREE_LEVELS = 7; // ilk 7 level reklamsız
const EVERY_N_LEVELS = 3; // sonra her 3 levelde bir

// Level kazanılınca çağır: onLevelComplete(kazanılanLevelNo). Kaybedilen levelde çağırma.
// Reklam çıkan leveller: 10, 13, 16, 19...
export function onLevelComplete(level: number): boolean {
  if (level <= FREE_LEVELS) return false;
  if ((level - FREE_LEVELS) % EVERY_N_LEVELS !== 0) return false;
  return showInterstitial();
}

// Doğrudan göstermek için. "Reklamları kaldır" alındıysa hiç göstermez.
export function showInterstitial(): boolean {
  if (isAdsRemoved()) return false;
  if (!interstitialLoaded) return false;
  interstitial.show();
  return true;
}

// "Reklam izle, ipucu kazan" için. Ödül verilirse onReward çalışır.
export function showRewarded(onReward: () => void): boolean {
  if (!rewardedLoaded) return false;
  const unsub = rewarded.addAdEventListener(RewardedAdEventType.EARNED_REWARD, () => {
    onReward();
    unsub();
  });
  rewarded.show();
  return true;
}