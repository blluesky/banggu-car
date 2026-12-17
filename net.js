// 💨 방귀차 뿡뿡 - 실시간 연결 (무료 공개 MQTT 중계 서버 사용, 설치/설정 없음)
'use strict';

const params = new URLSearchParams(location.search);
const ROOM = (params.get('room') || 'main').replace(/[^\w가-힣-]/g, '').slice(0, 20) || 'main';
const BROKER = params.get('broker') || 'wss://broker.emqx.io:8084/mqtt';
const TOPIC = 'bangguchar-k7q2/' + ROOM;
const RULE = { ROUND_SEC: 180, RESULT_SEC: 12, MAX: 50, BEANS: 45, FLAGS: 6 };
const NSLOT = RULE.BEANS + RULE.FLAGS; // 콩 0~44, 깃발 45~50
const COUNT_MS = 3500; // 선생님이 출발을 누른 뒤 모두 함께 3, 2, 1
const Pop = []; // 떠오르는 글자

const Net = {
  client: null, connected: false, everConnected: false,
  game: { n: 0, start: 0, st: 'wait', by: '', m: 0 },   // 선생님 화면이 정해 주는 판 상태
  off: 0, clk: [], clkSrc: '', synced: false,      // 선생님 화면 시계에 맞추기
  peers: new Map(),          // id -> {id,name,color,round,sc,hc,big,hb,buf,last,farts:Map}
  beanRound: 0, gens: new Array(NSLOT).fill(0), golds: new Set(),
  lastSt: new Map(), myId: null, onEat: null,
};

function netStart(myId, onReady) {
  Net.myId = myId;
  const c = mqtt.connect(BROKER, { clientId: 'bg_' + Math.random().toString(16).slice(2, 10), clean: true, keepalive: 30, reconnectPeriod: 2000, connectTimeout: 8000 });
  Net.client = c;
  c.on('connect', () => {
    Net.connected = true;
    c.subscribe([TOPIC + '/s/+', TOPIC + '/eat', TOPIC + '/game', TOPIC + '/clock', TOPIC + '/npc'], { qos: 0 });
    if (!Net.everConnected) { Net.everConnected = true; setTimeout(() => onReady && onReady(), 700); }
  });
  c.on('close', () => { Net.connected = false; });
  c.on('offline', () => { Net.connected = false; });
  c.on('message', (topic, payload) => {
    let m; try { m = JSON.parse(payload.toString()); } catch (e) { return; }
    if (topic.endsWith('/game')) { onGameMsg(m); return; }
    if (topic.endsWith('/clock')) { onClockMsg(m); return; }
    if (topic.endsWith('/eat')) { onEatMsg(m); return; }
    if (topic.endsWith('/npc')) { if (typeof onNpcMsg === 'function') onNpcMsg(m); return; }
    onState(m);
  });
}
function pub(sub, obj, opts) { if (Net.client && Net.connected) Net.client.publish(TOPIC + sub, JSON.stringify(obj), opts || { qos: 0 }); }

