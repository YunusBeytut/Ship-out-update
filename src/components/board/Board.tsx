import { useCallback, useEffect, useMemo, useRef, type ComponentRef } from 'react';
import { Animated, StyleSheet, View, useWindowDimensions } from 'react-native';
import { DIR_VEC, bodyCells } from '@/game/rules';
import type { Session } from '@/game/session';
import type { Ship } from '@/game/types';
import { BoardGrid } from './BoardGrid';
import { RockTile } from './RockTile';
import { ShipSprite, type ShipMotion } from './ShipSprite';
import { HiddenShip } from './HiddenShip';
import { PairLinks } from './PairLinks';
import { TutorialHand } from './TutorialHand';
import { comboRate, playSound } from '@/audio/sounds';
import { useGameStore } from '@/state/gameStore';
import { addRipple, addWake } from './ripples';
import { BUMP_SOUND_LEAD_MS, slideForwardMs } from './slide';

type Props = {
  session: Session;
  hintId: number | null;
  /** Çevirme modu açık: çıkabilir gemiler parlayarak "dokun" der. */
  flipArmed: boolean;
  /** Tutorial: üzerinde "dokun" eli gösterilecek gemi (yoksa null). */
  handTarget?: number | null;
  onTapShip: (id: number) => void;
};

// Üst bar + alt bar + güvenli alan için ayrılan dikey pay.
const RESERVED_HEIGHT = 240;

/**
 * Tahtayı geriye yatırma açısı (derece). Arka plan düz kuş bakışı olduğu için 0 en uyumlusu.
 * 8-10'a çıkarsan gemi dalgalarının konumu biraz kayar (dalga hesabı tahtayı düz varsayar).
 */
const TILT_DEG = 0;
/** Perspektif mesafesi, tahta boyunun katı olarak (küçük = daha dramatik). */
const PERSPECTIVE_K = 2.5;

const SIN_TILT = Math.sin((TILT_DEG * Math.PI) / 180);
/** Eğilince yakın kenar büyür; tahtanın ekrana sığması için gereken genişlik payı. */
const WIDEN = (1 / (1 - (0.5 * SIN_TILT) / PERSPECTIVE_K)) * 1.02;

