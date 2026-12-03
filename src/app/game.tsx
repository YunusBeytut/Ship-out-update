import { COMBO_PRAISE_EVERY, playSound, preloadSounds, startMusic } from '@/audio/sounds';
import { Board } from '@/components/board/Board';
import { FloatingAccessory } from '@/components/board/FloatingAccessory';
import { Water } from '@/components/board/Water';
import { isRegionEntryLevel, regionIndexFor, regionName } from '@/constants/regions';
import { HudButton } from '@/components/hud/HudButton';
import { Hearts } from '@/components/hud/Hearts';
import { colors } from '@/constants/theme';
import { useAccessoryStore } from '@/harbor/accessoryStore';
import { useT } from '@/i18n';
import { buildLevel, prefetchLevel } from '@/game/levelConfig';
import { TUTORIAL_STAGES, isShipFree, makeTutorialLevel } from '@/game/tutorialLevels';
import { MAX_LIVES } from '@/game/session';
import { accessoryById } from '@/state/accessories';
import { haptic } from '@/services/haptics';
import { showRewarded } from '@/services/ads';
import { useGameStore } from '@/state/gameStore';
import { useProgressStore } from '@/state/progressStore';
import { useTutorialStore } from '@/state/tutorialStore';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const WIN_DELAY_MS = 800; // son geminin çıkış animasyonu (480 ms) bitsin
const NOTICE_MS = 2200; // uyarı yazısının ekranda kalma süresi
// Gemi alanını liman görselinden uzaklaştırmak için aşağı kaydırma (dp). 0 = tam ortada. Artır = daha aşağı.
const BOARD_SHIFT_Y = 40;

// Kart butonu: oyun tarzı (MenuButton diliyle aynı: kalın alt kenar + parlak şerit).
function OverlayButton({
    label,
    onPress,
    variant = 'secondary',
}: {
    label: string;
    onPress: () => void;
    variant?: 'primary' | 'secondary';
}) {
    const primary = variant === 'primary';
    return (
        <Pressable
            onPress={() => {
                haptic.select();
                onPress();
            }}
            style={({ pressed }) => [
                s.obtn,
                primary ? s.obtnPrimary : s.obtnSecondary,
                pressed && s.obtnPressed,
            ]}
        >
            <View style={s.gloss} pointerEvents="none" />
            <Text style={[s.obtnText, primary && s.obtnTextPrimary]}>{label}</Text>
        </Pressable>
    );
}

// "Hakkın bitti, reklam izle" kartı (ipucu ve çevirme için ortak): "Canların bitti" kartıyla aynı dil.
function RewardAdCard({
    icon,
    title,
    sub,
    watchLabel,
    error,
    onWatch,
    onClose,
}: {
    icon: string;
    title: string;
    sub: string;
    watchLabel: string;
    error: boolean;
    onWatch: () => void;
    onClose: () => void;
}) {
    const t = useT();
    const anim = useRef(new Animated.Value(0)).current;
    useEffect(() => {
        Animated.spring(anim, {
            toValue: 1,
            useNativeDriver: true,
            speed: 14,
            bounciness: 10,
        }).start();
    }, [anim]);

    return (
        <View style={s.overlay}>
            <Animated.View
                style={[
                    s.card,
                    {
                        opacity: anim,
                        transform: [
                            {
                                scale: anim.interpolate({
                                    inputRange: [0, 1],
                                    outputRange: [0.85, 1],
                                }),
                            },
                        ],
                    },
                ]}
            >
                <Text style={s.lostIcon}>{icon}</Text>
                <Text style={[s.lostTitle, s.shadowText]}>{title}</Text>
                <Text style={s.lostSub}>{sub}</Text>
                {error ? (
                    <Text style={s.adError}>{t('common.adNotReadyLong')}</Text>
                ) : null}

                <View style={s.actions}>
                    <OverlayButton variant="primary" label={watchLabel} onPress={onWatch} />
                    <OverlayButton label={t('common.dismiss')} onPress={onClose} />
                </View>
            </Animated.View>
        </View>
    );
}

