import { buildLevel, getParams } from '../src/game/levelConfig';
import { solve } from '../src/game/solver';
import { analyze } from '../src/game/difficulty';
import { canExit } from '../src/game/rules';
import { isShapeLevel } from '../src/game/shapes';

const COUNT = Number(process.argv[2] ?? 1000);
const BUCKET = 50;

type Row = { n: number; diff: number; target: number; free: number; depth: number; ships: number; wantShips: number; rocks: number; wantRocks: number; ms: number };
const rows: Row[] = [];
const problems: string[] = [];

for (let n = 1; n <= COUNT; n++) {
  const p = getParams(n);
  const t0 = Date.now();
  const level = buildLevel(n);
  const ms = Date.now() - t0;

  if (!solve(level)) problems.push(`level ${n}: çözülemez`);
  let rem = [...level.ships];
  for (const s of level.ships) {
    if (!canExit(s, rem, level.rocks, level.size)) { problems.push(`level ${n}: S1..SN sırası geçersiz (gemi ${s.id})`); break; }
    rem = rem.filter((r) => r.id !== s.id);
  }
  const shape = isShapeLevel(n);
  if (!shape && level.ships.length < Math.ceil(p.shipCount * 0.8)) problems.push(`level ${n}: gemi ${level.ships.length}/${p.shipCount}`);
  if (!shape && level.rocks.length !== p.rocks) problems.push(`level ${n}: kaya ${level.rocks.length}/${p.rocks}`);
  const a = analyze(level);
  if (p.cutBias === 0 && a.free !== a.n) problems.push(`level ${n}: öğretici ama bağımlılık var (free ${a.free}/${a.n})`);

  rows.push({ n, diff: a.score, target: p.targetScore, free: a.free, depth: a.depth, ships: level.ships.length, wantShips: p.shipCount, rocks: level.rocks.length, wantRocks: p.rocks, ms });
}

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const f = (x: number) => x.toFixed(1).padStart(6);
console.log('level aralığı |  skor | hedef |  free | derinlik | ort ms | max ms');
for (let i = 0; i < rows.length; i += BUCKET) {
  const b = rows.slice(i, i + BUCKET);
  console.log(`${String(b[0].n).padStart(4)}-${String(b[b.length - 1].n).padEnd(5)} |${f(avg(b.map((r) => r.diff)))} |${f(avg(b.map((r) => r.target)))} |${f(avg(b.map((r) => r.free)))} |${f(avg(b.map((r) => r.depth)))}   |${f(avg(b.map((r) => r.ms)))} |${f(Math.max(...b.map((r) => r.ms)))}`);
}
console.log('\nilk 15 level (skor / hedef / free / derinlik):');
for (const r of rows.slice(0, 15)) console.log(`  ${String(r.n).padStart(2)}: ${r.diff} / ${r.target.toFixed(1)} / ${r.free}/${r.ships} / ${r.depth}`);

const late = rows.filter((r) => r.n > 100);
const kind = (r: Row) => (r.n % 10 === 0 ? 'zor' : r.n % 5 === 0 ? 'kolay' : 'normal');
console.log('\ntestere dişi (level > 100) ort. skor:');
for (const k of ['kolay', 'normal', 'zor']) console.log(`  ${k.padEnd(7)}${f(avg(late.filter((r) => kind(r) === k).map((r) => r.diff)))}`);

if (problems.length) {
  console.log(`\n${problems.length} SORUN:`);
  problems.slice(0, 40).forEach((p) => console.log('  ' + p));
  process.exit(1);
}
console.log(`\n${COUNT} level: hepsi geçerli.`);