export function Board({ session, hintId, flipArmed, handTarget = null, onTapShip }: Props) {
  const { width, height } = useWindowDimensions();
  // Gemiler oturumdan okunur (çevirme gücü yönü değiştirebilir); level sadece boyut ve kayalık için.
  const { level, ships } = session;
  const available = Math.min((width - 32) / WIDEN, height - RESERVED_HEIGHT);
  const cell = Math.floor(available / level.size);
  const px = cell * level.size;

  // Her geminin hareket değerleri (çıkış, çarpma) burada tutulur ve gölge ile gemi katmanına AYNI nesne
  // verilir: iki katman tek animasyonla birlikte hareket eder. Level değişince değerler sıfırlanır.
  const motionRef = useRef<{ level: unknown; map: Map<number, ShipMotion> } | null>(null);
  if (!motionRef.current || motionRef.current.level !== level) {
    motionRef.current = { level, map: new Map() };
  }
  const motionFor = (id: number): ShipMotion => {
    const map = motionRef.current!.map;
    let m = map.get(id);
    if (!m) {
      m = { exit: new Animated.Value(0), bump: new Animated.Value(0) };
      map.set(id, m);
    }
    return m;
  };

  const boardRef = useRef<ComponentRef<typeof View>>(null);
  const prevRemoved = useRef<number[]>(session.removed);
  const prevBlockedN = useRef<number>(session.blocked?.n ?? 0);
  const prevFlipN = useRef<number>(session.flipEvent?.n ?? 0);
  const bumpTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Ekrandan ayrılırken bekleyen çarpma sesi iptal edilir.
  useEffect(
    () => () => {
      if (bumpTimer.current) clearTimeout(bumpTimer.current);
    },
    [],
  );

  /** Tahtanın pencere içindeki konumunu tek seferde ölçer; dalgalar bu konuma göre bırakılır. */
  const withOrigin = (fn: (ox: number, oy: number) => void) => {
    boardRef.current?.measureInWindow((ox, oy) => fn(ox, oy));
  };

  // Gemi çıkınca: bulunduğu yerde ve önünde biraz ilerde dalga + V izi. Gemi başına tek ölçüm.
  useEffect(() => {
    const prev = prevRemoved.current;
    if (session.removed.length > prev.length) {
      let soundPlayed = false;
      for (const id of session.removed) {
        if (prev.includes(id)) continue;
        // Kombo: art arda hatasız çıkışta ton yükselir (store, oturumla aynı anda güncellenir).
        // Bağlı çift aynı anda çıkar: ses tek kez çalar (iki ses üst üste binip sertleşmesin).
        if (!soundPlayed) {
          playSound('exit', comboRate(useGameStore.getState().combo));
          soundPlayed = true;
        }
        const ship = ships[id];
        const body = bodyCells(ship);
        const cx = body.reduce((s, c) => s + c.x, 0) / body.length + 0.5;
        const cy = body.reduce((s, c) => s + c.y, 0) / body.length + 0.5;
        const { dx, dy } = DIR_VEC[ship.dir];
        // Gemi hareket ettikçe yolunda arka arkaya dalga bırakır; konumlar geminin gerçek çıkış
        // animasyonuyla (480 ms, yavaş başlayıp hızlanan) eşleşir, dalga gemiyi takip eder.
        const total = level.size + ship.len;
        const EXIT_MS = 480;
        const times = [0, 160, 320];
        const strengths = [1, 0.7, 0.5];
        withOrigin((ox, oy) => {
          times.forEach((ms, i) => {
            const f = (ms / EXIT_MS) ** 2;
            addRipple(ox + (cx + dx * total * f) * cell, oy + (cy + dy * total * f) * cell, strengths[i], ms);
          });
          // V şeklindeki iz: geminin çıkış yolu boyunca, gemiyle aynı hızlanmayla.
          addWake(ox + cx * cell, oy + cy * cell, dx, dy, total * cell, 1);
        });
      }
    }
    prevRemoved.current = session.removed;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.removed]);

  // Kapalı yola dokununca: çarpma noktasında (ya da yerinde) küçük bir dalga.
  useEffect(() => {
    const n = session.blocked?.n ?? 0;
    if (n > prevBlockedN.current && session.blocked) {
      // Çarpma sesi gemi engele değdiği anda (ileri gidiş süresi kadar sonra).
      if (bumpTimer.current) clearTimeout(bumpTimer.current);
      bumpTimer.current = setTimeout(
        () => playSound('bump'),
        session.blocked.cells > 0 ? Math.max(0, slideForwardMs(session.blocked.cells) - BUMP_SOUND_LEAD_MS) : 0,
      );
      const ship = ships[session.blocked.id];
      const body = bodyCells(ship);
      const cx = body.reduce((s, c) => s + c.x, 0) / body.length + 0.5;
      const cy = body.reduce((s, c) => s + c.y, 0) / body.length + 0.5;
      const cells = session.blocked.cells;
      const { dx, dy } = DIR_VEC[ship.dir];
      withOrigin((ox, oy) => {
        if (cells > 0) {
          addRipple(ox + (cx + dx * cells) * cell, oy + (cy + dy * cells) * cell, 0.6, slideForwardMs(cells));
        } else {
          addRipple(ox + cx * cell, oy + cy * cell, 0.45, 0);
        }
      });
    }
    prevBlockedN.current = n;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.blocked?.n]);

  // Gemi çevrilince: bulunduğu yerde iki halka (gemi dönerken suyu da çalkalar).
  useEffect(() => {
    const ev = session.flipEvent;
    const n = ev?.n ?? 0;
    if (ev && ev.ok && n > prevFlipN.current) {
      const ship = ships[ev.id];
      const body = bodyCells(ship);
      const cx = body.reduce((s, c) => s + c.x, 0) / body.length + 0.5;
      const cy = body.reduce((s, c) => s + c.y, 0) / body.length + 0.5;
      withOrigin((ox, oy) => {
        addRipple(ox + cx * cell, oy + cy * cell, 0.8, 0);
        addRipple(ox + cx * cell, oy + cy * cell, 0.5, 140);
      });
    }
    prevFlipN.current = n;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.flipEvent?.n]);

  // Dokunma: callback kimliği sabit kalır, böylece bir gemiye dokununca sadece o gemi yeniden çizilir.
  const tapRef = useRef(onTapShip);
  tapRef.current = onTapShip;
  const stableTap = useCallback((id: number) => tapRef.current(id), []);
  const removedSet = useMemo(() => new Set(session.removed), [session.removed]);
  const revealedSet = useMemo(() => new Set(session.revealed ?? []), [session.revealed]);
  /**
   * Yönü hâlâ gizli mi (boss levelin "?" gemisi)? Açıldıysa ya da çıkıyorsa gerçek sprite çizilir:
   * böylece dokununca yön görünür olur, çıkış animasyonu da gerçek gemiyle oynar.
   */
  const isCloaked = (ship: Ship) => ship.hidden === true && !revealedSet.has(ship.id) && !removedSet.has(ship.id);
  /** Çarpma olayı bu gemiyi ilgilendiriyor mu (kendisi ya da bağlı eşi)? */
  const blockedFor = (id: number) => {
    const b = session.blocked;
    if (!b) return null;
    if (b.id === id) return { n: b.n, cells: b.cells };
    if (b.pair?.id === id) return { n: b.n, cells: b.pair.cells };
    return null;
  };

  // Tutorial eli: hedef geminin gövde merkezi (piksel).
  let hand: { x: number; y: number } | null = null;
  if (handTarget != null && ships[handTarget] && !removedSet.has(handTarget)) {
    const body = bodyCells(ships[handTarget]);
    hand = {
      x: (body.reduce((s, c) => s + c.x, 0) / body.length + 0.5) * cell,
      y: (body.reduce((s, c) => s + c.y, 0) / body.length + 0.5) * cell,
    };
  }

  return (
    <View style={[styles.stage, { width: px * WIDEN, height: px }]}>
      <View
        ref={boardRef}
        collapsable={false}
        style={[
          styles.board,
          {
            width: px,
            height: px,
            transform: [{ perspective: px * PERSPECTIVE_K }, { rotateX: `${TILT_DEG}deg` }],
          },
        ]}
      >
        <BoardGrid size={px} cells={level.size} />
        {level.rocks.map((r) => (
          <RockTile key={`rock-${r.x}-${r.y}`} x={r.x} y={r.y} cell={cell} />
        ))}
        {ships.map((ship) =>
          isCloaked(ship) ? (
            <HiddenShip
              key={`hidden-shadow-${ship.id}`}
              layer="shadow"
              ship={ship}
              cell={cell}
              hinted={false}
              armed={false}
              onTap={stableTap}
            />
          ) : (
            <ShipSprite
              key={`shadow-${ship.id}`}
              layer="shadow"
              motion={motionFor(ship.id)}
              ship={ship}
              cell={cell}
              boardSize={level.size}
              exited={removedSet.has(ship.id)}
              blockedN={blockedFor(ship.id)?.n ?? 0}
              blockedCells={blockedFor(ship.id)?.cells ?? 0}
              flipN={0}
              flipOk
              armed={false}
              hinted={false}
              onTap={stableTap}
            />
          ),
        )}
        {ships.map((ship) =>
          isCloaked(ship) ? (
            <HiddenShip
              key={`hidden-hull-${ship.id}`}
              layer="hull"
              ship={ship}
              cell={cell}
              hinted={hintId === ship.id}
              armed={flipArmed}
              onTap={stableTap}
            />
          ) : (
            <ShipSprite
              key={ship.id}
              layer="hull"
              motion={motionFor(ship.id)}
              ship={ship}
              cell={cell}
              boardSize={level.size}
              exited={removedSet.has(ship.id)}
              blockedN={blockedFor(ship.id)?.n ?? 0}
              blockedCells={blockedFor(ship.id)?.cells ?? 0}
              flipN={session.flipEvent?.id === ship.id ? session.flipEvent.n : 0}
              flipOk={session.flipEvent?.id === ship.id ? session.flipEvent.ok : true}
              armed={flipArmed && ship.pair === undefined}
              hinted={hintId === ship.id || (ship.pair !== undefined && hintId != null && ships[hintId]?.pair === ship.pair)}
              onTap={stableTap}
            />
          ),
        )}
        {/* Bağlı çiftleri aynı renkli noktalı bir iple birleştirir (en üstte, dokunmayı engellemez). */}
        <PairLinks ships={ships} removed={removedSet} cell={cell} />
        {hand ? <TutorialHand key={handTarget} x={hand.x} y={hand.y} cell={cell} /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Eğik tahtanın yakın kenarı yatayda büyür, bu yüzden dış kutu geniş tutulur
  // (Android dokunmayı kutunun dışında kalan çocuğa iletmez).
  stage: { alignSelf: 'center', alignItems: 'center', justifyContent: 'center' },
  // overflow: 'hidden' yok: gemiler tahta dışında da görünerek denize açılır.
  board: {},
});
