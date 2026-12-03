import type { Level, LevelParams, Rock, Ship, ShipLen } from './types';
import { SHIP_KINDS_BY_LEN } from './types';
import { seededRng, type Rng } from './rng';
import { DIR_VEC, bodyCells, cellIndex, fitsInGrid, rayCells } from './rules';
import { analyze } from './difficulty';

/** Generator mantığı değişirse artır; kayıtlı ilerleme bu sürümle eşleştirilir. */
export const GENERATOR_VERSION = 4;

/** En fazla deneme. Hedef gemi sayısı doldurulamadıkça bu sayıya kadar denenir. */
const ATTEMPTS = 30;
/** Hedef gemi sayısı doldurulduktan sonra skoru iyileştirmek için en fazla bu kadar deneme yapılır (hız). */
const POLISH_ATTEMPTS = 12;
/** Tahta dolup yer kalmazsa, hedef gemi sayısının en az bu oranı yerleşirse kabul edilir. */
const MIN_FILL = 0.8;
/** Hedef gemi sayısına ulaşıp skor hedefe bu kadar yakınsa denemeyi bırak (hız). */
const GOOD_ENOUGH = 1;
const DIRS = Object.keys(DIR_VEC) as (keyof typeof DIR_VEC)[];

type Built = { ships: Ship[]; rocks: Rock[] };

/**
 * Tersten kurulum: ilk yerleştirilen gemi en son çıkar (SN), son yerleştirilen ilk çıkar (S1).
 * Si yerleştirilirken tahtadaki herkes Si'den SONRA çıkacaktır, bu yüzden:
 *   - gövde boş hücrelerde olmalı,
 *   - ışın hiçbir gemiye/kayaya değmemeli (aksi halde Si, sonra çıkacak bir gemiye bağımlı olur),
 *   - gövde mevcut gemilerin ışınlarını kesebilir: bu bağımlılık üretir (zorluk).
 *
 * Tahta dolup uygun yer kalmazsa o ana kadar yerleşenlerle devam eder (en az MIN_FILL oranı).
 */
