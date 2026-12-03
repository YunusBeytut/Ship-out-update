import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { playSound } from '@/audio/sounds';
import { useT } from '@/i18n';
import { Water } from '@/components/board/Water';
import { IconButton } from '@/components/ui/IconButton';
import { LEVELS_PER_REGION, regionIndexFor, regionName } from '@/constants/regions';
import { useProgressStore } from '@/state/progressStore';

export default function Regions() {
  const router = useRouter();
  const t = useT();
  const currentLevel = useProgressStore((s) => s.currentLevel);
  const stars = useProgressStore((s) => s.stars);

  const lastRegion = regionIndexFor(currentLevel);
  const regions = Array.from({ length: lastRegion + 1 }, (_, i) => i);

  const play = (n: number) => router.push({ pathname: '/game', params: { level: String(n) } });

  return (
    <View style={s.root}>
      {/* Menü ve oyundaki su arka planı: tüm ekranlar aynı dünyada. */}
      <Water />

      <SafeAreaView style={s.safe}>
        <View style={s.top}>
          <IconButton icon="‹" onPress={() => router.back()} />
          <Text style={[s.title, s.shadowText]}>{t('regions.title')}</Text>
          <View style={s.spacer} />
        </View>

        <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
          {regions.map((r) => {
            const first = r * LEVELS_PER_REGION + 1;
            const last = Math.min((r + 1) * LEVELS_PER_REGION, currentLevel);
            const levels = Array.from({ length: last - first + 1 }, (_, i) => first + i);
            const cleared = levels.filter((n) => stars[n]).length;
            return (
              <View key={r} style={s.region}>
                <View style={s.regionHead}>
                  <Text style={[s.regionTitle, s.shadowText]}>⚓ {regionName(r, t)}</Text>
                  <View style={s.badge}>
                    <Text style={s.badgeText}>
                      {cleared}/{LEVELS_PER_REGION}
                    </Text>
                  </View>
                </View>
                <View style={s.grid}>
                  {levels.map((n) => {
                    const k = stars[n] ?? 0;
                    const current = n === currentLevel;
                    return (
                      <Pressable
                        key={n}
                        // Kaydırılabilir listede ses dokunma anında değil bırakınca çalar (kaydırırken tık sesi çıkmasın).
                        onPress={() => {
                          playSound('click');
                          play(n);
                        }}
                        style={({ pressed }) => [
                          s.chip,
                          current ? s.chipCurrent : s.chipBlue,
                          pressed && s.chipPressed,
                        ]}
                      >
                        <View style={s.gloss} pointerEvents="none" />
                        <Text style={[s.chipNo, s.shadowText]}>{n}</Text>
                        <Text style={s.chipStars}>
                          {k ? (
                            <>
                              <Text style={s.starOn}>{'★'.repeat(k)}</Text>
                              <Text style={s.starOff}>{'★'.repeat(3 - k)}</Text>
                            </>
                          ) : (
                            ' '
                          )}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            );
          })}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const s = StyleSheet.create({
  // Yedek renk: shader derlenemezse bile ekran boş kalmasın.
  root: { flex: 1, backgroundColor: '#2BC4E6' },
  safe: { flex: 1 },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  spacer: { width: 46 },
  shadowText: {
    textShadowColor: 'rgba(0,40,70,0.55)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 3,
  },
  title: { color: '#FFFFFF', fontSize: 26, fontWeight: '900', letterSpacing: 0.5 },
  scroll: { padding: 16, gap: 18, paddingBottom: 40 },
  // Oyundaki "Canların bitti" kartıyla aynı koyu denizci mavisi.
  region: {
    backgroundColor: 'rgba(11,60,93,0.88)',
    borderRadius: 24,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.25)',
    padding: 16,
    gap: 14,
  },
  regionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  regionTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '800', flexShrink: 1 },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  badgeText: { color: '#FFD23F', fontSize: 13, fontWeight: '800' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  chip: {
    width: 62,
    paddingVertical: 8,
    borderRadius: 16,
    alignItems: 'center',
    borderWidth: 2,
    borderBottomWidth: 5,
    overflow: 'hidden',
  },
  chipBlue: { backgroundColor: '#1D8FE1', borderColor: '#7CCBFF', borderBottomColor: '#0F5E9E' },
  chipCurrent: { backgroundColor: '#FF9F1C', borderColor: '#FFD36B', borderBottomColor: '#C46F00' },
  chipPressed: { transform: [{ translateY: 3 }], borderBottomWidth: 2, marginBottom: 3 },
  gloss: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '45%',
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  chipNo: { color: '#FFFFFF', fontSize: 18, fontWeight: '900' },
  chipStars: { fontSize: 11, marginTop: 2 },
  starOn: { color: '#FFD23F' },
  starOff: { color: 'rgba(255,255,255,0.35)' },
});