// ───────── 모두 같은 시계 (선생님 화면 시계에 맞춤) ─────────
// 선생님 화면이 1초마다 자기 시계를 알려 주면, 받은 값 중 가장 덜 늦게 온 값으로 차이를 맞춰요.
function sNow() { return Date.now() + Net.off; }
function onClockMsg(m) {
  if (!m || typeof m.id !== 'string' || !(Number(m.t) > 0) || m.id === Net.myId) return;
  const src = Net.game.by || Net.clkSrc || m.id;
  if (m.id !== src) return;
  if (Net.clkSrc !== src) { Net.clkSrc = src; Net.clk = []; }
  const now = Date.now();
  Net.clk.push([now, Number(m.t) - now]);
  while (Net.clk.length > 25 || (Net.clk.length > 3 && now - Net.clk[0][0] > 30000)) Net.clk.shift();
  Net.off = Math.max(...Net.clk.map(c => c[1]));
  Net.synced = true;
}
function onGameMsg(m) {
  if (!m || !(Number(m.n) >= 0)) return;
  const by = typeof m.by === 'string' ? m.by : '';
  if (by && by !== Net.game.by) { Net.clk = []; Net.clkSrc = by; if (by === Net.myId) { Net.off = 0; Net.synced = true; } }
  Net.game = { n: Number(m.n), start: Number(m.start) || 0, st: m.st === 'run' ? 'run' : 'wait', by, m: Number(m.m) || 0 };
  setMap(Net.game.m);
}
function resetMapCaches() {
  beanCache.clear();
  if (typeof mapCanvas !== 'undefined') mapCanvas = null;
  if (typeof NPC !== 'undefined') { NPC.list = []; NPC.buf = []; NPC.round = -1; NPC.latest = null; }
  for (const p of Net.peers.values()) { p.gh = null; p.ref = null; }
}
// 선생님 화면: 출발 승인 / 이번 판 끝내기 / 시계 알려 주기
// pick: 'auto' 이면 판마다 다른 지도, 숫자면 그 지도
function teacherStart(pick) {
  let m = Number(pick);
  if (pick === 'auto' || !(m >= 0 && m < MAPS.length)) { do { m = Math.floor(Math.random() * MAPS.length); } while (MAPS.length > 1 && m === MAP.idx && Net.game.n > 0); }
  const g = { n: Net.game.n + 1, start: Date.now() + COUNT_MS, st: 'run', by: Net.myId, m };
  setMap(m);
  Net.off = 0; Net.synced = true; Net.clk = []; Net.clkSrc = Net.myId;
  Net.game = g; pub('/game', g, { qos: 1, retain: true }); publishClock();
}
function teacherStop() {
  const g = { n: Net.game.n, start: Net.game.start, st: 'wait', by: Net.myId, m: MAP.idx };
  Net.game = g; pub('/game', g, { qos: 1, retain: true });
}
function publishClock() { pub('/clock', { id: Net.myId, t: Math.round(sNow()) }); }

// ───────── 판 ─────────
// wait: 선생님 출발 승인 기다리기 · count: 3,2,1 · play: 달리기 · result: 시상대
function roundInfo() {
  const now = sNow(), G = Net.game, R = RULE.ROUND_SEC * 1000, E = RULE.RESULT_SEC * 1000;
  let ri;
  if (G.st !== 'run' || !G.start) ri = { round: G.n, phase: 'wait', start: G.start, left: RULE.ROUND_SEC, elapsed: 0 };
  else {
    const into = now - G.start;
    if (into < 0) ri = { round: G.n, phase: 'count', start: G.start, left: Math.ceil(-into / 1000), elapsed: into };
    else if (into < R) ri = { round: G.n, phase: 'play', start: G.start, left: Math.max(0, Math.ceil((R - into) / 1000)), elapsed: into };
    else if (into < R + E) ri = { round: G.n, phase: 'result', start: G.start, left: Math.max(0, Math.ceil((R + E - into) / 1000)), elapsed: into };
    else ri = { round: G.n, phase: 'wait', start: G.start, left: RULE.ROUND_SEC, elapsed: into, after: true };
  }
  if (ri.round !== Net.beanRound) { Net.beanRound = ri.round; Net.gens.fill(0); Net.golds.clear(); }
  return ri;
}

