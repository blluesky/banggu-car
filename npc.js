// 😈 나쁜 방귀차 - 플레이어를 쫓아다니는 컴퓨터 자동차
// 서버가 없으므로, 참가자 중 한 명(아이디가 가장 작은 사람)의 컴퓨터가 "운전"을 맡고 다른 사람에게 위치를 알려줘요.
'use strict';

const NPC = {
  SPEED_MUL: 0.82,   // 플레이어보다 조금 느림 (도망칠 수 있게)
  STUN: 3.0,         // 플레이어 방귀를 맞으면 3초 정지
  SAFE: 1.0,         // 깨어난 뒤 잠깐 방귀 무시
  HIT_R: 24,         // 부딪힘 거리
  CHASE_R: 650,      // 이만큼 가까운 플레이어를 쫓아감
  list: [],          // 내가 운전 담당일 때 실제 상태
  round: 0,
  host: null, hostSeen: 0, latest: null, latestRound: 0,
  buf: [],           // 다른 사람이 운전할 때 받은 위치 기록
  lastPub: 0,
};

function npcCount(nPlayers) { return Math.min(6, 3 + Math.floor(nPlayers / 5)); }

// 받은 메시지
function onNpcMsg(m) {
  if (!m || typeof m.h !== 'string' || !Array.isArray(m.n)) return;
  const now = Date.now();
  // 더 작은 아이디의 운전 담당을 따름 (같은 순간 두 명이 운전해도 금방 정리됨)
  if (NPC.host && NPC.host !== m.h && m.h > NPC.host && now - NPC.hostSeen < 1500) return;
  NPC.host = m.h; NPC.hostSeen = now;
  NPC.latest = m.n; NPC.latestRound = m.r;
  if (m.h === Net.myId) return;
  m.n.slice(0, 8).forEach((s, i) => {
    if (!NPC.buf[i]) NPC.buf[i] = [];
    NPC.buf[i].push([now, num(s[0]), num(s[1]), num(s[2], 0), num(s[3])]);
    while (NPC.buf[i].length > 2 && NPC.buf[i][1][0] < now - 2000) NPC.buf[i].shift();
  });
  NPC.buf.length = Math.min(NPC.buf.length, m.n.length);
}

// 내가 운전 담당인지
function npcAmHost(myId) {
  if (!myId || document.hidden) return false;   // 다른 탭을 보고 있으면 운전 담당을 넘김
  const now = Date.now();
  if (NPC.host && NPC.host < myId && now - NPC.hostSeen < 1500) return false;
  const ri = roundInfo();
  for (const p of activePeers()) if (p.round === ri.round && p.hv !== 0 && p.id < myId) return false;
  return true;
}

// ───── 길 찾기: 목표 칸에서부터 거리 지도 ─────
function distField(tx, ty) {
  const W = MAP.w, H = MAP.h, d = new Int16Array(W * H).fill(-1), q = new Int32Array(W * H);
  let qh = 0, qt = 0;
  const s = ty * W + tx; if (!MAP.t[s]) return d;
  d[s] = 0; q[qt++] = s;
  while (qh < qt) {
    const c = q[qh++], cx = c % W, cy = (c - cx) / W;
    for (let k = 0; k < 4; k++) {
      const nx = cx + DX[k], ny = cy + DY[k];
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const n = ny * W + nx;
      if (MAP.t[n] && d[n] < 0) { d[n] = d[c] + 1; q[qt++] = n; }
    }
  }
  return d;
}
function tileAt(x, y) { return Math.floor(y / CFG.TILE) * MAP.w + Math.floor(x / CFG.TILE); }

function spawnNpc(round, k) {
  const s = roadSpot(mulberry(round * 4241 + k * 911 + 7));
  return { x: s.x, y: s.y, dir: -1, want: k % 4, stun: 0, safe: 2, spin: 0, gas: 0, regen: 0, cool: 0, mul: NPC.SPEED_MUL, think: 0, field: null };
}

