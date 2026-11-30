// 💨 방구차 뿡뿡 - 서버(Apps Script) 통신, 그림, 소리
'use strict';

const API = new URLSearchParams(location.search).get('api') || window.BANGGU_API || '';

const Net = {
  clock: null, offset: 0, players: [], beans: null, ok: false, lastOk: 0,
  avgInt: 900, lastSyncAt: 0, buf: new Map(), seenFarts: new Set(), lastSt: new Map(),
};
const Pop = []; // 떠오르는 글자

async function api(req) {
  const t0 = Date.now();
  const r = await fetch(API, { method: 'POST', body: JSON.stringify(req), redirect: 'follow' });
  const data = await r.json();
  const t1 = Date.now();
  if (data.clock) {
    const off = data.clock.now - (t0 + t1) / 2;
    Net.offset = Net.clock ? Net.offset * 0.8 + off * 0.2 : off;
    Net.clock = data.clock;
  }
  return data;
}
function sNow() { return Date.now() + Net.offset; }
function roundInfo() {
  const c = Net.clock; if (!c) return null;
  const now = sNow(), cyc = (c.roundSec + c.resultSec) * 1000;
  const n = Math.floor((now - c.epoch) / cyc);
  const into = (now - c.epoch) - n * cyc;
  const play = into < c.roundSec * 1000;
  return { round: n + 1, phase: play ? 'play' : 'result', start: c.epoch + n * cyc,
    left: Math.max(0, Math.ceil((play ? c.roundSec * 1000 - into : cyc - into) / 1000)) };
}
function renderDelay() { return Math.max(500, Math.min(3000, Net.avgInt * 1.8 + 250)); }

// 서버에서 받은 다른 사람 정보 정리
function absorb(data, myId) {
  const now = Date.now();
  if (Net.lastSyncAt) Net.avgInt = Net.avgInt * 0.8 + (now - Net.lastSyncAt) * 0.2;
  Net.lastSyncAt = now; Net.ok = true; Net.lastOk = now;
  Net.players = data.players || [];
  Net.beans = data.beans || null;
  const ri = roundInfo();
  const alive = new Set();
  for (const p of Net.players) {
    alive.add(p.id);
    if (p.id === myId) continue;
    let b = Net.buf.get(p.id);
    if (!b) { b = []; Net.buf.set(p.id, b); }
    const lastT = b.length ? b[b.length - 1][0] : 0;
    for (const s of p.tr || []) if (s[0] > lastT) b.push(s);
    while (b.length > 2 && b[1][0] < sNow() - 5000) b.shift();
    // 새 방귀 → 소리와 글자
    if (ri && p.round === ri.round) for (const f of p.f || []) {
      const k = p.id + ':' + f[0];
      if (Net.seenFarts.has(k)) continue;
      Net.seenFarts.add(k);
      if (sNow() - f[0] < 3000) fartFx(f[1], f[2], f[3], false);
    }
  }
  for (const id of [...Net.buf.keys()]) if (!alive.has(id)) Net.buf.delete(id);
  if (Net.seenFarts.size > 2000) Net.seenFarts.clear();
}