// ───────── 받은 정보 정리 ─────────
const num = (v, d = 0) => (typeof v === 'number' && isFinite(v) ? v : d);
function onState(m) {
  if (!m || typeof m.id !== 'string' || m.id === Net.myId) return;
  const now = Date.now();
  let p = Net.peers.get(m.id);
  if (!p) {
    if (Net.peers.size >= 60) return;
    p = { id: m.id, buf: [], farts: new Map() }; Net.peers.set(m.id, p);
  }
  p.name = String(m.n || '?').slice(0, 8); p.color = /^#[0-9a-f]{3,8}$/i.test(m.c) ? m.c : '#888';
  p.round = num(m.r); p.sc = num(m.sc); p.hc = num(m.hc); p.big = num(m.big); p.boost = num(m.bo); p.lives = num(m.lv, 3); p.out = !!m.out; p.hv = m.hv === 0 ? 0 : 1; p.hb = m.hb && typeof m.hb === 'object' ? m.hb : {};
  p.last = now;
  // 받은 위치를 '지금'까지 앞으로 굴려 보고(예측), 화면 속 차는 그쪽으로 부드럽게 따라가요
  const moving = roundInfo().phase === 'play' && p.hv !== 0 && !p.out;
  const age = !moving ? 0 : Net.synced && m.t ? Math.max(0, Math.min(600, sNow() - num(m.t))) : 100;
  p.st = num(m.st); p.d = num(m.d, -1);
  p.ref = predictCar(num(m.x), num(m.y), p.d, p.st === 1 ? 99 : 0, p.boost ? 99 : 0, 1, age);
  followRef(p);
  const ri = roundInfo();
  if (Array.isArray(m.f) && p.round === ri.round) for (const f of m.f.slice(0, 12)) {
    const key = String(f[0]);
    if (p.farts.has(key)) continue;
    const age = num(f[4]);
    p.farts.set(key, { x: num(f[1]), y: num(f[2]), big: f[3] ? 1 : 0, born: now - age });
    if (age < 1500) fartFx(num(f[1]), num(f[2]), f[3] ? 1 : 0, false);
  }
  for (const [k, f] of p.farts) if (now - f.born > CFG.CLOUD_LIFE + 1000) p.farts.delete(k);
  // 콩 상태 맞추기 (늦게 들어온 사람도 같은 콩을 보도록)
  if (Array.isArray(m.bg) && m.r === ri.round) {
    for (let i = 0; i < NSLOT; i++) if (num(m.bg[i]) > Net.gens[i]) Net.gens[i] = num(m.bg[i]);
    for (const k of m.gk || []) Net.golds.add(num(k));
  }
}
function onEatMsg(m) {
  const ri = roundInfo();
  if (!m || m.r !== ri.round) return;
  let won = false;
  if (m.k != null) { if (!Net.golds.has(m.k)) { Net.golds.add(m.k); won = true; } }
  else if (m.i >= 0 && m.i < NSLOT && Net.gens[m.i] === m.g) { Net.gens[m.i]++; won = true; }
  if (Net.onEat) Net.onEat(m, won && m.id === Net.myId);
}
// ───────── 다른 차를 끊김 없이 움직이기 ─────────
function mkCar(x, y, d, mul) { return { x, y, dir: d, want: d, stun: 0, safe: 0, spin: 0, gas: 0, regen: 0, cool: 0, boost: 0, mul: mul || 1 }; }
function advanceCar(c, sec) { let t = Math.min(sec, 0.6); while (t > 1e-4) { const h = Math.min(t, 1 / 60); stepCar(c, h); t -= h; } }
function predictCar(x, y, d, stun, boost, mul, ageMs) { const c = mkCar(x, y, d, mul); c.stun = stun; c.boost = boost; advanceCar(c, ageMs / 1000); return c; }
// o = { ref, gh }: ref 는 받은 값으로 예측한 위치, gh 는 화면에 그리는 차
function followRef(o, snap) {
  const r = o.ref;
  if (!o.gh || Math.hypot(r.x - o.gh.x, r.y - o.gh.y) > (snap || 160)) { o.gh = Object.assign({}, r); return; }
  o.gh.dir = r.dir; o.gh.want = r.dir; o.gh.stun = r.stun; o.gh.boost = r.boost; o.gh.mul = r.mul;
}
function stepGhost(o, dt, move) {
  if (!o.ref || !o.gh) return;
  if (move !== false) { stepCar(o.ref, dt); stepCar(o.gh, dt); }
  // 차이를 부드럽게 줄이되, 한 번에 너무 많이 옮기지 않아요(순간이동처럼 보이지 않게, 최대 초당 520px)
  const k = 1 - Math.exp(-dt / 0.12), ex = (o.ref.x - o.gh.x) * k, ey = (o.ref.y - o.gh.y) * k, m = Math.hypot(ex, ey), cap = 520 * dt;
  const f = m > cap ? cap / m : 1;
  o.gh.x += ex * f; o.gh.y += ey * f;
}
function tickGhosts(dt) { const play = roundInfo().phase === 'play'; for (const p of Net.peers.values()) stepGhost(p, dt, play && p.hv !== 0 && !p.out); }
function prunePeers() {
  const now = Date.now();
  for (const [id, p] of Net.peers) if (now - p.last > 4000) { Net.peers.delete(id); angles.delete(id); }
}
function activePeers() { prunePeers(); return [...Net.peers.values()]; }

// 다른 사람 차의 지금 보여줄 위치
function otherPos(id) {
  const p = Net.peers.get(id); if (!p || !p.gh) return null;
  return { x: p.gh.x, y: p.gh.y, d: p.d, st: p.st };
}
const angles = new Map();
function smoothAngle(id, d, dt) {
  let a = angles.get(id);
  if (a === undefined) a = ANG[Math.max(0, d)];
  if (d >= 0) { let diff = ANG[d] - a; diff = Math.atan2(Math.sin(diff), Math.cos(diff)); a += diff * Math.min(1, dt * 14); }
  angles.set(id, a);
  return a;
}

