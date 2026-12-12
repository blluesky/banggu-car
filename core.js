// 💨 방귀차 뿡뿡 - 지도, 자동차 움직임, 콩 위치 (모든 사람의 컴퓨터에서 똑같이 계산됨)
'use strict';

const CFG = {
  TILE: 40, SPEED: 200, CAR: 14, GAS_MAX: 5, GAS_REGEN: 2.2, FART_COOLDOWN: 0.3,
  CLOUD_LIFE: 4500, STUN: 2.0, SAFE: 3.5, GOLD_EVERY: 20000,
  BOOST_SEC: 5, BOOST_MULT: 1.6, FLAG_SCORE: 50,
};

function mulberry(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ───────── 지도 (여러 가지) ─────────
// P: 블록 크기(칸), NX·NY: 길 교차점 수, cut: 막힌 길 비율, plaza: 확 트인 광장 수, th: 꾸미기 테마
const MAPS = [
  { name: '🌳 공원 마을', seed: 20261130, P: 6, NX: 9, NY: 7, cut: 0.33, plaza: 0, th: 'park' },
  { name: '❄️ 눈꽃 마을', seed: 7311, P: 6, NX: 9, NY: 7, cut: 0.25, plaza: 2, th: 'snow' },
  { name: '🏜️ 사막 미로', seed: 4402, P: 6, NX: 9, NY: 7, cut: 0.45, plaza: 0, th: 'desert' },
  { name: '🌃 밤의 도시', seed: 9128, P: 5, NX: 11, NY: 8, cut: 0.2, plaza: 1, th: 'city' },
  { name: '🏝️ 바닷가 섬', seed: 5550, P: 7, NX: 8, NY: 6, cut: 0.3, plaza: 1, th: 'beach' },
  { name: '🍭 사탕 나라', seed: 3131, P: 6, NX: 9, NY: 7, cut: 0.38, plaza: 2, th: 'candy' },
];
function makeMap(def, idx) {
  const P = def.P, NX = def.NX, NY = def.NY, W = (NX - 1) * P + 2, H = (NY - 1) * P + 2;
  const rnd = mulberry(def.seed);
  const t = new Uint8Array(W * H);
  const setRect = (x0, y0, w, h, v) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) t[y * W + x] = v; };
  for (let j = 0; j < NY; j++) setRect(0, j * P, W, 2, 1);
  for (let i = 0; i < NX; i++) setRect(i * P, 0, 2, H, 1);
  const segs = [];
  for (let j = 1; j < NY - 1; j++) for (let i = 0; i < NX - 1; i++) segs.push({ a: [i, j], b: [i + 1, j], h: true, on: true });
  for (let i = 1; i < NX - 1; i++) for (let j = 0; j < NY - 1; j++) segs.push({ a: [i, j], b: [i, j + 1], h: false, on: true });
  const key = (i, j) => j * NX + i;
  const degree = (i, j) => {
    let d = 0;
    if (i === 0 || i === NX - 1) d += (j > 0) + (j < NY - 1);
    if (j === 0 || j === NY - 1) d += (i > 0) + (i < NX - 1);
    for (const s of segs) if (s.on && ((s.a[0] === i && s.a[1] === j) || (s.b[0] === i && s.b[1] === j))) d++;
    return d;
  };
  const connected = () => {
    const adj = new Map();
    const link = (p, q) => { const a = key(...p), b = key(...q); if (!adj.has(a)) adj.set(a, []); if (!adj.has(b)) adj.set(b, []); adj.get(a).push(b); adj.get(b).push(a); };
    for (let i = 0; i < NX - 1; i++) { link([i, 0], [i + 1, 0]); link([i, NY - 1], [i + 1, NY - 1]); }
    for (let j = 0; j < NY - 1; j++) { link([0, j], [0, j + 1]); link([NX - 1, j], [NX - 1, j + 1]); }
    for (const s of segs) if (s.on) link(s.a, s.b);
    const seen = new Set([0]), st = [0];
    while (st.length) { const n = st.pop(); for (const m of adj.get(n) || []) if (!seen.has(m)) { seen.add(m); st.push(m); } }
    return seen.size === NX * NY;
  };
  const order = segs.map((s, k) => [rnd(), k]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  let removed = 0;
  for (const k of order) {
    if (removed >= segs.length * def.cut) break;
    const s = segs[k];
    s.on = false;
    if (degree(...s.a) < 2 || degree(...s.b) < 2 || !connected()) { s.on = true; continue; }
    removed++;
    if (s.h) setRect(s.a[0] * P + 2, s.a[1] * P, P - 2, 2, 0);
    else setRect(s.a[0] * P, s.a[1] * P + 2, 2, P - 2, 0);
  }
  // 광장: 블록 하나를 통째로 길로 (확 트인 곳)
  for (let k = 0; k < def.plaza; k++) {
    const i = 1 + Math.floor(rnd() * (NX - 3)), j = 1 + Math.floor(rnd() * (NY - 3));
    setRect(i * P + 2, j * P + 2, P - 2, P - 2, 1);
    setRect(i * P, j * P + 2, 2, P - 2, 1); setRect(i * P + 2, j * P, P - 2, 2, 1);
    setRect((i + 1) * P, j * P + 2, 2, P - 2, 1); setRect(i * P + 2, (j + 1) * P, P - 2, 2, 1);
  }
  const road = [];
  for (let i = 0; i < t.length; i++) if (t[i]) road.push(i);
  return { w: W, h: H, t, tile: CFG.TILE, pw: W * CFG.TILE, ph: H * CFG.TILE, road, idx, name: def.name, th: def.th, seed: def.seed };
}
let MAP = makeMap(MAPS[0], 0);
// 지도 바꾸기 (선생님 화면이 정한 지도로)
function setMap(i) {
  i = Math.max(0, Math.min(MAPS.length - 1, Number(i) | 0));
  if (MAP.idx === i) return false;
  MAP = makeMap(MAPS[i], i);
  if (typeof resetMapCaches === 'function') resetMapCaches();
  return true;
}