function tryBuild(params: LevelParams, shipCount: number, rng: Rng): Built | null {
  const { size } = params;
  const hard = params.freeFrac !== undefined;
  const occ = new Uint8Array(size * size); // 0 boş, 1 gemi, 2 kaya
  const owner = new Int16Array(size * size).fill(-1); // hücredeki geminin yerleştirme indeksi
  const rayHits: number[][] = Array.from({ length: size * size }, () => []);

  const rocks: Rock[] = [];
  let guard = 0;
  while (rocks.length < params.rocks && guard++ < 200) {
    const x = rng.int(size);
    const y = rng.int(size);
    const idx = cellIndex(x, y, size);
    if (occ[idx]) continue;
    occ[idx] = 2;
    rocks.push({ x, y });
  }

  const placed: Ship[] = [];
  // deps[j] = j'nin ışınını kesen gemilerin yerleştirme indeksleri (liste: gemi sayısı sınırsız).
  const deps: number[][] = [];
  // blocks[k] = k'nın gövdesi ışınından geçen gemiler (deps'in tersi).
  const blocks: number[][] = [];
  const desiredCuts = params.cutBias * 3;
  // cutBias 0 (öğretici): hiç bağımlılık üretme, tüm gemiler baştan çıkabilir.
  const forbidCuts = params.cutBias === 0;
  let freeNow = 0;
  // Dolgu gemileri ana fazdaki serbest gemilerin bir kısmını kapatır ve toplam sayıyı artırır;
  // ana fazı biraz yüksek hedefle yürüt ki dolgudan sonra oran istenen düzeye insin.
  const mainFreeFrac = hard ? params.freeFrac! * Math.min(1.6, Math.max(1, 1 + (params.freeFrac! - 0.1) * 1.3)) : 0;

  const commit = (ship: Ship, idx: number) => {
    for (const c of bodyCells(ship)) {
      occ[cellIndex(c.x, c.y, size)] = 1;
      owner[cellIndex(c.x, c.y, size)] = idx;
    }
    for (const c of rayCells(ship, size)) rayHits[cellIndex(c.x, c.y, size)].push(idx);
  };

  for (let k = 0; k < shipCount; k++) {
    const lens = rng.shuffle([...params.lens]);
    const steer: Steer | null = hard
      ? { free: freeNow, step: k, freeFrac: mainFreeFrac, edgeW: EDGE_W }
      : null;
    let chosen: Ship | null = null;
    for (const len of lens) {
      chosen = pickCandidate(len, size, occ, rayHits, deps, params.cutBias, desiredCuts, forbidCuts, steer, rng);
      if (chosen) break;
    }
    if (!chosen) break; // tahta doldu

    // Gövdenin kestiği ışınlar (yerleştirmeden ÖNCE rayHits'ten okunur).
    const cut = new Set<number>();
    for (const c of bodyCells(chosen)) {
      for (const j of rayHits[cellIndex(c.x, c.y, size)]) cut.add(j);
    }
    commit(chosen, k);
    deps.push([]);
    blocks.push([...cut]);
    for (const j of cut) {
      if (deps[j].length === 0) freeNow--;
      deps[j].push(k);
    }
    freeNow++; // yeni gemi yerleştiği anda ışını boş
    placed.push(chosen);
  }

  if (placed.length < Math.ceil(shipCount * MIN_FILL)) return null;

  if (!hard) {
    const ships = placed.reverse().map((s, i) => ({ ...s, id: i }));
    return { ships, rocks };
  }

  // ---- Boşluk doldurma: kalan boşluklara sığan gemiler, bağımlılık grafiği döngüye girmediği sürece.
  const fillLens = [...new Set<ShipLen>([...params.lens, 2])];
  for (;;) {
    const cand = pickFill(fillLens, size, occ, owner, rayHits, deps, blocks, params.edgeMax ?? 3, clamp01((0.55 - params.freeFrac!) / 0.4), rng);
    if (!cand) break;
    const idx = placed.length;
    commit(cand.ship, idx);
    deps.push(cand.blockers.slice());
    blocks.push(cand.blocked.slice());
    for (const b of cand.blockers) blocks[b].push(idx);
    for (const c of cand.blocked) deps[c].push(idx);
    placed.push(cand.ship);
  }

  // Çıkış sırası: bağımlılıkları önce çıkan, eşitlikte sonradan yerleştirilen (kısa yollu) önce.
  const n = placed.length;
  const left = deps.map((d) => d.length);
  const done = new Array<boolean>(n).fill(false);
  const order: number[] = [];
  while (order.length < n) {
    let pick = -1;
    for (let i = n - 1; i >= 0; i--) {
      if (!done[i] && left[i] === 0) { pick = i; break; }
    }
    if (pick < 0) return null; // döngü (olmamalı)
    done[pick] = true;
    order.push(pick);
    for (const j of blocks[pick]) left[j]--;
  }
  const ships = order.map((idx, i) => ({ ...placed[idx], id: i }));
  return { ships, rocks };
}

type Steer = { free: number; step: number; freeFrac: number; edgeW: number };
/** Zor mod maliyet ağırlıkları. */
const FREE_W = 1.0;
const EDGE_W = 2.5;
const MIN_FREE = 2;
/** Dolgu gemisi, başka geminin yolunu kapatmıyor ve kendi yolu da boşsa (ada gibi serbest) eklenen ceza. */
const FILL_FREE_SELF = 3;

type FillCand = { ship: Ship; blockers: number[]; blocked: number[] };

/**
 * Boşluk doldurma adayı: gövde boş hücrelerde; ışını (kenara kadar) başka gemilere değebilir (onlar önce çıkar);
 * gövdesi başka gemilerin ışınına girebilir (o gemiler bu gemiden sonra çıkar). Bağımlılık grafiği
 * döngü oluşturmuyorsa kabul edilir. Seçim: baştan çıkabilen gemileri kapatanı ve kendisi serbest olmayanı tercih eder.
 */