// 지금 화면에 있어야 할 콩
const beanCache = new Map();
function cachedBean(r, i, g) {
  const key = r + ':' + i + ':' + g;
  let v = beanCache.get(key);
  if (!v) { v = beanPos(r, i, g); beanCache.set(key, v); if (beanCache.size > 3000) beanCache.clear(); }
  return v;
}
function cachedFlag(r, i, g) {
  const key = 'f' + r + ':' + i + ':' + g;
  let v = beanCache.get(key);
  if (!v) { v = flagPos(r, i, g); beanCache.set(key, v); }
  return v;
}
function currentBeans(ri, pending) {
  const out = [];
  for (let i = 0; i < RULE.BEANS; i++) {
    const g = Net.gens[i];
    if (pending && pending.has('b' + i + ':' + g)) continue;
    out.push({ ...cachedBean(ri.round, i, g), i, g, gold: false });
  }
  for (let i = RULE.BEANS; i < NSLOT; i++) {
    const g = Net.gens[i];
    if (pending && pending.has('b' + i + ':' + g)) continue;
    out.push({ ...cachedFlag(ri.round, i, g), i, g, flag: true });
  }
  const k = Math.floor((sNow() - ri.start) / CFG.GOLD_EVERY);
  if (ri.phase === 'play' && k >= 1 && !Net.golds.has(k) && !(pending && pending.has('gold' + k)))
    out.push({ ...goldPos(ri.round, k), gold: true, k });
  return out;
}

// 장면 만들기 (me 가 없으면 선생님 화면)
function buildScene(ri, me, myScore, pending, dt, npcs) {
  tickGhosts(dt);
  const cars = [], clouds = [], now = Date.now();
  for (const p of activePeers()) {
    if (p.round !== ri.round) continue;
    const pos = otherPos(p.id); if (!pos) continue;
    if (p.out) { addClouds(p); continue; }
    const a = smoothAngle(p.id, pos.d, dt) + (pos.st === 1 ? now / 70 : 0);
    if (pos.st === 1 && Net.lastSt.get(p.id) !== 1) popup(pos.x, pos.y - 30, '으악 냄새! 😵', '#c6ff00');
    Net.lastSt.set(p.id, pos.st);
    cars.push({ id: p.id, x: pos.x, y: pos.y, a, color: p.color, name: p.name, mine: false, status: pos.st, big: p.big, boost: p.boost && pos.st !== 1 });
    for (const [k, f] of p.farts) {
      const age = now - f.born;
      if (age >= 0 && age < CFG.CLOUD_LIFE) clouds.push({ x: f.x, y: f.y, age, big: f.big, seed: k.length + f.x % 97, owner: p.id, born: f.born });
    }
  }
  function addClouds(p) {
    for (const [k, f] of p.farts) {
      const age = now - f.born;
      if (age >= 0 && age < CFG.CLOUD_LIFE) clouds.push({ x: f.x, y: f.y, age, big: f.big, seed: k.length + f.x % 97, owner: p.id, born: f.born });
    }
  }
  if (me && !me.out) {
    cars.push({ id: me.id, x: me.x, y: me.y, a: smoothAngle(me.id, me.dir, dt) + me.spin, color: me.color, name: me.name, mine: true,
      status: me.stun > 0 ? 1 : (me.safe > 0 ? 2 : 0), big: me.big, boost: me.boost > 0 && me.stun <= 0 });
    for (const f of me.farts) {
      const age = now - f.born;
      if (age >= 0 && age < CFG.CLOUD_LIFE) clouds.push({ x: f.x, y: f.y, age, big: f.big, seed: f.x % 97, owner: me.id, born: f.born });
    }
  }
  clouds.sort((a, b) => a.born - b.born);
  if (me) for (const f of (me.out ? me.farts : [])) {
    const age = now - f.born;
    if (age >= 0 && age < CFG.CLOUD_LIFE) clouds.push({ x: f.x, y: f.y, age, big: f.big, seed: f.x % 97, owner: me.id, born: f.born });
  }
  return { cars, clouds, beans: currentBeans(ri, pending), npcs: npcs || [] };
}
function ranking(ri, mine) {
  const list = activePeers().filter(p => p.round === ri.round).map(p => ({ id: p.id, name: p.name, color: p.color, sc: p.sc, hc: p.hc, lives: p.lives, out: p.out }));
  if (mine) list.push(mine);
  return list.sort((a, b) => b.sc - a.sc);
}
