// 💨 방구차 뿡뿡 - 실시간 연결 (무료 공개 MQTT 중계 서버 사용, 설치/설정 없음)
'use strict';

const params = new URLSearchParams(location.search);
const ROOM = (params.get('room') || 'main').replace(/[^\w가-힣-]/g, '').slice(0, 20) || 'main';
const BROKER = params.get('broker') || 'wss://broker.emqx.io:8084/mqtt';
const TOPIC = 'bangguchar-k7q2/' + ROOM;
const RULE = { ROUND_SEC: 180, RESULT_SEC: 12, MAX: 20, BEANS: 45, FLAGS: 6 };
const NSLOT = RULE.BEANS + RULE.FLAGS; // 콩 0~44, 깃발 45~50
const BASE_EPOCH = Date.UTC(2026, 0, 1);
const Pop = []; // 떠오르는 글자

const Net = {
  client: null, connected: false, everConnected: false, epoch: BASE_EPOCH,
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
    c.subscribe([TOPIC + '/s/+', TOPIC + '/eat', TOPIC + '/epoch', TOPIC + '/npc'], { qos: 0 });
    if (!Net.everConnected) { Net.everConnected = true; setTimeout(() => onReady && onReady(), 700); }
  });
  c.on('close', () => { Net.connected = false; });
  c.on('offline', () => { Net.connected = false; });
  c.on('message', (topic, payload) => {
    let m; try { m = JSON.parse(payload.toString()); } catch (e) { return; }
    if (topic.endsWith('/epoch')) { if (Number(m.epoch) > 0) Net.epoch = Number(m.epoch); return; }
    if (topic.endsWith('/eat')) { onEatMsg(m); return; }
    if (topic.endsWith('/npc')) { if (typeof onNpcMsg === 'function') onNpcMsg(m); return; }
    onState(m);
  });
}
function pub(sub, obj, opts) { if (Net.client && Net.connected) Net.client.publish(TOPIC + sub, JSON.stringify(obj), opts || { qos: 0 }); }

// ───────── 시간과 판 ─────────
function sNow() { return Date.now(); }
function roundInfo() {
  const now = Date.now(), cyc = (RULE.ROUND_SEC + RULE.RESULT_SEC) * 1000;
  const n = Math.floor((now - Net.epoch) / cyc);
  const into = (now - Net.epoch) - n * cyc;
  const play = into < RULE.ROUND_SEC * 1000;
  const ri = { round: n + 1, phase: play ? 'play' : 'result', start: Net.epoch + n * cyc,
    left: Math.max(0, Math.ceil((play ? RULE.ROUND_SEC * 1000 - into : cyc - into) / 1000)) };
  if (ri.round !== Net.beanRound) { Net.beanRound = ri.round; Net.gens.fill(0); Net.golds.clear(); }
  return ri;
}
function restartAll() { pub('/epoch', { epoch: Date.now() }, { qos: 1, retain: true }); }

// ───────── 받은 정보 정리 ─────────
const num = (v, d = 0) => (typeof v === 'number' && isFinite(v) ? v : d);
function onState(m) {
  if (!m || typeof m.id !== 'string' || m.id === Net.myId) return;
  const now = Date.now();
  let p = Net.peers.get(m.id);
  if (!p) {
    if (Net.peers.size >= 40) return;
    p = { id: m.id, buf: [], farts: new Map() }; Net.peers.set(m.id, p);
  }
  p.name = String(m.n || '?').slice(0, 8); p.color = /^#[0-9a-f]{3,8}$/i.test(m.c) ? m.c : '#888';
  p.round = num(m.r); p.sc = num(m.sc); p.hc = num(m.hc); p.big = num(m.big); p.boost = num(m.bo); p.lives = num(m.lv, 3); p.out = !!m.out; p.hv = m.hv === 0 ? 0 : 1; p.hb = m.hb && typeof m.hb === 'object' ? m.hb : {};
  p.last = now;
  p.buf.push([now, num(m.x), num(m.y), num(m.d, -1), num(m.st)]);
  while (p.buf.length > 2 && p.buf[1][0] < now - 2000) p.buf.shift();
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
function prunePeers() {
  const now = Date.now();
  for (const [id, p] of Net.peers) if (now - p.last > 4000) { Net.peers.delete(id); angles.delete(id); }
}
function activePeers() { prunePeers(); return [...Net.peers.values()]; }

// 다른 사람 차의 지금 보여줄 위치 (살짝 늦게 그려서 부드럽게)
function otherPos(id) {
  const p = Net.peers.get(id); if (!p) return null;
  const b = p.buf; if (!b.length) return null;
  const R = Date.now() - 180;
  if (R <= b[0][0]) return { x: b[0][1], y: b[0][2], d: b[0][3], st: b[0][4] };
  for (let i = 1; i < b.length; i++) if (b[i][0] >= R) {
    const a = b[i - 1], c = b[i], k = (R - a[0]) / Math.max(1, c[0] - a[0]);
    if (Math.hypot(c[1] - a[1], c[2] - a[2]) > 150) return { x: c[1], y: c[2], d: c[3], st: c[4] };
    return { x: a[1] + (c[1] - a[1]) * k, y: a[2] + (c[2] - a[2]) * k, d: c[3], st: a[4] };
  }
  const l = b[b.length - 1];
  return { x: l[1], y: l[2], d: l[3], st: l[4] };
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
  const k = Math.floor((Date.now() - ri.start) / CFG.GOLD_EVERY);
  if (ri.phase === 'play' && k >= 1 && !Net.golds.has(k) && !(pending && pending.has('gold' + k)))
    out.push({ ...goldPos(ri.round, k), gold: true, k });
  return out;
}

// 장면 만들기 (me 가 없으면 선생님 화면)
function buildScene(ri, me, myScore, pending, dt, npcs) {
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