function pickFill(
  lens: readonly ShipLen[],
  size: number,
  occ: Uint8Array,
  owner: Int16Array,
  rayHits: number[][],
  deps: readonly (readonly number[])[],
  blocks: readonly (readonly number[])[],
  edgeMax: number,
  hardness: number,
  rng: Rng,
): FillCand | null {
  let best: FillCand | null = null;
  let bestCost = Infinity;
  const n = deps.length;
  const mark = new Int32Array(n);
  let stamp = 0;
  const stack: number[] = [];
  void edgeMax;
  // hardness 0 (orta zorluk): dolgu serbest gemi sayısını umursamaz; 1 (en sert): serbest gemileri kapatmaya çalışır.
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (occ[y * size + x] !== 0) continue; // baş hücre boş olmalı
      for (const len of lens) {
        for (const dir of DIRS) {
          const { dx, dy } = DIR_VEC[dir];
          const tx = x - dx * (len - 1);
          const ty = y - dy * (len - 1);
          if (tx < 0 || ty < 0 || tx >= size || ty >= size) continue;
          let ok = true;
          for (let k = 1; k < len; k++) {
            if (occ[(y - dy * k) * size + (x - dx * k)] !== 0) { ok = false; break; }
          }
          if (!ok) continue;
          // Işındaki gemiler (blockers); kaya varsa aday geçersiz.
          const blockers: number[] = [];
          let rx = x + dx;
          let ry = y + dy;
          while (rx >= 0 && ry >= 0 && rx < size && ry < size) {
            const c = ry * size + rx;
            if (occ[c] === 2) { ok = false; break; }
            const o = owner[c];
            if (o >= 0 && blockers.indexOf(o) < 0) blockers.push(o);
            rx += dx;
            ry += dy;
          }
          if (!ok) continue;
          // Gövdenin kestiği ışınlar (blocked).
          const blocked: number[] = [];
          for (let k = 0; k < len; k++) {
            const hits = rayHits[(y - dy * k) * size + (x - dx * k)];
            for (let h = 0; h < hits.length; h++) if (blocked.indexOf(hits[h]) < 0) blocked.push(hits[h]);
          }
          // Döngü kontrolü: blocked'tan blocks kenarlarıyla blockers'a varılabiliyorsa Y hem önce hem sonra çıkmalı.
          if (blockers.length > 0 && blocked.length > 0) {
            stamp++;
            for (const b of blockers) mark[b] = stamp;
            let cyc = false;
            stack.length = 0;
            for (const c of blocked) {
              if (mark[c] === stamp) { cyc = true; break; }
            }
            if (!cyc) {
              // BFS: blocked'tan başla, blocks[] boyunca ilerle; blockers'a (mark===stamp) değerse döngü.
              const seen = new Int32Array(n);
              for (const c of blocked) { seen[c] = 1; stack.push(c); }
              while (stack.length && !cyc) {
                const u = stack.pop()!;
                for (const v of blocks[u]) {
                  if (mark[v] === stamp) { cyc = true; break; }
                  if (!seen[v]) { seen[v] = 1; stack.push(v); }
                }
              }
            }
            if (cyc) continue;
          }
          let freed = 0;
          for (const c of blocked) if (deps[c].length === 0) freed++;
          const rayEmpty = x + dx < 0 || y + dy < 0 || x + dx >= size || y + dy >= size;
          let cost = -2 * hardness * freed + rng.next() * 1.2;
          if (blockers.length === 0) cost += hardness * (rayEmpty ? FILL_FREE_SELF + EDGE_W : FILL_FREE_SELF * 0.5);
          if (cost < bestCost) {
            bestCost = cost;
            best = { ship: { id: -1, x, y, len, dir, kind: 'balikci' }, blockers, blocked };
          }
        }
      }
    }
  }
  if (!best) return null;
  const b: FillCand = best;
  return { ...b, ship: { ...b.ship, kind: rng.pick(SHIP_KINDS_BY_LEN[b.ship.len]) } };
}

const DEPTH_WEIGHT = 2;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Mevcut gemilerin zincir derinlikleri (kendi bağımlılıkları dahil). */
function depthsOf(deps: readonly (readonly number[])[]): number[] {
  const n = deps.length;
  const memo = new Array<number>(n).fill(0);
  const d = (i: number): number => {
    if (memo[i]) return memo[i];
    let best = 0;
    for (const j of deps[i]) best = Math.max(best, d(j));
    return (memo[i] = best + 1);
  };
  for (let i = 0; i < n; i++) d(i);
  return memo;
}

/** Yeni gemi (derinlik 1, bağımlılığı yok) `cutters` kümesine bağımlılık eklerse en uzun zincir. */
function depthWith(deps: readonly (readonly number[])[], cutters: ReadonlySet<number>): number {
  const n = deps.length;
  const memo = new Array<number>(n).fill(0);
  const d = (i: number): number => {
    if (memo[i]) return memo[i];
    let best = cutters.has(i) ? 1 : 0;
    for (const j of deps[i]) best = Math.max(best, d(j));
    return (memo[i] = best + 1);
  };
  let max = 1;
  for (let i = 0; i < n; i++) max = Math.max(max, d(i));
  return max;
}

const DIR_LIST = DIRS.map((d) => DIR_VEC[d]);

