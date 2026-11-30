/**
 * 💨 방구차 뿡뿡 - Google Apps Script 서버
 *
 * 설치: script.google.com → 새 프로젝트 → 이 코드를 전부 붙여넣기 → 저장
 *       배포 → 새 배포 → 유형: 웹 앱 → 실행: 나 / 액세스: 모든 사용자 → 배포
 *       나온 웹 앱 URL(…/exec)을 게임의 config.js 에 넣으면 끝!
 */

// ───────── 선생님이 바꿔도 되는 값 ─────────
var TEACHER_PIN = '1234';  // 선생님 화면에서 [새 판 시작] 할 때 쓰는 비밀번호
var ROUND_SEC = 180;       // 한 판 시간(초)
var RESULT_SEC = 12;       // 결과 발표 시간(초)
var MAX_PLAYERS = 20;      // 최대 인원
var BEANS = 45;            // 콩 개수

// ───────── 여기부터는 고치지 않아도 돼요 ─────────
function doGet() {
  return out_({ ok: true, msg: '방구차 서버가 잘 작동하고 있어요 💨', now: Date.now() });
}

function doPost(e) {
  var req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return out_({ err: 'bad request' }); }
  try { return out_(handle_(req)); } catch (err) { return out_({ err: String(err && err.message || err) }); }
}

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function cache_() { return CacheService.getScriptCache(); }

function epoch_() {
  var c = cache_(), v = c.get('epoch');
  if (v) return Number(v);
  var props = PropertiesService.getScriptProperties();
  v = props.getProperty('epoch');
  if (!v) { v = String(Date.now()); props.setProperty('epoch', v); }
  c.put('epoch', v, 21600);
  return Number(v);
}

function clock_(now) {
  var ep = epoch_(), cyc = (ROUND_SEC + RESULT_SEC) * 1000;
  var into = (now - ep) % cyc;
  return {
    now: now, epoch: ep, roundSec: ROUND_SEC, resultSec: RESULT_SEC, max: MAX_PLAYERS, beans: BEANS,
    round: Math.floor((now - ep) / cyc) + 1,
    phase: into < ROUND_SEC * 1000 ? 'play' : 'result'
  };
}

function slotKeys_() { var k = []; for (var i = 0; i < MAX_PLAYERS; i++) k.push('p' + i); return k; }

function clean_(s, n) { return String(s == null ? '' : s).replace(/[<>&"']/g, '').trim().slice(0, n); }
function num_(v) { v = Number(v); return isFinite(v) ? Math.round(v * 10) / 10 : 0; }

function beanState_(c, round) {
  var raw = c.get('beans');
  var st = raw ? JSON.parse(raw) : null;
  if (!st || st.r !== round) {
    st = { r: round, g: [], gold: {} };
    for (var i = 0; i < BEANS; i++) st.g.push(0);
  }
  return st;
}

function handle_(req) {
  var c = cache_(), now = Date.now();
  var clk = clock_(now);

  if (req.a === 'restart') {
    if (String(req.pin) !== TEACHER_PIN) return { err: 'pin' };
    PropertiesService.getScriptProperties().setProperty('epoch', String(now));
    c.put('epoch', String(now), 21600);
    c.remove('beans');
    return { ok: true, clock: clock_(now) };
  }

  if (req.a === 'join') {
    var lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      var all = c.getAll(slotKeys_());
      var slot = -1;
      for (var i = 0; i < MAX_PLAYERS; i++) if (!all['p' + i]) { slot = i; break; }
      if (slot < 0) return { full: true, max: MAX_PLAYERS };
      var id = Utilities.getUuid().slice(0, 8);
      var rec = { id: id, slot: slot, name: clean_(req.name, 8) || '방구왕', color: clean_(req.color, 9) || '#ff9500',
                  round: clk.round, x: 0, y: 0, d: -1, st: 0, sc: 0, gas: 5, big: 0, hc: 0, tr: [], f: [], hb: {}, t: now, hidden: 1 };
      c.put('p' + slot, JSON.stringify(rec), 20);
      return { slot: slot, id: id, clock: clk };
    } finally { lock.releaseLock(); }
  }

  if (req.a === 'sync') {
    var keys = slotKeys_();
    keys.push('beans');
    var got = c.getAll(keys);
    var result = { clock: clk };

    if (req.me) {
      var m = req.me, slot = Number(m.slot);
      var key = 'p' + slot;
      var old = got[key] ? JSON.parse(got[key]) : null;
      if (!(slot >= 0 && slot < MAX_PLAYERS) || (old && old.id !== m.id) || (!old && !m.id)) return { kicked: true, clock: clk };
      var rec = {
        id: clean_(m.id, 8), slot: slot, name: clean_(m.name, 8), color: clean_(m.color, 9), round: Number(m.round) || 0,
        x: num_(m.x), y: num_(m.y), d: Number(m.d) || 0, st: Number(m.st) || 0, sc: Number(m.sc) || 0, gas: Number(m.gas) || 0,
        big: Number(m.big) || 0, hc: Number(m.hc) || 0, t: now,
        tr: (m.tr || []).slice(-30), f: (m.f || []).slice(-12), hb: m.hb || {}
      };
      var s = JSON.stringify(rec);
      if (s.length > 20000) return { err: 'too big', clock: clk };
      c.put(key, s, 20);
      got[key] = s;

      // 콩 먹기 (여러 명이 동시에 먹어도 한 명만 인정)
      if (req.eat && req.eat.length) {
        var lock2 = LockService.getScriptLock();
        if (lock2.tryLock(4000)) {
          try {
            var bs = beanState_(c, clk.round);
            var ok = [];
            for (var j = 0; j < req.eat.length && j < 10; j++) {
              var e = req.eat[j];
              if (e.gold != null) {
                if (!bs.gold[e.gold]) { bs.gold[e.gold] = rec.id; ok.push(e); }
              } else if (e.i >= 0 && e.i < BEANS && bs.g[e.i] === e.g) { bs.g[e.i]++; ok.push(e); }
            }
            c.put('beans', JSON.stringify(bs), 21600);
            got.beans = JSON.stringify(bs);
            result.ate = ok;
          } finally { lock2.releaseLock(); }
        }
      }
    }

    var players = [];
    for (var i = 0; i < MAX_PLAYERS; i++) {
      var v = got['p' + i];
      if (!v) continue;
      var p = JSON.parse(v);
      if (p.hidden || now - p.t > 8000) continue;
      players.push(p);
    }
    var bstate = got.beans ? JSON.parse(got.beans) : null;
    result.players = players;
    result.beans = bstate && bstate.r === clk.round ? bstate : { r: clk.round, g: null, gold: {} };
    return result;
  }

  return { err: 'unknown action' };
}