// Tutorial bitiş kartı: "Hazırsın!" ve oyuna başla butonu.
function TutorialDoneCard({
    title,
    sub,
    startLabel,
    onStart,
}: {
    title: string;
    sub: string;
    startLabel: string;
    onStart: () => void;
}) {
    const anim = useRef(new Animated.Value(0)).current;
    useEffect(() => {
        Animated.spring(anim, {
            toValue: 1,
            useNativeDriver: true,
            speed: 14,
            bounciness: 10,
        }).start();
    }, [anim]);

    return (
        <View style={s.overlay}>
            <Animated.View
                style={[
                    s.card,
                    {
                        opacity: anim,
                        transform: [{ scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }],
                    },
                ]}
            >
                <Text style={s.lostIcon}>⚓</Text>
                <Text style={[s.lostTitle, s.shadowText]}>{title}</Text>
                <Text style={s.lostSub}>{sub}</Text>
                <View style={s.actions}>
                    <OverlayButton variant="primary" label={startLabel} onPress={onStart} />
                </View>
            </Animated.View>
        </View>
    );
}

export default function Game() {
    const router = useRouter();
    const t = useT();
    const { level: levelParam } = useLocalSearchParams<{ level?: string }>();
    const levelNo = Math.max(1, parseInt(levelParam ?? '1', 10) || 1);

    const session = useGameStore((s) => s.session);
    const hintId = useGameStore((s) => s.hintId);
    const flipArmed = useGameStore((s) => s.flipArmed);
    const combo = useGameStore((s) => s.combo);
    // Oyunda yüzen aksesuar: sadece satın alınmış VE mağazada seçilmişse görünür (yoksa null).
    const accessory = useAccessoryStore((s) =>
        s.equipped && s.owned.includes(s.equipped) ? (accessoryById(s.equipped) ?? null) : null,
    );
    const hints = useProgressStore((s) => s.hints);
    const flips = useProgressStore((s) => s.flips);

    // Tutorial: sadece level 1'de ve bir kez. Kayıt okunana kadar hiçbir level başlatılmaz.
    // Daha önce level geçmiş oyuncular (currentLevel > 1) tutorial'ı görmez.
    const tutorialStoreReady = useTutorialStore((s) => s.hydrated);
    const progressReady = useProgressStore((s) => s.hydrated);
    const tutorialHydrated = tutorialStoreReady && progressReady;
    const tutorialDone = useTutorialStore((s) => s.done);
    const hasPlayedBefore = useProgressStore((s) => s.currentLevel > 1);
    const inTutorial = levelNo === 1 && tutorialHydrated && !tutorialDone && !hasPlayedBefore;
    const [stageIdx, setStageIdx] = useState(0);
    const [tutorialEndOpen, setTutorialEndOpen] = useState(false);
    // Tutorial metinleri en.json'a eklenene kadar tip kısıtına takılmasın diye gevşek çeviri.
    const tt = (key: string) => t(key as Parameters<typeof t>[0]);
    const { startLevel, tap, restart, addLife, showHint: showHintRaw } = useGameStore.getState();

    const [hintAdOpen, setHintAdOpen] = useState(false);
    const [hintAdError, setHintAdError] = useState(false);
    const [flipAdOpen, setFlipAdOpen] = useState(false);
    const [flipAdError, setFlipAdError] = useState(false);
    const [notice, setNotice] = useState<string | null>(null);
    const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const regionEntry = isRegionEntryLevel(levelNo);
    const [regionBanner, setRegionBanner] = useState<string | null>(null);

    const showNotice = (text: string) => {
        setNotice(text);
        if (noticeTimer.current) clearTimeout(noticeTimer.current);
        noticeTimer.current = setTimeout(() => setNotice(null), NOTICE_MS);
    };
    useEffect(
        () => () => {
            if (noticeTimer.current) clearTimeout(noticeTimer.current);
        },
        [],
    );

    useEffect(() => {
        if (!regionEntry || session?.level.levelNo !== levelNo) {
            setRegionBanner(null);
            return;
        }

        setRegionBanner(t('game.newRegion', { region: regionName(regionIndexFor(levelNo), t) }));
        const timer = setTimeout(() => setRegionBanner(null), 3000);
        return () => clearTimeout(timer);
    }, [levelNo, regionEntry, session?.level.levelNo, t]);

    // Kombo: her 5 hatasız çıkışta küçük bir "Mükemmel!" yazısı belirir, kısa süre kalıp kaybolur.
    const [praise, setPraise] = useState<number | null>(null);
    const praiseAnim = useRef(new Animated.Value(0)).current;
    useEffect(() => {
        if (combo > 0 && combo % COMBO_PRAISE_EVERY === 0) {
            setPraise(combo);
            haptic.medium();
            praiseAnim.setValue(0);
            Animated.sequence([
                Animated.spring(praiseAnim, {
                    toValue: 1,
                    useNativeDriver: true,
                    speed: 16,
                    bounciness: 12,
                }),
                Animated.delay(700),
                Animated.timing(praiseAnim, { toValue: 0, duration: 300, useNativeDriver: true }),
            ]).start(({ finished }) => {
                if (finished) setPraise(null);
            });
        }
    }, [combo, praiseAnim]);

    useEffect(() => {
        if (!tutorialHydrated) return;
        if (inTutorial) {
            startLevel(makeTutorialLevel(stageIdx, levelNo));
        } else {
            startLevel(buildLevel(levelNo));
        }
    }, [levelNo, startLevel, tutorialHydrated, inTutorial, stageIdx]);

    // Sonraki leveli, ekran çizilip ilk animasyonlar oturduktan sonra arka planda hazırla:
    // oyuncu "Sonraki level"e bastığında üretim beklemesi olmaz.
    // (InteractionManager yeni React Native sürümlerinde tip olarak yok, düz zamanlayıcı yeterli.)
    useEffect(() => {
        const timer = setTimeout(() => prefetchLevel(levelNo + 1), 1500);
        return () => clearTimeout(timer);
    }, [levelNo]);

    // Sesleri bir kez önceden yükle (ilk çalışta gecikme olmasın).
    // Müzik: menüden gelerek zaten çalıyorsa baştan başlamaz (startMusic tekrar çağrılabilir).
    useEffect(() => {
        preloadSounds();
        startMusic();
    }, []);

    const status = session?.status;
    useEffect(() => {
        if (status !== 'won') return;
        if (inTutorial) {
            // Tutorial: sonuç ekranına gitme; sıradaki aşamaya geç ya da bitiş kartını aç.
            const timer = setTimeout(() => {
                if (stageIdx < TUTORIAL_STAGES.length - 1) {
                    haptic.medium();
                    setStageIdx((i) => i + 1);
                } else {
                    playSound('win');
                    haptic.success();
                    setTutorialEndOpen(true);
                }
            }, WIN_DELAY_MS);
            return () => clearTimeout(timer);
        }
        // Son geminin çıkış sesinden hemen sonra.
        const sound = setTimeout(() => {
            playSound('win');
            haptic.success();
        }, 250);
        const t = setTimeout(() => router.replace('/result'), WIN_DELAY_MS);
        return () => {
            clearTimeout(sound);
            clearTimeout(t);
        };
    }, [status, router, inTutorial, stageIdx]);

    // Canlar bitince.
    useEffect(() => {
        if (status === 'lost') {
            playSound('fail');
            haptic.error();
        }
    }, [status]);

    // Oyun bittiyse (kazanma/kaybetme) çevirme modu kapanır.
    useEffect(() => {
        if (status && status !== 'playing') useGameStore.getState().setFlipArmed(false);
    }, [status]);

    // "Canların bitti" kartı açılış animasyonu (yumuşak büyüyerek gelir).
    const lostAnim = useRef(new Animated.Value(0)).current;
    useEffect(() => {
        if (status === 'lost') {
            lostAnim.setValue(0);
            Animated.spring(lostAnim, {
                toValue: 1,
                useNativeDriver: true,
                speed: 14,
                bounciness: 10,
            }).start();
        }
    }, [status, lostAnim]);

    // İpucu gösterilince.
    useEffect(() => {
        if (hintId != null) {
            playSound('hint');
            haptic.light();
        }
    }, [hintId]);

    // Can kaybı: kapalı dokunuşta mistakes artar.
    // Hata anında ekran kenarları kısa süre kırmızı yanıp söner (kalpteki kırılma animasyonuna ek olarak).
    const mistakes = session?.mistakes ?? 0;
    const prevMistakes = useRef(mistakes);
    const hitFlash = useRef(new Animated.Value(0)).current;
    useEffect(() => {
        if (mistakes > prevMistakes.current) {
            hitFlash.setValue(1);
            Animated.timing(hitFlash, {
                toValue: 0,
                duration: 550,
                easing: Easing.out(Easing.quad),
                useNativeDriver: true,
            }).start();
            // Son can gittiyse 'fail' sesi çalacak; can kaybı sesi onu bastırmasın.
            if (status !== 'lost') {
                playSound('lifeLost');
                haptic.heavy();
            }
        }
        prevMistakes.current = mistakes;
    }, [mistakes, status, hitFlash]);

    // Gemiye dokunma: çevirme modu açıksa çevirir, değilse normal çıkış denemesi.
    const onShipPress = (id: number) => {
        if (inTutorial) {
            // Tutorial'da kapalı gemiye dokunmak hata sayılmaz; kısa bir uyarı gösterilir.
            const cur = useGameStore.getState().session;
            if (!cur || cur.status !== 'playing' || tutorialEndOpen || cur.removed.includes(id)) return;
            const stage = TUTORIAL_STAGES[stageIdx];
            const step = stage.steps[Math.min(cur.removed.length, stage.steps.length - 1)];
            if (!isShipFree(cur.ships, cur.removed, cur.level.rocks, cur.level.size, id)) {
                playSound('bump');
                haptic.warning();
                showNotice(tt('tutorial.blocked'));
                return;
            }
            if (step.target != null && id !== step.target) {
                showNotice(tt('tutorial.tapHighlighted'));
                return;
            }
            tap(id);
            return;
        }
        const gs = useGameStore.getState();
        if (!gs.flipArmed) {
            tap(id);
            return;
        }
        const result = gs.flip(id);
        if (result === 'flipped') {
            useProgressStore.getState().consumeFlip();
            playSound('hint');
            haptic.medium();
        } else if (result === 'unsolvable') {
            playSound('bump');
            haptic.warning();
            showNotice(t('game.unsolvable'));
        } else if (result === 'linked') {
            playSound('bump');
            haptic.warning();
            showNotice(t('game.linked'));
        }
    };

    // İpucu butonu: işaretli gemi hâlâ ekrandaysa yeni ipucu harcanmaz.
    // Hak varsa harca ve göster; hak yoksa ödüllü reklam kartını aç.
    const onHintPress = () => {
        if (useGameStore.getState().session?.status !== 'playing') return;
        if (useGameStore.getState().hintId != null) return;

        if (useProgressStore.getState().consumeHint()) {
            showHintRaw();
            // İpucu üretilemediyse (gösterilecek gemi yok) hakkı geri ver.
            if (useGameStore.getState().hintId == null) {
                useProgressStore.getState().addHints(1);
            }
            return;
        }

        haptic.select();
        setHintAdError(false);
        setHintAdOpen(true);
    };

    const onWatchHintAd = () => {
        const shown = showRewarded(() => {
            playSound('lifeGain');
            haptic.success();
            useProgressStore.getState().addHints(1);
            setHintAdOpen(false);
        });
        setHintAdError(!shown);
    };

    // Çevirme butonu: hak varsa modu aç/kapat (hak, gemi gerçekten çevrilince harcanır);
    // hak yoksa ödüllü reklam kartını aç.
    const onFlipPress = () => {
        const gs = useGameStore.getState();
        if (gs.session?.status !== 'playing') return;
        haptic.select();
        if (gs.flipArmed) {
            gs.setFlipArmed(false);
            return;
        }
        if (useProgressStore.getState().flips > 0) {
            gs.setFlipArmed(true);
            return;
        }
        setFlipAdError(false);
        setFlipAdOpen(true);
    };

    const onWatchFlipAd = () => {
        const shown = showRewarded(() => {
            playSound('lifeGain');
            haptic.success();
            useProgressStore.getState().addFlips(1);
            setFlipAdOpen(false);
        });
        setFlipAdError(!shown);
    };

    // Önceki levelın oturumu kalmışsa yeni level hazır olana kadar çizme.
    if (!session || session.level.levelNo !== levelNo) {
        return <View style={s.loading} />;
    }

    const lost = session.status === 'lost';
    const playing = session.status === 'playing';

    // Tutorial: aktif adımın metni ve el işareti hedefi.
    const tutorialStage = inTutorial ? TUTORIAL_STAGES[stageIdx] : null;
    const tutorialStep = tutorialStage
        ? tutorialStage.steps[Math.min(session.removed.length, tutorialStage.steps.length - 1)]
        : null;
    const tutorialLive = tutorialStep != null && playing && !tutorialEndOpen;
    const tutorialText = tutorialLive ? tt(tutorialStep.textKey) : null;
    const handTarget = tutorialLive && tutorialStep.target != null ? tutorialStep.target : null;
    const banner = regionBanner ?? notice ?? tutorialText ?? (flipArmed ? t('game.flipHint') : null);
    const tutorialBanner = !notice && tutorialText != null;

    return (
        <View style={s.root}>
            {/* Tam ekran su: en altta, güvenli alanın da arkasında. */}
            <Water levelNo={levelNo} />
            {accessory ? (
                <FloatingAccessory key={`${levelNo}-${accessory.id}`} source={accessory.source} size={accessory.size} />
            ) : null}

            <SafeAreaView style={s.safe}>
                <View style={s.top}>
                    <View style={s.topSide}>
                        <Pressable
                            onPress={() => {
                                playSound('click');
                                haptic.select();
                                router.replace('/');
                            }}
                            hitSlop={12}
                            accessibilityRole="button"
                            accessibilityLabel={t('common.menuBack')}
                            style={({ pressed }) => [s.pill, s.backBtn, pressed && s.pillPressed]}
                        >
                            {/* Yazı yok: sola bakan ok işareti geri dönüşü anlatır. */}
                            <View style={s.chevron} />
                        </Pressable>
                    </View>
                    <View style={[s.pill, s.titlePill]}>
                        <Text style={[s.title, s.shadowText]}>{t('game.level', { level: levelNo })}</Text>
                    </View>
                    <View style={[s.topSide, s.topSideRight]}>
                        {session.mode === 'lives' ? (
                            <View style={[s.pill, s.heartsPill]}>
                                <Hearts lives={session.lives} max={MAX_LIVES} />
                            </View>
                        ) : (
                            <View style={[s.pill, s.backPill]}>
                                <Text style={[s.mistakes, s.shadowText]}>{t('game.mistakes', { n: session.mistakes })}</Text>
                            </View>
                        )}
                    </View>
                </View>

                <View style={s.boardWrap}>
                    <Board
                        key={inTutorial ? `tutorial-${stageIdx}` : levelNo}
                        session={session}
                        hintId={handTarget ?? hintId}
                        flipArmed={flipArmed}
                        handTarget={handTarget}
                        onTapShip={onShipPress}
                    />
                    {banner ? (
                        <View
                            style={[
                                s.banner,
                                regionBanner ? s.bannerRegion : null,
                                notice && !regionBanner ? s.bannerWarn : null,
                                tutorialBanner && !regionBanner ? s.bannerTutorial : null,
                            ]}
                            pointerEvents="none"
                        >
                            <Text style={[s.bannerText, tutorialBanner && !regionBanner ? s.bannerTextTutorial : null]}>
                                {banner}
                            </Text>
                        </View>
                    ) : null}
                    {inTutorial && !tutorialEndOpen ? (
                        <Pressable
                            style={s.skip}
                            hitSlop={12}
                            onPress={() => {
                                playSound('click');
                                haptic.select();
                                useTutorialStore.getState().complete();
                            }}
                        >
                            <Text style={[s.skipText, s.shadowText]}>{tt('tutorial.skip')}</Text>
                        </Pressable>
                    ) : null}
                    {praise != null ? (
                        <Animated.View
                            style={[
                                s.praise,
                                {
                                    opacity: praiseAnim,
                                    transform: [
                                        {
                                            scale: praiseAnim.interpolate({
                                                inputRange: [0, 1],
                                                outputRange: [0.6, 1],
                                            }),
                                        },
                                    ],
                                },
                            ]}
                            pointerEvents="none"
                        >
                            <Text style={s.praiseText}>{t('game.praise', { n: praise })}</Text>
                        </Animated.View>
                    ) : null}
                </View>

                {/* Üç buton eşit genişlikte (her biri flex: 1). */}
                <View style={s.bottom}>
                    <HudButton
                        icon="💡"
                        label={t('game.hint')}
                        tone="orange"
                        onPress={onHintPress}
                        disabled={!playing || inTutorial}
                        badge={hints > 0 ? hints : '▶'}
                        badgeAd={hints === 0}
                    />
                    <HudButton
                        icon="🔄"
                        label={flipArmed ? t('game.cancel') : t('game.flip')}
                        tone="teal"
                        active={flipArmed}
                        onPress={onFlipPress}
                        disabled={!playing || inTutorial}
                        badge={flips > 0 ? flips : '▶'}
                        badgeAd={flips === 0}
                    />
                    <HudButton
                        icon="↻"
                        label={t('game.restart')}
                        tone="blue"
                        disabled={inTutorial}
                        onPress={() => {
                            if (inTutorial) return;
                            playSound('click');
                            haptic.select();
                            restart();
                        }}
                    />
                </View>

                {inTutorial && tutorialEndOpen && (
                    <TutorialDoneCard
                        title={tt('tutorial.doneTitle')}
                        sub={tt('tutorial.doneSub')}
                        startLabel={tt('tutorial.start')}
                        onStart={() => {
                            setTutorialEndOpen(false);
                            useTutorialStore.getState().complete();
                        }}
                    />
                )}

                {hintAdOpen && !lost && (
                    <RewardAdCard
                        icon="💡"
                        title={t('game.hintAdTitle')}
                        sub={t('game.hintAdSub')}
                        watchLabel={t('game.hintAdWatch')}
                        error={hintAdError}
                        onWatch={onWatchHintAd}
                        onClose={() => {
                            playSound('click');
                            setHintAdOpen(false);
                        }}
                    />
                )}

                {flipAdOpen && !lost && (
                    <RewardAdCard
                        icon="🔄"
                        title={t('game.flipAdTitle')}
                        sub={t('game.flipAdSub')}
                        watchLabel={t('game.flipAdWatch')}
                        error={flipAdError}
                        onWatch={onWatchFlipAd}
                        onClose={() => {
                            playSound('click');
                            setFlipAdOpen(false);
                        }}
                    />
                )}

                {lost && (
                    <View style={s.overlay}>
                        <Animated.View
                            style={[
                                s.card,
                                {
                                    opacity: lostAnim,
                                    transform: [
                                        {
                                            scale: lostAnim.interpolate({
                                                inputRange: [0, 1],
                                                outputRange: [0.85, 1],
                                            }),
                                        },
                                    ],
                                },
                            ]}
                        >
                            <Text style={s.lostIcon}>💔</Text>
                            <Text style={[s.lostTitle, s.shadowText]}>{t('game.lostTitle')}</Text>
                            <Text style={s.lostSub}>{t('game.lostSub')}</Text>

                            <View style={s.actions}>
                                <OverlayButton
                                    variant="primary"
                                    label={t('game.lostWatch')}
                                    onPress={() => {
                                        const shown = showRewarded(() => {
                                            playSound('lifeGain');
                                            haptic.success();
                                            addLife();
                                        });
                                        if (!shown) {
                                            Alert.alert(
                                                t('common.adNotReadyTitle'),
                                                t('common.tryAgainSoon'),
                                            );
                                        }
                                    }}
                                />
                                <OverlayButton
                                    label={t('game.lostRestart')}
                                    onPress={() => {
                                        playSound('click');
                                        restart();
                                    }}
                                />
                                <OverlayButton
                                    label={t('common.mainMenu')}
                                    onPress={() => {
                                        playSound('click');
                                        router.replace('/');
                                    }}
                                />
                            </View>
                        </Animated.View>
                    </View>
                )}
            </SafeAreaView>

            {/* Hata anında kısa kırmızı çerçeve vurgusu; dokunmayı yutmaz. */}
            <Animated.View pointerEvents="none" style={[s.hitFlash, { opacity: hitFlash }]} />
        </View>
    );
}