/**
 * En ucuz (en uygun) yerleşimi seçer. Sıcak döngü: nesne/dizi üretmeden, yalnızca sayı ve typed array ile
 * çalışır. Dolaşma sırası ve rng çağrı sırası eski sürümle aynı, yani aynı level aynı çıkar.
 */
/**
 * rayFree[d * size² + hücre] = 1 ise o hücrenin d yönündeki tüm ilerisi (kenara kadar) boştur.
 * Her yön için tek geçişte hesaplanır: sonraki hücre önce işlenecek şekilde gezilir.
 */
function rayTable(occ: Uint8Array, size: number): Uint8Array {
  const cells = size * size;
  const out = new Uint8Array(DIRS.length * cells);
  for (let di = 0; di < DIRS.length; di++) {
    const { dx, dy } = DIR_VEC[DIRS[di]];
    const base = di * cells;
    for (let yy = 0; yy < size; yy++) {
      const y = dy > 0 ? size - 1 - yy : yy;
      for (let xx = 0; xx < size; xx++) {
        const x = dx > 0 ? size - 1 - xx : xx;
        const nx = x + dx;
        const ny = y + dy;
        const free =
          nx < 0 || ny < 0 || nx >= size || ny >= size
            ? 1
            : occ[ny * size + nx] === 0 && out[base + ny * size + nx] === 1
              ? 1
              : 0;
        out[base + y * size + x] = free;
      }
    }
  }
  return out;
}

function pickCandidate(
  len: ShipLen,
  size: number,
  occ: Uint8Array,
  rayHits: number[][],
  deps: readonly (readonly number[])[],
  cutBias: number,
  desiredCuts: number,
  forbidCuts: boolean,
  steer: Steer | null,
  rng: Rng,
): Ship | null {
  // Sıcak döngü: nesne/dizi üretmeden, aynı sırayla ve aynı rastgele sayı tüketimiyle çalışır
  // (eski sürümle birebir aynı level'ı verir; sadece daha hızlı).
  let bestX = -1;
  let bestY = -1;
  let bestDir: keyof typeof DIR_VEC = 'N';
  let bestCost = Infinity;
  const baseDepths = depthsOf(deps);
  const baseMax = Math.max(1, ...baseDepths);
  const cutIds: number[] = [];
  const cells = size * size;
  const rayFree = rayTable(occ, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      for (let di = 0; di < DIRS.length; di++) {
        const dir = DIRS[di];
        const { dx, dy } = DIR_VEC[dir];
        // Gövde: baş (x,y), arkaya doğru len hücre. Kuyruk ızgara dışındaysa uygun değil.
        const tx = x - dx * (len - 1);
        const ty = y - dy * (len - 1);
        if (tx < 0 || ty < 0 || tx >= size || ty >= size) continue;
        let ok = true;
        for (let k = 0; k < len; k++) {
          if (occ[(y - dy * k) * size + (x - dx * k)] !== 0) { ok = false; break; }
        }
        if (!ok) continue;
        // Işın: başın önünden kenara kadar tamamen boş olmalı (önceden hesaplanmış tablo).
        if (rayFree[di * cells + y * size + x] === 0) continue;

        // Gövdenin kestiği ışınlar (benzersiz gemi id'leri).
        cutIds.length = 0;
        for (let k = 0; k < len; k++) {
          const hits = rayHits[(y - dy * k) * size + (x - dx * k)];
          for (let h = 0; h < hits.length; h++) {
            if (cutIds.indexOf(hits[h]) < 0) cutIds.push(hits[h]);
          }
        }
        if (forbidCuts && cutIds.length > 0) continue;
        let cost = Math.abs(cutIds.length - desiredCuts) + rng.next() * 1.2;
        if (steer) {
          // Serbest (baştan çıkabilen) gemi sayısını hedef eğriye yaklaştır; kenardan dışarı bakanı cezalandır.
          let freed = 0;
          for (let i = 0; i < cutIds.length; i++) if (deps[cutIds[i]].length === 0) freed++;
          const newFree = steer.free + 1 - freed;
          const tFree = Math.max(MIN_FREE, steer.freeFrac * (steer.step + 1));
          cost += FREE_W * Math.abs(newFree - tFree);
          if (x + dx < 0 || y + dy < 0 || x + dx >= size || y + dy >= size) cost += steer.edgeW;
        }
        if (cutBias > 0 && cutIds.length > 0) {
          // Zincir derinliğini artıran adayları ödüllendir (zor levellerde daha güçlü).
          // Derinliği 1'den büyük olan gemileri kesmek zinciri uzatmaz: pahalı hesabı atla.
          let canGrow = false;
          for (let i = 0; i < cutIds.length; i++) {
            if (baseDepths[cutIds[i]] === 1) { canGrow = true; break; }
          }
          const gain = canGrow ? depthWith(deps, new Set(cutIds)) - baseMax : 0;
          cost -= cutBias * DEPTH_WEIGHT * gain;
        }
        if (cost < bestCost) {
          bestCost = cost;
          bestX = x;
          bestY = y;
          bestDir = dir;
        }
      }
    }
  }
  if (bestX < 0) return null;
  return { id: -1, x: bestX, y: bestY, len, dir: bestDir, kind: rng.pick(SHIP_KINDS_BY_LEN[len]) };
}