// 다른 사람 차의 지금 보여줄 위치 (조금 늦게, 지나간 길을 따라 부드럽게)
function otherPos(id) {
  const b = Net.buf.get(id); if (!b || !b.length) return null;
  const R = sNow() - renderDelay();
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
function smoothAngle(id, d, st, dt) {
  let a = angles.get(id);
  if (a === undefined) a = ANG[Math.max(0, d)];
  if (d >= 0) { let diff = ANG[d] - a; diff = Math.atan2(Math.sin(diff), Math.cos(diff)); a += diff * Math.min(1, dt * 14); }
  angles.set(id, a);
  return a;
}

// 지금 화면에 있어야 할 콩 목록
function currentBeans(ri, pending) {
  const out = [];
  if (!ri || !Net.clock) return out;
  const st = Net.beans && Net.beans.r === ri.round ? Net.beans : null;
  const n = Net.clock.beans || 45;
  for (let i = 0; i < n; i++) {
    const g = st && st.g ? st.g[i] : 0;
    if (pending && pending.has('b' + i + ':' + g)) continue;
    out.push({ ...cachedBean(ri.round, i, g), i, g, gold: false });
  }
  const k = Math.floor((sNow() - ri.start) / CFG.GOLD_EVERY);
  if (ri.phase === 'play' && k >= 1 && !(st && st.gold && st.gold[k]) && !(pending && pending.has('gold' + k)))
    out.push({ ...goldPos(ri.round, k), gold: true, k });
  return out;
}
const beanCache = new Map();
function cachedBean(r, i, g) {
  const key = r + ':' + i + ':' + g;
  let v = beanCache.get(key);
  if (!v) { v = beanPos(r, i, g); beanCache.set(key, v); if (beanCache.size > 3000) beanCache.clear(); }
  return v;
}

// ───────── 효과 ─────────
let myPosForSound = null;
function fartFx(x, y, big, mine) {
  const words = ['뿡!', '뿌웅~', '뽀옹!', '뿡뿡!', '부와앙!', '뿌르륵'];
  Pop.push({ x, y: y - 10, text: big ? '💥부와아앙!!' : words[Math.floor(Math.random() * words.length)], color: big ? '#ffeb3b' : '#fff', born: performance.now(), big });
  let vol = mine ? 0.9 : 0.3;
  if (!mine && myPosForSound) vol = Math.max(0, 0.5 - Math.hypot(myPosForSound.x - x, myPosForSound.y - y) / 1400);
  if (vol > 0.02) fartSound(vol, big);
}
function popup(x, y, text, color, big) { Pop.push({ x, y, text, color, born: performance.now(), big }); }

let actx = null;
function audioOn() { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); actx.resume(); } catch (e) {} }
function fartSound(vol = 0.6, big = false) {
  if (!actx) return;
  const t = actx.currentTime, dur = (big ? 0.9 : 0.35) + Math.random() * 0.25;
  const base = (big ? 55 : 75) + Math.random() * 50;
  const out = actx.createGain(); out.gain.value = vol; out.connect(actx.destination);
  const env = actx.createGain(); env.connect(out);
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(1, t + 0.02);
  env.gain.setValueAtTime(1, t + dur * 0.6);
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const osc = actx.createOscillator(); osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(base * 1.3, t);
  osc.frequency.exponentialRampToValueAtTime(base * 0.7, t + dur);
  const trem = actx.createGain(); trem.gain.value = 0.6;
  const lfo = actx.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 22 + Math.random() * 18;
  const lfoAmt = actx.createGain(); lfoAmt.gain.value = 0.45; lfo.connect(lfoAmt); lfoAmt.connect(trem.gain);
  const lp = actx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = big ? 500 : 700; lp.Q.value = 6;
  osc.connect(trem); trem.connect(lp); lp.connect(env);
  const n = actx.createBufferSource(); const len = Math.floor(actx.sampleRate * dur);
  const buf = actx.createBuffer(1, len, actx.sampleRate); const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.35;
  n.buffer = buf; const nf = actx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 300; nf.Q.value = 1.5;
  n.connect(nf); nf.connect(env);
  osc.start(t); lfo.start(t); n.start(t);
  osc.stop(t + dur + 0.05); lfo.stop(t + dur + 0.05); n.stop(t + dur + 0.05);
}
function blip(freq, dur, type = 'sine', vol = 0.3) {
  if (!actx) return;
  const t = actx.currentTime, o = actx.createOscillator(), g = actx.createGain();
  o.type = type; o.frequency.value = freq; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + dur);
}