function isRoadPx(px, py) {
  const tx = Math.floor(px / CFG.TILE), ty = Math.floor(py / CFG.TILE);
  if (tx < 0 || ty < 0 || tx >= MAP.w || ty >= MAP.h) return false;
  return MAP.t[ty * MAP.w + tx] === 1;
}
function boxFree(x, y) {
  const r = CFG.CAR - 0.01;
  return isRoadPx(x - r, y - r) && isRoadPx(x + r, y - r) && isRoadPx(x - r, y + r) && isRoadPx(x + r, y + r);
}
const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
const ANG = [0, Math.PI / 2, Math.PI, -Math.PI / 2];

function roadSpot(rng) {
  const T = CFG.TILE;
  for (let tries = 0; tries < 100; tries++) {
    const idx = MAP.road[Math.floor(rng() * MAP.road.length)];
    const x = (idx % MAP.w) * T + T / 2, y = Math.floor(idx / MAP.w) * T + T / 2;
    const cx = x + (isRoadPx(x + T, y) ? T / 2 : -T / 2);
    const cy = y + (isRoadPx(x, y + T) ? T / 2 : -T / 2);
    const px = boxFree(cx, y) ? cx : x, py = boxFree(px, cy) ? cy : y;
    if (boxFree(px, py)) return { x: px, y: py };
  }
  return { x: T, y: T };
}
// 콩 i번이 g번째로 다시 생겨날 때의 위치 (모두에게 똑같음)
function beanPos(round, i, g) { return roadSpot(mulberry(round * 100003 + i * 7919 + g * 104729 + 17)); }
function goldPos(round, k) { return roadSpot(mulberry(round * 7777 + k * 3301 + 99991)); }
function flagPos(round, i, g) { return roadSpot(mulberry(round * 31337 + i * 7717 + g * 1301 + 555)); }

// ───────── 내 자동차 움직이기 ─────────
function stepCar(p, dt) {
  p.cool = Math.max(0, p.cool - dt);
  p.safe = Math.max(0, p.safe - dt);
  if (p.gas < CFG.GAS_MAX) { p.regen += dt; if (p.regen >= CFG.GAS_REGEN) { p.regen = 0; p.gas++; } } else p.regen = 0;
  if (p.boost > 0) p.boost = Math.max(0, p.boost - dt);
  if (p.stun > 0) { p.stun -= dt; p.spin += dt * 14; return; }
  p.spin = 0;
  const st = CFG.SPEED * (p.mul || 1) * (p.boost > 0 ? CFG.BOOST_MULT : 1) * dt;
  let moved = false;
  if (p.want >= 0 && p.want !== p.dir) {
    const wx = DX[p.want], wy = DY[p.want];
    if (boxFree(p.x + wx * st, p.y + wy * st)) { p.dir = p.want; p.x += wx * st; p.y += wy * st; moved = true; }
    else {
      const ax = wy !== 0 ? 1 : 0, ay = wx !== 0 ? 1 : 0;
      outer: for (let o = 1; o <= 22; o++) for (const s of [1, -1]) {
        if (boxFree(p.x + ax * s * o + wx * st, p.y + ay * s * o + wy * st)) {
          const sh = Math.min(o, st);
          if (boxFree(p.x + ax * s * sh, p.y + ay * s * sh)) { p.x += ax * s * sh; p.y += ay * s * sh; moved = true; }
          break outer;
        }
      }
    }
  }
  if (!moved && p.dir >= 0) {
    const dx = DX[p.dir], dy = DY[p.dir];
    if (boxFree(p.x + dx * st, p.y + dy * st)) { p.x += dx * st; p.y += dy * st; }
    else for (let k = st / 2; k > 0.5; k /= 2) if (boxFree(p.x + dx * k, p.y + dy * k)) { p.x += dx * k; p.y += dy * k; }
  }
}
function cloudR(ageMs, big) { return (big ? 44 : 24) + Math.min(ageMs / 1000, 1) * (big ? 16 : 8); }