// 운전 담당만 실행: 나쁜 방귀차 움직이기
// targets: [{x,y}] (살아있는 플레이어들), clouds: [{x,y,age,big}]
function npcSimulate(dt, ri, targets, clouds, nPlayers) {
  if (NPC.round !== ri.round) {
    NPC.round = ri.round;
    NPC.list = [];
    // 다른 사람이 운전하던 걸 이어받기
    if (NPC.latest && NPC.latestRound === ri.round) NPC.list = NPC.latest.map((s, k) => Object.assign(spawnNpc(ri.round, k), { x: s[0], y: s[1], dir: s[2], stun: s[3] / 10 }));
  }
  const want = npcCount(nPlayers);
  while (NPC.list.length < want) NPC.list.push(spawnNpc(ri.round, NPC.list.length));
  NPC.list.length = want;
  if (ri.phase !== 'play') return;

  for (const n of NPC.list) {
    const wasStunned = n.stun > 0;
    // 플레이어 방귀에 맞았는지
    if (n.stun <= 0 && n.safe <= 0) {
      for (const c of clouds) {
        if (c.age < 150 || c.age > CFG.CLOUD_LIFE) continue;
        if (Math.hypot(c.x - n.x, c.y - n.y) < cloudR(c.age, c.big) + CFG.CAR - 4) { n.stun = NPC.STUN; n.safe = NPC.STUN + NPC.SAFE; n.dir = -1; break; }
      }
    }
    // 어디로 갈지 생각하기
    n.think -= dt;
    if (n.stun <= 0 && n.think <= 0) {
      n.think = 0.15 + Math.random() * 0.1;
      let best = null, bd = NPC.CHASE_R;
      for (const t of targets) { const d = Math.hypot(t.x - n.x, t.y - n.y); if (d < bd) { bd = d; best = t; } }
      const opts = [];
      for (let k = 0; k < 4; k++) if (boxFree(n.x + DX[k] * 6, n.y + DY[k] * 6)) opts.push(k);
      if (best) {
        const tt = tileAt(best.x, best.y);
        if (!n.field || n.fieldFor !== tt || Math.random() < 0.2) { n.field = distField(tt % MAP.w, Math.floor(tt / MAP.w)); n.fieldFor = tt; }
        let bk = -1, bv = 1e9;
        for (const k of opts) {
          const raw = n.field[tileAt(n.x + DX[k] * CFG.TILE, n.y + DY[k] * CFG.TILE)];
          if (raw < 0) continue;
          const v = raw - (k === n.dir ? 0.5 : 0);
          if (v < bv) { bv = v; bk = k; }
        }
        if (bk >= 0) n.want = bk;
      } else {
        // 돌아다니기: 막히거나 가끔 갈림길에서 방향 바꾸기
        const blocked = n.dir < 0 || !boxFree(n.x + DX[n.dir] * 6, n.y + DY[n.dir] * 6);
        if (blocked || Math.random() < 0.15) {
          const fwd = opts.filter(k => n.dir < 0 || k !== (n.dir + 2) % 4);
          const pick = fwd.length ? fwd : opts;
          if (pick.length) n.want = pick[Math.floor(Math.random() * pick.length)];
        }
      }
    }
    stepCar(n, dt);
    if (wasStunned && n.stun <= 0) n.think = 0;
  }
}
function npcPublish(myId, ri) {
  const now = Date.now();
  if (now - NPC.lastPub < 100) return;
  NPC.lastPub = now;
  NPC.host = myId; NPC.hostSeen = now;
  const n = NPC.list.map(n => [Math.round(n.x), Math.round(n.y), n.dir, Math.max(0, Math.round(n.stun * 10))]);
  NPC.latest = n; NPC.latestRound = ri.round;
  pub('/npc', { h: myId, r: ri.round, n });
}

// 지금 화면에 보여줄 나쁜 방귀차들 [{x,y,d,stun}]
function npcView(amHost, ri) {
  if (amHost) return NPC.list.map(n => ({ x: n.x, y: n.y, d: n.dir, stun: n.stun, spin: n.spin }));
  if (NPC.latestRound !== ri.round || Date.now() - NPC.hostSeen > 3000) return [];
  const R = Date.now() - 180, out = [];
  for (const b of NPC.buf) {
    if (!b || !b.length) continue;
    let s = b[b.length - 1], pos = { x: s[1], y: s[2], d: s[3], stun: s[4] / 10 };
    for (let i = 1; i < b.length; i++) if (b[i][0] >= R) {
      const a = b[i - 1], c = b[i], k = Math.max(0, Math.min(1, (R - a[0]) / Math.max(1, c[0] - a[0])));
      pos = Math.hypot(c[1] - a[1], c[2] - a[2]) > 150 ? { x: c[1], y: c[2], d: c[3], stun: c[4] / 10 }
        : { x: a[1] + (c[1] - a[1]) * k, y: a[2] + (c[2] - a[2]) * k, d: c[3], stun: c[4] / 10 };
      break;
    }
    out.push(pos);
  }
  return out;
}