// ───────── 그림 ─────────
let mapCanvas = null;
function getMapCanvas() {
  if (mapCanvas) return mapCanvas;
  const M = MAP, T = M.tile, c = document.createElement('canvas');
  c.width = M.pw; c.height = M.ph;
  const g = c.getContext('2d');
  const road = (x, y) => x >= 0 && y >= 0 && x < M.w && y < M.h && M.t[y * M.w + x] === 1;
  g.fillStyle = '#e8a35c'; g.fillRect(0, 0, c.width, c.height);
  const r = mulberry(7);
  g.fillStyle = 'rgba(160,90,40,0.18)';
  for (let i = 0; i < M.pw * M.ph / 900; i++) g.fillRect(r() * M.pw, r() * M.ph, 3, 3);
  const R = 14;
  for (let y = 0; y < M.h; y++) for (let x = 0; x < M.w; x++) {
    if (road(x, y)) continue;
    const px = x * T, py = y * T;
    const up = !road(x, y - 1) || y === 0, dn = !road(x, y + 1) || y === M.h - 1;
    const lf = !road(x - 1, y) || x === 0, rt = !road(x + 1, y) || x === M.w - 1;
    g.fillStyle = '#a0522d';
    roundRect(g, px, py, T, T, [!up && !lf ? R : 0, !up && !rt ? R : 0, !dn && !rt ? R : 0, !dn && !lf ? R : 0]); g.fill();
    g.fillStyle = '#3fb950';
    roundRect(g, px + (lf ? 0 : 4), py + (up ? 0 : 4), T - (lf ? 0 : 4) - (rt ? 0 : 4), T - (up ? 0 : 4) - (dn ? 0 : 4),
      [!up && !lf ? R - 4 : 0, !up && !rt ? R - 4 : 0, !dn && !rt ? R - 4 : 0, !dn && !lf ? R - 4 : 0]); g.fill();
  }
  for (let y = 0; y < M.h; y++) for (let x = 0; x < M.w; x++) {
    if (road(x, y)) continue;
    const v = r(), cx = x * T + 10 + r() * 20, cy = y * T + 10 + r() * 20;
    const inner = !road(x - 1, y) && !road(x + 1, y) && !road(x, y - 1) && !road(x, y + 1);
    if (v < 0.12 && inner) {
      g.fillStyle = 'rgba(0,0,0,0.15)'; g.beginPath(); g.ellipse(cx + 3, cy + 5, 13, 9, 0, 0, 7); g.fill();
      g.fillStyle = '#1f7a35'; g.beginPath(); g.arc(cx, cy, 12, 0, 7); g.fill();
      g.fillStyle = '#2ea043'; g.beginPath(); g.arc(cx - 3, cy - 3, 7, 0, 7); g.fill();
    } else if (v < 0.3) {
      g.fillStyle = ['#fff', '#ffeb3b', '#ff80ab', '#b388ff'][Math.floor(r() * 4)];
      for (let k = 0; k < 4; k++) { g.beginPath(); g.arc(cx + Math.cos(k * 1.57) * 3, cy + Math.sin(k * 1.57) * 3, 2.2, 0, 7); g.fill(); }
      g.fillStyle = '#ff9800'; g.beginPath(); g.arc(cx, cy, 1.6, 0, 7); g.fill();
    } else if (v < 0.5) {
      g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(cx, cy, 2, 6); g.fillRect(cx + 4, cy + 1, 2, 5);
    }
  }
  mapCanvas = c;
  return c;
}
function roundRect(g, x, y, w, h, rr) {
  const [a, b, c, d] = rr;
  g.beginPath(); g.moveTo(x + a, y); g.lineTo(x + w - b, y); g.quadraticCurveTo(x + w, y, x + w, y + b);
  g.lineTo(x + w, y + h - c); g.quadraticCurveTo(x + w, y + h, x + w - c, y + h); g.lineTo(x + d, y + h);
  g.quadraticCurveTo(x, y + h, x, y + h - d); g.lineTo(x, y + a); g.quadraticCurveTo(x, y, x + a, y); g.closePath();
}

