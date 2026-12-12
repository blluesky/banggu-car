// 💨 방귀차 뿡뿡 - 그림과 소리
'use strict';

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

// ───────── 🎵 배경음악 (직접 만든 신나는 8비트 음악, 저작권 걱정 없음) ─────────
const Music = { on: false, timer: null, step: 0, next: 0, out: null };
const mtof = n => 440 * Math.pow(2, (n - 69) / 12);
// 8분음표 64칸 (8마디). 0 = 쉼표
const MEL = [
  72, 0, 76, 79, 81, 79, 76, 0,   74, 0, 77, 81, 79, 0, 76, 74,
  72, 74, 76, 79, 81, 84, 81, 79, 77, 0, 76, 0, 74, 0, 0, 0,
  76, 0, 79, 84, 83, 81, 79, 0,   77, 0, 81, 84, 81, 0, 79, 77,
  76, 79, 77, 76, 74, 76, 72, 0,  67, 0, 71, 74, 72, 0, 0, 0,
];
const BASS = [48, 48, 43, 43, 41, 41, 43, 43, 45, 45, 40, 40, 41, 43, 48, 43,
              45, 45, 40, 40, 41, 41, 48, 48, 41, 41, 43, 43, 48, 43, 48, 48]; // 4분음표 32칸
function musicNote(type, freq, t, dur, vol) {
  const o = actx.createOscillator(), g = actx.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(Music.out); o.start(t); o.stop(t + dur + 0.02);
}
function musicDrum(t, kick) {
  if (kick) {
    const o = actx.createOscillator(), g = actx.createGain();
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
    g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
    o.connect(g); g.connect(Music.out); o.start(t); o.stop(t + 0.16);
  } else {
    const n = actx.createBufferSource(), len = Math.floor(actx.sampleRate * 0.04);
    const b = actx.createBuffer(1, len, actx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const f = actx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 6000;
    const g = actx.createGain(); g.gain.value = 0.25;
    n.buffer = b; n.connect(f); f.connect(g); g.connect(Music.out); n.start(t);
  }
}
function musicTick() {
  const E = 60 / 152 / 2; // 8분음표 길이 (152 BPM)
  while (Music.next < actx.currentTime + 0.15) {
    const s = Music.step % 64, t = Music.next;
    if (MEL[s]) musicNote('square', mtof(MEL[s]), t, E * 0.9, 0.16);
    if (s % 2 === 0) { musicNote('triangle', mtof(BASS[(s / 2) % 32]), t, E * 1.8, 0.5); musicDrum(t, s % 4 === 0); }
    else musicDrum(t, false);
    Music.step++; Music.next += E;
  }
}
function musicStart() {
  audioOn(); if (!actx || Music.on) return;
  Music.on = true;
  Music.out = actx.createGain(); Music.out.gain.value = 0.1; Music.out.connect(actx.destination);
  Music.step = 0; Music.next = actx.currentTime + 0.1;
  Music.timer = setInterval(musicTick, 40); musicTick();
  localStorage.setItem('bg_music', '1');
}
function musicStop() {
  if (!Music.on) return;
  Music.on = false; clearInterval(Music.timer);
  try { Music.out.gain.setTargetAtTime(0, actx.currentTime, 0.05); } catch (e) {}
  localStorage.setItem('bg_music', '0');
}
function musicToggle() { Music.on ? musicStop() : musicStart(); return Music.on; }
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
// 지도 테마: 길 색, 블록 테두리, 블록 안 색, 길 위 점무늬
const THEME = {
  park:   { road: '#e8a35c', dot: 'rgba(160,90,40,0.18)', edge: '#a0522d', block: '#3fb950' },
  snow:   { road: '#c9d6e3', dot: 'rgba(255,255,255,0.55)', edge: '#7f97ae', block: '#f5f9fd' },
  desert: { road: '#c98d4b', dot: 'rgba(110,60,20,0.2)', edge: '#8d5524', block: '#f0cd86' },
  city:   { road: '#3b404c', dot: 'rgba(255,255,255,0.06)', edge: '#a3abb5', block: '#4a5160' },
  beach:  { road: '#f4e0b0', dot: 'rgba(200,160,90,0.25)', edge: '#e9f7ff', block: '#2c9bd6' },
  candy:  { road: '#ffd3e6', dot: 'rgba(255,255,255,0.6)', edge: '#ff6fae', block: '#a8f0e0' },
};
function getMapCanvas() {
  if (mapCanvas) return mapCanvas;
  const M = MAP, T = M.tile, c = document.createElement('canvas'), TH = THEME[M.th] || THEME.park;
  c.width = M.pw; c.height = M.ph;
  const g = c.getContext('2d');
  const road = (x, y) => x >= 0 && y >= 0 && x < M.w && y < M.h && M.t[y * M.w + x] === 1;
  g.fillStyle = TH.road; g.fillRect(0, 0, c.width, c.height);
  const r = mulberry(7 + M.seed % 1000);
  g.fillStyle = TH.dot;
  for (let i = 0; i < M.pw * M.ph / 900; i++) g.fillRect(r() * M.pw, r() * M.ph, 3, 3);
  if (M.th === 'city') { // 차선
    g.fillStyle = 'rgba(255,214,0,0.55)';
    for (let y = 0; y < M.h; y++) for (let x = 0; x < M.w; x++) {
      if (!road(x, y)) continue;
      if (road(x, y + 1) && !road(x, y - 1) && road(x + 1, y) && road(x + 1, y + 1) && !road(x, y + 2) && x % 2 === 0) g.fillRect(x * T + 6, y * T + T - 2, T - 12, 4);
      if (road(x + 1, y) && !road(x - 1, y) && road(x, y + 1) && road(x + 1, y + 1) && !road(x + 2, y) && y % 2 === 0) g.fillRect(x * T + T - 2, y * T + 6, 4, T - 12);
    }
  }
  const R = 14;
  for (let y = 0; y < M.h; y++) for (let x = 0; x < M.w; x++) {
    if (road(x, y)) continue;
    const px = x * T, py = y * T;
    const up = !road(x, y - 1) || y === 0, dn = !road(x, y + 1) || y === M.h - 1;
    const lf = !road(x - 1, y) || x === 0, rt = !road(x + 1, y) || x === M.w - 1;
    g.fillStyle = TH.edge;
    roundRect(g, px, py, T, T, [!up && !lf ? R : 0, !up && !rt ? R : 0, !dn && !rt ? R : 0, !dn && !lf ? R : 0]); g.fill();
    g.fillStyle = TH.block;
    roundRect(g, px + (lf ? 0 : 4), py + (up ? 0 : 4), T - (lf ? 0 : 4) - (rt ? 0 : 4), T - (up ? 0 : 4) - (dn ? 0 : 4),
      [!up && !lf ? R - 4 : 0, !up && !rt ? R - 4 : 0, !dn && !rt ? R - 4 : 0, !dn && !lf ? R - 4 : 0]); g.fill();
  }
  const dot = (x, y, rr, col) => { g.fillStyle = col; g.beginPath(); g.arc(x, y, rr, 0, 7); g.fill(); };
  const shadow = (x, y, w, h) => { g.fillStyle = 'rgba(0,0,0,0.15)'; g.beginPath(); g.ellipse(x + 3, y + 5, w, h, 0, 0, 7); g.fill(); };
  const DECO = {
    park(cx, cy, v, inner) {
      if (v < 0.12 && inner) { shadow(cx, cy, 13, 9); dot(cx, cy, 12, '#1f7a35'); dot(cx - 3, cy - 3, 7, '#2ea043'); }
      else if (v < 0.3) { g.fillStyle = ['#fff', '#ffeb3b', '#ff80ab', '#b388ff'][Math.floor(r() * 4)]; for (let k = 0; k < 4; k++) { g.beginPath(); g.arc(cx + Math.cos(k * 1.57) * 3, cy + Math.sin(k * 1.57) * 3, 2.2, 0, 7); g.fill(); } dot(cx, cy, 1.6, '#ff9800'); }
      else if (v < 0.5) { g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(cx, cy, 2, 6); g.fillRect(cx + 4, cy + 1, 2, 5); }
    },
    snow(cx, cy, v, inner) {
      if (v < 0.14 && inner) { shadow(cx, cy, 11, 7); g.fillStyle = '#2f5d4a'; g.beginPath(); g.moveTo(cx, cy - 14); g.lineTo(cx - 11, cy + 8); g.lineTo(cx + 11, cy + 8); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(cx, cy - 14); g.lineTo(cx - 5, cy - 4); g.lineTo(cx + 5, cy - 4); g.fill(); }
      else if (v < 0.2 && inner) { shadow(cx, cy, 8, 5); dot(cx, cy + 3, 8, '#fff'); dot(cx, cy - 7, 5.5, '#fff'); dot(cx - 2, cy - 8, 1, '#222'); dot(cx + 2, cy - 8, 1, '#222'); g.fillStyle = '#ff7f2a'; g.fillRect(cx, cy - 7, 4, 1.6); }
      else if (v < 0.4) { g.fillStyle = 'rgba(150,190,230,0.4)'; g.beginPath(); g.ellipse(cx, cy, 7, 4, r() * 3, 0, 7); g.fill(); }
    },
    desert(cx, cy, v, inner) {
      if (v < 0.14 && inner) { shadow(cx, cy, 6, 4); g.fillStyle = '#2f8f46'; roundRect(g, cx - 3.5, cy - 14, 7, 22, [3.5, 3.5, 1, 1]); g.fill(); roundRect(g, cx - 10, cy - 8, 5, 10, [2.5, 2.5, 2, 2]); g.fill(); g.fillRect(cx - 7, cy - 1, 5, 3); roundRect(g, cx + 5, cy - 11, 5, 9, [2.5, 2.5, 2, 2]); g.fill(); g.fillRect(cx + 2, cy - 4, 5, 3); }
      else if (v < 0.24) { shadow(cx, cy, 8, 5); g.fillStyle = '#a1683a'; g.beginPath(); g.ellipse(cx, cy, 8, 6, 0, 0, 7); g.fill(); g.fillStyle = '#c4874f'; g.beginPath(); g.ellipse(cx - 2, cy - 2, 4, 2.5, 0, 0, 7); g.fill(); }
      else if (v < 0.4) { g.strokeStyle = 'rgba(160,100,40,0.35)'; g.lineWidth = 1.5; g.beginPath(); g.arc(cx, cy + 6, 8, 3.6, 5.8); g.stroke(); }
    },
    city(cx, cy, v, inner, x, y) {
      // 건물 창문
      if ((x + y) % 2 === 0) { g.fillStyle = ['#ffe082', '#80deea', '#ffab91', '#fff59d'][Math.floor(r() * 4)]; for (let k = 0; k < 4; k++) if (r() < 0.6) g.fillRect(x * CFG.TILE + 8 + (k % 2) * 14, y * CFG.TILE + 8 + Math.floor(k / 2) * 14, 8, 8); }
      else if (v < 0.2 && inner) { dot(cx, cy, 6, '#2f3542'); dot(cx, cy, 2.5, '#ff5252'); }
    },
    beach(cx, cy, v, inner) {
      if (v < 0.08 && inner) { // 작은 섬 + 야자수
        dot(cx, cy + 4, 11, '#f4e0b0'); g.strokeStyle = '#7a4a22'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(cx, cy + 6); g.quadraticCurveTo(cx + 4, cy - 2, cx + 1, cy - 9); g.stroke();
        g.fillStyle = '#1f9d4a'; for (let k = 0; k < 5; k++) { g.save(); g.translate(cx + 1, cy - 9); g.rotate(k * 1.25); g.beginPath(); g.ellipse(6, 0, 7, 2.2, 0.3, 0, 7); g.fill(); g.restore(); } }
      else if (v < 0.13 && inner) { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(cx - 9, cy + 2); g.lineTo(cx + 9, cy + 2); g.lineTo(cx + 6, cy + 7); g.lineTo(cx - 6, cy + 7); g.fill(); g.fillStyle = '#ff5252'; g.beginPath(); g.moveTo(cx, cy - 10); g.lineTo(cx, cy + 1); g.lineTo(cx + 7, cy + 1); g.fill(); }
      else if (v < 0.45) { g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(cx - 6, cy); g.quadraticCurveTo(cx - 3, cy - 3, cx, cy); g.quadraticCurveTo(cx + 3, cy + 3, cx + 6, cy); g.stroke(); }
    },
    candy(cx, cy, v, inner) {
      if (v < 0.12 && inner) { g.fillStyle = '#fff'; g.fillRect(cx - 1.2, cy - 2, 2.4, 14); const cols = ['#ff4d8d', '#ffd54f', '#7c4dff', '#00c853']; dot(cx, cy - 6, 8, cols[Math.floor(r() * 4)]); g.strokeStyle = '#fff'; g.lineWidth = 1.6; g.beginPath(); g.arc(cx, cy - 6, 4.5, 0, 5); g.stroke(); }
      else if (v < 0.22 && inner) { dot(cx, cy, 9, '#c68642'); dot(cx, cy, 7.5, ['#ff80ab', '#8d6e63', '#fff59d'][Math.floor(r() * 3)]); dot(cx, cy, 3, TH.block); for (let k = 0; k < 6; k++) { g.fillStyle = ['#fff', '#40c4ff', '#ffeb3b'][k % 3]; g.fillRect(cx + Math.cos(k) * 5.5, cy + Math.sin(k) * 5.5, 2, 1); } }
      else if (v < 0.45) { g.fillStyle = ['#ff4d8d', '#ffd54f', '#7c4dff', '#40c4ff', '#00e676'][Math.floor(r() * 5)]; g.fillRect(cx, cy, 4, 2); }
    },
  };
  const deco = DECO[M.th] || DECO.park;
  for (let y = 0; y < M.h; y++) for (let x = 0; x < M.w; x++) {
    if (road(x, y)) continue;
    const v = r(), cx = x * T + 10 + r() * 20, cy = y * T + 10 + r() * 20;
    const inner = !road(x - 1, y) && !road(x + 1, y) && !road(x, y - 1) && !road(x, y + 1);
    deco(cx, cy, v, inner, x, y);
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
    if (b.flag) drawFlag(g, b.x, b.y, now);
    else if (b.gold) {
      g.fillStyle = 'rgba(255,215,0,0.35)'; g.beginPath(); g.arc(b.x, b.y + bob, 18 + Math.sin(now / 150) * 3, 0, 7); g.fill();
      drawBean(g, b.x, b.y + bob, 1.6, '#ffd700', '#b8860b');
    } else drawBean(g, b.x, b.y + bob, 1, '#8d5a3b', '#5d3a24');
  }
  for (const n of scene.npcs || []) if (inView(n.x, n.y)) drawBadCar(g, n, now);
  for (const c of scene.cars) if (inView(c.x, c.y)) {
    if (c.boost) drawBoost(g, c.x, c.y, c.a, now);
    drawCar(g, c.x, c.y, c.a, c.color, c.mine, c.status, now, c.big);
  }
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
// 😈 나쁜 방귀차 (보라색, 뿔, 화난 눈, 초록 냄새)
const npcAng = [];
function drawBadCar(g, n, now) {
  const stunned = n.stun > 0;
  const a = (n.d >= 0 ? ANG[n.d] : 0) + (stunned ? now / 90 : 0);
  g.save(); g.translate(n.x, n.y);
  // 냄새 기운
  g.fillStyle = stunned ? 'rgba(180,180,255,0.25)' : `rgba(120,200,40,${0.22 + Math.sin(now / 160 + n.x) * 0.08})`;
  g.beginPath(); g.arc(0, 0, 28, 0, 7); g.fill();
  g.save(); g.rotate(a);
  g.fillStyle = 'rgba(0,0,0,0.3)'; roundRect(g, -16, -11, 34, 26, [6, 6, 6, 6]); g.fill();
  g.fillStyle = '#111';
  for (const [wx, wy] of [[-11, -14], [8, -14], [-11, 10], [8, 10]]) { roundRect(g, wx, wy, 9, 5, [2, 2, 2, 2]); g.fill(); }
  g.fillStyle = stunned ? '#7e6b9e' : '#4a148c'; roundRect(g, -17, -11, 34, 22, [6, 10, 10, 6]); g.fill();
  g.strokeStyle = '#000'; g.lineWidth = 2; g.stroke();
  // 뿔
  g.fillStyle = '#d50000';
  g.beginPath(); g.moveTo(2, -10); g.lineTo(-4, -18); g.lineTo(-1, -9); g.fill();
  g.beginPath(); g.moveTo(2, 10); g.lineTo(-4, 18); g.lineTo(-1, 9); g.fill();
  // 화난 눈
  for (const ey of [-5, 5]) {
    g.fillStyle = '#fff'; g.beginPath(); g.arc(9, ey, 4, 0, 7); g.fill();
    g.fillStyle = stunned ? '#000' : '#d50000'; g.beginPath(); g.arc(10.5, ey, 2, 0, 7); g.fill();
  }
  g.strokeStyle = '#000'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(5, -10); g.lineTo(13, -6); g.stroke();
  g.beginPath(); g.moveTo(5, 10); g.lineTo(13, 6); g.stroke();
  g.restore();
  g.textAlign = 'center'; g.font = 'bold 12px "Malgun Gothic", sans-serif';
  const label = stunned ? `💫 ${n.stun.toFixed(1)}초` : '😈 나쁜 방귀차';
  const w = g.measureText(label).width + 10;
  g.fillStyle = stunned ? 'rgba(60,60,120,0.8)' : 'rgba(120,0,40,0.85)'; roundRect(g, -w / 2, -40, w, 17, [8, 8, 8, 8]); g.fill();
  g.fillStyle = '#fff'; g.fillText(label, 0, -27.5);
  g.restore();
}
// 🚩 깃발 (펄럭펄럭)
function drawFlag(g, x, y, now) {
  g.save(); g.translate(x, y);
  g.fillStyle = `rgba(255,23,68,${0.18 + Math.sin(now / 200) * 0.08})`; g.beginPath(); g.arc(0, 0, 24, 0, 7); g.fill();
  g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.ellipse(2, 14, 9, 4, 0, 0, 7); g.fill();
  g.fillStyle = '#5d4037'; g.fillRect(-7, -20, 3, 35);
  g.fillStyle = '#ffd54f'; g.beginPath(); g.arc(-5.5, -21, 3, 0, 7); g.fill();
  const w = Math.sin(now / 130);
  g.fillStyle = '#ff1744'; g.beginPath(); g.moveTo(-4, -19);
  g.quadraticCurveTo(6, -22 + w * 3, 16, -17 + w * 2); g.quadraticCurveTo(9, -12, 15, -6 + w * 2);
  g.quadraticCurveTo(5, -9 - w * 2, -4, -6); g.closePath(); g.fill();
  g.fillStyle = '#fff'; g.font = 'bold 9px sans-serif'; g.textAlign = 'center'; g.fillText('★', 5, -9 + w);
  g.restore();
}
// 🚀 부스터 불꽃 & 속도선
function drawBoost(g, x, y, a, now) {
  g.save(); g.translate(x, y); g.rotate(a);
  for (let i = 0; i < 3; i++) {
    const len = 14 + Math.random() * 10;
    g.fillStyle = ['#ffeb3b', '#ff9800', '#ff5722'][i];
    g.beginPath(); g.moveTo(-17, -5 + i * 2.5); g.lineTo(-17 - len + i * 4, 0); g.lineTo(-17, 5 - i * 2.5); g.closePath(); g.fill();
  }
  g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 2;
  for (const yy of [-14, 14]) { const o = (now / 8) % 20; g.beginPath(); g.moveTo(-22 - o, yy); g.lineTo(-40 - o, yy); g.stroke(); }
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
  for (const b of scene.beans) {
    if (b.flag) { g.fillStyle = '#ff1744'; g.beginPath(); g.moveTo(x + b.x * sx - 3, y + b.y * sy + 4); g.lineTo(x + b.x * sx - 3, y + b.y * sy - 5); g.lineTo(x + b.x * sx + 5, y + b.y * sy - 2); g.closePath(); g.fill(); continue; }
    g.fillStyle = b.gold ? '#ffd700' : '#fff8'; g.fillRect(x + b.x * sx - 1, y + b.y * sy - 1, b.gold ? 4 : 2, b.gold ? 4 : 2);
  }
  for (const n of scene.npcs || []) {
    g.fillStyle = n.stun > 0 ? '#9fa8da' : '#d500f9'; g.strokeStyle = '#000'; g.lineWidth = 1.5;
    g.beginPath(); g.rect(x + n.x * sx - 4, y + n.y * sy - 4, 8, 8); g.fill(); g.stroke();
  }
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