/** Aynı (params, seed) her zaman aynı level'ı üretir. */
export function generateLevel(params: LevelParams, seed: number): Level {
  const rng = seededRng(seed);
  if (params.freeFrac !== undefined) return generateHard(params, seed, rng);
  for (let count = params.shipCount; count >= 1; count--) {
    let best: { built: Built; score: number; diff: number; placed: number } | null = null;
    for (let t = 0; t < ATTEMPTS; t++) {
      const built = tryBuild(params, count, rng);
      if (!built) continue;
      const placed = built.ships.length;
      const score = analyze({ size: params.size, ...built }).score;
      // Daha az gemi yerleştiyse hedef skor da orantılı küçülür.
      const diff = Math.abs(score - (params.targetScore * placed) / params.shipCount);
      if (!best || placed > best.placed || (placed === best.placed && diff < best.diff)) {
        best = { built, score, diff, placed };
      }
      if (placed === count && (diff <= Math.max(GOOD_ENOUGH, params.targetScore * 0.05) || t + 1 >= POLISH_ATTEMPTS)) break;
    }
    if (best) {
      return {
        levelNo: params.levelNo,
        size: params.size,
        ships: best.built.ships,
        rocks: best.built.rocks,
        difficulty: best.score,
        seed,
        generatorVersion: GENERATOR_VERSION,
      };
    }
  }
  throw new Error(`generateLevel: level ${params.levelNo} üretilemedi`);
}

/** Zor mod: hedef serbest oranı, zincir derinliği ve kenar sınırına en yakın denemeyi seçer. */
const HARD_ATTEMPTS = 14;
const HARD_GOOD_ENOUGH = 1.5;

export type Metrics = { n: number; free: number; depth: number; edgeOut: number; score: number };

export function metricsOf(board: { size: number; ships: Ship[]; rocks: Rock[] }): Metrics {
  const a = analyze(board);
  let edgeOut = 0;
  for (const s of board.ships) if (rayCells(s, board.size).length === 0) edgeOut++;
  return { n: a.n, free: a.free, depth: a.depth, edgeOut, score: a.score };
}

export function hardFitness(m: Metrics, params: LevelParams): number {
  const freeT = params.freeFrac! * m.n;
  const depthT = (params.depthFrac ?? 0.3) * m.n;
  return (
    Math.abs(m.free - freeT) +
    0.5 * Math.max(0, depthT - m.depth) +
    0.1 * Math.max(0, m.depth - depthT) +
    1.5 * Math.max(0, m.edgeOut - (params.edgeMax ?? 3))
  );
}

function generateHard(params: LevelParams, seed: number, rng: Rng): Level {
  for (let count = params.shipCount; count >= 1; count--) {
    let best: { built: Built; m: Metrics; fit: number } | null = null;
    for (let t = 0; t < (params.tries ?? HARD_ATTEMPTS); t++) {
      const built = tryBuild(params, count, rng);
      if (!built) continue;
      const m = metricsOf({ size: params.size, ...built });
      const fit = hardFitness(m, params);
      if (!best || fit < best.fit) best = { built, m, fit };
      if (fit <= HARD_GOOD_ENOUGH) break;
    }
    if (best) {
      return {
        levelNo: params.levelNo,
        size: params.size,
        ships: best.built.ships,
        rocks: best.built.rocks,
        difficulty: best.m.score,
        seed,
        generatorVersion: GENERATOR_VERSION,
      };
    }
  }
  throw new Error(`generateLevel: level ${params.levelNo} üretilemedi`);
}