const s = StyleSheet.create({
    // Yedek renk: shader derlenemezse bile ekran boş kalmasın.
    root: { flex: 1, backgroundColor: '#2BC4E6' },
    loading: { flex: 1, backgroundColor: '#2BC4E6' },
    // Şeffaf: su arkadan görünür.
    safe: { flex: 1 },
    // Can kaybında kenarlardan içeri doğru kısa kırmızı vurgu.
    hitFlash: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        borderWidth: 16,
        borderColor: 'rgba(255,55,75,0.6)',
        backgroundColor: 'rgba(255,55,75,0.12)',
    },
    top: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        paddingVertical: 12,
    },
    // Açık turkuaz suyun üstünde yazı okunsun diye hafif gölge.
    shadowText: {
        textShadowColor: 'rgba(0,40,70,0.55)',
        textShadowOffset: { width: 0, height: 1 },
        textShadowRadius: 3,
    },
    // Üst çubuk: üç parça da küçük, yarı saydam kapsüller. Tahtaya yer açmak için yükseklik aynı kaldı.
    // Yan kutular eşit esner, böylece level başlığı her zaman tam ortada durur.
    topSide: { flex: 1, flexDirection: 'row', alignItems: 'center' },
    topSideRight: { justifyContent: 'flex-end' },
    pill: {
        borderRadius: 16,
        borderWidth: 1.5,
        borderColor: 'rgba(255,255,255,0.3)',
        borderBottomWidth: 3,
        borderBottomColor: 'rgba(4,28,48,0.55)',
        backgroundColor: 'rgba(11,60,93,0.45)',
    },
    pillPressed: { transform: [{ translateY: 1 }], borderBottomWidth: 1.5, opacity: 0.85 },
    backPill: { paddingHorizontal: 12, paddingVertical: 5 },
    titlePill: { paddingHorizontal: 18, paddingVertical: 5 },
    heartsPill: { paddingHorizontal: 8, paddingVertical: 3 },
    // Yuvarlak geri butonu; ok, kenarlıklı bir karenin 45° döndürülmesiyle çizilir (font kaymasından etkilenmez).
    backBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
    chevron: {
        width: 11,
        height: 11,
        borderLeftWidth: 3.5,
        borderBottomWidth: 3.5,
        borderColor: '#FFFFFF',
        borderBottomLeftRadius: 2,
        marginLeft: 4,
        transform: [{ rotate: '45deg' }],
    },
    title: { color: colors.text, fontSize: 18, fontWeight: '900', letterSpacing: 0.5 },
    mistakes: { color: colors.text, fontSize: 15, fontWeight: '800' },
    // paddingTop içerik alanını küçültür, ortalanan tahta bunun yarısı kadar aşağı iner (dalga konumu da doğru ölçülür).
    boardWrap: { flex: 1, justifyContent: 'center', paddingTop: BOARD_SHIFT_Y * 2 },
    // Çevirme modu yönergesi ve uyarılar: tahtanın üstünde, dokunmayı yutmaz.
    banner: {
        position: 'absolute',
        top: 4,
        alignSelf: 'center',
        maxWidth: '92%',
        paddingHorizontal: 16,
        paddingVertical: 8,
        borderRadius: 16,
        backgroundColor: 'rgba(8,110,106,0.95)',
        borderWidth: 2,
        borderColor: 'rgba(201,255,251,0.7)',
        borderBottomWidth: 4,
        borderBottomColor: '#054744',
    },
    bannerWarn: {
        backgroundColor: 'rgba(11,60,93,0.95)',
        borderColor: 'rgba(255,255,255,0.35)',
        borderBottomColor: '#06263D',
    },
    bannerRegion: {
        paddingHorizontal: 20,
        paddingVertical: 10,
        backgroundColor: 'rgba(13,57,81,0.96)',
        borderColor: 'rgba(191,239,250,0.9)',
        borderBottomColor: '#08364B',
    },
    bannerText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800', textAlign: 'center' },
    // Tutorial yönergesi: oyunun turuncu dilinde, normal banner'dan büyük.
    bannerTutorial: {
        paddingHorizontal: 20,
        paddingVertical: 12,
        borderRadius: 20,
        backgroundColor: '#FF9F1C',
        borderColor: '#FFD36B',
        borderBottomColor: '#B35F00',
    },
    bannerTextTutorial: { fontSize: 16, fontWeight: '900' },
    skip: { position: 'absolute', bottom: 4, alignSelf: 'center', paddingHorizontal: 16, paddingVertical: 6 },
    skipText: { color: colors.text, fontSize: 15, fontWeight: '700' },
    // Kombo yazısı: banner'ın altında, altın sarısı küçük hap; dokunmayı yutmaz.
    praise: {
        position: 'absolute',
        top: 48,
        alignSelf: 'center',
        paddingHorizontal: 16,
        paddingVertical: 6,
        borderRadius: 16,
        backgroundColor: '#FF9F1C',
        borderWidth: 2,
        borderColor: '#FFD36B',
        borderBottomWidth: 4,
        borderBottomColor: '#B35F00',
    },
    praiseText: {
        color: '#FFFFFF',
        fontSize: 15,
        fontWeight: '900',
        letterSpacing: 0.4,
        textShadowColor: 'rgba(0,30,60,0.75)',
        textShadowOffset: { width: 0, height: 1 },
        textShadowRadius: 1,
    },
    // Üç buton eşit pay alır; rozetler için üstte boşluk bırakılır.
    bottom: {
        flexDirection: 'row',
        gap: 12,
        paddingHorizontal: 20,
        paddingTop: 20,
        paddingBottom: 16,
    },
    // Karartma + ortalama.
    overlay: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(0,25,45,0.6)',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 28,
    },
    // Bölgeler ekranındaki koyu denizci mavisi kartla aynı dil.
    card: {
        width: '100%',
        maxWidth: 360,
        backgroundColor: 'rgba(11,60,93,0.95)',
        borderRadius: 26,
        borderWidth: 2,
        borderColor: 'rgba(255,255,255,0.25)',
        borderBottomWidth: 5,
        borderBottomColor: '#06263D',
        paddingVertical: 24,
        paddingHorizontal: 20,
        alignItems: 'center',
        shadowColor: '#001A2E',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.5,
        shadowRadius: 14,
        elevation: 12,
    },
    lostIcon: { fontSize: 44, marginBottom: 4 },
    lostTitle: { color: '#FFFFFF', fontSize: 28, fontWeight: '900', letterSpacing: 0.5 },
    lostSub: {
        color: '#FFE9C7',
        fontSize: 14,
        fontWeight: '700',
        marginTop: 6,
        marginBottom: 20,
        textAlign: 'center',
    },
    adError: {
        color: '#FFB4A8',
        fontSize: 13,
        fontWeight: '700',
        marginTop: -10,
        marginBottom: 16,
        textAlign: 'center',
    },
    actions: { width: '100%', gap: 12 },
    obtn: {
        width: '100%',
        borderRadius: 18,
        paddingVertical: 13,
        alignItems: 'center',
        borderWidth: 2.5,
        borderBottomWidth: 6,
        overflow: 'hidden',
    },
    obtnPrimary: { backgroundColor: '#FF9F1C', borderColor: '#FFD36B', borderBottomColor: '#B35F00' },
    obtnSecondary: { backgroundColor: '#14618F', borderColor: '#5FB4E0', borderBottomColor: '#0A3A5C' },
    obtnPressed: { transform: [{ translateY: 3 }], borderBottomWidth: 3, marginBottom: 3 },
    gloss: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        height: '48%',
        backgroundColor: 'rgba(255,255,255,0.25)',
    },
    obtnText: {
        color: '#FFFFFF',
        fontSize: 16,
        fontWeight: '900',
        letterSpacing: 0.4,
        textShadowColor: 'rgba(0,30,60,0.75)',
        textShadowOffset: { width: 0, height: 2 },
        textShadowRadius: 1,
    },
    obtnTextPrimary: { fontSize: 18 },
});