// scene = { cars:[{id,x,y,a,color,name,mine,status,big}], clouds:[{x,y,age,big,key}], beans:[{x,y,gold}] }
function drawWorld(g, view, scene, opts = {}) {
  const now = performance.now();
  g.drawImage(getMapCanvas(), 0, 0);
  const inView = (x, y, m = 60) => x > view.x0 - m && y > view.y0 - m && x < view.x0 + view.w + m && y < view.y0 + view.h + m;
  for (const b of scene.beans) {
    if (!inView(b.x, b.y)) continue;
    const bob = Math.sin(now / 300 + b.x) * 2;
    if (b.gold) {
      g.fillStyle = 'rgba(255,215,0,0.35)'; g.beginPath(); g.arc(b.x, b.y + bob, 18 + Math.sin(now / 150) * 3, 0, 7); g.fill();
      drawBean(g, b.x, b.y + bob, 1.6, '#ffd700', '#b8860b');
    } else drawBean(g, b.x, b.y + bob, 1, '#8d5a3b', '#5d3a24');
  }
  for (const c of scene.cars) if (inView(c.x, c.y)) drawCar(g, c.x, c.y, c.a, c.color, c.mine, c.status, now, c.big);
  for (const c of scene.clouds) if (inView(c.x, c.y, 100)) drawCloud(g, c.x, c.y, c.age, c.big, c.seed);
  if (!opts.noNames) for (const c of scene.cars) {
    if (!inView(c.x, c.y)) continue;
    g.font = `bold ${opts.nameSize || 13}px "Malgun Gothic", sans-serif`; g.textAlign = 'center';
    const w = g.measureText(c.name).width + 10;
    g.fillStyle = c.mine ? 'rgba(255,255,255,0.95)' : 'rgba(0,0,0,0.55)';
    roundRect(g, c.x - w / 2, c.y - 38, w, 18, [9, 9, 9, 9]); g.fill();
    g.fillStyle = c.mine ? '#000' : '#fff';
    g.fillText(c.name, c.x, c.y - 24.5);
    if (c.status === 1) { g.font = '18px sans-serif'; g.fillText('😵', c.x + w / 2 + 8, c.y - 22); }
  }
  for (let i = Pop.length - 1; i >= 0; i--) if (now - Pop[i].born > 1100) Pop.splice(i, 1);
  for (const pp of Pop) {
    if (!inView(pp.x, pp.y)) continue;
    const a = (now - pp.born) / 1100;
    g.globalAlpha = 1 - a * a;
    g.font = `900 ${pp.big ? 30 : 20}px "Malgun Gothic", sans-serif`; g.textAlign = 'center';
    g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,0,0.7)';
    const yy = pp.y - a * 40;
    g.strokeText(pp.text, pp.x, yy); g.fillStyle = pp.color; g.fillText(pp.text, pp.x, yy);
    g.globalAlpha = 1;
  }
}
function drawBean(g, x, y, s, c1, c2) {
  g.save(); g.translate(x, y); g.scale(s, s); g.rotate(0.5);
  g.fillStyle = 'rgba(0,0,0,0.2)'; g.beginPath(); g.ellipse(2, 3, 8, 5.5, 0, 0, 7); g.fill();
  g.fillStyle = c1; g.beginPath(); g.ellipse(0, 0, 8, 5.5, 0, 0, 7); g.fill();
  g.strokeStyle = c2; g.lineWidth = 1.5; g.beginPath(); g.arc(0, -1, 4, 0.3, 2.8); g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.5)'; g.beginPath(); g.ellipse(-3, -2, 2.5, 1.3, -0.3, 0, 7); g.fill();
  g.restore();
}
function drawCar(g, x, y, a, color, mine, status, now, big) {
  g.save(); g.translate(x, y);
  if (mine) {
    g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 3; g.setLineDash([6, 5]); g.lineDashOffset = -now / 40;
    g.beginPath(); g.arc(0, 0, 26, 0, 7); g.stroke(); g.setLineDash([]);
  }
  if (big > 0) { g.fillStyle = `rgba(255,215,0,${0.25 + Math.sin(now / 120) * 0.1})`; g.beginPath(); g.arc(0, 0, 24, 0, 7); g.fill(); }
  if (status === 2 && Math.floor(now / 120) % 2) g.globalAlpha = 0.45;
  g.rotate(a);
  g.fillStyle = 'rgba(0,0,0,0.25)'; roundRect(g, -15, -10, 32, 24, [6, 6, 6, 6]); g.fill();
  g.fillStyle = '#222';
  for (const [wx, wy] of [[-10, -13], [8, -13], [-10, 9], [8, 9]]) { roundRect(g, wx, wy, 8, 4, [2, 2, 2, 2]); g.fill(); }
  g.fillStyle = color; roundRect(g, -16, -10, 32, 20, [7, 9, 9, 7]); g.fill();
  g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 1.5; g.stroke();
  g.fillStyle = '#bfe9ff'; roundRect(g, 0, -7, 8, 14, [3, 4, 4, 3]); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.75)'; g.fillRect(-14, -2, 12, 4);
  g.fillStyle = '#555'; g.fillRect(-19, 3, 4, 4);
  g.restore(); g.globalAlpha = 1;
}
function drawCloud(g, x, y, ageMs, big, seed) {
  const a = ageMs / CFG.CLOUD_LIFE;
  const R = cloudR(ageMs, big);
  const alpha = a > 0.7 ? (1 - a) / 0.3 : 1;
  g.save(); g.globalAlpha = Math.max(0, Math.min(1, alpha)) * 0.92;
  const puffs = 6;
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < puffs; i++) {
    const ang = i / puffs * Math.PI * 2 + seed + ageMs / 2500;
    const px = x + Math.cos(ang) * R * 0.45, py = y + Math.sin(ang) * R * 0.45;
    g.fillStyle = pass ? (big ? '#f0f4a0' : '#f3e6b0') : '#9c8b4a';
    g.beginPath(); g.arc(px, py + (pass ? 0 : 2), R * (pass ? 0.5 : 0.55), 0, 7); g.fill();
  }
  g.fillStyle = big ? '#e6ee70' : '#e9d58f'; g.beginPath(); g.arc(x, y, R * 0.55, 0, 7); g.fill();
  g.strokeStyle = 'rgba(110,160,40,0.8)'; g.lineWidth = 2.5; g.lineCap = 'round';
  for (let k = -1; k <= 1; k++) {
    const sx = x + k * R * 0.35, sy = y - R * 0.2 - (ageMs / 18) % 14;
    g.beginPath(); g.moveTo(sx, sy); g.quadraticCurveTo(sx + 5, sy - 6, sx, sy - 12); g.quadraticCurveTo(sx - 5, sy - 18, sx, sy - 24); g.stroke();
  }
  g.restore();
}
function drawMinimap(g, x, y, w, h, scene) {
  g.save();
  g.fillStyle = 'rgba(10,30,80,0.85)'; roundRect(g, x - 6, y - 6, w + 12, h + 12, [10, 10, 10, 10]); g.fill();
  g.globalAlpha = 0.55; g.drawImage(getMapCanvas(), x, y, w, h); g.globalAlpha = 1;
  const sx = w / MAP.pw, sy = h / MAP.ph;
  for (const b of scene.beans) { g.fillStyle = b.gold ? '#ffd700' : '#fff8'; g.fillRect(x + b.x * sx - 1, y + b.y * sy - 1, b.gold ? 4 : 2, b.gold ? 4 : 2); }
  for (const c of scene.cars) {
    g.fillStyle = c.color; g.strokeStyle = c.mine ? '#fff' : '#000'; g.lineWidth = c.mine ? 2 : 1;
    g.beginPath(); g.arc(x + c.x * sx, y + c.y * sy, c.mine ? 5 : 3.5, 0, 7); g.fill(); g.stroke();
  }
  g.restore();
}
function drawPodium(g, W, H, rank, left, title, scale = 1) {
  g.fillStyle = 'rgba(10,20,50,0.8)'; g.fillRect(0, 0, W, H);
  const s = Math.min(scale, W / 760);
  g.textAlign = 'center'; g.fillStyle = '#ffd54f'; g.font = `900 ${46 * s}px "Malgun Gothic", sans-serif`;
  g.fillText(title, W / 2, H * 0.18);
  for (const [idx, pos, hgt] of [[1, -1, 170], [0, 0, 230], [2, 1, 130]]) {
    const p = rank[idx]; if (!p) continue;
    const x = W / 2 + pos * 190 * s, base = H * 0.8, h = hgt * s;
    g.fillStyle = ['#ffd700', '#c0c0c0', '#cd7f32'][idx]; g.fillRect(x - 75 * s, base - h, 150 * s, h);
    g.fillStyle = '#000'; g.font = `900 ${44 * s}px sans-serif`; g.fillText(idx + 1, x, base - h + 52 * s);
    g.save(); g.translate(x, base - h - 62 * s); g.scale(1.5 * s, 1.5 * s); drawCar(g, 0, 0, 0, p.color, false, 0, 0, 0); g.restore();
    g.fillStyle = '#fff'; g.font = `bold ${24 * s}px "Malgun Gothic", sans-serif`; g.fillText(p.name, x, base - h - 22 * s);
    g.fillStyle = '#ffd54f'; g.fillText(`${p.sc}점`, x, base - h - 100 * s);
  }
  g.fillStyle = '#aaa'; g.font = `bold ${20 * s}px "Malgun Gothic", sans-serif`;
  g.fillText(`${left}초 뒤에 다음 판이 시작돼요`, W / 2, H * 0.93);
}
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// 다른 사람들 + (있으면) 내 차로 장면 만들기
function buildScene(ri, me, myRec, pending, dt) {
  const cars = [], clouds = [], now = sNow();
  for (const p of Net.players) {
    if (me && p.id === me.id) continue;
    if (!ri || p.round !== ri.round) continue;
    const pos = otherPos(p.id); if (!pos) continue;
    const a = smoothAngle(p.id, pos.d, pos.st, dt) + (pos.st === 1 ? now / 70 : 0);
    const prev = Net.lastSt.get(p.id);
    if (pos.st === 1 && prev !== 1) popup(pos.x, pos.y - 30, '으악 냄새! 😵', '#c6ff00');
    Net.lastSt.set(p.id, pos.st);
    cars.push({ id: p.id, x: pos.x, y: pos.y, a, color: p.color, name: p.name, mine: false, status: pos.st, big: p.big, sc: p.sc });
    for (const f of p.f || []) {
      const age = now - f[0];
      if (age >= 0 && age < CFG.CLOUD_LIFE) clouds.push({ x: f[1], y: f[2], age, big: f[3], seed: f[0] % 97, owner: p.id, t: f[0] });
    }
  }
  if (me && myRec) {
    cars.push({ id: me.id, x: me.x, y: me.y, a: smoothAngle(me.id, me.dir, 0, dt) + me.spin, color: me.color, name: me.name, mine: true,
      status: me.stun > 0 ? 1 : (me.safe > 0 ? 2 : 0), big: me.big, sc: myRec.sc });
    for (const f of me.farts) {
      const age = now - f[0];
      if (age >= 0 && age < CFG.CLOUD_LIFE) clouds.push({ x: f[1], y: f[2], age, big: f[3], seed: f[0] % 97, owner: me.id, t: f[0] });
    }
  }
  clouds.sort((a, b) => a.t - b.t);
  return { cars, clouds, beans: currentBeans(ri, pending) };
}
function ranking(extraMe) {
  const list = Net.players.filter(p => !extraMe || p.id !== extraMe.id).map(p => ({ id: p.id, name: p.name, color: p.color, sc: p.sc, hc: p.hc, round: p.round }));
  if (extraMe) list.push(extraMe);
  const ri = roundInfo();
  return list.filter(p => !ri || p.round === ri.round).sort((a, b) => b.sc - a.sc);
}
