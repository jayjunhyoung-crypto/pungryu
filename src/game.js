(() => {
'use strict';
/* ================= small helpers ================= */
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const irand = (a, b) => Math.floor(rand(a, b + 1));
const pick = a => a[Math.floor(Math.random() * a.length)];
const chance = p => Math.random() < p;
const fmtN = n => Math.floor(n).toLocaleString('ko-KR');
function rng(seed) { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; }; }
const $ = id => document.getElementById(id);
const h = (tag, attrs, ...kids) => {
  const e = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    if (k === 'class') e.className = attrs[k];
    else if (k === 'html') e.innerHTML = attrs[k];
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), attrs[k]);
    else if (k === 'style') e.style.cssText = attrs[k];
    else if (attrs[k] !== false && attrs[k] != null) e.setAttribute(k, attrs[k]);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
};
/* 받침 aware particles: 이/가, 을/를, 은/는, 와/과, 으로/로 */
function josa(word, a, b) {
  const s = String(word); const c = s.charCodeAt(s.length - 1);
  /* a number is read aloud: 1 일, 3 삼, 6 육, 7 칠, 8 팔, 0 영 end in a consonant */
  if (c >= 48 && c <= 57) { const d = s[s.length - 1]; if (a === '으로') return s + ('036'.includes(d) ? '으로' : '로'); return s + ('013678'.includes(d) ? a : b); }
  if (c < 0xac00 || c > 0xd7a3) return s + b;
  const jong = (c - 0xac00) % 28;
  if (a === '으로') return s + (jong === 0 || jong === 8 ? '로' : '으로');
  return s + (jong ? a : b);
}
const CLEAN = s => Array.from(String(s || '')).filter(ch => { const c = ch.codePointAt(0); return !(c < 32 || (c >= 127 && c < 160) || (c >= 0x200b && c <= 0x200f) || (c >= 0x2028 && c <= 0x202e) || (c >= 0x2060 && c <= 0x206f) || c === 0xfeff); }).join('');

const FONT_BRUSH = '"East Sea Dokdo","Nanum Brush Script",cursive';
const FONT_UI = '"Jua","Apple SD Gothic Neo","Malgun Gothic",sans-serif';

/* ================= sprites ================= */
/* sprites are drawn facing right; these few were painted facing left */
const NATIVE_LEFT = new Set(['bobusang', 'foe_f4', 'saja', 'gwakjaewoo', 'gf_idle1', 'gf_idle2']);
const IMG = {};
let imgsLeft = 0;
function bakeTint(im, color, mode) {
  const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
  const g = c.getContext('2d'); g.drawImage(im, 0, 0);
  g.globalCompositeOperation = mode || 'source-atop'; g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
  return c;
}
/* a tinted copy keeps the line art: multiply the colour over it, then restore alpha */
function bakeHue(im, color, k) {
  const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
  const g = c.getContext('2d'); g.drawImage(im, 0, 0);
  g.globalCompositeOperation = 'multiply'; g.globalAlpha = k == null ? 1 : k; g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
  g.globalAlpha = 1; g.globalCompositeOperation = 'destination-in'; g.drawImage(im, 0, 0);
  return c;
}
function loadSprites(done) {
  const keys = Object.keys(SPR); imgsLeft = keys.length;
  const fin = () => { if (--imgsLeft === 0) done(); };
  for (const k of keys) {
    const im = new Image();
    im.onload = () => {
      IMG[k] = { im, w: im.naturalWidth, h: im.naturalHeight, ax: SPR[k].ax != null ? SPR[k].ax : 0.5, white: bakeTint(im, '#ffffff'), left: NATIVE_LEFT.has(k), tip: SPR[k].tip };
      fin();
    };
    im.onerror = fin;
    im.src = SPR[k].src;
  }
}
const TINTS = {};
function tinted(key, color, k) {
  const id = key + color + (k || 1); if (TINTS[id]) return TINTS[id];
  const I = IMG[key]; if (!I) return null;
  return (TINTS[id] = bakeHue(I.im, color, k));
}
function spriteURL(key) { return SPR[key] ? SPR[key].src : ''; }

/* ================= sound: small synthesized effects ================= */
let AC = null, master = null, muted = false;
function audioOn() {
  if (AC) { if (AC.state === 'suspended') AC.resume(); return; }
  setTimeout(() => { if (MUS.want) musicPlay(MUS.want); }, 50);
  try { AC = new (window.AudioContext || window.webkitAudioContext)(); master = AC.createGain(); master.gain.value = 0.32; master.connect(AC.destination); } catch (e) { AC = null; }
}
const lastSfx = {};
function tone(f0, f1, dur, type, vol, delay) {
  if (!AC || muted) return;
  const t = AC.currentTime + (delay || 0);
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = type || 'sine'; o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.3, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}
let noiseBuf = null;
function noise(dur, vol, fq, q, delay) {
  if (!AC || muted) return;
  if (!noiseBuf) { noiseBuf = AC.createBuffer(1, AC.sampleRate * 0.6, AC.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const t = AC.currentTime + (delay || 0);
  const s = AC.createBufferSource(); s.buffer = noiseBuf;
  const f = AC.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = fq || 1200; f.Q.value = q || 0.8;
  const g = AC.createGain(); g.gain.setValueAtTime(vol || 0.3, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + dur + 0.02);
}
function sfx(k, v) {
  if (!AC || muted) return;
  const now = performance.now(); if (lastSfx[k] && now - lastSfx[k] < 45) return; lastSfx[k] = now;
  v = v == null ? 1 : v;
  switch (k) {
    case 'swing': noise(0.12, 0.22 * v, 2400, 1.2); break;
    case 'hit': noise(0.08, 0.35 * v, 900, 1.4); tone(220, 90, 0.08, 'square', 0.12 * v); break;
    case 'crit': noise(0.1, 0.4 * v, 1500, 1.6); tone(520, 160, 0.12, 'square', 0.14 * v); break;
    case 'magic': tone(660, 1320, 0.18, 'triangle', 0.16 * v); tone(990, 1980, 0.14, 'sine', 0.08 * v, 0.03); break;
    case 'bow': tone(300, 900, 0.09, 'triangle', 0.18 * v); noise(0.07, 0.12 * v, 3000, 2); break;
    case 'gun': noise(0.16, 0.5 * v, 700, 0.6); tone(160, 50, 0.14, 'square', 0.18 * v); break;
    case 'gong': tone(540, 520, 0.5, 'square', 0.08 * v); tone(810, 790, 0.45, 'sine', 0.1 * v); noise(0.2, 0.12 * v, 4200, 3); break;
    case 'bell': tone(1320, 1300, 0.4, 'sine', 0.14 * v); tone(1980, 1960, 0.3, 'sine', 0.07 * v, 0.02); break;
    case 'jump': tone(300, 560, 0.1, 'sine', 0.1 * v); break;
    case 'land': noise(0.05, 0.08 * v, 400, 1); break;
    case 'coin': tone(1400, 1400, 0.06, 'square', 0.06 * v); tone(2100, 2100, 0.1, 'square', 0.05 * v, 0.05); break;
    case 'pick': tone(700, 1100, 0.09, 'triangle', 0.12 * v); break;
    case 'hurt': tone(300, 120, 0.18, 'sawtooth', 0.14 * v); noise(0.12, 0.2 * v, 600, 1); break;
    case 'die': tone(400, 60, 0.35, 'sawtooth', 0.12 * v); break;
    case 'mobdie': tone(380, 120, 0.2, 'triangle', 0.1 * v); noise(0.15, 0.12 * v, 1800, 1); break;
    case 'portal': tone(400, 1200, 0.3, 'sine', 0.14 * v); tone(600, 1800, 0.3, 'triangle', 0.06 * v, 0.06); break;
    case 'lvup': [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.22, 'triangle', 0.16 * v, i * 0.09)); break;
    case 'quest': [784, 988, 1175].forEach((f, i) => tone(f, f, 0.18, 'sine', 0.14 * v, i * 0.08)); break;
    case 'click': tone(900, 700, 0.04, 'square', 0.05 * v); break;
    case 'buff': tone(440, 880, 0.3, 'sine', 0.12 * v); tone(660, 1320, 0.3, 'sine', 0.08 * v, 0.08); break;
    case 'heal': [660, 880, 1100].forEach((f, i) => tone(f, f * 1.02, 0.2, 'sine', 0.1 * v, i * 0.06)); break;
    case 'boom': noise(0.45, 0.55 * v, 260, 0.5); tone(120, 40, 0.4, 'sine', 0.3 * v); break;
    case 'thunder': noise(0.6, 0.5 * v, 500, 0.4); tone(90, 40, 0.5, 'sawtooth', 0.12 * v); break;
    case 'roar': tone(160, 80, 0.7, 'sawtooth', 0.2 * v); noise(0.7, 0.25 * v, 300, 0.6); break;
    case 'potion': tone(500, 900, 0.12, 'sine', 0.1 * v); tone(700, 1200, 0.12, 'sine', 0.06 * v, 0.05); break;
    case 'equip': noise(0.08, 0.15 * v, 2500, 2); tone(500, 700, 0.08, 'square', 0.06 * v); break;
    case 'deny': tone(200, 160, 0.12, 'square', 0.08 * v); break;
    case 'rope': noise(0.04, 0.06 * v, 1500, 2); break;
    case 'flick': tone(900, 1400, 0.06, 'triangle', 0.1 * v); noise(0.04, 0.08 * v, 3200, 2); break;
    case 'burn': noise(0.5, 0.3 * v, 1800, 0.5); tone(240, 90, 0.5, 'sawtooth', 0.06 * v); break;
    case 'shield': tone(1200, 1180, 0.25, 'sine', 0.1 * v); tone(1800, 1760, 0.2, 'triangle', 0.05 * v, 0.02); break;
    case 'warn': tone(880, 880, 0.08, 'square', 0.05 * v); tone(880, 880, 0.08, 'square', 0.05 * v, 0.12); break;
    case 'save': [523, 784].forEach((f, i) => tone(f, f, 0.3, 'sine', 0.12 * v, i * 0.1)); break;
  }
}

/* ================= music: small generative 국악풍 tunes per region =================
   steps are eighth notes. scale degrees are semitones above the root (5음 음계). */
const TUNES = {
  peach:   { root: 62, scale: [0, 2, 5, 7, 9], bpm: 92, lead: 'triangle', dens: 0.55, drum: [1, 0, 0, 1, 0, 1, 0, 0], bass: 'triangle', bright: 1 },
  hanyang: { root: 60, scale: [0, 2, 5, 7, 9], bpm: 104, lead: 'square', dens: 0.6, drum: [1, 0, 1, 0, 1, 0, 1, 1], bass: 'triangle', soft: 1 },
  night:   { root: 57, scale: [0, 3, 5, 7, 10], bpm: 96, lead: 'sawtooth', dens: 0.5, drum: [1, 0, 0, 1, 0, 0, 1, 0], bass: 'sine', vib: 1 },
  cloud:   { root: 64, scale: [0, 2, 5, 7, 9], bpm: 72, lead: 'sine', dens: 0.42, drum: [1, 0, 0, 0, 0, 0, 0, 0], bass: 'sine', echo: 1 },
  snow:    { root: 59, scale: [0, 3, 5, 7, 10], bpm: 80, lead: 'triangle', dens: 0.45, drum: [1, 0, 0, 0, 1, 0, 0, 0], bass: 'triangle', echo: 1 },
  dark:    { root: 50, scale: [0, 1, 5, 7, 8], bpm: 66, lead: 'sawtooth', dens: 0.32, drum: [1, 0, 0, 0, 0, 0, 0, 0], bass: 'sine', vib: 1 },
  palace:  { root: 55, scale: [0, 2, 5, 7, 9], bpm: 112, lead: 'square', dens: 0.6, drum: [1, 0, 1, 1, 0, 1, 1, 0], bass: 'triangle' },
  boss:    { root: 52, scale: [0, 3, 5, 7, 10], bpm: 138, lead: 'sawtooth', dens: 0.7, drum: [1, 0, 1, 1, 1, 0, 1, 1], bass: 'sawtooth', vib: 1, hard: 1 },
  final:   { root: 50, scale: [0, 1, 5, 7, 8], bpm: 146, lead: 'sawtooth', dens: 0.72, drum: [1, 1, 0, 1, 1, 0, 1, 1], bass: 'sawtooth', vib: 1, hard: 1 },
};
let musicOff = false;
const MUS = { key: null, gain: null, next: 0, step: 0, phrase: null, deg: 2 };
function musicPlay(key) {
  MUS.want = key;
  if (!AC || musicOff) return;
  if (MUS.key === key && MUS.gain) return;
  if (MUS.gain) { const g = MUS.gain; try { g.gain.setTargetAtTime(0.0001, AC.currentTime, 0.4); } catch (e) {} setTimeout(() => { try { g.disconnect(); } catch (e) {} }, 2500); }
  MUS.key = key; MUS.gain = null;
  if (!TUNES[key]) return;
  MUS.gain = AC.createGain(); MUS.gain.gain.value = 0.0001; MUS.gain.connect(master);
  MUS.gain.gain.setTargetAtTime(0.42, AC.currentTime + 0.3, 0.8);
  MUS.next = AC.currentTime + 0.35; MUS.step = 0; MUS.phrase = null; MUS.deg = 2;
}
function musicStop() { if (MUS.gain && AC) { const g = MUS.gain; g.gain.setTargetAtTime(0.0001, AC.currentTime, 0.2); setTimeout(() => { try { g.disconnect(); } catch (e) {} }, 1500); } MUS.gain = null; MUS.key = null; }
function mnote(T, midi, t, dur, vol, type, opt) {
  const f = 440 * Math.pow(2, (midi - 69) / 12);
  const o = AC.createOscillator(), g = AC.createGain(), lp = AC.createBiquadFilter();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (opt && opt.bend) { o.frequency.setValueAtTime(f * Math.pow(2, opt.bend / 12), t); o.frequency.exponentialRampToValueAtTime(f, t + 0.09); }
  if (opt && opt.vib) { const l = AC.createOscillator(), lg = AC.createGain(); l.frequency.value = 5.5; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(f * 0.012, t + dur * 0.6); l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + dur + 0.1); }
  lp.type = 'lowpass'; lp.frequency.value = type === 'sawtooth' ? 1400 : type === 'square' ? 1800 : 4000;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(lp); lp.connect(g); g.connect(MUS.gain); o.start(t); o.stop(t + dur + 0.05);
}
function mdrum(kind, t, vol) {
  if (kind === 'deong') { const o = AC.createOscillator(), g = AC.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(60, t + 0.25); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3); o.connect(g); g.connect(MUS.gain); o.start(t); o.stop(t + 0.32); }
  const s = AC.createBufferSource(); if (!noiseBuf) { noiseBuf = AC.createBuffer(1, AC.sampleRate * 0.6, AC.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  s.buffer = noiseBuf; const f = AC.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = kind === 'deong' ? 300 : 2600; f.Q.value = 1.2;
  const g = AC.createGain(); g.gain.setValueAtTime(vol * (kind === 'deong' ? 0.6 : 0.5), t); g.gain.exponentialRampToValueAtTime(0.0001, t + (kind === 'deong' ? 0.18 : 0.06));
  s.connect(f); f.connect(g); g.connect(MUS.gain); s.start(t); s.stop(t + 0.2);
}
function musicTick() {
  if (!AC || musicOff || muted) return;
  if (MUS.want && MUS.key !== MUS.want) musicPlay(MUS.want);
  if (!MUS.gain) return;
  const T = TUNES[MUS.key]; if (!T) return;
  const stepT = 60 / T.bpm / 2;
  if (MUS.next < AC.currentTime - 0.5) MUS.next = AC.currentTime + 0.05;
  while (MUS.next < AC.currentTime + 0.3) {
    const t = MUS.next, st = MUS.step % 32;
    /* a 16-step phrase is made, then played twice with a small change */
    if (st === 0 || st === 16) {
      if (st === 0 || !MUS.phrase) {
        const ph = []; let d = MUS.deg;
        for (let i = 0; i < 16; i++) { if (Math.random() < T.dens || i === 0) { d = clamp(d + pick([-2, -1, -1, 0, 1, 1, 2]), 0, 9); ph.push({ d, len: Math.random() < 0.3 ? 3 : Math.random() < 0.5 ? 2 : 1, bend: Math.random() < 0.18 }); } else ph.push(null); }
        MUS.phrase = ph; MUS.deg = d;
      } else { const i = irand(8, 15); if (MUS.phrase[i]) MUS.phrase[i].d = clamp(MUS.phrase[i].d + pick([-1, 1]), 0, 9); }
    }
    const n = MUS.phrase[st % 16];
    const deg2midi = d => T.root + 12 + T.scale[d % 5] + Math.floor(d / 5) * 12;
    if (n) mnote(T, deg2midi(n.d), t, stepT * n.len * 1.6 + 0.08, T.hard ? 0.05 : 0.065, T.lead, { vib: T.vib, bend: n.bend ? (T.vib ? -1 : 2) : 0 });
    if (n && T.echo) mnote(T, deg2midi(n.d) + 12, t + stepT * 1.5, stepT * 2, 0.018, 'sine');
    if (st % 8 === 0) { mnote(T, T.root, t, stepT * 7, 0.07, T.bass); mnote(T, T.root + 7, t + stepT * 4, stepT * 3.5, 0.045, T.bass); }
    const dr = T.drum[st % 8];
    if (dr) mdrum(st % 8 === 0 ? 'deong' : 'deok', t, T.hard ? 0.16 : 0.1);
    if (T.hard && st % 2 === 1 && Math.random() < 0.35) mdrum('deok', t, 0.05);
    MUS.next += stepT; MUS.step++;
  }
}


/* ================= tuning ================= */
const MAXLV = 60;
const ADV_LV = 10;                       /* 4대 직업군 전직 레벨 */
const SP_BEGIN = 1, SP_PER_LV = 3;
const expNeed = lv => Math.floor(11 * Math.pow(lv, 2.05) + 22);
const mobHp = (lv, m) => Math.round((14 + Math.pow(lv, 1.62) * 8) * (m || 1));
const mobAtk = lv => Math.round(5 + lv * 3.4);
const mobExp = lv => Math.round(3 + Math.pow(lv, 1.38) * 2.2);

/* ================= 4대 직업군 ================= */
const GROUPS = {
  war:    { id: 'war', name: '전사', role: '근접 · 튼튼함', mentor: 'hanseok', town: 'taebaek', col: '#ff7a5a', hp: 1.45, mp: 0.55, atk: 1.0,
            blurb: '태백 설산 요새에서 범 같은 힘과 검기를 익혀요' },
  thief:  { id: 'thief', name: '도적', role: '날램 · 몰이', mentor: 'hong', town: 'dokkaebi', col: '#8fb4ff', hp: 1.05, mp: 0.9, atk: 1.02,
            blurb: '도깨비 골목에서 분신술과 저승의 사슬낫을 익혀요' },
  archer: { id: 'archer', name: '궁수', role: '원거리 · 폭격', mentor: 'wolmyeong', town: 'dohwa', col: '#8fe0a8', hp: 1.0, mp: 0.85, atk: 1.05,
            blurb: '도화주막 활터에서 바람의 화살과 신기전을 익혀요' },
  mage:   { id: 'mage', name: '마법사', role: '도술 · 광역', mentor: 'jinin', town: 'baegun', col: '#ffd36b', hp: 0.85, mp: 1.7, atk: 1.06,
            blurb: '백운산 도관에서 부적 도술, 신내림, 금강 법력을 익혀요' },
};
const GROUP_ORDER = ['war', 'thief', 'archer', 'mage'];

/* basic attacks. the 나그네 punches until a weapon is in hand */
const B = {
  fist:   { kind: 'melee', w: 112, h: 84, tg: 1, pct: 90, dur: 0.34, hitT: 0.09, kb: 260, fx: 'punch', sfx: 'swing', pose: 'punch' },
  staff:  { kind: 'melee', w: 116, h: 84, tg: 1, pct: 100, dur: 0.48, hitT: 0.17, fx: 'swipe', sfx: 'swing', pose: 'swing' },
  spear:  { kind: 'melee', w: 175, h: 76, tg: 2, pct: 104, dur: 0.5, hitT: 0.16, fx: 'thrust', sfx: 'swing', pose: 'thrust' },
  blade:  { kind: 'melee', w: 160, h: 108, tg: 3, pct: 104, dur: 0.5, hitT: 0.17, fx: 'slash', sfx: 'swing', pose: 'swing' },
  dagger: { kind: 'melee', w: 120, h: 80, tg: 1, pct: 56, hits: 2, dur: 0.36, hitT: 0.11, fx: 'stab', sfx: 'swing', pose: 'thrust' },
  sickle: { kind: 'melee', w: 205, h: 92, tg: 2, pct: 92, dur: 0.48, hitT: 0.18, fx: 'chain', sfx: 'swing', pose: 'swing' },
  bow:    { kind: 'proj', proj: 'arrow', speed: 1150, range: 620, tg: 1, pct: 100, dur: 0.48, hitT: 0.17, sfx: 'bow', pose: 'bow' },
  rocket: { kind: 'proj', proj: 'rocket', speed: 900, range: 560, tg: 1, pct: 96, blast: 90, dur: 0.55, hitT: 0.2, sfx: 'gun', pose: 'shoulder' },
  talis:  { kind: 'proj', proj: 'talisman', speed: 880, range: 470, tg: 1, pct: 102, dur: 0.48, hitT: 0.16, sfx: 'magic', pose: 'cast' },
  bell:   { kind: 'proj', proj: 'spark', speed: 860, range: 450, tg: 1, pct: 104, dur: 0.5, hitT: 0.18, sfx: 'bell', pose: 'cast' },
  beads:  { kind: 'proj', proj: 'bead', speed: 820, range: 440, tg: 1, pct: 106, dur: 0.5, hitT: 0.18, sfx: 'magic', pose: 'cast' },
};

/* ================= jobs ================= */
const JOBS = {
  nagne:   { id: 'nagne', name: '나그네', tier: 0, group: null, basic: null, col: '#d9c9a6', skills: ['pebble', 'gourd', 'chukji'], desc: '도화주막에서 눈을 뜬 이름 없는 방랑 나그네예요' },
  chuckho: { id: 'chuckho', name: '척호대장', tier: 1, group: 'war', basic: B.spear, col: '#ffb15a', skills: ['ch_claw', 'ch_rush', 'ch_hide', 'ch_rage', 'ch_whirl', 'ch_ult', 'ch_blood'], desc: '범 잡는 착호갑사의 맥을 이은 야수. 편곤과 창으로 몰아쳐요' },
  musin:   { id: 'musin', name: '무신', tier: 1, group: 'war', basic: B.blade, col: '#ff6f6f', skills: ['ms_slash', 'ms_flash', 'ms_mastery', 'ms_alone', 'ms_wave', 'ms_ult', 'ms_realm'], desc: '대도 한 자루로 천 명을 상대하는 검기의 달인이에요' },
  hwalbin: { id: 'hwalbin', name: '활빈의적', tier: 1, group: 'thief', basic: B.dagger, col: '#7aa6ff', skills: ['hb_knives', 'hb_dash', 'hb_light', 'hb_shadow', 'hb_storm', 'hb_ult', 'hb_secret'], desc: '홍길동처럼 축지로 내달리고 맵을 뒤덮는 분신을 부려요' },
  chasa:   { id: 'chasa', name: '차사', tier: 1, group: 'thief', basic: B.sickle, col: '#ff6a7a', skills: ['cs_hook', 'cs_reap', 'cs_ledger', 'cs_ghosts', 'cs_gate', 'cs_ult', 'cs_badge'], desc: '저승사자의 사슬낫으로 몹을 끌어모아 한꺼번에 거둬요' },
  pungsin: { id: 'pungsin', name: '풍류신궁', tier: 1, group: 'archer', basic: B.bow, col: '#8fe0a8', skills: ['ps_double', 'ps_spin', 'ps_eye', 'ps_spirit', 'ps_homing', 'ps_ult', 'ps_divine'], desc: '화랑의 풍류도. 바람 정령과 함께 공중에서 돌며 쏴요' },
  hwacha:  { id: 'hwacha', name: '화차사수', tier: 1, group: 'archer', basic: B.rocket, col: '#ffcf6a', skills: ['hc_rocket', 'hc_bomb', 'hc_powder', 'hc_cart', 'hc_volley', 'hc_ult', 'hc_focus'], desc: '신기전 화차를 거치하고 비격진천뢰를 던지는 폭격수예요' },
  dosa:    { id: 'dosa', name: '풍류도사', tier: 1, group: 'mage', basic: B.talis, col: '#c9a6ff', skills: ['ds_talis', 'ds_cloud', 'ds_tao', 'ds_guard', 'ds_thunder', 'ds_ult', 'ds_immortal'], desc: '전우치처럼 부적을 날리고 구름을 타며 오행의 번개를 불러요' },
  gangsin: { id: 'gangsin', name: '강신무', tier: 1, group: 'mage', basic: B.bell, col: '#ff8ab0', skills: ['gs_bell', 'gs_knife', 'gs_spirit', 'gs_flag', 'gs_jakdu', 'gs_ult', 'gs_great'], desc: '신내림을 받은 무당. 거대한 장군신을 불러 내리쳐요' },
  hoguk:   { id: 'hoguk', name: '호국승', tier: 1, group: 'mage', basic: B.beads, col: '#ffd36b', skills: ['hg_bead', 'hg_palm', 'hg_train', 'hg_diamond', 'hg_burst', 'hg_ult', 'hg_vow'], desc: '나라를 지키는 승병. 대염주를 터뜨리고 금빛 장풍을 날려요' },
};
const JOBS_OF = g => Object.values(JOBS).filter(j => j.group === g).map(j => j.id);

/* ================= skills =================
   pct and mp are [at level 1, added per level]; req is the character level that opens the skill.
   desc tokens: {pct} {tg} {hits} {v} {v2} {bdur} {sdur} and buff or passive stat names */
const SK = {
  /* 나그네 */
  pebble: { name: '조약돌 튕기기', g: '돌', req: 1, max: 3, kind: 'proj', proj: 'stone', speed: 1300, range: 470, tg: 1, pct: [125, 20], mp: [3, 0], cd: 0.3, dur: 0.32, hitT: 0.08, kb: 240, sfx: 'flick', pose: 'flick', desc: '손가락으로 조약돌을 곧게 튕겨 앞의 적을 {pct}%로 맞혀요' },
  gourd:  { name: '호리병 한 모금', g: '병', req: 1, max: 3, kind: 'heal', v: [15, 5], v2: [15, 5], mp: [0, 0], cd: [30, -6], dur: 0.6, sfx: 'potion', pose: 'drink', desc: '호리병을 한 모금 마셔 체력과 기력을 {v}% 채워요' },
  chukji: { name: '축지 발걸음', g: '축', req: 1, max: 3, kind: 'buff', bdur: 40, mp: [8, 0], cd: 4, bst: { spdP: [12, 6], jumpP: [5, 3] }, dur: 0.4, sfx: 'buff', desc: '{bdur}초 동안 이동 속도가 {spdP}%, 점프력이 {jumpP}% 올라요' },

  /* 척호대장 */
  ch_claw:  { name: '범 발톱 찌르기', g: '爪', req: 10, kind: 'melee', w: 200, h: 120, tg: 4, hits: 2, pct: [95, 6], mp: [8, 0.5], dur: 0.48, hitT: 0.15, fx: 'claw3', pose: 'thrust', desc: '범 발톱처럼 두 번 찔러 앞의 적 {tg}명을 {pct}%로 {hits}번 쳐요' },
  ch_rush:  { name: '맹호 돌진', g: '突', req: 10, kind: 'dash', dist: 270, tg: 6, hits: 1, pct: [150, 9], mp: [12, 0.6], cd: 1.0, dur: 0.42, pose: 'thrust', desc: '범처럼 내달려 부딪힌 적 {tg}명을 {pct}%로 날려요' },
  ch_hide:  { name: '범 가죽 두르기', g: '皮', req: 10, kind: 'passive', max: 10, st: { mhpP: 3, def: 1.5 }, desc: '최대 체력 {mhpP}%, 방어력 {def} 올라요' },
  ch_rage:  { name: '광호 폭주', g: '狂', req: 20, kind: 'buff', bdur: 90, mp: [30, 0], cd: 3, bst: { atkP: [10, 1.5], crit: [5, 0.6] }, sfx: 'roar', desc: '{bdur}초 동안 공격력 {atkP}%, 치명타 {crit}% 올라요' },
  ch_whirl: { name: '편곤 회오리', g: '旋', req: 30, kind: 'aoe', w: 380, h: 220, ox: 0, tg: 10, hits: 3, pct: [100, 6], mp: [20, 1.2], dur: 0.6, hitT: 0.12, fx: 'whirl', pose: 'spin', sfx: 'swing', desc: '편곤을 휘돌려 둘레의 적 {tg}명을 {pct}%로 {hits}번 쳐요' },
  ch_ult:   { name: '호검일갈', g: '虎', req: 40, kind: 'aoe', w: 900, h: 460, ox: 200, tg: 15, hits: 4, pct: [175, 11], mp: [70, 2], cd: 10, dur: 0.95, hitT: 0.38, fx: 'ult', glyph: '虎劍一喝', cols: ['#ffb15a', '#ff7a3a', '#fff1b0'], pose: 'roar', sfx: 'roar', desc: '범처럼 한 번 크게 울부짖고 베어 앞의 적 {tg}명을 {pct}%로 {hits}번 쳐요' },
  ch_blood: { name: '산군의 피', g: '血', req: 40, kind: 'passive', max: 10, st: { atkP: 2, crit: 1 }, desc: '공격력 {atkP}%, 치명타 {crit}% 올라요' },

  /* 무신 */
  ms_slash:   { name: '검기 베기', g: '劍', req: 10, kind: 'melee', w: 230, h: 140, tg: 5, hits: 2, pct: [100, 6], mp: [9, 0.6], dur: 0.5, hitT: 0.16, fx: 'bigSlash', pose: 'swing', desc: '검기를 실어 크게 베어 앞의 적 {tg}명을 {pct}%로 {hits}번 쳐요' },
  ms_flash:   { name: '일섬', g: '閃', req: 10, kind: 'dash', dist: 320, tg: 8, hits: 2, pct: [120, 8], mp: [14, 0.8], cd: 0.9, dur: 0.38, pose: 'swing', desc: '번개처럼 지나가며 길 위의 적 {tg}명을 {pct}%로 {hits}번 베어요' },
  ms_mastery: { name: '대도 수련', g: '刀', req: 10, kind: 'passive', max: 10, st: { crit: 2, atkP: 0.8 }, desc: '치명타 {crit}%, 공격력 {atkP}% 올라요' },
  ms_alone:   { name: '일기당천', g: '千', req: 20, kind: 'buff', bdur: 90, mp: [30, 0], cd: 3, bst: { atkP: [8, 1.2], dr: [6, 0.8] }, sfx: 'buff', desc: '{bdur}초 동안 공격력 {atkP}%, 받는 피해가 {dr}% 줄어요' },
  ms_wave:    { name: '검기 파도', g: '波', req: 30, kind: 'proj', proj: 'swordWave', speed: 820, range: 620, tg: 8, pct: [190, 11], mp: [20, 1.2], dur: 0.55, hitT: 0.2, pose: 'swing', sfx: 'swing', desc: '검기를 날려 줄지어 선 적 {tg}명을 꿰뚫으며 {pct}%로 쳐요' },
  ms_ult:     { name: '천지개벽참', g: '天', req: 40, kind: 'aoe', w: 1000, h: 560, ox: 260, tg: 15, hits: 5, pct: [150, 10], mp: [75, 2], cd: 12, dur: 1.0, hitT: 0.42, fx: 'split', glyph: '天地開闢', cols: ['#ffffff', '#ff6f6f', '#ffe08a'], pose: 'overhead', sfx: 'thunder', desc: '하늘과 땅을 가르는 한 칼로 적 {tg}명을 {pct}%로 {hits}번 베어요' },
  ms_realm:   { name: '무신의 경지', g: '武', req: 40, kind: 'passive', max: 10, st: { atkP: 2.5 }, desc: '공격력 {atkP}% 올라요' },

  /* 활빈의적 */
  hb_knives: { name: '비도 난사', g: '匕', req: 10, kind: 'proj', proj: 'knife', speed: 1150, range: 560, tg: 1, count: 3, spread: 0.12, pct: [80, 5], mp: [7, 0.5], dur: 0.42, hitT: 0.12, pose: 'throw', sfx: 'swing', desc: '비도 세 자루를 부채꼴로 던져 한 자루마다 {pct}%로 맞혀요' },
  hb_dash:   { name: '축지 질주', g: '縮', req: 10, kind: 'dash', dist: 300, tg: 4, hits: 1, pct: [110, 7], mp: [10, 0.5], cd: 0.8, dur: 0.3, pose: 'thrust', desc: '축지로 눈 깜짝할 새 내달려 지나는 길의 적 {tg}명을 {pct}%로 베어요' },
  hb_light:  { name: '날랜 몸', g: '輕', req: 10, kind: 'passive', max: 10, st: { spdP: 1.5, crit: 1 }, dj: 1, desc: '공중에서 점프를 한 번 더 해요. 이동 속도 {spdP}%, 치명타 {crit}% 올라요' },
  hb_shadow: { name: '그림자 분신', g: '分', req: 20, kind: 'buff', bdur: 90, mp: [35, 0], cd: 3, bst: { shadow: [30, 2] }, sfx: 'buff', desc: '{bdur}초 동안 분신이 내 공격을 따라 해 {shadow}%만큼 한 번 더 쳐요' },
  hb_storm:  { name: '연환 비도', g: '連', req: 30, kind: 'proj', proj: 'knife', speed: 1250, range: 620, tg: 2, shots: 6, gap: 0.05, pct: [72, 5], mp: [22, 1.2], dur: 0.62, hitT: 0.08, pose: 'throw', sfx: 'swing', desc: '비도를 여섯 번 연달아 던져 한 자루마다 적 {tg}명을 {pct}%로 꿰어요' },
  hb_ult:    { name: '팔도 분신술', g: '八', req: 40, kind: 'mapwide', tg: 24, hits: 3, pct: [130, 9], mp: [80, 2], cd: 14, dur: 0.9, hitT: 0.35, fx: 'clones', sfx: 'swing', pose: 'cast', desc: '분신을 맵 전체에 풀어 이 맵의 적 {tg}명을 {pct}%로 {hits}번 베어요' },
  hb_secret: { name: '활빈 비결', g: '活', req: 40, kind: 'passive', max: 10, st: { crit: 2, atkP: 1.5 }, desc: '치명타 {crit}%, 공격력 {atkP}% 올라요' },

  /* 차사 */
  cs_hook:   { name: '사슬낫 휘감기', g: '鎖', req: 10, kind: 'melee', w: 250, h: 120, tg: 5, hits: 2, pct: [85, 5], mp: [8, 0.5], dur: 0.5, hitT: 0.18, fx: 'chain', pull: 1, pose: 'swing', desc: '사슬낫을 던져 휘감고 끌어와 적 {tg}명을 {pct}%로 {hits}번 쳐요' },
  cs_reap:   { name: '저승 낚아채기', g: '攝', req: 10, kind: 'pull', range: 520, tg: 10, hits: 1, pct: [110, 7], mp: [14, 0.8], cd: 1.2, dur: 0.55, hitT: 0.3, pose: 'cast', sfx: 'magic', desc: '둘레 {tg}명의 넋을 낚아 내 앞으로 끌어모으고 {pct}%로 쳐요' },
  cs_ledger: { name: '명부 열람', g: '簿', req: 10, kind: 'passive', max: 10, st: { atkP: 1.5, crit: 1 }, desc: '공격력 {atkP}%, 치명타 {crit}% 올라요' },
  cs_ghosts: { name: '원혼 사역', g: '魂', req: 20, kind: 'summon', sum: 'ghosts', n: 2, sdur: [30, 2], tg: 3, pct: [110, 7], every: 0.9, mp: [45, 1], cd: 15, dur: 0.5, sfx: 'magic', pose: 'cast', desc: '원혼 {n}을 {sdur}초 동안 부려요. 원혼은 가까운 적 {tg}명을 {pct}%로 할퀴어요' },
  cs_gate:   { name: '저승길', g: '冥', req: 30, kind: 'aoe', w: 460, h: 240, ox: 0, tg: 12, hits: 2, pct: [125, 8], mp: [22, 1.2], cd: 0.8, dur: 0.6, hitT: 0.25, fx: 'darkCircle', pose: 'cast', sfx: 'magic', desc: '발밑에 저승길을 열어 둘레의 적 {tg}명을 {pct}%로 {hits}번 끌어당겨요' },
  cs_ult:    { name: '백귀 행렬', g: '鬼', req: 40, kind: 'aoe', w: 1250, h: 640, ox: 0, tg: 15, hits: 4, pct: [160, 10], exec: 0.12, mp: [80, 2], cd: 14, dur: 1.0, hitT: 0.4, fx: 'ghostWave', glyph: '百鬼夜行', cols: ['#ff6a7a', '#3a1a2a', '#c9a6ff'], pose: 'cast', sfx: 'thunder', desc: '백귀가 화면을 휩쓸며 적 {tg}명을 {pct}%로 {hits}번 쳐요. 거의 쓰러진 적은 바로 데려가요' },
  cs_badge:  { name: '적배지', g: '牌', req: 40, kind: 'passive', max: 10, st: { atkP: 2, crit: 1 }, desc: '공격력 {atkP}%, 치명타 {crit}% 올라요' },

  /* 풍류신궁 */
  ps_double: { name: '연사', g: '雙', req: 10, kind: 'proj', proj: 'arrow', speed: 1200, range: 640, tg: 1, shots: 2, gap: 0.09, pct: [105, 6], mp: [6, 0.4], dur: 0.48, hitT: 0.15, pose: 'bow', sfx: 'bow', desc: '화살 두 대를 잇달아 쏴 {pct}%씩 맞혀요' },
  ps_spin:   { name: '공중 회전 사격', g: '旋', req: 10, kind: 'leapshot', n: 4, pct: [95, 6], mp: [14, 0.8], cd: 0.9, dur: 0.6, pose: 'spin', sfx: 'bow', desc: '높이 뛰어 몸을 돌리며 적을 쫓는 화살 {n}대를 쏴 {pct}%씩 맞혀요' },
  ps_eye:    { name: '풍월도', g: '月', req: 10, kind: 'passive', max: 10, st: { crit: 2, atkP: 1 }, desc: '치명타 {crit}%, 공격력 {atkP}% 올라요' },
  ps_spirit: { name: '바람 정령', g: '風', req: 20, kind: 'summon', sum: 'spirit', sdur: [40, 2], tg: 1, pct: [120, 7], every: 0.8, mp: [40, 1], cd: 15, dur: 0.5, sfx: 'buff', pose: 'cast', desc: '{sdur}초 동안 바람 정령이 곁을 날며 적을 쫓는 화살로 {pct}%씩 쏴요' },
  ps_homing: { name: '유도 화살비', g: '追', req: 30, kind: 'proj', proj: 'arrow', speed: 900, range: 700, tg: 1, count: 6, spread: 0.32, home: true, pct: [92, 6], mp: [22, 1.2], dur: 0.55, hitT: 0.18, pose: 'bow', sfx: 'bow', desc: '적을 쫓아가는 화살 여섯 대를 한꺼번에 쏴 {pct}%씩 맞혀요' },
  ps_ult:    { name: '풍류 천궁', g: '弓', req: 40, kind: 'aoe', w: 1150, h: 600, ox: 120, tg: 15, hits: 5, pct: [140, 9], mp: [75, 2], cd: 12, dur: 1.0, hitT: 0.4, fx: 'arrowStorm', glyph: '風流天弓', cols: ['#8fe0a8', '#f4ecda', '#9cd0ff'], pose: 'bow', sfx: 'bow', desc: '하늘을 덮는 화살비로 적 {tg}명을 {pct}%로 {hits}번 쏴요' },
  ps_divine: { name: '신궁의 눈', g: '神', req: 40, kind: 'passive', max: 10, st: { atkP: 2, crit: 1 }, desc: '공격력 {atkP}%, 치명타 {crit}% 올라요' },

  /* 화차사수 */
  hc_rocket: { name: '신기전 발사', g: '箭', req: 10, kind: 'proj', proj: 'rocket', speed: 950, range: 600, tg: 1, blast: 120, pct: [130, 8], mp: [8, 0.5], dur: 0.55, hitT: 0.2, pose: 'shoulder', sfx: 'gun', desc: '불붙은 신기전을 쏴 맞은 자리 둘레를 {pct}%로 터뜨려요' },
  hc_bomb:   { name: '비격진천뢰', g: '雷', req: 10, kind: 'proj', proj: 'bomb', speed: 600, lob: true, range: 520, tg: 8, r: 190, pct: [190, 11], mp: [16, 1], cd: 1.3, dur: 0.55, hitT: 0.2, pose: 'throw', sfx: 'swing', desc: '비격진천뢰를 던져 터진 자리의 적 {tg}명을 {pct}%로 날려요' },
  hc_powder: { name: '화약 장인', g: '藥', req: 10, kind: 'passive', max: 10, st: { atkP: 1.5, crit: 1 }, desc: '공격력 {atkP}%, 치명타 {crit}% 올라요' },
  hc_cart:   { name: '화차 거치', g: '車', req: 20, kind: 'summon', sum: 'cart', sdur: [20, 1], tg: 6, pct: [80, 5], every: 1.1, mp: [45, 1], cd: 20, dur: 0.5, sfx: 'gun', pose: 'cast', desc: '{sdur}초 동안 화차를 세워 두면 신기전을 퍼부어 적 {tg}명을 {pct}%로 쳐요' },
  hc_volley: { name: '다연장 일제사격', g: '砲', req: 30, kind: 'proj', proj: 'rocket', speed: 760, lob: true, arc: 1, range: 640, tg: 6, r: 110, count: 5, spread: 0.16, pct: [105, 7], mp: [24, 1.3], dur: 0.6, hitT: 0.2, pose: 'shoulder', sfx: 'gun', desc: '신기전 다섯 발을 하늘로 쏘아 떨어진 자리마다 적 {tg}명을 {pct}%로 터뜨려요' },
  hc_ult:    { name: '화차 대폭격', g: '火', req: 40, kind: 'aoe', w: 1150, h: 560, ox: 160, tg: 15, hits: 5, pct: [145, 9], mp: [75, 2], cd: 12, dur: 1.0, hitT: 0.4, fx: 'bombard', glyph: '火車', cols: ['#ffcf6a', '#ff7a3a', '#fff1b0'], pose: 'shoulder', sfx: 'boom', desc: '화차 수십 대가 한꺼번에 불을 뿜어 적 {tg}명을 {pct}%로 {hits}번 터뜨려요' },
  hc_focus:  { name: '포수의 집중', g: '中', req: 40, kind: 'passive', max: 10, st: { atkP: 2.5 }, desc: '공격력 {atkP}% 올라요' },

  /* 풍류도사 */
  ds_talis:    { name: '부적 날리기', g: '符', req: 10, kind: 'proj', proj: 'talisman', speed: 900, range: 560, tg: 2, count: 3, spread: 0.16, home: true, pct: [92, 6], mp: [10, 0.6], dur: 0.5, hitT: 0.16, pose: 'cast', sfx: 'magic', desc: '부적 세 장이 적을 쫓아가 한 장마다 {pct}%로 쳐요' },
  ds_cloud:    { name: '구름 타기', g: '雲', req: 10, kind: 'blink', dist: 280, mp: [10, 0], cd: 0.6, dur: 0.25, sfx: 'magic', desc: '구름을 타고 앞으로 순식간에 날아가요. 공중에서도 써요' },
  ds_tao:      { name: '도술 수련', g: '術', req: 10, kind: 'passive', max: 10, st: { mmpP: 3, atkP: 1.5 }, desc: '최대 기력 {mmpP}%, 공격력 {atkP}% 올라요' },
  ds_guard:    { name: '음양 결계', g: '陰', req: 20, kind: 'buff', bdur: 120, mp: [30, 0], cd: 3, bst: { guard: [40, 2] }, sfx: 'buff', desc: '{bdur}초 동안 받는 피해의 {guard}%를 체력 대신 기력으로 막아요' },
  ds_thunder:  { name: '오행 뇌전', g: '雷', req: 30, kind: 'smite', range: 560, tg: 6, hits: 2, pct: [130, 8], mp: [22, 1.2], cd: 0.8, dur: 0.55, hitT: 0.22, fx: 'lightning', col: '#d8c8ff', pose: 'cast', sfx: 'thunder', desc: '가까운 적 {tg}명에게 오행의 벼락을 내려 {pct}%로 {hits}번 쳐요' },
  ds_ult:      { name: '음양오행진', g: '陣', req: 40, kind: 'aoe', w: 1250, h: 640, ox: 0, tg: 15, hits: 5, pct: [140, 9], mp: [80, 2], cd: 12, dur: 1.0, hitT: 0.4, fx: 'ult', glyph: '陰陽五行', cols: ['#ff6a50', '#6fa8ff', '#ffd84a', '#f4f0e6', '#7fd48a'], pose: 'cast', sfx: 'thunder', desc: '음양오행진을 펼쳐 화면의 적 {tg}명을 {pct}%로 {hits}번 쳐요' },
  ds_immortal: { name: '신선술', g: '仙', req: 40, kind: 'passive', max: 10, st: { atkP: 2, mmpP: 2 }, desc: '공격력 {atkP}%, 최대 기력 {mmpP}% 올라요' },

  /* 강신무 */
  gs_bell:   { name: '방울 울림', g: '鈴', req: 10, kind: 'aoe', w: 300, h: 200, ox: 50, tg: 5, hits: 1, pct: [140, 8], mp: [8, 0.5], dur: 0.48, hitT: 0.18, fx: 'ring', pose: 'cast', sfx: 'bell', desc: '방울을 울려 앞쪽 둘레의 적 {tg}명을 {pct}%로 쳐요' },
  gs_knife:  { name: '신칼 던지기', g: '刀', req: 10, kind: 'proj', proj: 'spiritKnife', speed: 980, range: 560, tg: 5, pct: [130, 8], mp: [10, 0.6], dur: 0.48, hitT: 0.16, pose: 'throw', sfx: 'swing', desc: '신칼을 던져 줄지어 선 적 {tg}명을 꿰뚫으며 {pct}%로 쳐요' },
  gs_spirit: { name: '신내림', g: '神', req: 10, kind: 'passive', max: 10, st: { mmpP: 3, atkP: 1.5 }, desc: '최대 기력 {mmpP}%, 공격력 {atkP}% 올라요' },
  gs_flag:   { name: '오방기 축원', g: '旗', req: 20, kind: 'buff', bdur: 120, mp: [35, 0], cd: 3, bst: { atkP: [6, 1], defP: [10, 1], regen: [0.6, 0.12] }, sfx: 'bell', desc: '{bdur}초 동안 공격력 {atkP}%, 방어력 {defP}% 오르고 1초마다 체력이 {regen}% 차요' },
  gs_jakdu:  { name: '작두 신명', g: '舞', req: 30, kind: 'aoe', w: 420, h: 220, ox: 80, tg: 10, hits: 4, pct: [85, 5], mp: [24, 1.2], dur: 0.62, hitT: 0.1, fx: 'ribbonSpin', pose: 'spin', sfx: 'bell', desc: '작두 위에서 신명 나게 돌며 앞의 적 {tg}명을 {pct}%로 {hits}번 쳐요' },
  gs_ult:    { name: '장군신 강림', g: '將', req: 40, kind: 'summon', sum: 'jangun', sdur: [16, 0.5], tg: 12, pct: [230, 14], every: 1.2, mp: [80, 2], cd: 25, dur: 0.6, sfx: 'thunder', pose: 'cast', desc: '{sdur}초 동안 거대한 장군신이 내려와 땅을 내리칠 때마다 적 {tg}명을 {pct}%로 쳐요' },
  gs_great:  { name: '만신의 기운', g: '巫', req: 40, kind: 'passive', max: 10, st: { atkP: 2, mmpP: 2 }, desc: '공격력 {atkP}%, 최대 기력 {mmpP}% 올라요' },

  /* 호국승 */
  hg_bead:    { name: '염주 던지기', g: '珠', req: 10, kind: 'proj', proj: 'bead', speed: 820, range: 520, tg: 1, blast: 110, pct: [140, 8], mp: [9, 0.5], dur: 0.48, hitT: 0.16, pose: 'throw', sfx: 'magic', desc: '큰 염주알을 던져 맞은 자리 둘레를 {pct}%로 터뜨려요' },
  hg_palm:    { name: '금강 장풍', g: '掌', req: 10, kind: 'proj', proj: 'palm', speed: 760, range: 520, tg: 6, pct: [120, 7], mp: [11, 0.6], dur: 0.5, hitT: 0.18, pose: 'palm', sfx: 'magic', desc: '금빛 손바닥 바람이 적 {tg}명을 꿰뚫으며 {pct}%로 밀어내요' },
  hg_train:   { name: '수행', g: '修', req: 10, kind: 'passive', max: 10, st: { mhpP: 3, defP: 2 }, desc: '최대 체력 {mhpP}%, 방어력 {defP}% 올라요' },
  hg_diamond: { name: '금강불괴', g: '剛', req: 20, kind: 'buff', bdur: 90, mp: [35, 0], cd: 3, bst: { dr: [12, 1], defP: [20, 2] }, sfx: 'buff', desc: '{bdur}초 동안 받는 피해가 {dr}% 줄고 방어력이 {defP}% 올라요' },
  hg_burst:   { name: '대염주 폭파', g: '爆', req: 30, kind: 'aoe', w: 460, h: 260, ox: 0, tg: 10, hits: 3, pct: [110, 7], mp: [26, 1.3], dur: 0.62, hitT: 0.28, fx: 'beads', pose: 'cast', sfx: 'boom', desc: '커다란 목염주를 둘러 터뜨려 둘레의 적 {tg}명을 {pct}%로 {hits}번 쳐요' },
  hg_ult:     { name: '여래신장', g: '佛', req: 40, kind: 'aoe', w: 1050, h: 600, ox: 220, tg: 15, hits: 4, pct: [170, 11], mp: [80, 2], cd: 12, dur: 1.0, hitT: 0.45, fx: 'palmDrop', glyph: '如來神掌', cols: ['#ffd36b', '#fff1b0', '#ffb15a'], pose: 'palm', sfx: 'boom', desc: '하늘에서 금빛 손바닥이 내려와 앞의 적 {tg}명을 {pct}%로 {hits}번 내리쳐요' },
  hg_vow:     { name: '호국 서원', g: '誓', req: 40, kind: 'passive', max: 10, st: { atkP: 2, dr: 0.8 }, desc: '공격력 {atkP}% 오르고 받는 피해가 {dr}% 줄어요' },
};
for (const k in SK) { SK[k].id = k; if (SK[k].max == null) SK[k].max = 15; }
const isActive = s => s.kind !== 'passive';
const skPct = (s, l) => Math.round(s.pct[0] + s.pct[1] * (l - 1));
const skMp = (s, l) => s.mp ? Math.round(s.mp[0] + s.mp[1] * (l - 1)) : 0;
const skVal = (arr, l) => Array.isArray(arr) ? +(arr[0] + arr[1] * (l - 1)).toFixed(1) : arr;
const skCd = (s, l) => Array.isArray(s.cd) ? skVal(s.cd, l) : (s.cd || 0);
function skDesc(s, l) {
  l = Math.max(1, l);
  return s.desc.replace(/\{(\w+)\}/g, (m, k) => {
    if (k === 'pct') return s.pct ? skPct(s, l) : '';
    if (k === 'tg') return s.tg >= 99 ? '여럿' : s.tg;
    if (k === 'hits') return s.hits || 1;
    if (k === 'n') return s.n === 2 ? '둘' : s.n;
    if (k === 'v') return skVal(s.v, l);
    if (k === 'bdur') return s.bdur;
    if (k === 'sdur') return Math.round(skVal(s.sdur, l));
    if (s.bst && s.bst[k] != null) return skVal(s.bst[k], l);
    if (s.st && s.st[k] != null) return +(s.st[k] * l).toFixed(1);
    return m;
  });
}

/* ================= monsters =================
   draw = drawn in code, img = painted sprite */
const MOBS = {
  meju:     { name: '메주 정령', draw: 'meju', lv: 1, h: 44, ai: 'hop', spd: 80, etc: 'meju' },
  squirrel: { name: '도토리 다람쥐', draw: 'squirrel', lv: 3, h: 46, ai: 'hop', spd: 115, etc: 'acorn' },
  rabbit:   { name: '절구 토끼', draw: 'rabbit', lv: 6, h: 64, ai: 'slam', spd: 62, etc: 'pill', slamR: 150 },
  kidb:     { name: '꼬마 청도깨비', img: 'foe_f0', lv: 8, h: 80, ai: 'walk', spd: 60, etc: 'club' },
  kidr:     { name: '꼬마 홍도깨비', img: 'foe_f1', lv: 11, h: 82, ai: 'walk', spd: 88, etc: 'packet' },
  geuseun:  { name: '그슨새', draw: 'geuseun', lv: 14, h: 58, ai: 'fly', spd: 82, etc: 'straw' },
  eoduk:    { name: '어둑시니', draw: 'eoduk', lv: 18, h: 72, ai: 'walk', spd: 45, grow: 1, etc: 'ink', hpMul: 1.1 },
  bulga:    { name: '불가사리', img: 'boss_bulgasari', lv: 25, h: 82, ai: 'charge', spd: 55, defMul: 2.0, hpMul: 1.3, expMul: 1.25, etc: 'iron' },
  eodukS:   { name: '눈 어둑시니', draw: 'eoduk', skin: 'snow', lv: 29, h: 76, ai: 'walk', spd: 50, grow: 1, etc: 'ink', hpMul: 1.1 },
  wonhon:   { name: '원혼', img: 'foe_f7', tint: '#9fc6ff', lv: 35, h: 84, ai: 'fly', spd: 82, etc: 'soul' },
  geuseunD: { name: '저승 그슨새', draw: 'geuseun', skin: 'dark', lv: 38, h: 62, ai: 'fly', spd: 92, etc: 'straw' },
  goein:    { name: '흑단약 괴인', img: 'foe_f3', tint: '#6a4a8a', lv: 41, h: 116, ai: 'slam', spd: 52, etc: 'blackpill', hpMul: 1.5, expMul: 1.4, slamR: 210 },
  eodukD:   { name: '짙은 어둑시니', draw: 'eoduk', skin: 'dark', lv: 44, h: 80, ai: 'walk', spd: 55, grow: 1, etc: 'ink', hpMul: 1.2 },
  geumgun:  { name: '금군', img: 'uibyeong', tint: '#b8484a', lv: 47, h: 96, ai: 'charge', spd: 70, etc: 'badge', hpMul: 1.2, expMul: 1.2 },
  geumgunB: { name: '흑단약 금군', img: 'uibyeong', tint: '#5a3a7a', lv: 51, h: 100, ai: 'charge', spd: 76, etc: 'badge', hpMul: 1.3, expMul: 1.3 },
};
const BOSSES = {
  wking:  { name: '복수박 왕도깨비', draw: 'wking', lv: 14, h: 170, hpMul: 20, atkMul: 1.3, spd: 120, title: '흑단약 든 수박을 먹고 폭주한 골목의 왕', etc: 'melon', quest: 'seal', ai: 'wking' },
  gumiho: { name: '천년 구미호', img: 'boss_gumiho', lv: 24, h: 160, hpMul: 22, atkMul: 1.35, spd: 160, title: '청룡 결계가 깨져 미쳐 버린 백운산의 여우', etc: 'foxbead', ai: 'fox' },
  sangun: { name: '타락한 산군', img: 'boss_beom', tint: '#7a5aa8', lv: 34, h: 165, hpMul: 24, atkMul: 1.4, spd: 160, title: '백호 결계를 잃고 검게 물든 태백의 산신령', etc: 'tigerfur', ai: 'beom' },
  dojejo: { name: '소격서 도제조', img: 'sulsa', tint: '#4a3a6a', lv: 45, h: 120, hpMul: 26, atkMul: 1.4, spd: 140, title: '흑단약을 빚은 소격서의 우두머리', etc: 'seal2', quest: 'letter', ai: 'sorc' },
  yun:    { name: '영의정 윤대감', img: 'seonbi', lv: 52, h: 118, hpMul: 18, atkMul: 1.45, spd: 120, title: '불로불사를 꿈꾸는 흑막', etc: 'dragonpearl', ai: 'final' },
};

/* ================= items ================= */
const RAR = [
  { name: '일반', col: '#cfc6b4', mul: 1, slots: 5 },
  { name: '희귀', col: '#5fd39a', mul: 1.2, slots: 6 },
  { name: '영웅', col: '#7aa2ff', mul: 1.45, slots: 7 },
  { name: '전설', col: '#f2b84a', mul: 1.8, slots: 8 },
  { name: '신화', col: '#ff6b4a', mul: 2.3, slots: 9 },
];
const EQ_SLOTS = ['wpn', 'hat', 'top', 'shoe', 'acc'];
const EQ_NAME = { wpn: '무기', hat: '모자', top: '옷', shoe: '신발', acc: '노리개' };
const ILV = [1, 10, 20, 32, 44];
const tierOf = ilv => ilv >= 44 ? 4 : ilv >= 32 ? 3 : ilv >= 20 ? 2 : ilv >= 10 ? 1 : 0;

/* what each piece of gear looks like on the body (see 06b_avatar.js) */
const WPN_LOOKS = {
  none:   [['broom', '빗자루'], ['branch', '복사꽃 가지'], ['staff', '박달 지팡이'], ['staff', '박달 지팡이'], ['staff', '박달 지팡이']],
  war:    [['spear', '죽창'], ['flail', '편곤'], ['blade', '환도'], ['spear', '삼지창'], ['blade', '천지 대도']],
  thief:  [['dagger', '단도'], ['dagger', '비도'], ['sickle', '사슬낫'], ['dagger', '칠성 비도'], ['sickle', '흑월 사슬낫']],
  archer: [['bow', '단궁'], ['bow', '각궁'], ['rocket', '신기전 통'], ['bow', '흑각궁'], ['rocket', '화차 총통']],
  mage:   [['fan', '부적 부채'], ['bell', '오색 방울'], ['beads', '목염주'], ['fan', '오행 부채'], ['beads', '금강 석장']],
};
const HAT_LOOKS = [['paeraengi', '패랭이'], ['dugeon', '두건'], ['satgat', '삿갓'], ['gokkal', '고깔'], ['gat', '흑립'], ['jeollip', '전립'], ['tugu', '투구'], ['jurip', '주립'], ['geumgwan', '금관']];
const HAT_BY_TIER = [['paeraengi', 'dugeon'], ['satgat', 'gokkal'], ['gat', 'jeollip'], ['tugu', 'jeollip'], ['jurip', 'geumgwan']];
const TOP_LOOKS = {
  jeogori: '무명 저고리', kwaeja: '쾌자', cheollik: '철릭', jangsam: '장삼', dopo: '도포', mubok: '무복',
  armor: '두정갑', heukkwae: '흑단 쾌자', goldarmor: '금빛 두정갑', hakchang: '학창의',
};
const TOP_BY_TIER = [['jeogori', 'kwaeja'], ['cheollik', 'jangsam'], ['dopo', 'mubok'], ['armor', 'heukkwae'], ['goldarmor', 'hakchang']];
const SHOE_BY_TIER = [['jipsin', '짚신'], ['mituri', '미투리'], ['gajuk', '가죽신'], ['mokhwa', '목화'], ['taesa', '태사혜']];
const ACC_BY_TIER = [['knot', '매듭 노리개'], ['amber', '호박 노리개'], ['jade', '옥 노리개'], ['coral', '산호 노리개'], ['chilbo', '칠보 노리개']];
const LOOK_NAME = Object.assign({}, Object.fromEntries(HAT_LOOKS), TOP_LOOKS);

const OPT = {
  atk: { name: '공격력', r: [2, 6], lv: 0.25 }, atkP: { name: '공격력', unit: '%', r: [2, 6] }, hp: { name: '최대 체력', r: [20, 60], lv: 4 },
  mp: { name: '최대 기력', r: [15, 40], lv: 3 }, crit: { name: '치명타', unit: '%', r: [2, 5] }, def: { name: '방어력', r: [2, 6], lv: 0.3 },
};
const STAT_NAME = { atk: '공격력', def: '방어력', hp: '최대 체력', mp: '최대 기력', crit: '치명타', spdP: '이동 속도', atkP: '공격력' };
const STAT_PCT = { crit: 1, spdP: 1, atkP: 1 };
const USE = {
  makgeolli: { name: '막걸리 한 사발', hp: 80, price: 10, desc: '체력을 80 채워요', g: 'bowl', col: '#efe4cc' },
  gukbap:    { name: '국밥', hp: 260, price: 45, desc: '체력을 260 채워요', g: 'bowl', col: '#b8643a' },
  insam:     { name: '인삼차', hp: 720, price: 140, desc: '체력을 720 채워요', g: 'bowl', col: '#c98a3a' },
  sikhye:    { name: '식혜', mp: 60, price: 12, desc: '기력을 60 채워요', g: 'bowl', col: '#f0e2c0' },
  sujeong:   { name: '수정과', mp: 200, price: 50, desc: '기력을 200 채워요', g: 'bowl', col: '#a0482a' },
  omija:     { name: '오미자차', mp: 540, price: 150, desc: '기력을 540 채워요', g: 'bowl', col: '#e0607a' },
  homing:    { name: '귀환 부적', town: true, price: 40, desc: '장승이 지키는 마을로 바로 돌아가요', g: 'scroll' },
  /* 부적 인챈트: 성공하면 능력치가 붙고 실패하면 부적이 타서 재가 돼요 */
  s100w: { name: '무기 강화 부적 100%', ench: 'wpn', rate: 1.0, gain: { atk: 1 }, price: 60, desc: '무기 공격력 +1 · 반드시 붙어요', g: 'charm', col: '#9fe8cf' },
  s60w:  { name: '무기 강화 부적 60%', ench: 'wpn', rate: 0.6, gain: { atk: 2 }, price: 220, desc: '무기 공격력 +2 · 열에 여섯은 붙어요', g: 'charm', col: '#9cc6ff' },
  s10w:  { name: '무기 강화 부적 10%', ench: 'wpn', rate: 0.1, gain: { atk: 5, atkP: 1 }, price: 0, desc: '무기 공격력 +5, 공격력 +1% · 열에 하나만 붙어요', g: 'charm', col: '#ffb070' },
  s100a: { name: '방어구 강화 부적 100%', ench: 'arm', rate: 1.0, gain: { def: 1, hp: 5 }, price: 50, desc: '방어력 +1, 최대 체력 +5 · 반드시 붙어요', g: 'charm', col: '#9fe8cf' },
  s60a:  { name: '방어구 강화 부적 60%', ench: 'arm', rate: 0.6, gain: { def: 2, hp: 15 }, price: 180, desc: '방어력 +2, 최대 체력 +15 · 열에 여섯은 붙어요', g: 'charm', col: '#9cc6ff' },
  s10a:  { name: '방어구 강화 부적 10%', ench: 'arm', rate: 0.1, gain: { def: 5, hp: 40, crit: 1 }, price: 0, desc: '방어력 +5, 최대 체력 +40, 치명타 +1% · 열에 하나만 붙어요', g: 'charm', col: '#ffb070' },
};
const HP_POTS = ['makgeolli', 'gukbap', 'insam'], MP_POTS = ['sikhye', 'sujeong', 'omija'];
const ETC = {
  meju: { name: '메주 부스러기', price: 3 }, acorn: { name: '도토리', price: 4 }, pill: { name: '검은 환약', price: 6 }, club: { name: '꼬마 방망이', price: 7 },
  packet: { name: '흑단약 봉지', price: 9 }, straw: { name: '그슨새 볏짚', price: 11 }, ink: { name: '먹물 덩이', price: 14 }, iron: { name: '불가사리 쇳조각', price: 18 },
  soul: { name: '원혼의 넋', price: 22 }, blackpill: { name: '흑단약', price: 26 }, badge: { name: '금군 호패', price: 30 },
  melon: { name: '복수박', price: 150 }, foxbead: { name: '여우 구슬', price: 300 }, tigerfur: { name: '산군의 흰 털', price: 500 }, seal2: { name: '소격서 인장', price: 700 }, dragonpearl: { name: '이무기 여의주', price: 2000 },
  seal: { name: '소격서 인장 찍힌 수박씨', price: 0, quest: true }, letter: { name: '윤대감의 밀서', price: 0, quest: true },
};

/* ================= people =================
   look = drawn in code with the same dress-up body as the player; img = painted sprite */
const NPCS = {
  jumo:      { name: '도화댁', title: '도화주막 주모', look: { g: 'f', hs: 'jjok', hc: 0, sk: 1, ey: 1, top: 'chima:#c8576a:#f4ecda', hat: null, apron: 1 }, shop: 'pots', craft: 'food',
               lines: ['외상값은 언제 갚을 텨? 일단 일부터 혀', '장독대 메주가 요즘 통 말을 안 들어. 툭하면 들판으로 도망을 가', '사흘을 내리 퍼마시고 쓰러지더니, 이름도 생각이 안 난다고?'] },
  wolmyeong: { name: '월명', title: '활터 사범 · 궁수 스승', img: 'hwarang', mentor: 'archer', lines: ['활은 바람을 읽는 일이다. 복사꽃잎이 어디로 지는지 보아라', '화차도 결국 활이다. 멀리, 정확하게'] },
  seondal:   { name: '김선달', title: '봇짐장수', img: 'gimseondal', shop: 'gear', craft: 'gear', lines: ['물건 보는 눈이 있구먼. 대동강 물도 팔았던 몸이오', '부적? 강화 부적이라면 내가 팔도에서 제일 싸게 팔지'] },
  sapsal:    { name: '삽살이', title: '주막 삽살개', img: 'sapsal', lines: ['멍! (꼬리를 흔들어요)', '킁킁… (장독대 쪽을 보고 으르렁거려요)'] },
  yeoni:     { name: '연이', title: '혜민서 의녀', look: { g: 'f', hs: 'jjok', hc: 0, sk: 0, ey: 0, top: 'chima:#3f8a6a:#1e3a5c', hat: null }, shop: 'pots',
               lines: ['아픈 사람이 날마다 늘어요. 다들 까만 환약을 먹었대요', '소격서는 나라의 도교 관청이에요. 거기서 왜 이런 걸…'] },
  jongsa:    { name: '박 종사관', title: '포도청 종사관', look: { g: 'm', hs: 'sangtu', hc: 0, sk: 2, ey: 2, top: 'cheollik', hat: 'jeollip', shoe: 'mokhwa', wpn: 'blade', mustache: 1 },
               lines: ['수상한 자는 모조리 잡아들이라는 영의정 대감의 명이오', '도깨비든 도사든 증거만 있으면 내가 직접 잡겠소'] },
  board:     { name: '관아 수배령', title: '토벌 방', board: true, lines: ['관아에서 붙인 수배령이에요. 몇 번이든 삯을 받을 수 있어요'] },
  yakbang:   { name: '약초 할매', title: '저잣거리 약방', img: 'halmi', shop: 'pots', craft: 'food', lines: ['막걸리는 술이 아니라 약이여. 적당히만 마시면', '흑단약 먹은 사람들 얼굴이 다 시커메'] },
  hong:      { name: '홍길동', title: '활빈당 두령 · 도적 스승', img: 'honggildong', mentor: 'thief', lines: ['도깨비들이 약을 퍼뜨린다고? 누명이오. 내가 보증하지', '진짜 도둑은 궁궐 안에 있소'] },
  dudu:      { name: '두두', title: '골목 도깨비', img: 'foe_f0', lines: ['우리는 장난만 쳐! 약 같은 건 몰라!', '왕도깨비 형님이 수박을 먹고 이상해졌어…'] },
  yasijang:  { name: '초랭이', title: '야시장 상인', img: 'choraengi', shop: 'pots', craft: 'gear', lines: ['헤헤, 밤에만 여는 장이에요. 약이랑 부적 있어요', '여기 도깨비들은 착해요. 손버릇만 좀 나쁘고'] },
  jinin:     { name: '백운 진인', title: '도관의 큰 도사 · 마법사 스승', img: 'sansin', anim: ['sf_idle1', 'sf_idle2'], mentor: 'mage', lines: ['도를 닦는다는 건 바람과 구름의 결을 아는 것이다', '소격서는 도교의 이름을 더럽혔다'] },
  keunmudang:{ name: '큰무당', title: '백운산 신당', img: 'mudang', lines: ['신은 부르는 사람의 마음을 본다네', '장군신은 함부로 부르는 게 아니여'] },
  noseunim:  { name: '혜공 스님', title: '호국사 노스님', img: 'seungbyeong', lines: ['나라가 흔들릴 때 승려도 염주를 쥐는 법이지요', '금강역사의 손바닥은 사람을 해치지 않고 사악함을 칩니다'] },
  dongja:    { name: '도관 동자', title: '약과 부적', img: 'heodoryeong', shop: 'pots', craft: 'food', lines: ['진인 어르신이 약값은 깎아 주지 말래요'] },
  hanseok:   { name: '한석', title: '요새 대장 · 전사 스승', img: 'gwakjaewoo', anim: ['gf_idle1', 'gf_idle2'], mentor: 'war', lines: ['설산의 바람을 버티면 무엇이든 버틴다', '산군께서 미쳐 날뛰다니… 결계가 깨진 게 틀림없다'] },
  bogeup:    { name: '보급관', title: '요새 보급', img: 'uibyeong', shop: 'pots', craft: 'food', lines: ['국밥은 넉넉하오. 따뜻할 때 드시오'] },
  gangrim:   { name: '강림', title: '저승차사', img: 'gangrim', shop: 'pots', lines: ['흑단약을 먹고 죽은 넋들은 저승 명부에 이름이 없다', '황천문이 열려 있는 한 넋들은 쉬지 못한다'] },
  o_jangseung: { name: '천하대장군 · 지하여장군', title: '마을 결계 수호 · 저장', obj: 'jangseung', save: true, lines: ['장승이 마을을 지켜요. 손을 얹으면 쓰러졌을 때 여기서 다시 일어나요'] },
  o_sotdae:    { name: '솟대', title: '마을 사이 이동', obj: 'sotdae', station: true, lines: ['솟대 위 나무 새가 다른 마을로 데려다줘요'] },
  yeonhap:   { name: '네 세력 연합', title: '궁궐 앞 진영', look: { g: 'm', hs: 'sangtu', hc: 0, sk: 1, ey: 2, top: 'goldarmor', hat: 'tugu', shoe: 'mokhwa', wpn: 'spear' }, lines: ['전사, 도적, 궁수, 도사가 한 깃발 아래 모였소', '궁궐 지하에서 뭔가 거대한 것이 꿈틀거리오'] },
};

/* ================= story =================
   type: talk | kill | collect | boss | item | adv | pay */
const QUESTS = [
  /* 도화주막: 빚 갚기 */
  { id: 'q1', main: 1, npc: 'jumo', lv: 1, name: '외상값 삼백 냥', type: 'talk',
    text: '아이고, 이제야 눈을 떴구먼! 사흘 내리 막걸리를 퍼마시고 장독대 옆에 쓰러져 있었어.\n이름도 집도 기억이 안 난다고? 그건 딱하지만 외상값은 외상값이여. 삼백 냥!\n옷 꼴이 그게 뭐여. 우선 이 빗자루랑 짚신이라도 받아. 일해서 갚아.',
    done: '자, 빗자루 들고 짚신 신어. 이제부터 주막 일꾼이여!\n(가방 I 를 열어 장비를 두 번 누르면 바로 입어요)',
    reward: { exp: 20, items: [['eq', 'wpn', 0, 'broom'], ['eq', 'shoe', 0, 'jipsin']], use: [['makgeolli', 5]] } },
  { id: 'q2', main: 1, npc: 'jumo', req: 'q1', lv: 1, name: '달아난 메주', type: 'kill', mob: 'meju', n: 10,
    text: '장독대 메주들이 또 들판으로 도망갔어! 콩을 띄우다 정이 들었는지 정령이 됐지 뭐여.\n동쪽 복사꽃 들판에서 메주 정령 열 놈만 혼쭐을 내 줘.',
    prog: '메주 정령은 동쪽 복사꽃 들판에서 통통 튀어 다녀', done: '잘했어! 품삯 대신 이 저고리 입어. 그 꼴로 다니면 손님 다 도망가.',
    reward: { exp: 140, coins: 80, items: [['eq', 'top', 0, 'jeogori']] } },
  { id: 'q3', main: 1, npc: 'jumo', req: 'q2', lv: 3, name: '도토리 서리꾼', type: 'collect', item: 'acorn', n: 8,
    text: '곳간 도토리를 다람쥐들이 싹 털어 갔어. 묵 쑤려고 모아 둔 건데!\n도토리 여덟 알만 도로 찾아와.',
    prog: '도토리 다람쥐는 들판 위쪽 발판에서 촐랑촐랑 뛰어다녀. 날래니까 잘 노려', done: '도토리묵 쒀서 팔면 외상값 좀 빠지겠구먼. 이 패랭이 쓰고 다녀.',
    reward: { exp: 260, coins: 100, items: [['eq', 'hat', 0, 'paeraengi']] } },
  { id: 'q4', main: 1, npc: 'jumo', req: 'q3', lv: 4, name: '외상값 갚기', type: 'pay', coins: 300,
    text: '자, 이제 외상값 삼백 냥 갚을 때가 됐지? 엽전은 몬스터를 잡으면 떨어져.\n삼백 냥 모이면 다시 와.',
    prog: '엽전 삼백 냥을 모아 와', done: '이야, 진짜 갚았네! 이제 손님이여, 손님.\n그 호리병은 내 선물이여. 한 모금씩 마시면 기운이 날 거여.',
    reward: { exp: 400, use: [['gukbap', 8], ['sikhye', 8]], sp: 1 } },
  { id: 'q5', main: 1, npc: 'jumo', req: 'q4', lv: 6, name: '검은 환약', type: 'collect', item: 'pill', n: 5,
    text: '근데 요즘 이상혀. 동쪽 절구 언덕 토끼들이 미쳐 날뛰어. 까만 환약을 주워 먹었다더구먼.\n그 환약 다섯 알만 구해 와 봐. 한양 의원한테 보여 줘야겠어.',
    prog: '절구 토끼는 복사꽃 들판 너머 절구 언덕에 있어', done: '이것 봐, 냄새가 지독혀. 사람 먹는 약이 아니여.\n이 미투리 신고 한양까지 다녀와.',
    reward: { exp: 700, coins: 200, items: [['eq', 'shoe', 1, 'mituri']] } },
  { id: 'q6', main: 1, npc: 'jumo', req: 'q5', lv: 8, name: '한양 혜민서', type: 'talk', end: 'yeoni',
    text: '한양 저잣거리 혜민서에 연이라는 의녀가 있어. 그 환약 좀 보여 줘.\n절구 언덕을 지나면 한양이여.',
    prog: '한양 저잣거리의 의녀 연이를 찾아가',
    done: '이건 흑단약이에요. 불로장생 단약을 만들다 실패한 찌꺼기예요.\n먹으면 기운이 솟다가 넋이 시커멓게 타들어 가요.\n소격서에서 이걸 만든다는 소문이 있어요. 나라의 도교 관청인데…',
    reward: { exp: 600, coins: 200 } },
  { id: 'q7', main: 1, npc: 'yeoni', req: 'q6', lv: 10, name: '네 갈래 길', type: 'adv',
    text: '혼자서는 위험해요. 힘을 길러요.\n전사는 태백 설산 요새의 한석 대장, 도적은 도깨비 골목의 홍길동, 궁수는 도화주막 활터의 월명 사범, 마법사는 백운산 도관의 백운 진인을 찾아가요.\n솟대에 손을 얹으면 마을 사이를 날아갈 수 있어요. 이제부터는 공짜로 태워 줄 거예요.',
    prog: '스승을 찾아가 전직해요. 솟대 이동은 공짜예요', done: '길을 정했군요. 이제 진짜 이야기가 시작돼요.',
    reward: { exp: 800, coins: 500, use: [['gukbap', 10], ['sujeong', 10]], flag: 'sotdae' } },

  /* 도깨비 골목: 누명과 남쪽 주작 결계 */
  { id: 'q8', main: 1, npc: 'jongsa', req: 'q7', lv: 11, name: '도깨비 누명', type: 'talk', end: 'hong',
    text: '흑단약을 퍼뜨리는 건 도깨비 골목 놈들이오. 영의정 대감께서 그리 말씀하셨소.\n가서 증거를 잡아 오시오. 골목은 저잣거리 동쪽 뒷골목 너머요.',
    prog: '도깨비 골목의 홍길동을 찾아가요',
    done: '도깨비들이 약을? 장난은 쳐도 사람을 해칠 놈들이 아니오.\n누군가 누명을 씌우고 있소. 같이 밝혀 봅시다.',
    reward: { exp: 900, coins: 300 } },
  { id: 'q9', main: 1, npc: 'hong', req: 'q8', lv: 12, name: '골목의 진실', type: 'collect', item: 'packet', n: 6,
    text: '뒷골목 꼬마 홍도깨비들이 흑단약 봉지를 들고 다니오. 여섯 개만 빼앗아 오시오.\n누가 나눠 줬는지 봉지를 보면 알 거요.',
    prog: '꼬마 홍도깨비는 도깨비 뒷골목에 있소', done: '보시오. 봉지마다 소격서 인장이 찍혀 있소. 도깨비들은 받아먹은 것뿐이오.\n그런데 왕도깨비가 수박을 먹고 미쳐 버렸다는구려.',
    reward: { exp: 1400, coins: 400, use: [['s100w', 3]] } },
  { id: 'q10', main: 1, npc: 'hong', req: 'q9', lv: 13, name: '복수박 왕도깨비', type: 'boss', boss: 'wking',
    text: '골목의 왕도깨비가 흑단약을 넣은 복수박을 먹고 폭주했소. 남쪽 주작 결계도 그때 깨졌소.\n뒷골목 위쪽 씨름판에 있소. 정신 차리게 혼쭐을 내 주시오.',
    prog: '도깨비 뒷골목 위쪽의 왕도깨비 씨름판으로 가요',
    done: '왕도깨비가 제정신을 찾았소! 토해 낸 수박씨에도 소격서 인장이 박혀 있구려.\n남쪽 주작 결계도 다시 붉게 빛나오. 첫 번째 정화요.',
    reward: { exp: 3200, coins: 800, items: [['rand', 2]], flag: 'jujak' } },

  /* 백운산 도관: 동쪽 청룡 결계 */
  { id: 'q11', main: 1, npc: 'jongsa', req: 'q10', lv: 16, name: '도관의 누명', type: 'talk', end: 'jinin',
    text: '도깨비가 아니었다니… 그럼 단약을 빚는 도관 놈들이 범인이오. 백운산 도관을 살펴보시오.\n저잣거리 위쪽 구름길로 가면 되오.',
    prog: '백운산 도관의 백운 진인을 찾아가요',
    done: '우리를 의심하는 건 당연하오. 소격서도 도교의 관청이니.\n허나 우리는 단약을 빚지 않소. 산이 아파하는 소리가 들리오. 동쪽 청룡 결계가 깨졌소.',
    reward: { exp: 1800, coins: 500 } },
  { id: 'q12', main: 1, npc: 'jinin', req: 'q11', lv: 18, name: '구름길 어둑시니', type: 'kill', mob: 'eoduk', n: 15,
    text: '결계가 깨진 틈으로 흩어진 기운이 어둑시니가 되었소. 때릴수록 커지니 조심하오.\n구름길 어둑시니 열다섯을 흩어 주시오.',
    prog: '어둑시니는 백운산 구름길에 있어요. 맞을수록 커져요', done: '하늘이 조금 맑아졌소. 이제 결계를 지키던 영수를 만나야 하오.',
    reward: { exp: 3000, coins: 700, use: [['s60a', 2]] } },
  { id: 'q13', main: 1, npc: 'jinin', req: 'q12', lv: 22, name: '천년 구미호', type: 'boss', boss: 'gumiho',
    text: '천 년 동안 청룡 결계를 지키던 여우가 미쳐 버렸소. 흑단약 연기를 마신 게요.\n구름길 꼭대기 바위굴에 있소. 해치지 말고 정신을 돌려 주시오.',
    prog: '백운산 구름길 꼭대기의 구미호 바위굴로 가요',
    done: '여우가 돌아왔소. 동쪽 청룡 결계가 푸르게 빛나오. 두 번째 정화요.\n여우가 말하길, 결계를 깬 자들은 소격서 도장을 찬 관원들이었다 하오.',
    reward: { exp: 7000, coins: 1500, items: [['rand', 2]], flag: 'cheongryong' } },

  /* 태백 설산 요새: 서쪽 백호 결계 */
  { id: 'q14', main: 1, npc: 'yeoni', req: 'q13', lv: 26, name: '설산의 범 울음', type: 'talk', end: 'hanseok',
    text: '태백 설산 요새에서 급한 전갈이 왔어요. 산군께서 요새를 덮친대요.\n저잣거리 위쪽 태백 가는 길로 가요.',
    prog: '태백 설산 요새의 한석 대장을 찾아가요',
    done: '산군께서 우리를 해칠 리가 없다. 서쪽 백호 결계가 깨진 탓이다.\n그 틈에 불가사리들이 요새 무기를 먹어 치우고 있다.',
    reward: { exp: 3500, coins: 800 } },
  { id: 'q15', main: 1, npc: 'hanseok', req: 'q14', lv: 28, name: '쇠 먹는 불가사리', type: 'collect', item: 'iron', n: 10,
    text: '태백 눈비탈의 불가사리들이 창과 칼을 먹어 치웠다. 쇳조각 열 개를 되찾아 와라.\n단단하니 센 기술로 쳐라.',
    prog: '불가사리는 태백 눈비탈에 있어요. 방어력이 높아요', done: '이걸로 창을 다시 벼리겠다. 이제 산군께 가자.',
    reward: { exp: 6000, coins: 1200, use: [['s60w', 2]] } },
  { id: 'q16', main: 1, npc: 'hanseok', req: 'q15', lv: 32, name: '타락한 산군', type: 'boss', boss: 'sangun',
    text: '산군 동굴은 눈비탈 위쪽에 있다. 검게 물든 백호의 영을 씻어 드려라.',
    prog: '태백 눈비탈 위쪽의 산군 동굴로 가요',
    done: '산군께서 눈을 뜨셨다. 서쪽 백호 결계가 하얗게 빛난다. 세 번째 정화다.\n산군께서 이르시길, 마지막 북쪽 현무 결계는 황천문 아래 묻혀 있다 하신다.',
    reward: { exp: 14000, coins: 2500, items: [['rand', 3]], flag: 'baekho' } },

  /* 황천문: 북쪽 현무 결계 */
  { id: 'q17', main: 1, npc: 'yeoni', req: 'q16', lv: 35, name: '황천으로 가는 길', type: 'talk', end: 'gangrim',
    text: '흑단약을 먹고 죽은 사람들의 넋이 황천 길목에 몰려 있대요.\n저잣거리 아래쪽 황천 가는 길로 가 보세요. 저승차사가 기다린대요.',
    prog: '황천 길목의 저승차사 강림을 찾아가요',
    done: '흑단약을 먹고 죽은 자들은 명부에 이름이 없다. 그래서 저승으로 못 간다.\n누군가 일부러 황천문을 열어 두었다.',
    reward: { exp: 6000, coins: 1200 } },
  { id: 'q18', main: 1, npc: 'gangrim', req: 'q17', lv: 37, name: '원혼 달래기', type: 'kill', mob: 'wonhon', n: 20,
    text: '길목의 원혼 스물을 달래라. 쓰러뜨리면 잠시나마 쉴 수 있다.',
    prog: '원혼은 황천 길목에 떠다녀요', done: '조금 조용해졌다. 이제 황천문 안쪽 제단으로 가라. 문을 연 자가 거기 있다.',
    reward: { exp: 12000, coins: 2000, use: [['s10w', 1], ['s10a', 1]] } },
  { id: 'q19', main: 1, npc: 'gangrim', req: 'q18', lv: 42, name: '소격서 도제조', type: 'boss', boss: 'dojejo',
    text: '황천문 깊은 곳 비밀 제단에 소격서 도제조가 있다. 흑단약을 빚고 현무 결계를 깬 자다.\n놈이 지닌 밀서를 가져와라.',
    prog: '황천문 안쪽의 소격서 비밀 제단으로 가요',
    done: '현무 결계가 검푸르게 빛난다. 네 결계가 모두 정화되었다.\n밀서를 보아라. 영의정 윤대감의 글씨다. 궁궐 지하에서 이무기와 몸을 섞어 불로불사가 되려 한다.',
    reward: { exp: 22000, coins: 4000, items: [['rand', 3]], flag: 'hyeonmu' } },
  { id: 'q20', main: 1, npc: 'gangrim', req: 'q19', lv: 42, name: '네 세력의 연합', type: 'item', item: 'letter', end: 'jongsa',
    text: '밀서를 포도청 종사관에게 보여라. 그도 이제는 알아야 한다.',
    prog: '한양 저잣거리의 박 종사관에게 밀서를 보여 줘요',
    done: '…영의정 대감께서. 내가 그동안 누구의 명을 받든 것이오.\n도깨비 골목, 백운산 도관, 태백 요새, 도화주막 활터에 기별을 넣겠소.\n네 세력이 함께 궁궐로 간다. 궁궐 문을 열겠소.',
    reward: { exp: 15000, coins: 3000, flag: 'palace' } },
  { id: 'q21', main: 1, npc: 'yeonhap', req: 'q20', lv: 46, name: '궁궐 진격', type: 'kill', mob: 'geumgun', n: 20,
    text: '궁궐 앞마당을 금군이 막고 있소. 흑단약에 취해 사람이 아니게 된 자들이오.\n금군 스물을 쓰러뜨려 길을 여시오.',
    prog: '금군은 궁궐 앞마당에 있어요', done: '길이 열렸소! 지하 제단으로 내려가는 계단이 보이오.',
    reward: { exp: 30000, coins: 5000, use: [['insam', 15], ['omija', 15]] } },
  { id: 'q22', main: 1, npc: 'yeonhap', req: 'q21', lv: 50, name: '영의정 윤대감', type: 'boss', boss: 'yun',
    text: '윤대감은 금군 결계 뒤에 숨어 있소. 수호병부터 쓰러뜨려 결계를 깨시오.\n놈은 흑주술로 몸을 바꾸고, 끝내는 이무기와 하나가 될 거요. 세 번 일어날 것이오.',
    prog: '궁궐 앞마당 끝의 지하 제단으로 가요',
    done: '이무기의 비늘이 흩어지고 궁궐 지하에 아침 해가 들었소.\n네 결계도, 팔도의 영수들도 제자리를 찾았소.\n\n도화댁 주모가 말하길, 외상 장부에서 당신 이름 칸을 지워 주겠다 하오. 아직 이름이 없지만.\n\n[풍류 1부 끝] 고맙습니다. 이어지는 이야기와 백귀야행 랭킹 탑은 준비 중이에요.',
    reward: { exp: 60000, coins: 20000, items: [['rand', 4]], flag: 'ending' } },

  /* 부탁 */
  { id: 's1', npc: 'seondal', lv: 2, name: '메주 장사', type: 'collect', item: 'meju', n: 10,
    text: '메주 부스러기를 모아 오시오. 잘 띄운 메주는 한양에서 비싸게 팔리지. 어디 파는지는 묻지 마시오.',
    prog: '메주 정령이 부스러기를 흘리오', done: '허허, 이걸 뭉치면 새 메주 같구먼. 자, 약속한 삯이오.',
    reward: { exp: 120, coins: 250, use: [['s100w', 1]] } },
  { id: 's2', npc: 'dudu', lv: 9, name: '방망이 찾기', type: 'collect', item: 'club', n: 8,
    text: '꼬마 청도깨비들이 방망이를 잃어버렸대! 여덟 개만 찾아 줘!',
    prog: '꼬마 청도깨비는 절구 언덕에 있어', done: '고마워! 이제 금 나와라 뚝딱 할 수 있어!',
    reward: { exp: 600, coins: 300, use: [['s100a', 2]] } },
  { id: 's3', npc: 'keunmudang', lv: 15, name: '볏짚 인형', type: 'collect', item: 'straw', n: 10,
    text: '그슨새 볏짚으로 허수아비 인형을 엮어 액막이를 할 걸세. 열 묶음만 구해 주게.',
    prog: '그슨새는 도깨비 뒷골목과 구름길을 날아다녀', done: '고맙네. 이 인형이 액을 대신 맞아 줄 걸세.',
    reward: { exp: 1500, coins: 500, use: [['s60a', 1]] } },
  { id: 's4', npc: 'bogeup', lv: 27, name: '먹물 덩이', type: 'collect', item: 'ink', n: 12,
    text: '어둑시니가 남긴 먹물 덩이로 요새 깃발 글씨를 다시 쓸 거요. 열두 덩이만 부탁하오.',
    prog: '어둑시니는 구름길과 눈비탈에 있소', done: '이걸로 깃발마다 호국 두 글자를 새기겠소.',
    reward: { exp: 4500, coins: 1200, items: [['wpn', 2]] } },
  { id: 's5', npc: 'noseunim', lv: 33, name: '흑단약 거두기', type: 'collect', item: 'blackpill', n: 8,
    text: '황천 쪽 괴인들이 흑단약을 지니고 다닙니다. 여덟 알을 거두어 오시면 태워 없애겠습니다.',
    prog: '흑단약 괴인은 황천 길목과 황천문에 있습니다', done: '나무아미타불. 이 약이 더는 사람을 해치지 않기를.',
    reward: { exp: 9000, coins: 2000, use: [['s10a', 1]] } },
  { id: 'b1', rep: 1, npc: 'board', lv: 1, max: 12, name: '들판 수배령', type: 'kill', mob: 'squirrel', n: 15,
    text: '[관아 수배령] 복사꽃 들판 도토리 다람쥐 열다섯 마리. 몇 번이든 삯을 줌.', prog: '도토리 다람쥐는 복사꽃 들판에 있어요', done: '[관아 수배령] 삯을 받았어요.',
    reward: { exp: 300, coins: 150 } },
  { id: 'b2', rep: 1, npc: 'board', lv: 12, max: 28, name: '구름길 수배령', type: 'kill', mob: 'geuseun', n: 20,
    text: '[관아 수배령] 그슨새 스무 마리. 몇 번이든 삯을 줌.', prog: '그슨새는 도깨비 뒷골목과 구름길에 있어요', done: '[관아 수배령] 삯을 받았어요.',
    reward: { exp: 2200, coins: 600 } },
  { id: 'b3', rep: 1, npc: 'board', lv: 25, max: 44, name: '설산 수배령', type: 'kill', mob: 'bulga', n: 20,
    text: '[관아 수배령] 불가사리 스무 마리. 몇 번이든 삯을 줌.', prog: '불가사리는 태백 눈비탈에 있어요', done: '[관아 수배령] 삯을 받았어요.',
    reward: { exp: 7000, coins: 1500, use: [['s60w', 1]] } },
  { id: 'b4', rep: 1, npc: 'board', lv: 40, name: '황천 수배령', type: 'kill', mob: 'goein', n: 20,
    text: '[관아 수배령] 흑단약 괴인 스무 마리. 몇 번이든 삯을 줌.', prog: '흑단약 괴인은 황천 길목과 황천문에 있어요', done: '[관아 수배령] 삯을 받았어요.',
    reward: { exp: 18000, coins: 3000, use: [['s10w', 1]] } },

  /* ---- 새 부탁: 사냥터마다 하나씩, 그리고 새 시스템을 알려 주는 부탁 ---- */
  { id: 't1', npc: 'jumo', req: 'q1', lv: 2, name: '오늘의 주막 일감', type: 'stat', key: 'dailyClaims', n: 1, what: '일일 임무 보상 받기',
    text: '요즘 주막에 일거리가 넘쳐나. 임무 창(O)에 오늘 할 일을 적어 뒀으니께 하나만 끝내고 품삯 받아 와.\n날마다 새로 붙으니 매일 들여다봐.',
    prog: '임무 창(O)에서 일일 임무 하나를 마치고 보상을 받아요', done: '그려, 그렇게 날마다 하면 외상값 금방 갚겄네.\n이 복 부적 붙이고 다녀. 사냥이 술술 풀릴 겨.',
    reward: { exp: 60, use: [['bokbu', 1]] } },
  { id: 's6', npc: 'sapsal', lv: 2, name: '삽살이의 부탁', type: 'collect', item: 'meju', n: 6,
    text: '(삽살이가 장독대 뒤를 보며 낑낑거려요. 털이 북슬북슬한 새끼 강아지 한 마리가 배고픈지 메주 냄새를 킁킁 맡고 있어요.)\n메주 부스러기 여섯 개를 가져다주면 좋아할 것 같아요.',
    prog: '메주 정령은 동쪽 복사꽃 들판에 있어요', done: '(새끼 삽살이가 부스러기를 냠냠 먹더니 당신 발치에 딱 붙어요.)\n이제부터 졸졸 따라다니며 떨어진 물건을 멀리서도 주워 줄 거예요.',
    reward: { exp: 80, flag: 'pet' } },
  { id: 't2', npc: 'seondal', lv: 4, name: '봇짐장수의 솜씨', type: 'stat', key: 'crafts', n: 1, what: '물건 만들기',
    text: '물건은 사는 것보다 만드는 게 남는 장사요. 재료만 가져오면 주사위든 부적이든 만들어 주지.\n주막 주모나 약방 할매는 음식을 만들어 주고. 아무거나 하나 만들어 보시오.',
    prog: '김선달, 도화댁, 약초 할매 같은 상인에게 재료를 가져가 만들기를 해요', done: '거 보시오, 쉽지? 쓸모없는 장비도 셋 모아 오면 더 좋은 상자로 바꿔 주겠소.',
    reward: { exp: 120, coins: 100, use: [['dice', 1]] } },
  { id: 's7', npc: 'jumo', req: 'q2', lv: 4, name: '주막 손님상', type: 'kill', mob: 'squirrel', n: 20,
    text: '다람쥐들이 손님상 도토리묵까지 넘봐. 들판에서 스무 놈만 쫓아내 줘.',
    prog: '도토리 다람쥐는 복사꽃 들판에 있어', done: '이제 손님들이 묵 맛있다고 난리여. 국밥이나 한 그릇씩 혀.',
    reward: { exp: 180, coins: 120, use: [['gukbap', 5]] } },
  { id: 's8', npc: 'wolmyeong', lv: 6, name: '과녁 지키기', type: 'kill', mob: 'rabbit', n: 15,
    text: '절구 토끼들이 활터 과녁을 절구로 착각하고 쿵쿵 찧어 댄다. 열다섯 마리만 혼내 주게.',
    prog: '절구 토끼는 절구 언덕에 있다', done: '과녁이 멀쩡하군. 활 쏘는 이에게 과녁은 목숨과 같다. 이 부적을 받게.',
    reward: { exp: 450, coins: 200, use: [['s100w', 2]] } },
  { id: 's9', npc: 'yeoni', lv: 9, name: '혜민서 약재', type: 'collect', item: 'pill', n: 10,
    text: '흑단약 해독약을 만들려면 검은 환약이 더 필요해요. 열 알만 모아 주세요.\n절구 토끼가 주워 먹고 다녀요.',
    prog: '절구 토끼는 절구 언덕에 있어요', done: '고마워요. 해독약이 잘 되면 사람들을 살릴 수 있어요.\n이건 홍삼 정과예요. 힘이 날 때 드세요.',
    reward: { exp: 900, coins: 300, use: [['hongsam', 3]] } },
  { id: 't4', npc: 'seondal', req: 't2', lv: 10, name: '운명의 주사위', type: 'stat', key: 'dice', n: 1, what: '주사위 굴리기',
    text: '주사위를 장비에 굴리면 붙어 있던 추가 옵션이 새로 바뀌오. 운이 좋으면 대박이지.\n가방에서 주사위를 쓰고 장비를 하나 골라 굴려 보시오.',
    prog: '가방 소비 칸의 운명의 주사위를 써요', done: '허허, 어떻게 나왔소? 안 좋게 나왔으면 또 굴리면 되오. 주사위 두 개 더 드리지.',
    reward: { exp: 800, use: [['dice', 2]] } },
  { id: 's10', npc: 'yasijang', lv: 11, name: '야시장 단골', type: 'collect', item: 'packet', n: 10,
    text: '흑단약 봉지가 야시장에 굴러다니면 장사 망해요! 꼬마 홍도깨비들한테서 열 개만 거둬 주세요.',
    prog: '꼬마 홍도깨비는 도깨비 뒷골목에 있어요', done: '헤헤, 이제 손님들이 안심하고 오겠어요. 주사위 두 개 덤으로 드릴게요.',
    reward: { exp: 1300, coins: 400, use: [['dice', 2]] } },
  { id: 's11', npc: 'dudu', req: 's2', lv: 12, name: '홍도깨비 달래기', type: 'kill', mob: 'kidr', n: 30,
    text: '홍도깨비 동생들이 흑단약 먹고 사나워졌어! 서른 번만 콩 때려 줘. 그래야 정신 차려!',
    prog: '꼬마 홍도깨비는 도깨비 뒷골목에 있어', done: '다들 정신 차렸어! 고마워! 이건 우리가 아끼던 복 부적이야.',
    reward: { exp: 1800, coins: 450, use: [['bokbu', 1]] } },
  { id: 't3', npc: 'hong', req: 'q8', lv: 14, name: '흑단약 정예', type: 'stat', key: 'elite', n: 1, what: '정예 몬스터 잡기',
    text: '흑단약에 잔뜩 취해 덩치가 커진 놈들이 있소. 한 사냥터에서 오래 사냥하다 보면 꼭 나타나지.\n보라빛이 도는 놈이오. 하나만 잡아 보시오.',
    prog: '사냥터에서 몬스터를 계속 잡으면 정예 몬스터가 나타나요', done: '역시 대단하오. 정예가 떨군 보따리는 열어 봤소? 이 상자도 가져가시오.',
    reward: { exp: 2000, use: [['box_hero', 1]] } },
  { id: 's12', npc: 'dongja', lv: 16, name: '구름길 청소', type: 'kill', mob: 'geuseun', n: 30,
    text: '그슨새들이 구름길에 볏짚을 잔뜩 떨어뜨려서 진인 어르신이 미끄러지셨어요. 서른 마리만 쫓아 주세요.',
    prog: '그슨새는 백운산 구름길에 있어요', done: '어르신이 이제 안 넘어지세요! 부적 하나 드릴게요.',
    reward: { exp: 2600, coins: 600, use: [['s60w', 1]] } },
  { id: 's13', npc: 'keunmudang', req: 's3', lv: 19, name: '어둑시니 넋 달래기', type: 'kill', mob: 'eoduk', n: 35,
    text: '어둑시니는 사람이 무서워할수록 커지는 놈이여. 겁먹지 말고 서른다섯 마리를 흩어 놓게.',
    prog: '어둑시니는 백운산 구름길에 있어', done: '그려, 겁 없는 사람 앞에서는 그림자일 뿐이여. 쌍화탕 한 사발씩 들게.',
    reward: { exp: 3600, coins: 800, use: [['ssanghwa', 3]] } },
  { id: 'b5', rep: 1, npc: 'board', lv: 15, name: '정예 수배령', type: 'stat', key: 'elite', n: 1, what: '정예 몬스터 잡기',
    text: '[관아 수배령] 흑단약에 취한 정예 몬스터 한 마리. 몇 번이든 삯을 줌.', prog: '사냥터에서 오래 사냥하면 정예 몬스터가 나타나요', done: '[관아 수배령] 삯을 받았어요.',
    reward: { exp: 3000, coins: 1000, use: [['dice', 1]] } },
  { id: 's14', npc: 'bogeup', req: 's4', lv: 26, name: '불가사리 쇳조각', type: 'collect', item: 'iron', n: 12,
    text: '요새 문짝이 다 녹슬었소. 불가사리 쇳조각을 녹여 다시 달 거요. 열두 조각만 부탁하오.',
    prog: '불가사리는 태백 눈비탈에 있소', done: '이제 범이 와도 끄떡없겠소. 주사위 세 개를 드리리다.',
    reward: { exp: 6000, coins: 1400, use: [['dice', 3]] } },
  { id: 's15', npc: 'hanseok', lv: 30, name: '눈 어둑시니 몰아내기', type: 'kill', mob: 'eodukS', n: 40,
    text: '눈보라 속 어둑시니들이 보초들을 겁준다. 마흔 놈을 흩어 놓아라.',
    prog: '눈 어둑시니는 태백 눈비탈에 있다', done: '보초들이 다시 눈을 붙였구나. 이 노리개를 차라. 설산 바람도 막아 준다.',
    reward: { exp: 9000, coins: 1800, items: [['eq', 'acc', 2]] } },
  { id: 's16', npc: 'gangrim', lv: 37, name: '떠도는 원혼', type: 'collect', item: 'soul', n: 15,
    text: '명부에 이름 없는 넋들이 황천 길목을 떠돈다. 넋 열다섯을 거두어 오면 내가 저승으로 데려가겠다.',
    prog: '원혼은 황천 길목과 황천문에 있다', done: '이제 이 넋들도 쉴 곳이 생겼다. 저승의 황금 주사위를 받아라.',
    reward: { exp: 14000, coins: 2500, use: [['dice2', 1]] } },
  { id: 's17', npc: 'noseunim', req: 's5', lv: 41, name: '짙은 어둑시니', type: 'kill', mob: 'eodukD', n: 40,
    text: '황천문의 짙은 어둑시니들이 순례자들을 막고 있습니다. 마흔을 흩어 주시겠습니까.',
    prog: '짙은 어둑시니는 황천문에 있습니다', done: '길이 열렸습니다. 부처님의 가피가 함께하기를. 행운 부적 두 장을 드립니다.',
    reward: { exp: 18000, coins: 3000, use: [['haengun', 2]] } },
  { id: 's18', npc: 'jongsa', lv: 48, name: '금군 호패', type: 'collect', item: 'badge', n: 15,
    text: '흑단약에 넘어간 금군들이 누구인지 알아야 하오. 호패 열다섯 개를 거두어 오시오.',
    prog: '금군은 궁궐 앞마당에 있소', done: '이 이름들이면 윤대감의 줄이 다 드러나오. 포도청 무기고에서 가장 좋은 무기를 내주겠소.',
    reward: { exp: 26000, coins: 4000, items: [['wpn', 3]] } },
];
const QUEST = {}; for (const q of QUESTS) { QUEST[q.id] = q; q.end = q.end || q.npc; }

const MENTOR_TALK = {
  war: '설산의 바람을 버틴 몸이구나. 범의 힘으로 몰아칠 척호대장이 되겠느냐, 검기 하나로 천 명을 베는 무신이 되겠느냐.',
  thief: '빠른 발이 먼저요. 분신을 부리는 활빈의적이 되겠소, 저승의 사슬낫을 쥔 차사가 되겠소.',
  archer: '바람이 너를 골랐구나. 바람 정령과 함께 하늘을 도는 풍류신궁이 되겠느냐, 화차로 하늘을 불태우는 화차사수가 되겠느냐.',
  mage: '도의 길은 셋이오. 부적과 번개의 풍류도사, 신을 받는 강신무, 나라를 지키는 호국승. 어느 길을 걷겠소.',
};

/* ================= the world =================
   type town | field | boss. Fields are generated from a seed; towns and boss rooms are laid out by hand.
   portal: { id, x, to, tp, top, label, need } — tp is the id of the portal you arrive at */
const MAPS = {
  dohwa:  { name: '도화주막', area: '도화주막', type: 'town', theme: 'peach', music: 'peach', w: 2500, h: 880, lvl: '마을',
    plats: [[1500, -160, 300, 'roof'], [1880, -270, 220, 'roof']], ropes: [[1650, 0], [1990, 1]],
    portals: [{ id: 'e', x: 2420, to: 'peachfield', tp: 'w' }],
    npcs: [['jumo', 520], ['sapsal', 680], ['seondal', 1000], ['wolmyeong', 1700]],
    objs: [['jangseung', 230], ['sotdae', 860]],
    props: [['tree', 120], ['tavern', 380], ['jangdok', 780], ['tree', 1260], ['range', 1720], ['tree', 2200]] },
  peachfield: { name: '복사꽃 들판', area: '도화주막', type: 'field', theme: 'peach', music: 'peach', w: 2700, h: 1060, seed: 101, tiers: 2, lvl: 'Lv.1~5',
    mobs: [['meju', 3], ['squirrel', 2]], count: 16,
    portals: [{ id: 'w', x: 80, to: 'dohwa', tp: 'e' }, { id: 'e', x: 2620, to: 'jeolgu', tp: 'w' }] },
  jeolgu: { name: '절구 언덕', area: '도화주막', type: 'field', theme: 'hill', music: 'peach', w: 2900, h: 1210, seed: 202, tiers: 3, lvl: 'Lv.5~10',
    mobs: [['rabbit', 2], ['kidb', 2]], count: 17,
    portals: [{ id: 'w', x: 80, to: 'peachfield', tp: 'e' }, { id: 'e', x: 2820, to: 'hanyang', tp: 'w' }] },
  hanyang: { name: '한양 저잣거리', area: '한양', type: 'town', theme: 'hanyang', music: 'hanyang', w: 3200, h: 1000, lvl: '마을',
    plats: [[640, -170, 380, 'roof'], [1500, -300, 340, 'roof'], [2360, -170, 380, 'roof']], ropes: [[820, 0], [1660, 1], [2540, 2]],
    portals: [{ id: 'w', x: 80, to: 'jeolgu', tp: 'e' }, { id: 'e', x: 3120, to: 'alley', tp: 'w' },
              { id: 'cloud', x: 760, plat: 1, to: 'cloudpath', tp: 'w', label: '백운산 가는 길' }, { id: 'snow', x: 2500, plat: 3, to: 'snowslope', tp: 'w', label: '태백 가는 길' },
              { id: 'hwang', x: 1180, to: 'hwang1', tp: 'w', label: '황천 가는 길', need: 'q16' }, { id: 'palace', x: 1670, plat: 2, to: 'palace', tp: 'w', label: '궁궐', need: 'q20' }],
    npcs: [['yeoni', 380], ['yakbang', 980], ['board', 1440], ['jongsa', 1900], ['seondal', 2160], ['yeonhap', 2760]],
    objs: [['jangseung', 230], ['sotdae', 2980]],
    props: [['stall', 560], ['stall', 1300], ['hanok', 2050], ['stall', 2620], ['signs', 1760]] },
  alley: { name: '도깨비 뒷골목', area: '도깨비 골목', type: 'field', theme: 'alley', music: 'night', w: 3000, h: 1260, seed: 303, tiers: 3, lvl: 'Lv.10~16',
    mobs: [['kidr', 3], ['geuseun', 1]], count: 18,
    portals: [{ id: 'w', x: 80, to: 'hanyang', tp: 'e' }, { id: 'e', x: 2920, to: 'dokkaebi', tp: 'w' }, { id: 'boss', x: 1500, top: 1, to: 'ssireum', tp: 'w', label: '왕도깨비 씨름판' }] },
  ssireum: { name: '왕도깨비 씨름판', area: '도깨비 골목', type: 'boss', theme: 'ssireum', music: 'boss', w: 1800, h: 920, boss: 'wking', lvl: '우두머리',
    plats: [[360, -170, 300], [1140, -170, 300]], ropes: [[510, 0], [1290, 1]],
    portals: [{ id: 'w', x: 90, to: 'alley', tp: 'boss' }] },
  dokkaebi: { name: '도깨비 골목', area: '도깨비 골목', type: 'town', theme: 'night', music: 'night', w: 2400, h: 880, lvl: '마을',
    plats: [[900, -170, 380, 'stage']], ropes: [[1080, 0]],
    portals: [{ id: 'w', x: 80, to: 'alley', tp: 'e' }],
    npcs: [['yasijang', 460], ['dudu', 760], ['hong', 1300], ['seondal', 1700]],
    objs: [['jangseung', 230], ['sotdae', 2100]],
    props: [['lanterns', 620], ['stall', 1050], ['lanterns', 1500], ['stall', 1900]] },
  cloudpath: { name: '백운산 구름길', area: '백운산', type: 'field', theme: 'cloud', music: 'cloud', w: 3000, h: 1360, seed: 404, tiers: 4, lvl: 'Lv.15~24',
    mobs: [['geuseun', 2], ['eoduk', 2]], count: 19,
    portals: [{ id: 'w', x: 80, to: 'hanyang', tp: 'cloud' }, { id: 'e', x: 2920, to: 'baegun', tp: 'w' }, { id: 'boss', x: 1500, top: 1, to: 'foxcave', tp: 'w', label: '구미호 바위굴' }] },
  foxcave: { name: '구미호 바위굴', area: '백운산', type: 'boss', theme: 'foxcave', music: 'boss', w: 1800, h: 920, boss: 'gumiho', lvl: '우두머리',
    plats: [[340, -170, 300], [1160, -170, 300], [760, -320, 280]], ropes: [[490, 0], [1310, 1]],
    portals: [{ id: 'w', x: 90, to: 'cloudpath', tp: 'boss' }] },
  baegun: { name: '백운산 도관', area: '백운산', type: 'town', theme: 'temple', music: 'cloud', w: 2500, h: 880, lvl: '마을',
    plats: [[760, -170, 300, 'cloud'], [1180, -300, 260, 'cloud']], ropes: [[900, 0], [1300, 1]],
    portals: [{ id: 'w', x: 80, to: 'cloudpath', tp: 'e' }],
    npcs: [['dongja', 420], ['jinin', 1000], ['keunmudang', 1500], ['noseunim', 1850]],
    objs: [['jangseung', 230], ['sotdae', 2250]],
    props: [['shrine', 1000], ['pine', 620], ['pine', 1380], ['bell', 1680]] },
  snowslope: { name: '태백 눈비탈', area: '태백', type: 'field', theme: 'snow', music: 'snow', w: 3200, h: 1360, seed: 505, tiers: 4, lvl: 'Lv.24~34',
    mobs: [['bulga', 2], ['eodukS', 2]], count: 20,
    portals: [{ id: 'w', x: 80, to: 'hanyang', tp: 'snow' }, { id: 'e', x: 3120, to: 'taebaek', tp: 'w' }, { id: 'boss', x: 1600, top: 1, to: 'sangun', tp: 'w', label: '산군 동굴' }] },
  sangun: { name: '산군 동굴', area: '태백', type: 'boss', theme: 'icecave', music: 'boss', w: 1900, h: 920, boss: 'sangun', lvl: '우두머리',
    plats: [[360, -170, 300], [1240, -170, 300]], ropes: [[510, 0], [1390, 1]],
    portals: [{ id: 'w', x: 90, to: 'snowslope', tp: 'boss' }] },
  taebaek: { name: '태백 설산 요새', area: '태백', type: 'town', theme: 'fort', music: 'snow', w: 2500, h: 880, lvl: '마을',
    plats: [[1500, -170, 320, 'brick']], ropes: [[1660, 0]],
    portals: [{ id: 'w', x: 80, to: 'snowslope', tp: 'e' }],
    npcs: [['bogeup', 440], ['hanseok', 980], ['seondal', 1350]],
    ambient: [['chakho', 700], ['chakho', 1200]],
    objs: [['jangseung', 230], ['sotdae', 2200]],
    props: [['banner', 560], ['tent', 820], ['banner', 1450], ['tent', 1900]] },
  hwang1: { name: '황천 길목', area: '황천', type: 'field', theme: 'hwang', music: 'dark', w: 3200, h: 1360, seed: 606, tiers: 4, lvl: 'Lv.34~43',
    mobs: [['wonhon', 2], ['geuseunD', 1], ['goein', 1]], count: 20,
    npcs: [['gangrim', 300]],
    portals: [{ id: 'w', x: 80, to: 'hanyang', tp: 'hwang' }, { id: 'e', x: 3120, to: 'hwanggate', tp: 'w' }] },
  hwanggate: { name: '황천문', area: '황천', type: 'field', theme: 'hwanggate', music: 'dark', w: 3400, h: 1460, seed: 707, tiers: 4, lvl: 'Lv.40~48',
    mobs: [['goein', 2], ['eodukD', 2], ['wonhon', 1]], count: 22,
    portals: [{ id: 'w', x: 80, to: 'hwang1', tp: 'e' }, { id: 'boss', x: 1700, top: 1, to: 'altar', tp: 'w', label: '소격서 비밀 제단' }] },
  altar: { name: '소격서 비밀 제단', area: '황천', type: 'boss', theme: 'altar', music: 'boss', w: 1900, h: 920, boss: 'dojejo', lvl: '우두머리',
    plats: [[360, -170, 300], [1240, -170, 300], [800, -320, 300]], ropes: [[510, 0], [1390, 1]],
    portals: [{ id: 'w', x: 90, to: 'hwanggate', tp: 'boss' }] },
  palace: { name: '궁궐 앞마당', area: '궁궐', type: 'field', theme: 'palace', music: 'palace', w: 3400, h: 1360, seed: 808, tiers: 3, lvl: 'Lv.46~55',
    mobs: [['geumgun', 3], ['geumgunB', 2]], count: 22,
    npcs: [['yeonhap', 320]],
    portals: [{ id: 'w', x: 80, to: 'hanyang', tp: 'palace' }, { id: 'e', x: 3320, to: 'under', tp: 'w', label: '지하 제단' }] },
  under: { name: '궁궐 지하 제단', area: '궁궐', type: 'boss', theme: 'under', music: 'final', w: 2000, h: 960, boss: 'yun', lvl: '최종 우두머리',
    plats: [[340, -170, 300], [1360, -170, 300]], ropes: [[490, 0], [1510, 1]],
    portals: [{ id: 'w', x: 90, to: 'palace', tp: 'e' }] },
};
const TOWN_IDS = ['dohwa', 'hanyang', 'dokkaebi', 'baegun', 'taebaek'];
/* 장승이 지키는 마을: 쓰러지면 마지막으로 손을 얹은 장승 앞에서 일어나요 */
const HOME_OF = { dohwa: 'dohwa', peachfield: 'dohwa', jeolgu: 'dohwa', hanyang: 'hanyang', alley: 'hanyang', ssireum: 'dokkaebi', dokkaebi: 'dokkaebi',
  cloudpath: 'baegun', foxcave: 'baegun', baegun: 'baegun', snowslope: 'taebaek', sangun: 'taebaek', taebaek: 'taebaek', hwang1: 'hanyang', hwanggate: 'hanyang', altar: 'hanyang', palace: 'hanyang', under: 'hanyang' };
/* positions on the 지도 window (0..1) */
const WMAP = {
  dohwa: [0.06, 0.62], peachfield: [0.15, 0.62], jeolgu: [0.25, 0.62], hanyang: [0.42, 0.55],
  alley: [0.56, 0.7], ssireum: [0.56, 0.9], dokkaebi: [0.7, 0.8],
  cloudpath: [0.34, 0.32], foxcave: [0.24, 0.15], baegun: [0.2, 0.32],
  snowslope: [0.58, 0.28], sangun: [0.66, 0.1], taebaek: [0.78, 0.2],
  hwang1: [0.82, 0.48], hwanggate: [0.94, 0.58], altar: [0.96, 0.82],
  palace: [0.44, 0.84], under: [0.33, 0.95],
};


/* ================= world state ================= */
let VW = 1280, VH = 720;
const G = {
  map: null, W: null, t: 0, camX: 0, camY: 0, shake: 0, mobs: [], projs: [], fx: [], parts: [], nums: [], drops: [], sums: [], echoes: [],
  boss: null, bossDead: 0, fade: 0, busy: false, mode: 'title', banner: null, near: null, nearPortal: null, hint: '',
};
let S = null;      /* the save of the character being played */
let P = null;      /* the player body in the world */

const GRAV = 2050, JUMP_V = 780, WALK = 230, CLIMB = 150, MAXFALL = 920, AIR_ACC = 1500;
const PW = 20, PH = 84;                       /* player hit box half width, height */

/* ================= building a map ================= */
function surfaceBelow(plats, x, y) {
  let best = null;
  for (const p of plats) if (x >= p.x && x <= p.x + p.w && p.y >= y && (!best || p.y < best.y)) best = p;
  return best || plats[0];
}
function buildWorld(id) {
  const m = MAPS[id], gy = m.h - 140;
  const W = { id, def: m, w: m.w, h: m.h, gy, plats: [{ x: 0, y: gy, w: m.w, ground: true }], ropes: [], portals: [], npcs: [], ambient: [], props: [], spawns: [], theme: m.theme };
  const R = rng(m.seed || (id.length * 977 + 13));
  if (m.type === 'field') {
    const step = 132;
    for (let t = 1; t <= m.tiers; t++) {
      const y = gy - t * step;
      let x = 150 + R() * 240;
      while (x < m.w - 360) {
        let w = 300 + R() * 380;
        if (x + w > m.w - 170) w = m.w - 170 - x;
        if (w >= 230) W.plats.push({ x: Math.round(x), y: Math.round(y + (R() - 0.5) * 18), w: Math.round(w) });
        x += w + 150 + R() * 270;
      }
    }
    for (const p of W.plats) if (!p.ground) {
      const n = p.w > 540 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const rx = Math.round(p.x + (n === 1 ? 0.3 + R() * 0.4 : i === 0 ? 0.16 : 0.84) * p.w);
        const bot = surfaceBelow(W.plats.filter(q => q !== p), rx, p.y + 1);
        W.ropes.push({ x: rx, y1: p.y, y2: bot.y, top: p, bot });
      }
    }
  } else {
    for (const [x, dy, w, kind] of m.plats || []) W.plats.push({ x, y: gy + dy, w, kind });
    for (const [x, ix] of m.ropes || []) {
      const p = W.plats[ix + 1]; const bot = surfaceBelow(W.plats.filter(q => q !== p), x, p.y + 1);
      W.ropes.push({ x, y1: p.y, y2: bot.y, top: p, bot });
    }
  }
  for (const d of m.portals || []) {
    const po = Object.assign({}, d, { y: gy });
    if (d.plat != null && W.plats[d.plat]) { const pl = W.plats[d.plat]; po.y = pl.y; po.x = clamp(d.x, pl.x + 40, pl.x + pl.w - 40); }
    else if (d.top) {
      const minY = Math.min(...W.plats.filter(p => !p.ground).map(p => p.y));
      const tops = W.plats.filter(p => !p.ground && p.y <= minY + 30);
      let best = tops[0], bd = 1e9;
      for (const p of tops) { const c = p.x + p.w / 2, dd = Math.abs(c - d.x); if (dd < bd) { bd = dd; best = p; } }
      if (best) { po.x = Math.round(best.x + best.w / 2); po.y = best.y; }
    }
    W.portals.push(po);
  }
  for (const [nid, x] of m.npcs || []) {
    const def = NPCS[nid];
    W.npcs.push({ id: nid, def, x, y: gy, face: x > m.w / 2 ? -1 : 1, t: R() * 9 });
  }
  /* 장승 (save point) and 솟대 (warp) behave like people you can talk to */
  for (const [k, x] of m.objs || []) W.npcs.push({ id: 'o_' + k, def: NPCS['o_' + k], x, y: gy, face: 1, t: R() * 9, obj: k });
  for (const [k, x] of m.ambient || []) W.ambient.push({ key: k, x, y: gy, face: R() < 0.5 ? 1 : -1, t: R() * 9 });
  for (const [k, x] of m.props || []) W.props.push({ k, x, y: gy, seed: R() });
  /* mob spawn points, spread by usable width */
  if (m.mobs) {
    const usable = W.plats.filter(p => p.w >= 230);
    const weight = p => p.ground ? p.w * 1.1 : p.w;
    const total = usable.reduce((a, p) => a + weight(p), 0);
    const bag = []; for (const [k, wgt] of m.mobs) for (let i = 0; i < wgt; i++) bag.push(k);
    for (let i = 0; i < m.count; i++) {
      let r = R() * total, plat = usable[0];
      for (const p of usable) { r -= weight(p); if (r <= 0) { plat = p; break; } }
      let x0 = plat.x + 50, x1 = plat.x + plat.w - 50;
      if (plat.ground) { x0 = Math.max(x0, 300); x1 = Math.min(x1, m.w - 300); }
      W.spawns.push({ plat, x: Math.round(x0 + R() * (x1 - x0)), mob: bag[Math.floor(R() * bag.length)], t: 0, alive: null, x0, x1 });
    }
    /* spread the ones sharing a platform evenly along it */
    for (const p of usable) {
      const on = W.spawns.filter(s => s.plat === p); const n = on.length;
      on.forEach((s, i) => { s.x = Math.round(s.x0 + (s.x1 - s.x0) * (i + 0.5) / n + (R() - 0.5) * 40); });
    }
  }
  W.spawnX = (W.npcs.find(n => n.obj === 'jangseung') || { x: 320 }).x + 110;
  return W;
}

/* ================= the player body ================= */
function mkPlayer(x, y) {
  return { x, y, vx: 0, vy: 0, face: 1, on: null, climb: null, jumps: 0, atkT: 0, atkDur: 0.5, pose: 'stand', poseT: 0, walkT: 0, inv: 0,
    dropP: null, dropT: 0, climbCd: 0, dead: false, deadT: 0, hitT: 0, castT: 0, lastAtk: 0, flash: 0, leap: null, dash: null, aura: 0, lvT: 0, stunT: 0 };
}
function placePlayer(x, y) {
  P.x = x; P.y = y; P.vx = 0; P.vy = 0; P.climb = null;
  P.on = null;
  for (const p of G.W.plats) if (x >= p.x && x <= p.x + p.w && Math.abs(p.y - y) < 4) { P.on = p; break; }
  if (!P.on) { const s = surfaceBelow(G.W.plats, x, y - 2); P.y = s.y; P.on = s; }
}
function onGroundish() { return !!P.on; }
function ropeAt(x, yTop, yBot) {
  for (const r of G.W.ropes) if (Math.abs(x - r.x) < 20 && yBot >= r.y1 + 4 && yTop <= r.y2 - 6) return r;
  return null;
}
function ropeFromTop() {
  if (!P.on) return null;
  for (const r of G.W.ropes) if (r.top === P.on && Math.abs(P.x - r.x) < 20) return r;
  return null;
}

/* ================= mobs ================= */
function mkMob(key, plat, x, lvAdj) {
  const d = MOBS[key], lv = d.lv + (lvAdj || 0);
  const hp = mobHp(lv, d.hpMul);
  const m = { key, d, lv, hp, mhp: hp, atk: mobAtk(lv), def: Math.round(lv * 0.7 * (d.defMul || 1)), exp: Math.round(mobExp(lv) * (d.expMul || 1)),
    x, y: plat.y, vx: 0, vy: 0, face: Math.random() < 0.5 ? -1 : 1, plat, ai: d.ai, st: 'idle', t: rand(0.3, 1.5), aggro: 0, stun: 0, kb: 0, flash: 0,
    hpT: 0, dead: false, dieT: 0, shootT: rand(1, 3), seed: Math.floor(Math.random() * 9) + 1, bob: Math.random() * 9, h: d.h, wpx: d.h * (d.draw ? 0.42 : 0.32), land: 0, grow: 1 };
  m.baseAtk = m.atk;
  if (m.ai === 'fly') { m.home = { x, y: plat.y - 6 - Math.random() * 22 }; m.y = m.home.y; }
  return m;
}
function spawnAll() {
  G.mobs = [];
  for (const s of G.W.spawns) { s.alive = mkMob(s.mob, s.plat, s.x); s.alive.spawn = s; s.alive.appear = 0.6; G.mobs.push(s.alive); s.t = 0; }
}
function mobBox(m) {
  const w = m.boss ? m.h * 0.55 : m.wpx;
  const top = m.y - m.h * (m.boss ? 0.8 : 0.92);
  return { x0: m.x - w, x1: m.x + w, y0: top, y1: m.y - 4 };
}
function playerBox() { return { x0: P.x - PW, x1: P.x + PW, y0: P.y - PH, y1: P.y }; }
const overlap = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

function updateMob(m, dt) {
  if (m.appear > 0) m.appear -= dt;
  if (m.flash > 0) m.flash -= dt;
  if (m.hpT > 0) m.hpT -= dt;
  if (m.dead) { m.dieT += dt; return; }
  if (m.aggro > 0) m.aggro -= dt;
  m.bob += dt;
  const plat = m.plat, lo = plat.x + 24, hi = plat.x + plat.w - 24;
  if (m.stun > 0) { m.stun -= dt; m.x = clamp(m.x + m.vx * dt, m.ai === 'fly' ? 20 : lo, m.ai === 'fly' ? G.W.w - 20 : hi); m.vx *= 0.86; return; }
  if (m.hitK > 0) m.hitK = Math.max(0, m.hitK - dt * 6);
  if (m.kb > 0) {
    m.kb -= dt; m.x += m.vx * dt; m.vx *= Math.pow(0.0006, dt);
    if (m.ai !== 'fly') {
      m.x = clamp(m.x, lo, hi);
      if (m.vy !== 0 || m.y < plat.y) { m.vy += GRAV * dt; m.y += m.vy * dt; if (m.y >= plat.y) { m.y = plat.y; m.vy = 0; m.land = 1; } }
    } else m.x = clamp(m.x, 20, G.W.w - 20);
    return;
  }
  const sameSurface = P && !P.dead && (P.on === plat || (P.on && Math.abs(P.y - m.y) < 6 && P.x > plat.x && P.x < plat.x + plat.w));
  const dxp = P ? P.x - m.x : 0;
  const spd = m.d.spd * (m.aggro > 0 ? 1.35 : 1);
  if (m.ai === 'fly') {
    let tx, ty;
    const dist = P ? Math.hypot(dxp, P.y - 45 - m.y) : 1e9;
    if (dist < 230 && !P.dead && m.appear <= 0) m.aggro = Math.max(m.aggro, 2);
    if (m.aggro > 0 && dist < 650 && !P.dead) { tx = P.x - Math.sign(P.x - m.x) * 18; ty = P.y - 6; }
    else { tx = m.home.x + Math.sin(m.bob * 0.35 + m.seed) * 170; ty = m.home.y + Math.sin(m.bob * 0.9 + m.seed) * 12; }
    const dx = tx - m.x, dy = ty - m.y, d = Math.hypot(dx, dy) || 1;
    const sp = spd * (d > 30 ? 1 : d / 30);
    m.vx = lerp(m.vx, dx / d * sp, Math.min(1, dt * 3)); m.vy = lerp(m.vy, dy / d * sp * 0.8, Math.min(1, dt * 3));
    m.x = clamp(m.x + m.vx * dt, 20, G.W.w - 20); m.y = clamp(m.y + m.vy * dt, 140, G.W.gy - 6);
    if (Math.abs(m.vx) > 8) m.face = m.vx > 0 ? 1 : -1;
  } else {
    /* ground walkers */
    if (m.land > 0) m.land = Math.max(0, m.land - dt * 4);
    if (m.vy !== 0 || m.y < plat.y) { m.vy += GRAV * dt; m.y += m.vy * dt; if (m.y >= plat.y) { m.y = plat.y; m.vy = 0; m.land = 1; } }
    m.t -= dt;
    if (m.st === 'wind') {
      if (m.t <= 0) {
        if (m.ai === 'charge') { m.st = 'dash'; m.t = 0.6; m.vx = m.face * 540; sfx('swing', 0.8); }
        else if (m.ai === 'slam') { const R2 = m.d.slamR || 210; m.st = 'idle'; m.t = rand(1.2, 2); slamFx(m.x, m.y, R2, '#d9c7ff'); sfx('boom', 0.5); G.shake = Math.max(G.shake, R2 > 180 ? 6 : 3);
          if (P && !P.dead && P.on && Math.abs(P.y - m.y) < 30 && Math.abs(P.x - m.x) < R2) hurtPlayer(m.atk * 1.3, m.x); }
      }
    } else if (m.st === 'dash') {
      m.x += m.vx * dt; if (m.x <= lo || m.x >= hi || m.t <= 0) { m.x = clamp(m.x, lo, hi); m.st = 'idle'; m.t = rand(1.2, 2); m.vx = 0; }
    } else {
      if (m.aggro > 0 && sameSurface) {
        m.face = dxp > 0 ? 1 : -1; m.st = 'walk';
        if (m.ai === 'charge' && Math.abs(dxp) < 430 && Math.abs(dxp) > 90 && m.t <= 0) { m.st = 'wind'; m.t = 0.55; m.vx = 0; }
        else if (m.ai === 'slam' && Math.abs(dxp) < (m.d.slamR || 210) * 0.8 && m.t <= 0) { m.st = 'wind'; m.t = 0.65; m.vx = 0; }
        else if (Math.abs(dxp) > 20) m.vx = m.face * spd; else m.vx = 0;
      } else if (m.t <= 0) {
        if (m.st === 'walk') { m.st = 'idle'; m.t = rand(0.8, 2.2); m.vx = 0; }
        else { m.st = 'walk'; m.t = rand(1.4, 3.2); m.face = Math.random() < 0.5 ? -1 : 1; m.vx = m.face * spd; }
      }
      if (m.st === 'walk') {
        m.x += m.vx * dt;
        if (m.x < lo) { m.x = lo; m.face = 1; m.vx = Math.abs(m.vx); } else if (m.x > hi) { m.x = hi; m.face = -1; m.vx = -Math.abs(m.vx); }
        if (m.ai === 'hop' && m.vy === 0 && Math.random() < dt * 1.6) { m.vy = -rand(280, 420); }
      }
    }
    if (m.d.shoot && P && !P.dead) {
      m.shootT -= dt;
      const S2 = m.d.shoot;
      if (m.shootT <= 0 && Math.abs(dxp) < S2.range && Math.abs(P.y - m.y) < 140) {
        m.shootT = S2.every * rand(0.8, 1.2); m.face = dxp > 0 ? 1 : -1;
        G.projs.push({ owner: 'm', kind: S2.kind, col: S2.col, x: m.x + m.face * 26, y: m.y - m.h * 0.6, vx: m.face * S2.speed * (S2.lob ? 0.8 : 1), vy: S2.lob ? -420 : 0, grav: S2.lob ? 1400 : 0, life: S2.lob ? 2 : S2.range / S2.speed, dmg: m.atk, t: 0 });
      }
    }
  }
  /* touching hurts */
  if (P && !P.dead && P.inv <= 0 && m.appear <= 0) {
    const b = mobBox(m); const shrink = { x0: b.x0 + 6, x1: b.x1 - 6, y0: b.y0 + 8, y1: b.y1 };
    if (overlap(shrink, playerBox())) hurtPlayer(m.atk * (m.st === 'dash' ? 1.35 : 1), m.x);
  }
}

/* ================= bosses ================= */
function mkBoss(key) {
  const d = BOSSES[key], lv = d.lv, hp = mobHp(lv, d.hpMul);
  const W = G.W;
  const b = { key, d, boss: true, lv, hp, mhp: hp, atk: Math.round(mobAtk(lv) * d.atkMul), def: Math.round(lv * 0.7 * (d.defMul || 1)), baseDef: Math.round(lv * 0.7 * (d.defMul || 1)),
    exp: Math.round(mobExp(lv) * 40), x: W.w * 0.68, y: W.gy, vx: 0, vy: 0, face: -1, plat: W.plats[0], st: 'intro', t: 1.6, flash: 0, hpT: 0, dead: false, dieT: 0,
    stun: 0, kb: 0, aggro: 99, h: d.h, wpx: d.h * 0.5, appear: 0, seed: 1, bob: 0, heat: 0, phase: 0, rings: [], adds: 0, ai: d.ai, img: d.img, tint: d.tint, draw: d.draw };
  if (b.ai === 'sorc') { b.fly = 1; b.y = W.gy - 120; }
  if (b.ai === 'final') { b.stage = 1; b.stageName = '영의정 윤대감'; b.phaseNext = () => finalNext(b); summonGuards(b, 3); }
  return b;
}
function bossAdd(key, x, lvAdj, extra) {
  const W = G.W, m = mkMob(key, W.plats[0], clamp(x, 100, W.w - 100), lvAdj || 0);
  m.aggro = 99; m.appear = 0.6; m.add = true; Object.assign(m, extra || {});
  if (m.ai === 'fly') { m.y = W.gy - 160; m.home = { x: m.x, y: W.gy - 160 }; }
  G.mobs.push(m); inkBurst(m.x, m.y - 40, 12); return m;
}
/* 윤대감 hides behind a golden barrier while his guards stand */
function summonGuards(b, n) {
  b.guards = [];
  for (let i = 0; i < n; i++) b.guards.push(bossAdd('geumgun', b.x + (i - (n - 1) / 2) * 180, 2, { guard: 1, hpMul: 1 }));
  b.shield = true;
  notice('금군 결계! 수호병을 먼저 쓰러뜨려요');
}
function finalNext(b) {
  if (b.stage === 1) {
    b.stage = 2; b.stageName = '흑주술 괴수'; b.ai = 'bul'; b.img = 'boss_bulgasari'; b.tint = '#3a2a4a'; b.h = 210; b.wpx = 110;
    b.mhp = Math.round(b.mhp * 1.15); b.hp = b.mhp; b.st = 'intro'; b.t = 1.4; b.shield = false; b.phase = 0; b.def = b.baseDef = Math.round(b.lv * 1.2);
    inkBurst(b.x, b.y - 80, 60); G.shake = 18; sfx('roar');
    banner('흑주술 괴수 변이!', '윤대감이 흑단약을 삼키고 몸을 바꿨어요');
  } else if (b.stage === 2) {
    b.stage = 3; b.stageName = '거대 이무기 융합체'; b.ai = 'imugi'; b.img = null; b.draw = 'imugi'; b.h = 120; b.wpx = 70;
    b.mhp = Math.round(b.mhp * 1.2); b.hp = b.mhp; b.st = 'intro'; b.t = 2; b.baseX = G.W.w * 0.82; b.x = G.W.w * 0.7; b.y = G.W.gy - 230; b.homeY = b.y; b.vx = 0; b.vy = 0; b.fly = 1;
    b.def = b.baseDef = Math.round(b.lv * 0.9);
    inkBurst(b.x, b.y, 80); G.shake = 22; sfx('roar'); sfx('thunder');
    banner('이무기 융합체!', '궁궐 지하에서 거대한 이무기가 솟아올라요');
  } else { b.phaseNext = null; killMob(b); }
}
function bossLand(b) {
  slamFx(b.x, b.y, 260, '#ffffff'); G.shake = Math.max(G.shake, 10); sfx('boom', 0.8);
  if (P && !P.dead && P.on && P.on.ground && Math.abs(P.x - b.x) < 240) hurtPlayer(b.atk * 1.15, b.x);
}
function updateBoss(b, dt) {
  if (b.flash > 0) b.flash -= dt;
  if (b.dead) { b.dieT += dt; return; }
  b.bob += dt; b.t -= dt;
  const W = G.W, lo = 80, hi = W.w - 80;
  const dx = P.x - b.x, adx = Math.abs(dx);
  const rage = b.hp / b.mhp < 0.4 ? 1.35 : 1;
  if (b.stun > 0) { b.stun -= dt; return; }
  /* guards gone: the barrier breaks */
  if (b.shield && b.guards && b.guards.every(g => g.dead)) { b.shield = false; banner('결계가 깨졌어요!', '지금 윤대감을 쳐요'); sfx('crit'); burst(b.x, b.y - 60, 40, '#ffe08a', 500, 1); }
  if (b.ai === 'final' && b.phase === 0 && b.hp / b.mhp < 0.5) { b.phase = 1; summonGuards(b, 2); }
  /* airborne */
  if (!b.fly && (b.vy !== 0 || b.y < W.gy)) {
    b.vy += GRAV * dt; b.y += b.vy * dt; b.x = clamp(b.x + b.vx * dt, lo, hi);
    if (b.y >= W.gy) { b.y = W.gy; b.vy = 0; b.vx = 0; if (b.st === 'leap' || b.st === 'stomp') { bossLand(b); b.st = 'rest'; b.t = 0.7 / rage; } }
  }
  for (const r of b.rings) {
    r.r += r.sp * dt;
    if (!r.hit && P.on && P.on.ground && Math.abs(Math.abs(P.x - r.x) - r.r) < 30 && P.inv <= 0) { r.hit = true; hurtPlayer(b.atk * 0.9, r.x); }
  }
  b.rings = b.rings.filter(r => r.r < r.max);
  if (b.heat > 0) { b.heat -= dt; if (b.heat <= 0) b.def = b.baseDef; }
  /* adds at thresholds */
  const fr = b.hp / b.mhp;
  if (b.ai === 'wking' && ((b.phase === 0 && fr < 0.65) || (b.phase === 1 && fr < 0.3))) { b.phase++; for (let i = 0; i < 2; i++) bossAdd('kidr', b.x + (i ? 200 : -200), 3); notice('왕도깨비가 꼬마들을 불렀어요'); }
  if (b.ai === 'fox' && ((b.phase === 0 && fr < 0.7) || (b.phase === 1 && fr < 0.35))) { b.phase++; for (let i = 0; i < 3; i++) bossAdd('geuseun', b.x + rand(-300, 300), 8); notice('구미호가 그슨새를 불렀어요'); }
  if (b.ai === 'sorc' && ((b.phase === 0 && fr < 0.7) || (b.phase === 1 && fr < 0.35))) { b.phase++; for (let i = 0; i < 3; i++) bossAdd('wonhon', b.x + rand(-300, 300), 8); notice('도제조가 원혼을 불러냈어요'); }
  /* floating bosses drift toward a spot near you */
  if (b.ai === 'sorc') {
    const tx = clamp(P.x + (b.x > P.x ? 280 : -280), lo, hi), ty = W.gy - 140 + Math.sin(b.bob * 1.4) * 24;
    if (b.st !== 'blinkout') { b.x = lerp(b.x, tx, Math.min(1, dt * 0.9)); b.y = lerp(b.y, ty, Math.min(1, dt * 2)); }
    b.face = P.x > b.x ? 1 : -1;
  }
  if (b.ai === 'imugi') {
    if (b.st !== 'bite') { b.x = lerp(b.x, clamp(P.x + 320, W.w * 0.45, W.w - 140), Math.min(1, dt * 0.6)); b.y = lerp(b.y, b.homeY + Math.sin(b.bob * 1.2) * 40, Math.min(1, dt * 2)); }
    b.face = P.x > b.x ? 1 : -1;
  }
  switch (b.st) {
    case 'intro': if (b.t <= 0) { b.st = 'walk'; b.t = 1.2; } break;
    case 'rest': if (b.t <= 0) { b.st = 'walk'; b.t = rand(0.9, 1.6) / rage; } break;
    case 'walk': {
      if (!b.fly) { b.face = dx > 0 ? 1 : -1; if (adx > 120) b.x = clamp(b.x + b.face * b.d.spd * 0.8 * rage * dt, lo, hi); }
      if (b.t <= 0) chooseBossMove(b, adx, rage);
      break;
    }
    case 'wind': if (b.t <= 0) bossRelease(b, rage); break;
    case 'charge': case 'roll':
      b.x += b.vx * dt;
      if (b.x <= lo || b.x >= hi || b.t <= 0) {
        b.x = clamp(b.x, lo, hi);
        if (b.st === 'roll' && !b.bounced) { b.bounced = true; b.vx = -b.vx * 0.8; G.shake = 8; sfx('boom', 0.6); }
        else { b.st = 'rest'; b.t = 0.9; b.vx = 0; G.shake = 10; sfx('boom'); slamFx(b.x, b.y, 160, '#fff'); }
      }
      break;
    case 'bite': {
      b.bt += dt; const k = b.bt / 0.55;
      const tx = b.biteX, ty = b.biteY;
      if (k < 0.5) { b.x = lerp(b.sx, tx, easeOutC(k * 2)); b.y = lerp(b.sy, ty, easeOutC(k * 2)); }
      else { b.x = lerp(tx, b.sx, (k - 0.5) * 2); b.y = lerp(ty, b.sy, (k - 0.5) * 2); }
      if (k >= 1) { b.st = 'rest'; b.t = 0.6 / rage; }
      break;
    }
    case 'blinkout':
      if (b.t <= 0) {
        if (b.ai === 'sorc') { b.x = clamp(P.x + (Math.random() < 0.5 ? -260 : 260), lo, hi); b.y = W.gy - 150; b.st = 'rest'; b.t = 0.5; inkBurst(b.x, b.y - 60, 20); }
        else { b.x = clamp(P.x - P.face * 150, lo, hi); b.face = P.x > b.x ? 1 : -1; b.st = 'wind'; b.move = 'tail'; b.t = 0.35; puff(b.x, b.y - 70, '#ffb070', 22); }
      }
      break;
    case 'leap': case 'stomp': break;
    default: if (b.t <= 0) { b.st = 'walk'; b.t = 1; }
  }
  b.alpha = b.st === 'blinkout' ? clamp(b.t / 0.4, 0, 1) : 1;
  /* touching hurts */
  if (!P.dead && P.inv <= 0 && b.st !== 'blinkout' && b.st !== 'intro') {
    const bb = mobBox(b); const sh = { x0: bb.x0 + 20, x1: bb.x1 - 20, y0: bb.y0 + 20, y1: bb.y1 };
    if (overlap(sh, playerBox())) hurtPlayer(b.atk * (b.st === 'charge' || b.st === 'roll' || b.st === 'bite' ? 1.3 : 0.9), b.x);
  }
}
function chooseBossMove(b, adx, rage) {
  const r = Math.random();
  b.st = 'wind'; b.vx = 0;
  switch (b.ai) {
    case 'beom':
      if (adx < 220 && r < 0.35) { b.move = 'swipe'; b.t = 0.4 / rage; }
      else if (r < 0.6) { b.move = 'pounce'; b.t = 0.55 / rage; }
      else if (r < 0.8 || b.key !== 'sangun') { b.move = 'roar'; b.t = 0.7; }
      else { b.move = 'icicles'; b.t = 0.5; }
      break;
    case 'fox':
      if (r < 0.4) { b.move = 'foxfire'; b.t = 0.55 / rage; } else if (r < 0.7) { b.move = 'blink'; b.t = 0.3; } else { b.move = 'tail'; b.t = 0.6 / rage; }
      break;
    case 'wking':
      if (r < 0.35) { b.move = 'roll'; b.t = 0.7 / rage; } else if (r < 0.65) { b.move = 'seeds'; b.t = 0.55; } else { b.move = adx < 260 ? 'club' : 'roll'; b.t = 0.6 / rage; }
      break;
    case 'sorc':
      if (r < 0.4) { b.move = 'talis'; b.t = 0.5 / rage; } else if (r < 0.75) { b.move = 'strike'; b.t = 0.45; } else { b.move = 'blink'; b.t = 0.3; }
      break;
    case 'final':
      if (r < 0.45) { b.move = 'talis'; b.t = 0.55 / rage; } else { b.move = 'strike'; b.t = 0.5; }
      break;
    case 'bul':
      if (r < 0.4) { b.move = 'charge'; b.t = 0.7 / rage; } else if (r < 0.75) { b.move = 'scales'; b.t = 0.55; } else { b.move = 'stomp'; b.t = 0.5; }
      break;
    case 'imugi':
      if (r < 0.35) { b.move = 'bite'; b.t = 0.6 / rage; } else if (r < 0.65) { b.move = 'breath'; b.t = 0.6; } else if (r < 0.85) { b.move = 'tail'; b.t = 0.5; } else { b.move = 'scales'; b.t = 0.5; }
      break;
  }
  if (!b.fly) b.face = P.x > b.x ? 1 : -1;
}
function strikeAt(x, delay, dmg) { G.projs.push({ owner: 'm', kind: 'strike', x, y: G.W.gy, warn: delay, life: delay + 0.4, dmg, t: 0, fall: false, strike: 1 }); }
function bossRelease(b, rage) {
  const k = b.move, dx = P.x - b.x;
  switch (k) {
    case 'swipe': case 'tail': case 'club': {
      if (b.ai === 'imugi') {
        const x = P.x; fxAdd({ kind: 'warnCol', x, y: G.W.gy, w: 140, dur: 0.6 });
        schedule(0.6, () => { fxAdd({ kind: 'tailUp', x, y: G.W.gy, dur: 0.5 }); G.shake = 10; sfx('boom'); if (P && !P.dead && Math.abs(P.x - x) < 80) hurtPlayer(b.atk * 1.2, x); });
        b.st = 'rest'; b.t = 0.9 / rage; break;
      }
      const reach = k === 'tail' ? 300 : k === 'club' ? 260 : 220, both = k === 'tail';
      fxAdd({ kind: 'claw', x: b.x + (both ? 0 : b.face * 90), y: b.y - b.h * 0.45, face: b.face, w: both ? 600 : 260, col: k === 'tail' ? '#ffb070' : '#ffffff', dur: 0.3 });
      if (k === 'club') { slamFx(b.x + b.face * 120, b.y, 200, '#ffe08a'); G.shake = 10; sfx('boom'); }
      else sfx('swing');
      const inRange = both ? Math.abs(dx) < reach : (dx * b.face > -40 && Math.abs(dx) < reach);
      if (inRange && Math.abs(P.y - b.y) < 150) hurtPlayer(b.atk * 1.1, b.x);
      b.st = 'rest'; b.t = 0.6 / rage; break;
    }
    case 'pounce': b.st = 'leap'; b.vy = -880; b.vx = clamp(dx / 0.86, -900, 900); sfx('roar', 0.6); break;
    case 'stomp': b.st = 'stomp'; b.vy = -820; b.vx = clamp(dx / 0.8, -500, 500); break;
    case 'roar':
      sfx('roar'); G.shake = 8; b.rings.push({ x: b.x, r: 40, sp: 620, max: 900, hit: false });
      notice(b.d.name + '의 울음! 뛰어서 피해요'); b.st = 'rest'; b.t = 1.0; break;
    case 'foxfire': case 'talis': {
      const n = rage > 1 ? 7 : 5, kind = k === 'talis' ? 'darkTalis' : 'foxfire';
      for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + (i - (n - 1) / 2) * 0.32;
        G.projs.push({ owner: 'm', kind, col: '#ffb070', x: b.x, y: b.y - b.h * 0.6, vx: Math.cos(a) * 240 + b.face * 120, vy: Math.sin(a) * 260, life: 3.6, dmg: b.atk * 0.8, t: 0, seek: 1.2 });
      }
      sfx('magic'); b.st = 'rest'; b.t = 0.8 / rage; break;
    }
    case 'strike': {
      const n = rage > 1 ? 4 : 3;
      for (let i = 0; i < n; i++) strikeAt(clamp(P.x + (i - (n - 1) / 2) * 150 + rand(-30, 30), 60, G.W.w - 60), 0.8 + i * 0.12, b.atk * 1.1);
      sfx('magic'); b.st = 'rest'; b.t = 1.0 / rage; break;
    }
    case 'blink': b.st = 'blinkout'; b.t = 0.4; puff(b.x, b.y - 70, '#ffb070', 22); break;
    case 'charge': b.st = 'charge'; b.vx = b.face * 760 * rage; b.t = 2.2; sfx('roar', 0.6); break;
    case 'roll': b.st = 'roll'; b.bounced = false; b.vx = b.face * 720 * rage; b.t = 3.2; sfx('roar', 0.5); break;
    case 'seeds': {
      const n = rage > 1 ? 9 : 7;
      for (let i = 0; i < n; i++) G.projs.push({ owner: 'm', kind: 'seed', x: b.x + b.face * 30, y: b.y - b.h * 0.75, vx: b.face * rand(120, 520), vy: rand(-720, -420), grav: 1500, life: 2.4, dmg: b.atk * 0.7, t: 0 });
      sfx('swing'); b.st = 'rest'; b.t = 0.9 / rage; break;
    }
    case 'scales': case 'icicles': {
      const n = rage > 1 ? 10 : 7;
      for (let i = 0; i < n; i++) {
        const x = clamp(P.x + (i - (n - 1) / 2) * 120 + rand(-30, 30), 60, G.W.w - 60);
        G.projs.push({ owner: 'm', kind: k === 'icicles' ? 'icicle' : 'spike', x, y: -60 - rand(0, 200), vx: 0, vy: 0, warn: 0.85 + i * 0.05, life: 4, dmg: b.atk * 0.9, t: 0, fall: true });
      }
      sfx('swing'); b.st = 'rest'; b.t = 1.1 / rage; break;
    }
    case 'bite': b.st = 'bite'; b.bt = 0; b.sx = b.x; b.sy = b.y; b.biteX = clamp(P.x, 80, G.W.w - 80); b.biteY = P.y - 20; sfx('roar', 0.7); break;
    case 'breath': {
      for (let i = 0; i < 12; i++) schedule(i * 0.06, () => { const a = Math.atan2((P.y - 40) - (b.y - 20), P.x - b.x) + rand(-0.18, 0.18); G.projs.push({ owner: 'm', kind: 'inkball', x: b.x + b.face * 50, y: b.y - 10, vx: Math.cos(a) * 520, vy: Math.sin(a) * 520, life: 2.4, dmg: b.atk * 0.55, t: 0 }); });
      sfx('magic'); b.st = 'rest'; b.t = 1.1 / rage; break;
    }
    default: b.st = 'rest'; b.t = 0.6;
  }
}

/* ================= drops ================= */
function rollRar(boss) {
  const r = Math.random() * 100;
  if (boss) return r < 4 ? 4 : r < 30 ? 3 : 2;
  return r < 0.15 ? 4 : r < 1.6 ? 3 : r < 8 ? 2 : r < 30 ? 1 : 0;
}
function addDrop(kind, x, y, data) {
  G.drops.push(Object.assign({ kind, x, y, vx: rand(-110, 110), vy: rand(-520, -380), on: null, t: 0, bob: Math.random() * 9 }, data));
}
function dropLoot(m) {
  const x = m.x, y = m.y - m.h * 0.5, mul = m.boss ? 1 : 1;
  if (m.boss) {
    for (let i = 0; i < 6; i++) addDrop('coin', x, y, { n: irand(m.lv * 12, m.lv * 20) });
    addDrop('item', x, y, { item: { t: 'etc', id: m.d.etc, n: 1 } });
    const qi = m.d.quest;
    if (qi && !hasItem('etc', qi) && questWantsItem(qi)) addDrop('item', x, y, { item: { t: 'etc', id: qi, n: 1 }, vy: -360, vx: 0, keep: true });
    for (let i = 0; i < 2; i++) addDrop('item', x, y, { item: makeEquip(pick(EQ_SLOTS), clamp(m.lv - 2, 1, MAXLV), rollRar(true), curGroup() && Math.random() < 0.8 ? curGroup() : pick(GROUP_ORDER)) });
    addDrop('item', x, y, { item: { t: 'use', id: pick(['s10w', 's10a', 's60w', 's60a']), n: 1 } });
    addDrop('item', x, y, { item: { t: 'use', id: m.lv > 25 ? 'insam' : 'gukbap', n: 5 } });
    return;
  }
  const dm = dropMul();
  if (chance(Math.min(0.95, 0.72 * dm))) addDrop('coin', x, y, { n: Math.round(irand(m.lv * 2, m.lv * 4) * mul) });
  if (chance(0.42 * dm) && m.d.etc) addDrop('item', x, y, { item: { t: 'etc', id: m.d.etc, n: 1 } });
  if (chance(0.06 * dm)) { const tier = m.lv >= 25 ? 2 : m.lv >= 10 ? 1 : 0; addDrop('item', x, y, { item: { t: 'use', id: chance(0.55) ? HP_POTS[tier] : MP_POTS[tier], n: 1 } }); }
  if (chance(0.035 * dm)) addDrop('item', x, y, { item: makeEquip(pick(EQ_SLOTS), clamp(m.lv + irand(-2, 1), 1, MAXLV), rollRar(false), curGroup() && chance(0.7) ? curGroup() : chance(0.25) ? null : pick(GROUP_ORDER)) });
  if (chance(0.012 * dm)) addDrop('item', x, y, { item: { t: 'use', id: pick(['s100w', 's100a', 's60w', 's60a', 's10w', 's10a']), n: 1 } });
}
function updateDrops(dt) {
  const plats = G.W.plats;
  for (const d of G.drops) {
    d.t += dt; d.bob += dt;
    if (!d.on) {
      const py = d.y; d.vy = Math.min(d.vy + GRAV * dt, MAXFALL); d.x = clamp(d.x + d.vx * dt, 20, G.W.w - 20); d.y += d.vy * dt;
      if (d.vy > 0) for (const p of plats) if (d.x >= p.x && d.x <= p.x + p.w && py <= p.y && d.y >= p.y) { d.y = p.y; d.on = p; d.vx = 0; break; }
      if (d.y > G.W.gy) { d.y = G.W.gy; d.on = plats[0]; }
    }
    if (P && !P.dead && d.t > 0.45) {
      const dx = P.x - d.x, dy = (P.y - 30) - (d.y - 14), dist = Math.hypot(dx, dy);
      const pet = S.flags && S.flags.pet;
      if (pet && dist < 340) { d.x += dx * Math.min(1, dt * 7); d.y += dy * Math.min(1, dt * 7); }
      else if (dist < 110 && d.on) { d.x += dx * Math.min(1, dt * 9); if (Math.abs(dy) < 50) d.y += 0; }
      if (dist < 42) tryPick(d);
    }
  }
  G.drops = G.drops.filter(d => !d.gone && (d.t < 90 || d.keep));
}
function tryPick(d) {
  if (d.kind === 'coin') { S.coins += d.n; onCoins(d.n); d.gone = true; sfx('coin'); feed('엽전 +' + fmtN(d.n), '#ffd36b'); return; }
  const it = d.item;
  if (!bagAdd(it)) { if (!d.warned) { d.warned = true; notice('가방이 가득 찼어요'); } return; }
  d.gone = true; sfx('pick');
  const nm = itemName(it);
  feed(nm + (it.n > 1 ? ' ×' + it.n : '') + ' 얻음', it.t === 'eq' ? RAR[it.rar].col : '#f4ecda');
  if (it.t === 'etc' && ETC[it.id].quest) banner(ETC[it.id].name, '퀘스트 물건을 얻었어요');
  refreshQuestUI();
}


/* ================= character data ================= */
let UID = Date.now() % 1e6;
const uid = () => 'i' + (++UID).toString(36) + irand(10, 99);
function newChar(name, look) {
  /* 나그네 starts with nothing: 등거리와 잠방이, bare feet, bare hands */
  return { name, look, lv: 1, exp: 0, job: 'nagne', sp: 0, sk: { pebble: 1 }, hp: 999, mp: 999, coins: 0,
    inv: { eq: [], use: [{ t: 'use', id: 'makgeolli', n: 3 }], etc: [] }, eq: { wpn: null, hat: null, top: null, shoe: null, acc: null },
    q: {}, flags: {}, map: 'dohwa', home: 'dohwa', x: null, y: null, visited: { dohwa: 1 }, kills: 0, created: Date.now(), play: 0 };
}
const curJob = () => JOBS[S.job];
const curGroup = () => curJob().group;
function makeEquip(slot, ilv, rar, grp, forceLook) {
  const tier = tierOf(ilv), mul = RAR[rar].mul;
  const it = { t: 'eq', uid: uid(), slot, ilv: ILV[tier], rar, st: {}, opt: {}, en: {}, slots: RAR[rar].slots, up: 0 };
  if (slot === 'wpn') {
    it.grp = grp || null;
    const [look, name] = WPN_LOOKS[grp || 'none'][tier];
    it.look = forceLook || look; it.name = forceLook ? (WPN_LOOKS.none.find(w => w[0] === forceLook) || [0, name])[1] : name;
    it.st.atk = Math.round((7 + it.ilv * 1.75) * mul * (grp ? 1 : 0.8));
  } else if (slot === 'hat') {
    it.look = forceLook || pick(HAT_BY_TIER[tier]); it.name = LOOK_NAME[it.look];
    it.st.def = Math.round((2 + it.ilv * 0.5) * mul); it.st.hp = Math.round((10 + it.ilv * 6) * mul);
  } else if (slot === 'top') {
    it.look = forceLook || pick(TOP_BY_TIER[tier]); it.name = LOOK_NAME[it.look];
    it.st.def = Math.round((4 + it.ilv * 0.9) * mul); it.st.hp = Math.round((6 + it.ilv * 3) * mul);
  } else if (slot === 'shoe') {
    const L = SHOE_BY_TIER[tier]; it.look = forceLook || L[0]; it.name = (SHOE_BY_TIER.find(s => s[0] === it.look) || L)[1];
    it.st.def = Math.round((1 + it.ilv * 0.35) * mul); it.st.spdP = 2 + tier * 2 + rar;
  } else {
    const L = ACC_BY_TIER[tier]; it.look = L[0]; it.name = L[1];
    it.st.mp = Math.round((10 + it.ilv * 5) * mul); it.st.crit = 1 + tier;
  }
  const keys = Object.keys(OPT);
  for (let i = 0; i < Math.min(3, rar); i++) {
    const k = pick(keys), o = OPT[k];
    const v = Math.round(rand(o.r[0], o.r[1]) + (o.lv ? o.lv * it.ilv : 0));
    it.opt[k] = (it.opt[k] || 0) + v;
  }
  return it;
}
function itemName(it) {
  if (it.t === 'eq') return it.name + (it.up ? ' +' + it.up : '');
  if (it.t === 'use') return USE[it.id].name;
  return ETC[it.id].name;
}
function itemPrice(it) {
  if (it.t === 'eq') return Math.round((12 + it.ilv * 9) * RAR[it.rar].mul * (it.slot === 'wpn' ? 1.4 : 1));
  if (it.t === 'use') return Math.max(1, Math.floor((USE[it.id].price || 120) / 2));
  return ETC[it.id].price;
}
const BAG_CAP = 40;
function bagAdd(it) {
  const tab = S.inv[it.t];
  if (it.t === 'eq') { if (tab.length >= BAG_CAP) return false; tab.push(it); return true; }
  const st = tab.find(x => x.id === it.id);
  if (st) { st.n = Math.min(9999, st.n + it.n); return true; }
  if (tab.length >= BAG_CAP) return false;
  tab.push({ t: it.t, id: it.id, n: it.n }); return true;
}
function countItem(t, id) { const x = S.inv[t].find(a => a.id === id); return x ? x.n : 0; }
const hasItem = (t, id) => countItem(t, id) > 0;
function takeItem(t, id, n) {
  const x = S.inv[t].find(a => a.id === id); if (!x || x.n < n) return false;
  x.n -= n; if (x.n <= 0) S.inv[t] = S.inv[t].filter(a => a !== x); return true;
}
function canEquip(it) {
  if (it.t !== 'eq') return '장비가 아니에요';
  if (S.lv < it.ilv) return 'Lv.' + it.ilv + '부터 쓸 수 있어요';
  if (it.slot === 'wpn' && it.grp && it.grp !== curGroup()) return GROUPS[it.grp].name + ' 무기예요';
  return null;
}
function equip(it) {
  const why = canEquip(it); if (why) { notice(why); sfx('deny'); return false; }
  const old = S.eq[it.slot];
  S.inv.eq = S.inv.eq.filter(x => x !== it);
  if (old) S.inv.eq.push(old);
  S.eq[it.slot] = it; sfx('equip'); recalc(); save(); netNow();
  puff(P.x, P.y - 50, '#fff1d6', 8);
  return true;
}
function unequip(slot) {
  const it = S.eq[slot]; if (!it) return;
  if (S.inv.eq.length >= BAG_CAP) { notice('가방이 가득 찼어요'); return; }
  S.eq[slot] = null; S.inv.eq.push(it); sfx('equip'); recalc(); save(); netNow();
}
/* 부적 인챈트: 성공하면 붙고, 실패하면 부적이 타서 재가 된다 */
function enchant(scrollId, it) {
  const U = USE[scrollId];
  if (!U || !U.ench) return;
  if ((U.ench === 'wpn') !== (it.slot === 'wpn')) { notice(U.ench === 'wpn' ? '무기에만 붙일 수 있어요' : '방어구에만 붙일 수 있어요'); sfx('deny'); return null; }
  if (it.slots <= 0) { notice('강화할 수 있는 칸이 남지 않았어요'); sfx('deny'); return null; }
  if (!takeItem('use', scrollId, 1)) return null;
  it.slots--;
  const ok = Math.random() < U.rate;
  onEnchant(ok);
  if (ok) {
    for (const k in U.gain) it.en[k] = (it.en[k] || 0) + U.gain[k];
    it.up = (it.up || 0) + 1;
    sfx('lvup'); burst(P.x, P.y - 60, 30, '#ffe08a', 380, 0.9);
    banner('강화 성공!', itemName(it));
  } else {
    sfx('burn'); FX_ash(P.x, P.y - 70);
    banner('부적이 타 버렸어요', '재만 남았어요. 칸이 하나 줄었어요');
  }
  recalc(); save();
  return ok;
}

/* ================= stats ================= */
let ST = {};
function recalc() {
  const J = curJob(), Gp = GROUPS[J.group] || { hp: 1, mp: 0.8, atk: 1 };
  const s = { atk: 8 + S.lv * 4 * Gp.atk, def: S.lv * 0.8, mhp: 50 + S.lv * 20 * Gp.hp, mmp: 30 + S.lv * 9 * Gp.mp, crit: 5, spdP: 0, atkP: 0, defP: 0, mhpP: 0, mmpP: 0, dr: 0, regen: 0, shadow: 0, jumpP: 0, guard: 0, dj: 0 };
  for (const slot of EQ_SLOTS) {
    const it = S.eq[slot]; if (!it) continue;
    if (slot === 'wpn' && it.grp && it.grp !== J.group) continue;
    for (const src of [it.st, it.opt, it.en || {}]) for (const k in src) s[k === 'hp' ? 'mhp' : k === 'mp' ? 'mmp' : k] += src[k];
  }
  for (const id in S.sk) {
    const sk = SK[id], l = S.sk[id]; if (!sk || !l) continue;
    if (sk.kind === 'passive') { for (const k in sk.st) s[k] += sk.st[k] * l; if (sk.dj) s.dj = 1; }
  }
  if (P) for (const id in (P.buffs || {})) {
    const b = P.buffs[id], sk = SK[id]; if (!sk || !sk.bst) continue;
    for (const k in sk.bst) s[k] += skVal(sk.bst[k], b.l);
  }
  extraStats(s);
  s.atk = Math.round(s.atk * (1 + s.atkP / 100));
  s.def = Math.round(s.def * (1 + s.defP / 100));
  s.mhp = Math.round(s.mhp * (1 + s.mhpP / 100));
  s.mmp = Math.round(s.mmp * (1 + s.mmpP / 100));
  s.crit = Math.min(80, s.crit);
  s.spd = 1 + Math.min(70, s.spdP) / 100;
  s.jump = 1 + Math.min(30, s.jumpP) / 100;
  s.guard = Math.min(80, s.guard);
  ST = s;
  S.hp = Math.min(S.hp, s.mhp); S.mp = Math.min(S.mp, s.mmp);
}

/* ================= skills on keys ================= */
function knownSkills() {
  const out = [];
  for (const jid of ['nagne', S.job === 'nagne' ? null : S.job]) if (jid) for (const id of JOBS[jid].skills) out.push({ id, sk: SK[id], tier: JOBS[jid].tier, job: jid });
  return out;
}
const SLOT_KEYS = ['A', 'S', 'D', 'F', 'G'];
function hotbar() {
  /* the 나그네 keeps the three road skills; after 전직 the job's actives take the keys in order */
  if (S.job === 'nagne') return ['pebble', 'gourd', 'chukji'];
  return JOBS[S.job].skills.filter(id => isActive(SK[id])).slice(0, 5);
}
function skillOpen(sk) { return S.lv >= (sk.req || 1); }
/* a 나그네 skill can still be used after 전직 from the skill window: keep 호리병 on Q? no, on its own: nothing */

/* ================= experience ================= */
function gainExp(n, quiet) {
  if (S.lv >= MAXLV) return;
  S.exp += Math.round(n);
  if (!quiet) feed('경험치 +' + fmtN(n), '#bfe8ff');
  let ups = 0;
  while (S.lv < MAXLV && S.exp >= expNeed(S.lv)) {
    S.exp -= expNeed(S.lv); S.lv++; ups++;
    S.sp += curJob().tier > 0 ? SP_PER_LV : (S.lv <= ADV_LV ? SP_BEGIN : 0);
  }
  if (ups) {
    recalc(); S.hp = ST.mhp; S.mp = ST.mmp;
    sfx('lvup'); P.lvT = 2.2;
    fxAdd({ kind: 'lvup', x: P.x, y: P.y, dur: 2.2 });
    burst(P.x, P.y - 50, 36, '#ffe08a', 420, 1.1);
    let sub = '체력과 기력이 가득 찼어요';
    const newSk = curJob().tier > 0 ? JOBS[S.job].skills.filter(id => SK[id].req === S.lv) : [];
    if (curJob().tier === 0 && S.lv >= ADV_LV) sub = '전직할 수 있어요. 네 스승 가운데 하나를 찾아가요';
    else if (newSk.length) sub = '새 스킬이 열렸어요 · ' + newSk.map(id => SK[id].name).join(', ');
    else if (S.sp > 0) sub = '스킬 포인트를 얻었어요 (K)';
    banner('레벨 업! Lv.' + S.lv, sub);
    chatSys(S.name + '님이 ' + josa('Lv.' + S.lv, '이', '가') + ' 되었어요');
    netNow(); refreshQuestUI(); onLevelUp();
  }
  save();
}

/* ================= hurting the player ================= */
function hurtPlayer(raw, fromX) {
  if (!P || P.dead || P.inv > 0 || P.safeT > 0 || G.mode !== 'play' || G.fade) return;
  if (MAPS[G.map].type === 'town') return;
  let d = raw * rand(0.9, 1.1) - ST.def * 0.6;
  d = Math.max(1, Math.round(d * (1 - Math.min(60, ST.dr) / 100)));
  if (ST.guard > 0 && S.mp > 0) { const a = Math.min(Math.floor(S.mp), Math.round(d * ST.guard / 100)); S.mp -= a; d -= a; if (a) numAdd(P.x + 20, P.y - PH - 26, a, 'mp'); }
  S.hp -= d;
  numAdd(P.x, P.y - PH - 6, d, 'me');
  sfx('hurt'); P.flash = 0.16; P.inv = 1.25; P.hitT = 0.26; G.shake = Math.max(G.shake, 5); G.hurtT = 0.35;
  hitStop(0.06, true);
  const dir = P.x >= fromX ? 1 : -1;
  if (P.climb) P.climb = null;
  P.vx = dir * 190; P.vy = -230; P.on = null; P.atkT = 0; P.dash = null; P.leap = null;
  if (S.hp <= 0) { S.hp = 0; die(); }
}
function die() {
  P.dead = true; P.deadT = 0; P.vx = 0; sfx('die'); onDie();
  setTimeout(() => { if (P && P.dead) { $('dead').hidden = false; const pen = deathPenalty(true); $('deadMsg').textContent = '마지막으로 손을 얹은 ' + MAPS[S.home || 'dohwa'].name + ' 장승 앞에서 다시 일어나요.' + (pen ? ' 경험치를 조금 잃어요 (' + fmtN(pen) + ')' : ''); } }, 1100);
}
function deathPenalty(peek) {
  if (S.lv >= MAXLV || S.lv < 5) return 0;
  const lose = Math.min(S.exp, Math.round(expNeed(S.lv) * 0.04));
  if (!peek) S.exp -= lose;
  return lose;
}
function revive() {
  deathPenalty(false);
  $('dead').hidden = true;
  P.dead = false; P.inv = 3; S.hp = Math.round(ST.mhp * 0.5); S.mp = Math.max(S.mp, Math.round(ST.mmp * 0.3));
  goMap(S.home || 'dohwa', null, { spawn: true });
}

/* ================= damage on monsters ================= */
function critRoll() { return Math.random() * 100 < ST.crit; }
/* hit-stop: the world holds still for a few frames when a blow lands, so it reads as heavy.
   a short cool-down keeps multi-hit skills from stuttering */
function hitStop(t, force) {
  if (!force && G.hsCd > 0) return;
  G.hitstop = Math.max(G.hitstop || 0, t); G.hsCd = t + 0.16;
}
function damageMob(m, pct, o) {
  if (!m || m.dead) return 0;
  o = o || {};
  if (m.shield) { numAdd(m.x, m.y - m.h - 34, 0, 'block'); spark(m.x, m.y - m.h * 0.5, '#ffe08a'); return 0; }
  const crit = critRoll();
  let d = ST.atk * pct / 100 * rand(0.88, 1.0) * (crit ? 1.6 : 1);
  if (m.boss && m.heat > 0) d *= 1.3;
  d = Math.max(1, Math.round(d - m.def));
  m.hp -= d; m.flash = 0.1; m.hpT = 4; m.aggro = 10; m.hitK = 1;
  const hdir = o.dir || (m.x >= P.x ? 1 : -1);
  if (m.d.grow && !m.boss) { m.grow = Math.min(1.7, (m.grow || 1) + 0.08); m.h = m.d.h * m.grow; m.atk = Math.round(m.baseAtk * (0.7 + m.grow * 0.3)); }
  numAdd(m.x + rand(-6, 6), m.y - m.h - 34 - (o.stack || 0) * 30 + (m.ai === 'fly' ? Math.sin(m.bob * 3) * 5 : 0), d, crit ? 'crit' : 'hit');
  if (o.stun && !m.boss) m.stun = Math.max(m.stun, o.stun);
  if (!m.boss && o.kb !== 0) {
    /* knocked back and, if light, popped off the ground a little */
    const heavy = m.h > 95 || m.d.defMul, kb = o.kb || 180;
    m.vx = hdir * kb * (heavy ? 0.5 : 1); m.kb = 0.22;
    if (m.ai !== 'fly' && !heavy && m.vy === 0 && kb >= 200) m.vy = -(o.fin ? 320 : 170);
  }
  if (!o.quiet) sfx(crit ? 'crit' : 'hit', 0.7);
  inkHit(m.x + rand(-10, 10), m.y - m.h * 0.55, hdir, crit);
  if (!o.quiet || crit) {
    const hx = o.hx != null ? o.hx : m.x - hdir * Math.min(m.wpx, 40) * 0.6, hy = o.hy != null ? o.hy : m.y - m.h * 0.55;
    fxAdd({ kind: 'impact', x: hx, y: hy, face: hdir, crit, big: o.fin, dur: crit || o.fin ? 0.2 : 0.15 });
  }
  if (!o.echo && !o.sum && !o.quiet && !o.stack) hitStop(m.boss ? 0.03 : crit ? 0.075 : o.fin ? 0.07 : 0.045);
  if (o.exec && !m.boss && m.hp / m.mhp < o.exec) m.hp = 0;
  if (m.hp <= 0) killMob(m);
  if (ST.shadow > 0 && !o.echo && !o.sum) G.echoes.push({ t: 0.13, m, pct: pct * ST.shadow / 100, stack: (o.stack || 0) + 1 });
  return d;
}
function killMob(m) {
  if (m.dead) return;
  if (m.boss && m.phaseNext) { m.phaseNext(); return; }
  m.dead = true; m.dieT = 0; m.hp = 0;
  if (!m.boss) hitStop(0.06, true);
  S.kills++;
  sfx('mobdie', 0.8);
  inkBurst(m.x, m.y - m.h * 0.45, m.boss ? 40 : 14);
  const gap = m.lv - S.lv;
  const ex = m.exp * (gap < -10 ? 0.4 : gap < -5 ? 0.75 : 1);
  if (!m.add) dropLoot(m);
  gainExp(Math.round(ex * onKill(m)));
  questKill(m);
  if (m.boss) {
    G.bossDead = G.t;
    banner(josa(m.d.name, '을', '를') + ' 물리쳤어요!', '전리품을 주워요');
    chatSys(S.name + '님이 ' + josa(m.d.name, '을', '를') + ' 물리쳤어요');
    G.shake = 16; sfx('boom');
    for (let i = 0; i < 4; i++) setTimeout(() => burst(m.x + rand(-80, 80), m.y - rand(40, 140), 30, pick(['#ffe08a', '#ff8a5a', '#fff']), 500, 1), i * 160);
  }
}

/* ================= attacking ================= */
function targets() { return G.boss && !G.boss.dead ? G.mobs.concat([G.boss]) : G.mobs; }
function boxAhead(w, h, ox, oy) {
  const cx = P.x + P.face * (ox || 0);
  const x0 = P.face > 0 ? cx - 20 : cx - w + 20, x1 = P.face > 0 ? cx + w - 20 : cx + 20;
  const yMid = P.y - 44 + (oy || 0);
  return { x0, x1, y0: yMid - h / 2, y1: yMid + h / 2 };
}
function boxAround(w, h, ox, oy) {
  const cx = P.x + P.face * (ox || 0), yMid = P.y - 44 + (oy || 0);
  return { x0: cx - w / 2, x1: cx + w / 2, y0: yMid - h / 2, y1: yMid + h / 2 };
}
function mobsIn(box, n) {
  const all = targets().filter(m => !m.dead && m.appear <= 0 && overlap(mobBox(m), box));
  all.sort((a, b) => Math.abs(a.x - P.x) - Math.abs(b.x - P.x));
  return all.slice(0, n);
}
function nearestMobs(range, n, fromX, fromY) {
  fromX = fromX == null ? P.x : fromX; fromY = fromY == null ? P.y - 40 : fromY;
  const all = targets().filter(m => !m.dead && m.appear <= 0 && Math.abs(m.x - fromX) < range && Math.abs((m.y - m.h / 2) - fromY) < range * 0.6);
  all.sort((a, b) => Math.hypot(a.x - fromX, a.y - fromY) - Math.hypot(b.x - fromX, b.y - fromY));
  return all.slice(0, n);
}
function hitMany(list, pct, hits, o) {
  list.forEach((m, i) => {
    for (let k = 0; k < hits; k++) {
      if (k === 0) damageMob(m, pct, Object.assign({ stack: 0 }, o, { quiet: i > 0 }));
      else G.echoes.push({ t: k * 0.085, m, pct, stack: k, raw: true, o: Object.assign({}, o, { quiet: i > 0 || k % 2 === 1 }) });
    }
  });
}
function canAct() { return P && !P.dead && G.mode === 'play' && !G.busy && !P.climb && P.atkT <= 0 && P.hitT <= 0 && !P.dash && !P.leap; }
/* the plain attack follows the weapon in hand: fists without one */
function basicSpec() {
  const w = S.eq.wpn, J = curJob();
  if (!w || (w.grp && w.grp !== J.group)) return B.fist;
  if (J.tier === 0) return B.staff;
  if (J.group === 'war' && w.look === 'spear') return B.spear;
  return J.basic;
}
function basicAttack() {
  if (!canAct()) return;
  if (MAPS[G.map].type === 'town') { if (!P.townWarn) { P.townWarn = true; notice('마을 안에서는 싸우지 않아요'); } return; }
  const spec = basicSpec();
  doAttack(spec, spec.pct, null);
  return true;
}
function doAttack(spec, pct, sk) {
  /* plain attacks chain 1-2-3: the third one is a heavier finisher */
  let fin = false;
  if (!sk) { P.chain = G.t - (P.chainAt || -9) < spec.dur + 0.5 ? (P.chain || 0) % 3 + 1 : 1; P.chainAt = G.t; fin = P.chain === 3 && spec.kind === 'melee'; }
  P.atkT = spec.dur; P.atkDur = spec.dur; P.pose = 'atk'; P.poseT = 0; P.lastAtk = G.t;
  P.atkStyle = spec.pose || (spec.kind === 'proj' ? 'cast' : 'swing');
  if (P.on) P.vx = 0;
  const col = curJob().col;
  const run = () => {
    if (!P || P.dead) return;
    if (spec.kind === 'melee') {
      const box = boxAhead(spec.w * (fin ? 1.15 : 1), spec.h);
      const list = mobsIn(box, spec.tg + (fin ? 1 : 0));
      slashFx(spec.fx, spec.w * (fin ? 1.3 : 1), spec.h, col);
      if (spec.sfx) sfx(spec.sfx);
      if (fin) { fxAdd({ kind: 'shock', x: P.x + P.face * spec.w * 0.62, y: P.y - 46, face: P.face, col, dur: 0.26 }); if (list.length) G.shake = Math.max(G.shake, 5); }
      if (spec.pull) for (const m of list) if (!m.boss) { m.x = lerp(m.x, P.x + P.face * 60, 0.7); m.stun = Math.max(m.stun, 0.3); }
      hitMany(list, fin ? Math.round(pct * 1.45) : pct, spec.hits || 1, { dir: P.face, col, kb: fin ? 440 : spec.kb, fin });
    } else if (spec.kind === 'proj') {
      const shots = spec.shots || 1;
      for (let s = 0; s < shots; s++) {
        schedule(s * (spec.gap || 0.08), () => {
          if (!P || P.dead) return;
          const count = spec.count || 1;
          for (let c = 0; c < count; c++) {
            const a = count > 1 ? (c - (count - 1) / 2) * (spec.spread || 0.1) : 0;
            fireProj(spec, pct, a, sk);
          }
          if (spec.sfx) sfx(spec.sfx, 0.8);
        });
      }
    }
  };
  schedule(spec.hitT || 0.15, run);
}
function fireProj(spec, pct, ang, sk, from) {
  const sp = spec.speed, dir = from ? from.face : P.face;
  const x = from ? from.x : P.x + dir * 30, y = from ? from.y : P.y - 50;
  const pr = { owner: 'p', kind: spec.proj, x, y, x0: x, vx: Math.cos(ang) * sp * dir, vy: Math.sin(ang) * sp, range: spec.range, pct, tg: spec.tg || 1, hit: new Set(), t: 0,
    col: curJob().col, stun: spec.stun, home: spec.home, lob: spec.lob, r: spec.r, blast: spec.blast, bounce: spec.bounce || 0, kb: spec.kb, life: 3 };
  if (spec.lob) { pr.vx = dir * sp * (spec.arc ? 0.55 : 0.75) * Math.cos(ang); pr.vy = spec.arc ? -880 + ang * 400 : -480; }
  G.projs.push(pr);
  return pr;
}

function useSkill(slotIx) {
  const id = hotbar()[slotIx];
  if (!id) return;
  const sk = SK[id], l = S.sk[id] || 0;
  if (!skillOpen(sk)) { if (!P.lockWarn || G.t - P.lockWarn > 1) { P.lockWarn = G.t; notice(josa(sk.name, '은', '는') + ' Lv.' + sk.req + '에 열려요'); sfx('deny'); } return; }
  if (!l) { if (!P.lockWarn || G.t - P.lockWarn > 1) { P.lockWarn = G.t; notice(josa(sk.name, '은', '는') + ' 아직 배우지 않았어요 (K)'); sfx('deny'); } return; }
  const blinkOk = sk.kind === 'blink' && !P.dead && !P.climb && P.hitT <= 0 && G.mode === 'play' && !G.busy;
  if (!canAct() && !blinkOk) return;
  if (MAPS[G.map].type === 'town' && !['buff', 'heal', 'blink'].includes(sk.kind)) { if (!P.townWarn) { P.townWarn = true; notice('마을 안에서는 싸우지 않아요'); } return; }
  const cd = P.cds[id] || 0; if (cd > 0) return;
  const mp = skMp(sk, l);
  if (S.mp < mp) { notice('기력이 모자라요'); sfx('deny'); return; }
  S.mp -= mp; onSkill(id);
  const scd = skCd(sk, l); if (scd) P.cds[id] = scd;
  const pct = sk.pct ? skPct(sk, l) : 0;
  const col = curJob().col;
  P.castName = sk.name; P.castT = 0.9;
  P.atkStyle = sk.pose || 'cast';
  switch (sk.kind) {
    case 'melee': case 'proj': doAttack(sk, pct, sk); P.atkStyle = sk.pose || P.atkStyle; break;
    case 'aoe': {
      startPose(sk.dur, sk.pose);
      schedule(sk.hitT, () => {
        const box = boxAround(sk.w, sk.h, sk.ox, sk.oy);
        bigFx(sk.fx, box, col, sk);
        if (sk.sfx) sfx(sk.sfx);
        hitMany(mobsIn(box, sk.tg), pct, sk.hits, { dir: P.face, col, exec: sk.exec });
        if (sk.w > 600) G.shake = Math.max(G.shake, 9);
      });
      break;
    }
    case 'mapwide': {
      startPose(sk.dur, sk.pose);
      schedule(sk.hitT, () => {
        const list = targets().filter(m => !m.dead && m.appear <= 0).slice(0, sk.tg);
        fxAdd({ kind: 'clones', x: G.camX + VW / 2, y: P.y, w: VW, dur: 0.9, face: P.face, gy: P.y });
        for (const m of list) fxAdd({ kind: 'cloneHit', x: m.x, y: m.y, h: m.h, face: m.x > P.x ? -1 : 1, dur: 0.5 });
        sfx('swing'); G.shake = Math.max(G.shake, 6);
        hitMany(list, pct, sk.hits, { col, kb: 120 });
      });
      break;
    }
    case 'pull': {
      startPose(sk.dur, sk.pose);
      const list = nearestMobs(sk.range, sk.tg).filter(m => !m.boss);
      for (const m of list) { fxAdd({ kind: 'chainPull', x: m.x, y: m.y - m.h * 0.5, x2: P.x + P.face * 30, y2: P.y - 46, dur: 0.35 }); }
      schedule(0.18, () => list.forEach((m, i) => { if (m.dead) return; m.x = clamp(P.x + P.face * (50 + (i % 4) * 22), 20, G.W.w - 20); if (m.ai !== 'fly' && P.on) { m.plat = P.on; m.y = P.on.y; m.vy = 0; } else if (m.ai === 'fly') { m.y = P.y - 10; } m.stun = Math.max(m.stun, 0.7); }));
      schedule(sk.hitT, () => { sfx('magic'); hitMany(list.filter(m => !m.dead), pct, sk.hits, { col, kb: 0 }); fxAdd({ kind: 'darkCircle', x: P.x + P.face * 70, y: P.y - 44, w: 260, h: 120, gy: P.y, col, dur: 0.45 }); });
      break;
    }
    case 'smite': {
      startPose(sk.dur, sk.pose);
      schedule(sk.hitT, () => {
        const list = nearestMobs(sk.range, sk.tg);
        for (const m of list) fxAdd({ kind: sk.fx, x: m.x, y: m.y, h: m.h, col: sk.col, dur: 0.45 });
        if (sk.sfx) sfx(sk.sfx);
        hitMany(list, pct, sk.hits, { col: sk.col, kb: 60 });
        if (!list.length) fxAdd({ kind: sk.fx, x: P.x + P.face * 200, y: P.y, h: 80, col: sk.col, dur: 0.45 });
      });
      break;
    }
    case 'dash': {
      startPose(sk.dur, sk.pose);
      sfx('swing');
      P.dash = { t: 0, dur: 0.22, from: P.x, to: clamp(P.x + P.face * sk.dist, 30, G.W.w - 30), hit: new Set(), sk, pct, col };
      P.inv = Math.max(P.inv, 0.4);
      break;
    }
    case 'blink': {
      const from = P.x; P.x = clamp(P.x + P.face * sk.dist, 20, G.W.w - 20);
      if (P.on && !P.on.ground && (P.x < P.on.x || P.x > P.on.x + P.on.w)) { P.on = null; P.vy = 0; }
      puff(from, P.y - 40, '#f4f4ff', 14); puff(P.x, P.y - 40, '#f4f4ff', 14); cloudPuff(from, P.y); cloudPuff(P.x, P.y);
      P.inv = Math.max(P.inv, 0.3); sfx('magic'); P.castT = 0.5;
      break;
    }
    case 'leapshot': {
      startPose(sk.dur, 'spin');
      P.on = null; P.climb = null; P.vy = -820 * ST.jump; sfx('jump');
      for (let i = 0; i < sk.n; i++) schedule(0.12 + i * 0.08, () => { if (!P || P.dead) return; fireProj({ proj: 'arrow', speed: 900, range: 700, tg: 1, home: true }, pct, 0.5 - i * 0.25, sk); sfx('bow', 0.6); });
      break;
    }
    case 'buff': {
      startPose(0.45, 'cast');
      P.buffs[id] = { t: sk.bdur, l };
      recalc();
      sfx(sk.sfx || 'buff');
      fxAdd({ kind: 'buffUp', x: P.x, y: P.y, col, dur: 0.9 });
      feed(sk.name + ' (' + sk.bdur + '초)', col);
      break;
    }
    case 'heal': {
      startPose(0.6, 'drink');
      const v = Math.round(ST.mhp * skVal(sk.v, l) / 100), v2 = Math.round(ST.mmp * skVal(sk.v2 || [0, 0], l) / 100);
      S.hp = Math.min(ST.mhp, S.hp + v); S.mp = Math.min(ST.mmp, S.mp + v2);
      numAdd(P.x, P.y - PH - 6, v, 'heal'); if (v2) numAdd(P.x + 26, P.y - PH - 26, v2, 'mp');
      sfx(sk.sfx || 'heal'); fxAdd({ kind: 'healRing', x: P.x, y: P.y, col: '#fff1b0', dur: 0.8 });
      break;
    }
    case 'summon': {
      startPose(0.5, 'cast');
      sfx(sk.sfx || 'buff');
      summon(sk, l, pct);
      break;
    }
  }
  save(true);
  return true;
}
function startPose(dur, style) { P.atkT = dur; P.atkDur = dur; P.pose = 'cast'; P.poseT = 0; P.atkStyle = style || 'cast'; if (P.on) P.vx = 0; }

/* summons fight beside you for a while */
function summon(sk, l, pct) {
  const col = curJob().col;
  G.sums = G.sums.filter(s => s.kind !== sk.sum);
  const dur = skVal(sk.sdur, l);
  if (sk.sum === 'ghosts') for (let i = 0; i < sk.n; i++) G.sums.push({ kind: 'ghosts', off: i === 0 ? -70 : 70, x: P.x, y: P.y, face: P.face, t: 0, dur, cd: 0.4 + i * 0.4, pct, sk, atk: 0, bob: Math.random() * 9 });
  if (sk.sum === 'spirit') G.sums.push({ kind: 'spirit', off: -46, x: P.x, y: P.y - 90, face: P.face, t: 0, dur, cd: 0.4, pct, sk });
  if (sk.sum === 'cart') G.sums.push({ kind: 'cart', x: P.x - P.face * 40, y: P.on ? P.on.y : G.W.gy, face: P.face, t: 0, dur, cd: 0.3, pct, sk, fire: 0, fixed: 1 });
  if (sk.sum === 'jangun') G.sums.push({ kind: 'jangun', x: P.x - P.face * 60, y: P.on ? P.on.y : G.W.gy, face: P.face, t: 0, dur, cd: 0.6, pct, sk, slam: 0, fixed: 1 });
  fxAdd({ kind: 'buffUp', x: P.x, y: P.y, col, dur: 0.9 });
}
function updateSummons(dt) {
  for (const s of G.sums) {
    s.t += dt; s.cd -= dt; if (s.atk > 0) s.atk -= dt; if (s.fire > 0) s.fire -= dt * 3; if (s.slam > 0) s.slam -= dt * 2;
    if (!s.fixed) {
      const tx = P.x + (s.off || 0) * -P.face, ty = s.kind === 'spirit' ? P.y - 96 + Math.sin(s.t * 3) * 8 : (P.on ? P.on.y : P.y);
      s.x = lerp(s.x, tx, Math.min(1, dt * 4)); s.y = lerp(s.y, ty, Math.min(1, dt * 6));
      if (s.kind === 'spirit') s.face = P.face;
    }
    if (s.cd > 0) continue;
    s.cd = s.sk.every;
    if (s.kind === 'ghosts') {
      const list = nearestMobs(300, s.sk.tg, s.x, s.y - 40);
      if (list.length) { s.face = list[0].x > s.x ? 1 : -1; s.atk = 0.3; s.x = lerp(s.x, list[0].x, 0.5); fxAdd({ kind: 'claw3', x: list[0].x, y: list[0].y - list[0].h * 0.5, face: s.face, w: 90, col: '#9fc6ff', dur: 0.2 }); hitMany(list, s.pct, 1, { dir: s.face, col: '#9fc6ff', sum: true }); sfx('swing', 0.4); }
    } else if (s.kind === 'spirit') {
      const tg = nearestMobs(560, 1, s.x, s.y)[0];
      if (tg) { const a = Math.atan2((tg.y - tg.h / 2) - s.y, (tg.x - s.x) * (tg.x >= s.x ? 1 : -1)); fireProj({ proj: 'windArrow', speed: 900, range: 700, tg: 1, home: true }, s.pct, a, s.sk, { x: s.x, y: s.y, face: tg.x >= s.x ? 1 : -1 }); sfx('bow', 0.4); }
    } else if (s.kind === 'cart') {
      const list = nearestMobs(720, s.sk.tg, s.x, s.y - 40);
      if (list.length) {
        s.fire = 1; sfx('gun', 0.5);
        list.slice(0, 3).forEach((m, i) => schedule(i * 0.08, () => { const pr = fireProj({ proj: 'rocket', speed: 700, lob: true, arc: 1, range: 800, tg: s.sk.tg, r: 110 }, s.pct, 0, s.sk, { x: s.x + s.face * 30, y: s.y - 60, face: m.x >= s.x ? 1 : -1 }); pr.vx = (m.x - s.x) / 1.05; pr.vy = -760; }));
      }
    } else if (s.kind === 'jangun') {
      s.slam = 1;
      const box = { x0: s.x - 340, x1: s.x + 340, y0: s.y - 260, y1: s.y + 30 };
      const list = mobsIn(box, s.sk.tg);
      fxAdd({ kind: 'quake', x: s.x + s.face * 80, y: s.y - 40, w: 560, h: 120, gy: s.y, col: '#ffe08a', dur: 0.5 });
      G.shake = Math.max(G.shake, 7); sfx('boom', 0.6);
      if (list.length) hitMany(list, s.pct, 1, { col: '#ffe08a', sum: true, kb: 120 });
    }
  }
  G.sums = G.sums.filter(s => s.t < s.dur);
}

/* dash and leap movement */
function updateMoves(dt) {
  if (P.dash) {
    const d = P.dash; d.t += dt;
    const k = Math.min(1, d.t / d.dur);
    const nx = lerp(d.from, d.to, 1 - Math.pow(1 - k, 2));
    if (P.on && !P.on.ground) P.x = clamp(nx, P.on.x + 4, P.on.x + P.on.w - 4); else P.x = clamp(nx, 20, G.W.w - 20);
    for (const m of targets()) {
      if (m.dead || m.appear > 0 || d.hit.has(m) || d.hit.size >= d.sk.tg) continue;
      if (overlap(mobBox(m), { x0: P.x - 40, x1: P.x + 40, y0: P.y - 90, y1: P.y })) { d.hit.add(m); hitMany([m], d.pct, d.sk.hits, { dir: P.face, kb: 260, col: d.col }); }
    }
    if (Math.random() < 0.8) G.parts.push({ x: P.x - P.face * 10, y: P.y - rand(10, 70), vx: -P.face * rand(30, 90), vy: 0, life: 0.3, t: 0, col: d.col, size: rand(3, 6), grav: 0 });
    if (k >= 1) P.dash = null;
  }
}
function leapLand() { P.leap = null; }

/* regeneration, buffs, cooldowns */
let regenTick = 0;
function updateBuffs(dt) {
  let changed = false;
  for (const id in P.buffs) { P.buffs[id].t -= dt; if (P.buffs[id].t <= 0) { delete P.buffs[id]; changed = true; feed(SK[id].name + ' 끝', '#b3aa98'); } }
  if (changed) recalc();
  for (const id in P.cds) if (P.cds[id] > 0) P.cds[id] -= dt;
  if (ST.regen > 0) {
    regenTick -= dt;
    if (regenTick <= 0) { regenTick = 1; if (S.hp < ST.mhp) S.hp = Math.min(ST.mhp, S.hp + Math.round(ST.mhp * ST.regen / 100)); }
  }
  P.natT = (P.natT || 0) - dt;
  if (P.natT <= 0) {
    const town = MAPS[G.map].type === 'town';
    P.natT = town ? 2 : 6;
    S.hp = Math.min(ST.mhp, S.hp + Math.max(1, Math.round(ST.mhp * (town ? 0.04 : 0.01))));
    S.mp = Math.min(ST.mmp, S.mp + Math.max(1, Math.round(ST.mmp * (town ? 0.04 : 0.015))));
  }
}
function updateEchoes(dt) {
  for (const e of G.echoes) {
    e.t -= dt;
    if (e.t <= 0 && !e.done) { e.done = true; if (e.m && !e.m.dead) damageMob(e.m, e.pct, Object.assign({ stack: e.stack, echo: !e.raw }, e.o || { quiet: true, col: '#9cc6ff' })); }
  }
  G.echoes = G.echoes.filter(e => !e.done);
}

/* ================= potions ================= */
function quaff(kind) {
  if (!P || P.dead || G.mode !== 'play') return;
  const list = kind === 'hp' ? HP_POTS : MP_POTS;
  const id = list.find(x => hasItem('use', x));
  if (!id) { notice(kind === 'hp' ? '체력 회복 음식이 없어요' : '기력 회복 음료가 없어요'); sfx('deny'); return; }
  useItem(id);
}
function useItem(id) {
  const U = USE[id];
  if (useItemX(id)) return;
  if (U.ench) { openEnchant(id); return; }
  if (!takeItem('use', id, 1)) return;
  if (U.hp) { S.hp = Math.min(ST.mhp, S.hp + U.hp); numAdd(P.x, P.y - PH - 6, U.hp, 'heal'); }
  if (U.mp) { S.mp = Math.min(ST.mmp, S.mp + U.mp); numAdd(P.x, P.y - PH - 6, U.mp, 'mp'); }
  if (U.hp || U.mp) onPotion();
  if (U.town) goMap(S.home || 'dohwa', null, { spawn: true });
  sfx('potion');
  save(true);
}

/* ================= 전직 ================= */
function advanceTo(jid) {
  const J = JOBS[jid];
  const late = Math.max(0, S.lv - ADV_LV);
  S.job = jid;
  S.sp += 1 + late * SP_PER_LV;
  const w = makeEquip('wpn', 10, 1, J.group, jid === 'chuckho' ? 'flail' : null); bagAdd(w); equip(w);
  for (const id of J.skills) if (S.sk[id] == null) S.sk[id] = 0;
  recalc(); S.hp = ST.mhp; S.mp = ST.mmp;
  questAdv();
  sfx('lvup'); fxAdd({ kind: 'lvup', x: P.x, y: P.y, dur: 2.4, col: J.col });
  burst(P.x, P.y - 60, 50, J.col, 520, 1.2);
  banner(J.name + ' 전직!', J.desc);
  chatSys(S.name + '님이 ' + josa(J.name, '으로', '로') + ' 전직했어요');
  onAdvance();
  save(); netNow(); refreshHud(true);
}


/* ================= quests ================= */
const npcMatch = (a, b) => a === b;
const qOf = id => S.q[id] || null;
const qDone = id => !!(S.q[id] && S.q[id].st === 'done');
function qAvail(q) {
  if (S.q[q.id]) return false;
  if (S.lv < q.lv) return false;
  if (q.max && S.lv > q.max) return false;
  if (q.req && !qDone(q.req)) return false;
  return true;
}
const qOn = q => !!(S.q[q.id] && S.q[q.id].st === 'on');
const qNeed = q => q.type === 'pay' ? q.coins : (q.n || 1);
function qCount(q) {
  const st = S.q[q.id]; if (!st) return 0;
  switch (q.type) {
    case 'kill': case 'boss': return Math.min(qNeed(q), st.n || 0);
    case 'collect': return Math.min(q.n, countItem('etc', q.item));
    case 'item': return hasItem('etc', q.item) ? 1 : 0;
    case 'adv': return curJob().tier >= 1 ? 1 : 0;
    case 'pay': return Math.min(q.coins, S.coins);
    case 'stat': return clamp((S.stat[q.key] || 0) - (st.base || 0), 0, q.n);
    default: return 1;
  }
}
const qReady = q => qOn(q) && qCount(q) >= qNeed(q);
function qAccept(q) {
  if (!qAvail(q)) return;
  S.q[q.id] = { st: 'on', n: 0, base: q.type === 'stat' ? (S.stat[q.key] || 0) : 0 };
  sfx('quest'); feed('퀘스트 받음 · ' + q.name, '#ffe08a');
  save(); refreshQuestUI();
}
function qGiveUp(q) { if (!qOn(q) || q.main) return; delete S.q[q.id]; save(); refreshQuestUI(); }
function rewardItemName(r) {
  if (r[0] === 'eq') return RAR[r[2]].name + ' ' + (r[3] ? (LOOK_NAME[r[3]] || (WPN_LOOKS.none.find(w => w[0] === r[3]) || [0, EQ_NAME[r[1]]])[1] || (SHOE_BY_TIER.find(w => w[0] === r[3]) || [0, EQ_NAME[r[1]]])[1]) : EQ_NAME[r[1]]);
  if (r[0] === 'wpn') return RAR[r[1]].name + ' 무기';
  return RAR[r[1]].name + ' 장비';
}
function qRewardText(q) {
  const R = q.reward, out = [];
  if (R.exp) out.push('경험치 ' + fmtN(R.exp));
  if (R.coins) out.push('엽전 ' + fmtN(R.coins));
  for (const r of R.items || []) out.push(rewardItemName(r));
  for (const [id, n] of R.use || []) out.push(USE[id].name + ' ' + n + '개');
  if (R.sp) out.push('스킬 포인트 ' + R.sp);
  if (R.flag === 'sotdae') out.push('솟대 이동 공짜');
  if (R.flag === 'pet') out.push('새끼 삽살이 동료');
  return out.join(' · ');
}
function rewardItem(r) {
  const ilv = Math.max(1, S.lv - 1), grp = curGroup();
  if (r[0] === 'eq') return makeEquip(r[1], r[1] === 'wpn' && !r[3] ? S.lv : ilv, r[2], r[1] === 'wpn' && !r[3] ? grp : null, r[3] || null);
  if (r[0] === 'wpn') return makeEquip('wpn', S.lv, r[1], grp);
  const slot = pick(EQ_SLOTS);
  return makeEquip(slot, S.lv, r[1], slot === 'wpn' ? grp : null);
}
function qFinish(q) {
  if (!qReady(q)) return q.type === 'pay' ? '엽전이 ' + fmtN(q.coins - S.coins) + '냥 모자라요' : '아직 다 못 했어요';
  const R = q.reward;
  const nEq = (R.items || []).length, nUse = (R.use || []).filter(([id]) => !hasItem('use', id)).length;
  if (S.inv.eq.length + nEq > BAG_CAP || S.inv.use.length + nUse > BAG_CAP) return '가방을 ' + (nEq + nUse) + '칸 비워 주세요';
  if (q.type === 'collect') takeItem('etc', q.item, q.n);
  if (q.type === 'item') takeItem('etc', q.item, 1);
  if (q.type === 'pay') { S.coins -= q.coins; sfx('coin'); }
  if (q.rep) delete S.q[q.id]; else S.q[q.id].st = 'done';
  S.coins += R.coins || 0;
  for (const [id, n] of R.use || []) bagAdd({ t: 'use', id, n });
  for (const r of R.items || []) { const it = rewardItem(r); bagAdd(it); feed(itemName(it) + ' 얻음', RAR[it.rar].col); }
  if (R.sp) { S.sp += R.sp; feed('스킬 포인트 +' + R.sp + ' (K)', '#ffe08a'); }
  if (R.flag) S.flags[R.flag] = 1;
  sfx('quest');
  feed('퀘스트 완료 · ' + q.name, '#ffd36b');
  onQuestDone(q);
  if (R.exp) gainExp(R.exp);
  if (['jujak', 'cheongryong', 'baekho', 'hyeonmu'].includes(R.flag)) {
    const n = ['jujak', 'cheongryong', 'baekho', 'hyeonmu'].filter(f => S.flags[f]).length;
    const nm = { jujak: '남쪽 주작', cheongryong: '동쪽 청룡', baekho: '서쪽 백호', hyeonmu: '북쪽 현무' }[R.flag];
    setTimeout(() => banner(nm + ' 결계 정화', '사방 결계 ' + n + ' / 4'), 600);
  }
  if (R.flag === 'ending') setTimeout(() => { if (G.mode === 'play') showEnding(); }, 900);
  save(); refreshQuestUI(); refreshHud(true);
  return null;
}
function questKill(m) {
  for (const q of QUESTS) {
    if (!qOn(q)) continue;
    const st = S.q[q.id];
    if (q.type === 'kill' && q.mob === m.key && !m.add) {
      if ((st.n || 0) < q.n) { st.n = (st.n || 0) + 1; if (st.n === q.n) feed('퀘스트 · ' + q.name + ' 다 했어요', '#9fe8cf'); }
    }
    if (q.type === 'boss' && m.boss && q.boss === m.key) { st.n = 1; feed('퀘스트 · ' + q.name + ' 다 했어요', '#9fe8cf'); }
  }
  refreshQuestUI();
}
function questWantsItem(id) { return QUESTS.some(q => q.type === 'item' && q.item === id && !qDone(q.id)); }
function questAdv() { refreshQuestUI(); }

/* quest marks above people: ! new, ? ready, … in progress */
function npcMark(nid) {
  if (QUESTS.some(q => q.end === nid && qReady(q))) return '?';
  const def = NPCS[nid];
  if (def && def.mentor && mentorOffer(def.mentor)) return '!';
  if (QUESTS.some(q => q.npc === nid && qAvail(q))) return '!';
  if (QUESTS.some(q => (q.npc === nid || q.end === nid) && qOn(q))) return '…';
  return null;
}
/* a 나그네 of Lv.10 may take any of the four paths */
function mentorOffer(group) {
  if (curJob().tier !== 0 || S.lv < ADV_LV) return null;
  return JOBS_OF(group);
}


/* ================= canvas ================= */
const cv = $('cv'), ctx = cv.getContext('2d');
let DPR = 1, SCALE = 1;
/* phones with a notch or a home bar: keep the game inside the safe area */
function safeInsets() {
  const el = $('safeProbe'); if (!el) return [0, 0, 0, 0];
  const cs = getComputedStyle(el);
  return [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].map(v => Math.round(parseFloat(v) || 0));
}
function resize() {
  const [iT, iR, iB, iL] = safeInsets();
  const vw = window.innerWidth - iL - iR, vh = window.innerHeight - iT - iB;
  const touch = isTouch();
  const portrait = touch && vh > vw * 1.15;
  document.body.classList.toggle('touch', touch);
  document.body.classList.toggle('portrait', portrait);
  document.body.classList.toggle('short', touch && !portrait && vh < 460);
  const padH = portrait ? Math.round(Math.min(300, vh * 0.38)) : 0;
  const aw = vw, ah = vh - padH;
  VH = 720; VW = Math.round(VH * aw / ah);
  const minW = portrait ? 640 : 900;
  if (VW < minW) { VW = minW; VH = Math.min(1100, Math.round(VW * ah / aw)); }
  VW = Math.min(VW, 1760);
  SCALE = Math.min(aw / VW, ah / VH);
  const cw = Math.round(VW * SCALE), ch = Math.round(VH * SCALE);
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = Math.round(cw * DPR); cv.height = Math.round(ch * DPR);
  cv.style.width = cw + 'px'; cv.style.height = ch + 'px';
  const left = iL + Math.round((aw - cw) / 2), top = iT + (portrait ? 0 : Math.round((ah - ch) / 2));
  cv.style.left = left + 'px'; cv.style.top = top + 'px';
  const ui = $('ui'); ui.style.left = left + 'px'; ui.style.top = top + 'px'; ui.style.width = cw + 'px'; ui.style.height = (portrait ? vh : ch) + 'px';
  const pad = $('pad'); pad.classList.toggle('portrait', portrait); pad.style.top = '0px'; pad.style.height = (portrait ? vh : ch) + 'px';
  $('expbar').style.bottom = portrait ? (vh - ch) + 'px' : '0px';
  $('menu').style.top = portrait ? (ch + 8) + 'px' : '';
  const mini = $('mini'); const mw = touch ? 140 : 220; if (mini.width !== mw) mini.width = mw;
  G.portrait = portrait;
  BG_CACHE = {};
  HUD.bar = null;
}
let isTouchCached = null;
function isTouch() { if (isTouchCached == null) isTouchCached = ('ontouchstart' in window) || navigator.maxTouchPoints > 0; return isTouchCached && (window.matchMedia ? window.matchMedia('(pointer: coarse)').matches : true); }

/* ================= themes ================= */
const THEMES = {
  peach:     { sky: ['#a8d8f0', '#fbe9ee'], far: '#b8c8c0', mid: '#8fb08a', gt: '#86c062', gb: '#8a6a44', gd: '#5a4430', plat: 'wood', deco: 'blossom', sun: 1, wx: 'petals' },
  hill:      { sky: ['#b8d6e6', '#f4ecdc'], far: '#a8b4a0', mid: '#7d9a6e', gt: '#9ab45a', gb: '#8a6a44', gd: '#5a4430', plat: 'wood', deco: 'rocks', sun: 1, wx: 'petals', wxN: 10 },
  hanyang:   { sky: ['#9fcff0', '#f2ecdc'], far: '#9aaab0', mid: '#7a8a88', gt: '#c4b48a', gb: '#8e7656', gd: '#5c4a36', plat: 'wood', deco: 'hanok', sun: 1, road: 1 },
  alley:     { sky: ['#3a2a58', '#c8708a'], far: '#4a3a5a', mid: '#3a2c48', gt: '#8c7a62', gb: '#5a4a3a', gd: '#352b22', plat: 'wood', deco: 'hanok', lant: 1, moon: 1, road: 1 },
  ssireum:   { sky: ['#1b2040', '#5a3c60'], far: '#2c2a4a', mid: '#3a3054', gt: '#d8c49a', gb: '#8a6a44', gd: '#4a3826', plat: 'wood', deco: 'lanterns', night: 1, moon: 1, sand: 1 },
  night:     { sky: ['#141a36', '#4e3c60'], far: '#2c2a4a', mid: '#3a3054', gt: '#8c7a62', gb: '#5a4a3a', gd: '#352b22', plat: 'wood', deco: 'hanok', lant: 1, night: 1, moon: 1, road: 1, wx: 'fireflies' },
  cloud:     { sky: ['#bcd4ea', '#f4f6f4'], far: '#9cb4c4', mid: '#7a98a2', gt: '#8ab878', gb: '#6e6458', gd: '#45403a', plat: 'cloud', deco: 'falls', mist: 1, cloudsea: 1 },
  foxcave:   { sky: ['#3a2850', '#b0606a'], far: '#4c3058', mid: '#5a2c46', gt: '#b0503a', gb: '#5a3a32', gd: '#3a2420', plat: 'stone', deco: 'maple', moon: 1, wx: 'maple' },
  temple:    { sky: ['#cfe6f2', '#f6efe0'], far: '#9cc0c8', mid: '#76a096', gt: '#86c06a', gb: '#7d6248', gd: '#523f2b', plat: 'cloud', deco: 'pine', mist: 1, cloudsea: 1 },
  snow:      { sky: ['#b8c8da', '#eef2f6'], far: '#c8d4e0', mid: '#98a8b8', gt: '#f4f8fc', gb: '#8a8e98', gd: '#5a5e68', plat: 'stone', deco: 'snowpine', snow: 1, wx: 'snow' },
  icecave:   { sky: ['#1a2a3a', '#4a6a80'], far: '#2a4054', mid: '#3a5a70', gt: '#dff2ff', gb: '#5a7a90', gd: '#2a3a4a', plat: 'stone', deco: 'ice', night: 1, snow: 1, wx: 'snow' },
  fort:      { sky: ['#a8b8c8', '#eef0f2'], far: '#b8c4d0', mid: '#8a98a8', gt: '#f4f8fc', gb: '#8a8478', gd: '#5a5448', plat: 'brick', deco: 'walls', snow: 1, wx: 'snow', wxN: 30 },
  hwang:     { sky: ['#1a0a18', '#5a2030'], far: '#2a1424', mid: '#3a1a2c', gt: '#5a3a4a', gb: '#2e1e26', gd: '#160e14', plat: 'stone', deco: 'den', night: 1, wx: 'wisps' },
  hwanggate: { sky: ['#10060e', '#4a1a2a'], far: '#22101e', mid: '#2e1424', gt: '#6a3a4a', gb: '#2a1a22', gd: '#120a10', plat: 'stone', deco: 'gate', night: 1, wx: 'wisps', fire: 1 },
  altar:     { sky: ['#140a1a', '#3a1a40'], far: '#22122a', mid: '#2e1838', gt: '#6a4a7a', gb: '#2a1a30', gd: '#140a18', plat: 'stone', deco: 'den', night: 1, wx: 'wisps' },
  palace:    { sky: ['#6a5a78', '#f0b088'], far: '#7a6878', mid: '#5c4a5a', gt: '#c8b89a', gb: '#8a7a68', gd: '#5a4c40', plat: 'brick', deco: 'palace', sun: 2, road: 1 },
  under:     { sky: ['#0a0612', '#2a1238'], far: '#1a0e24', mid: '#24122e', gt: '#4a3a5a', gb: '#221a2c', gd: '#100a16', plat: 'stone', deco: 'cave', night: 1, wx: 'wisps', fire: 1 },
};
let BG_CACHE = {};
function ridge(g, R, w, base, amp, col, fade) {
  const f1 = 0.002 + R() * 0.002, f2 = 0.006 + R() * 0.004, f3 = 0.017 + R() * 0.01, p1 = R() * 9, p2 = R() * 9, p3 = R() * 9;
  const y = x => base - (Math.sin(x * f1 * TAU / 2 + p1) * 0.55 + Math.sin(x * f2 * TAU / 2 + p2) * 0.3 + Math.abs(Math.sin(x * f3 * TAU / 2 + p3)) * 0.25) * amp;
  /* the ridge has to tile, so blend its ends */
  const yy = x => { const k = x / w; return y(x) * (1 - k) + y(x - w) * k; };
  const gr = g.createLinearGradient(0, base - amp, 0, base + amp * 1.5);
  gr.addColorStop(0, col); gr.addColorStop(1, fade);
  g.fillStyle = gr; g.beginPath(); g.moveTo(0, 2000);
  for (let x = 0; x <= w; x += 8) g.lineTo(x, yy(x));
  g.lineTo(w, 2000); g.closePath(); g.fill();
}
function bgLayers(theme) {
  if (BG_CACHE[theme]) return BG_CACHE[theme];
  const T = THEMES[theme], R = rng(theme.length * 131 + theme.charCodeAt(0));
  const w = 2048, hh = 760;
  const far = document.createElement('canvas'); far.width = w; far.height = hh;
  const g = far.getContext('2d');
  const haze = T.sky[1];
  ridge(g, R, w, 430, 150, T.far, haze);
  ridge(g, R, w, 520, 110, shade(T.far, -0.12), haze);
  const mid = document.createElement('canvas'); mid.width = w; mid.height = hh;
  const m = mid.getContext('2d');
  ridge(m, R, w, 640, 70, T.mid, shade(T.mid, -0.25));
  decoLayer(m, T, R, w, hh);
  return (BG_CACHE[theme] = { far, mid, w, hh });
}
function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  if (k < 0) { r *= 1 + k; g *= 1 + k; b *= 1 + k; } else { r += (255 - r) * k; g += (255 - g) * k; b += (255 - b) * k; }
  return '#' + [r, g, b].map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
}
function decoLayer(g, T, R, w, hh) {
  const col = shade(T.mid, -0.3);
  g.fillStyle = col; g.strokeStyle = col;
  const base = 650;
  const n = 7;
  for (let i = 0; i < n; i++) {
    const x = (i + R() * 0.6) * w / n;
    switch (T.deco) {
      case 'hanok': roofSil(g, x, base - 10 - R() * 30, 150 + R() * 80, col); break;
      case 'pine': case 'lair': pineSil(g, x, base, 140 + R() * 120, col); pineSil(g, x + 60, base + 10, 90 + R() * 60, col); break;
      case 'rocks': rockSil(g, x, base, 90 + R() * 90, col); break;
      case 'falls': rockSil(g, x, base, 140 + R() * 60, col); if (i % 3 === 0) { g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(x - 12, base - 260, 24, 260); g.fillStyle = col; } break;
      case 'maple': mapleSil(g, x, base, 120 + R() * 80, R); g.fillStyle = col; break;
      case 'tents': tentSil(g, x, base, 90 + R() * 40, col); flagSil(g, x + 70, base, 150, col); break;
      case 'walls': wallSil(g, x - w / n / 2, base - 40 - R() * 30, w / n + 2, col); break;
      case 'sea': mastSil(g, x, base + 20, 160 + R() * 60, col); break;
      case 'abyss': rockSil(g, x, base, 160 + R() * 120, col); break;
      case 'cave': stalSil(g, x, R, col); break;
      case 'den': stalSil(g, x, R, col); break;
      case 'gate': wallSil(g, x - w / n / 2, base - 70, w / n + 2, col); if (i % 2 === 0) hongsal(g, x, base - 70, col); break;
      case 'blossom': blossomSil(g, x, base, 110 + R() * 70, R); g.fillStyle = col; break;
      case 'snowpine': pineSil(g, x, base, 150 + R() * 110, col); pineSil(g, x + 60, base + 10, 100 + R() * 60, col); g.fillStyle = 'rgba(255,255,255,0.75)'; for (let k = 0; k < 4; k++) { g.beginPath(); g.ellipse(x + (k % 2 ? 60 : 0), base - 60 - k * 30, 24 - k * 3, 6, 0, 0, TAU); g.fill(); } g.fillStyle = col; break;
      case 'ice': stalSil(g, x, R, '#6a98b8'); g.fillStyle = col; break;
      case 'palace': roofSil(g, x, base - 40 - R() * 30, 220 + R() * 80, col); wallSil(g, x - w / n / 2, base - 10, w / n + 2, col); break;
      case 'lanterns': roofSil(g, x, base - 10 - R() * 30, 150 + R() * 80, col); break;
    }
  }
}
function roofSil(g, x, y, w, col) {
  g.fillStyle = col;
  g.beginPath(); g.moveTo(x - w / 2 - 20, y + 4); g.quadraticCurveTo(x - w / 2, y + 16, x - w / 2 + 16, y + 18);
  g.lineTo(x + w / 2 - 16, y + 18); g.quadraticCurveTo(x + w / 2, y + 16, x + w / 2 + 20, y + 4);
  g.lineTo(x + w / 2 - 18, y - 30); g.lineTo(x - w / 2 + 18, y - 30); g.closePath(); g.fill();
  g.fillRect(x - w / 2 + 14, y + 18, w - 28, 120);
}
function blossomSil(g, x, y, h, R) {
  g.fillStyle = '#6a5048'; g.fillRect(x - 5, y - h * 0.6, 10, h * 0.6 + 40);
  for (let i = 0; i < 9; i++) { g.fillStyle = ['#f2b8c8', '#f8ccd8', '#e8a0b4'][i % 3]; g.beginPath(); g.arc(x + (R() - 0.5) * h * 0.9, y - h * 0.6 - R() * h * 0.45, 22 + R() * 26, 0, TAU); g.fill(); }
}
function hongsal(g, x, y, col) { g.fillStyle = col; g.fillRect(x - 60, y - 150, 8, 150); g.fillRect(x + 52, y - 150, 8, 150); g.fillRect(x - 70, y - 150, 140, 8); for (let i = -50; i <= 50; i += 12) g.fillRect(x + i, y - 170, 3, 22); }
function pineSil(g, x, y, h, col) {
  g.fillStyle = col; g.fillRect(x - 4, y - h * 0.5, 8, h * 0.5 + 40);
  for (let i = 0; i < 4; i++) { const yy = y - h * (0.35 + i * 0.17), ww = h * (0.42 - i * 0.07); g.beginPath(); g.ellipse(x + (i % 2 ? 8 : -8), yy, ww, h * 0.07, 0, 0, TAU); g.fill(); }
}
function rockSil(g, x, y, h, col) { g.fillStyle = col; g.beginPath(); g.moveTo(x - h * 0.7, y + 40); g.lineTo(x - h * 0.3, y - h); g.lineTo(x + h * 0.1, y - h * 0.8); g.lineTo(x + h * 0.6, y + 40); g.fill(); }
function mapleSil(g, x, y, h, R) {
  g.fillStyle = '#3a1e2c'; g.fillRect(x - 5, y - h * 0.4, 10, h * 0.4 + 40);
  for (let i = 0; i < 9; i++) { g.fillStyle = ['#7a2638', '#9a3040', '#6a2034'][i % 3]; g.beginPath(); g.arc(x + (R() - 0.5) * h * 0.8, y - h * 0.5 - R() * h * 0.4, h * 0.2, 0, TAU); g.fill(); }
}
function tentSil(g, x, y, h, col) { g.fillStyle = col; g.beginPath(); g.moveTo(x - h, y + 30); g.lineTo(x, y - h); g.lineTo(x + h, y + 30); g.fill(); }
function flagSil(g, x, y, h, col) { g.fillStyle = col; g.fillRect(x, y - h, 4, h + 30); g.beginPath(); g.moveTo(x + 4, y - h); g.lineTo(x + 54, y - h + 18); g.lineTo(x + 4, y - h + 40); g.fill(); }
function wallSil(g, x, y, w, col) { g.fillStyle = col; g.fillRect(x, y, w, 200); for (let i = 0; i < w; i += 30) g.fillRect(x + i, y - 16, 18, 16); }
function mastSil(g, x, y, h, col) { g.fillStyle = col; g.fillRect(x, y - h, 5, h); g.beginPath(); g.moveTo(x + 5, y - h + 10); g.quadraticCurveTo(x + 60, y - h * 0.6, x + 5, y - h * 0.25); g.fill(); g.beginPath(); g.moveTo(x - 70, y - 10); g.lineTo(x + 80, y - 10); g.lineTo(x + 60, y + 20); g.lineTo(x - 50, y + 20); g.fill(); }
function stalSil(g, x, R, col) { g.fillStyle = col; for (let i = 0; i < 3; i++) { const xx = x + R() * 120, hh = 80 + R() * 160; g.beginPath(); g.moveTo(xx - 26, 0); g.lineTo(xx, hh); g.lineTo(xx + 26, 0); g.fill(); } rockSil(g, x + 60, 650, 100 + R() * 80, col); }

function drawBackground() {
  const T = THEMES[G.W.theme], L = bgLayers(G.W.theme);
  const sky = ctx.createLinearGradient(0, 0, 0, VH);
  sky.addColorStop(0, T.sky[0]); sky.addColorStop(1, T.sky[1]);
  ctx.fillStyle = sky; ctx.fillRect(0, 0, VW, VH);
  const camYmax = Math.max(0, G.W.h - VH);
  const lift = (camYmax - G.camY);
  /* sun or moon */
  if (T.sun || T.moon) {
    const sx = VW * 0.72 - G.camX * 0.02, sy = 120 + lift * 0.03;
    if (T.moon) { ctx.fillStyle = 'rgba(255,246,220,0.95)'; ctx.beginPath(); ctx.arc(sx, sy, 46, 0, TAU); ctx.fill(); ctx.fillStyle = 'rgba(255,246,220,0.12)'; ctx.beginPath(); ctx.arc(sx, sy, 90, 0, TAU); ctx.fill(); }
    else { const c = T.sun === 2 ? '255,170,110' : '255,250,230'; ctx.fillStyle = `rgba(${c},0.95)`; ctx.beginPath(); ctx.arc(sx, sy, 54, 0, TAU); ctx.fill(); ctx.fillStyle = `rgba(${c},0.18)`; ctx.beginPath(); ctx.arc(sx, sy, 110, 0, TAU); ctx.fill(); }
  }
  if (T.night) { for (let i = 0; i < 60; i++) { const R = (i * 9301 + 49297) % 233280 / 233280, R2 = (i * 4271 + 1237) % 1000 / 1000; ctx.fillStyle = `rgba(255,255,255,${0.3 + 0.5 * Math.abs(Math.sin(G.t * 0.7 + i))})`; ctx.fillRect((R * VW * 1.3 - G.camX * 0.01) % VW, R2 * VH * 0.5, 2, 2); } }
  /* clouds */
  if (!T.night) {
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    for (let i = 0; i < 6; i++) { const x = ((i * 397 + G.t * (6 + i * 2) - G.camX * 0.06) % (VW + 400) + VW + 400) % (VW + 400) - 200, y = 60 + (i * 73) % 180 + lift * 0.02; cloudShape(x, y, 60 + (i % 3) * 30); }
  }
  const tile = (img, fx, fy) => {
    const ox = -((G.camX * fx) % L.w) - L.w;
    const oy = VH - L.hh + lift * fy;
    for (let x = ox; x < VW; x += L.w) ctx.drawImage(img, x, oy);
  };
  tile(L.far, 0.1, 0.06);
  tile(L.mid, 0.25, 0.14);
  if (T.mist) { const gr = ctx.createLinearGradient(0, VH * 0.4, 0, VH); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(255,255,255,0.35)'); ctx.fillStyle = gr; ctx.fillRect(0, 0, VW, VH); }
  if (T.fire) { const gr = ctx.createLinearGradient(0, VH * 0.5, 0, VH); gr.addColorStop(0, 'rgba(200,40,60,0)'); gr.addColorStop(1, `rgba(200,40,80,${0.22 + Math.sin(G.t * 1.3) * 0.06})`); ctx.fillStyle = gr; ctx.fillRect(0, 0, VW, VH); }
}
function cloudShape(x, y, r) {
  const e = (cx, cy, rx, ry) => { ctx.moveTo(cx + rx, cy); ctx.ellipse(cx, cy, rx, ry, 0, 0, TAU); };
  ctx.beginPath(); e(x, y, r, r * 0.42); e(x + r * 0.6, y - r * 0.12, r * 0.6, r * 0.35); e(x - r * 0.6, y + r * 0.02, r * 0.5, r * 0.3); ctx.fill();
}

/* ================= terrain ================= */
const sx = x => x - G.camX, sy = y => y - G.camY;
function drawPlats() {
  const T = THEMES[G.W.theme];
  for (const p of G.W.plats) {
    const x = sx(p.x), y = sy(p.y);
    if (x > VW + 20 || x + p.w < -20 || y > VH + 40 || y < -60) { if (!p.ground) continue; }
    if (p.ground) drawGround(p, x, y, T);
    else drawPlat(p, x, y, T, p.kind || T.plat);
  }
}
function drawGround(p, x, y, T) {
  const bottom = Math.max(VH, sy(G.W.h) + 10);
  if (T.water) {
    const wy = y + 30;
    ctx.fillStyle = T.night ? 'rgba(30,80,110,0.9)' : 'rgba(70,120,150,0.85)';
    ctx.fillRect(0, wy, VW, bottom - wy);
  }
  const gr = ctx.createLinearGradient(0, y, 0, y + 160);
  gr.addColorStop(0, T.gb); gr.addColorStop(1, T.gd);
  ctx.fillStyle = gr; ctx.fillRect(Math.max(-10, x), y, Math.min(VW + 20, p.w), bottom - y);
  /* pebbles */
  const s0 = Math.floor(G.camX / 90);
  ctx.fillStyle = shade(T.gb, -0.18);
  for (let i = s0 - 1; i < s0 + VW / 90 + 2; i++) { const r = ((i * 7919) % 97) / 97; const xx = i * 90 - G.camX + r * 60; ctx.beginPath(); ctx.ellipse(xx, y + 34 + r * 60, 10 + r * 8, 5 + r * 3, 0, 0, TAU); ctx.fill(); }
  /* the top edge */
  ctx.fillStyle = T.gt; ctx.fillRect(Math.max(-10, x), y - 2, Math.min(VW + 20, p.w), 12);
  ctx.fillStyle = shade(T.gt, 0.25); ctx.fillRect(Math.max(-10, x), y - 2, Math.min(VW + 20, p.w), 3);
  ctx.fillStyle = shade(T.gt, -0.15);
  for (let i = s0 - 1; i < s0 + VW / 90 + 2; i++) { const xx = i * 90 - G.camX; ctx.beginPath(); ctx.moveTo(xx, y + 10); ctx.quadraticCurveTo(xx + 22, y + 22, xx + 45, y + 10); ctx.quadraticCurveTo(xx + 68, y + 20, xx + 90, y + 10); ctx.lineTo(xx + 90, y + 8); ctx.lineTo(xx, y + 8); ctx.fill(); }
  if (T.snow) { ctx.fillStyle = '#ffffff'; for (let i = s0 - 1; i < s0 + VW / 90 + 2; i++) { const r = ((i * 7919) % 97) / 97, xx = i * 90 - G.camX; ctx.beginPath(); ctx.ellipse(xx + 45, y - 1, 50 + r * 10, 6 + r * 4, 0, Math.PI, TAU); ctx.fill(); } }
  /* grass and flowers */
  if (!T.night && !T.snow && !T.road && !T.sand) {
    for (let i = s0 - 1; i < s0 + VW / 90 + 2; i++) {
      const r = ((i * 104729) % 101) / 101, xx = i * 90 - G.camX + r * 70;
      ctx.strokeStyle = shade(T.gt, -0.2); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(xx, y); ctx.lineTo(xx - 3, y - 8); ctx.moveTo(xx + 4, y); ctx.lineTo(xx + 6, y - 10); ctx.stroke();
      if (r > 0.7) { ctx.fillStyle = ['#ffd84a', '#ff8ab0', '#fff'][i % 3]; ctx.beginPath(); ctx.arc(xx + 6, y - 11, 3, 0, TAU); ctx.fill(); }
    }
  }
}
function drawPlat(p, x, y, T, kind) {
  const w = p.w;
  switch (kind) {
    case 'cloud': {
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      for (let i = 0; i <= w; i += 34) { ctx.beginPath(); ctx.arc(x + i, y + 10 + Math.sin(i + G.t) * 1.5, 20, 0, TAU); ctx.fill(); }
      ctx.fillStyle = 'rgba(200,220,240,0.7)'; ctx.fillRect(x - 4, y + 14, w + 8, 10);
      break;
    }
    case 'stone': {
      ctx.fillStyle = shade(T.gb, -0.1); rr(x, y, w, 22, 8); ctx.fill();
      ctx.fillStyle = T.gt; rr(x - 2, y - 3, w + 4, 9, 4); ctx.fill();
      ctx.fillStyle = shade(T.gb, -0.3);
      for (let i = 16; i < w - 10; i += 38) { ctx.beginPath(); ctx.ellipse(x + i, y + 14, 9, 4, 0, 0, TAU); ctx.fill(); }
      ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(x + 6, y + 22, w - 12, 6);
      break;
    }
    case 'brick': {
      ctx.fillStyle = '#6e6a64'; ctx.fillRect(x, y, w, 26);
      ctx.strokeStyle = '#4c4844'; ctx.lineWidth = 1.5;
      for (let r = 0; r < 2; r++) for (let i = (r ? 16 : 0); i < w; i += 32) ctx.strokeRect(x + i, y + r * 13, 32, 13);
      ctx.fillStyle = '#a49c90'; ctx.fillRect(x - 2, y - 4, w + 4, 6);
      ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.fillRect(x + 4, y + 26, w - 8, 6);
      break;
    }
    case 'roof': {
      ctx.fillStyle = '#3c3f48';
      ctx.beginPath(); ctx.moveTo(x - 24, y - 6); ctx.quadraticCurveTo(x - 6, y + 6, x + 14, y + 8); ctx.lineTo(x + w - 14, y + 8); ctx.quadraticCurveTo(x + w + 6, y + 6, x + w + 24, y - 6);
      ctx.lineTo(x + w + 10, y + 22); ctx.lineTo(x - 10, y + 22); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#545a66'; ctx.fillRect(x - 6, y - 4, w + 12, 8);
      ctx.strokeStyle = '#2c2e36'; ctx.lineWidth = 2;
      for (let i = 6; i < w; i += 14) { ctx.beginPath(); ctx.moveTo(x + i, y + 6); ctx.lineTo(x + i, y + 20); ctx.stroke(); }
      ctx.fillStyle = '#c94f3a'; ctx.fillRect(x + 10, y + 22, w - 20, 5);
      ctx.fillStyle = '#3f9a80'; ctx.fillRect(x + 10, y + 27, w - 20, 4);
      break;
    }
    case 'stage': {
      ctx.fillStyle = '#9a6a3c'; ctx.fillRect(x, y, w, 14);
      ctx.fillStyle = '#c4904e'; ctx.fillRect(x - 2, y - 3, w + 4, 5);
      ctx.fillStyle = '#b8352a'; ctx.fillRect(x + 4, y + 14, w - 8, 22);
      ctx.fillStyle = '#e6b24a'; for (let i = 10; i < w - 10; i += 26) { ctx.beginPath(); ctx.moveTo(x + i, y + 14); ctx.lineTo(x + i + 13, y + 30); ctx.lineTo(x + i + 26, y + 14); ctx.fill(); }
      break;
    }
    case 'deck': {
      ctx.fillStyle = '#7a5434'; ctx.fillRect(x, y, w, 18);
      ctx.fillStyle = '#a87a4c'; ctx.fillRect(x - 2, y - 3, w + 4, 6);
      ctx.strokeStyle = '#5a3c24'; ctx.lineWidth = 1.5; for (let i = 0; i < w; i += 22) { ctx.beginPath(); ctx.moveTo(x + i, y + 3); ctx.lineTo(x + i, y + 18); ctx.stroke(); }
      ctx.fillStyle = '#4a3020'; ctx.fillRect(x + 10, y + 18, 8, 60); ctx.fillRect(x + w - 18, y + 18, 8, 60);
      break;
    }
    default: { /* 마루 boards with a painted fascia */
      ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(x + 6, y + 24, w - 12, 7);
      ctx.fillStyle = '#7a4f2c'; ctx.fillRect(x, y + 4, w, 20);
      ctx.fillStyle = '#c0915a'; ctx.fillRect(x - 3, y - 3, w + 6, 9);
      ctx.fillStyle = '#e0b47a'; ctx.fillRect(x - 3, y - 3, w + 6, 2);
      ctx.fillStyle = '#3f9a80'; ctx.fillRect(x + 2, y + 8, w - 4, 4);
      ctx.fillStyle = '#c94f3a'; ctx.fillRect(x + 2, y + 12, w - 4, 3);
      ctx.strokeStyle = '#5c3a20'; ctx.lineWidth = 1.5;
      for (let i = 18; i < w - 6; i += 30) { ctx.beginPath(); ctx.moveTo(x + i, y + 15); ctx.lineTo(x + i, y + 24); ctx.stroke(); }
      ctx.fillStyle = '#5c3a20'; ctx.fillRect(x - 3, y + 4, 8, 22); ctx.fillRect(x + w - 5, y + 4, 8, 22);
    }
  }
}
function drawRopes() {
  for (const r of G.W.ropes) {
    const x = sx(r.x), y1 = sy(r.y1) + 2, y2 = sy(r.y2) - 26;
    if (x < -20 || x > VW + 20) continue;
    ctx.fillStyle = '#5c3a20'; ctx.fillRect(x - 6, y1 - 4, 12, 8);
    ctx.lineWidth = 3;
    for (let s = 0; s < 2; s++) {
      ctx.strokeStyle = s ? '#b08850' : '#8a6438';
      ctx.beginPath();
      for (let y = y1; y <= y2; y += 6) { const xx = x + Math.sin((y + s * 10) * 0.35) * 2.5; if (y === y1) ctx.moveTo(xx, y); else ctx.lineTo(xx, y); }
      ctx.stroke();
    }
    ctx.fillStyle = '#6e4a28';
    for (let y = y1 + 20; y < y2; y += 30) { ctx.beginPath(); ctx.ellipse(x, y, 4.5, 3, 0, 0, TAU); ctx.fill(); }
    ctx.beginPath(); ctx.moveTo(x - 4, y2); ctx.lineTo(x, y2 + 10); ctx.lineTo(x + 4, y2); ctx.fill();
  }
}
/* portals are small 홍살문 with light swirling inside */
function drawPortals() {
  for (const po of G.W.portals) {
    const x = sx(po.x), y = sy(po.y);
    if (x < -120 || x > VW + 120) continue;
    const boss = MAPS[po.to] && MAPS[po.to].type === 'boss';
    const red = boss ? '#7a1c2a' : '#c23a2a';
    ctx.save();
    const glow = ctx.createRadialGradient(x, y - 50, 4, x, y - 50, 70);
    glow.addColorStop(0, boss ? 'rgba(200,120,255,0.65)' : 'rgba(170,230,255,0.7)'); glow.addColorStop(1, 'rgba(170,230,255,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.ellipse(x, y - 50, 60, 66, 0, 0, TAU); ctx.fill();
    for (let i = 0; i < 3; i++) {
      ctx.strokeStyle = boss ? `rgba(220,170,255,${0.7 - i * 0.18})` : `rgba(230,250,255,${0.75 - i * 0.2})`;
      ctx.lineWidth = 3 - i * 0.6;
      ctx.beginPath(); ctx.ellipse(x, y - 48, 26 + i * 8, 40 + i * 6, 0, G.t * (2 + i) + i, G.t * (2 + i) + i + 4.2); ctx.stroke();
    }
    ctx.fillStyle = red;
    ctx.fillRect(x - 46, y - 112, 7, 112); ctx.fillRect(x + 39, y - 112, 7, 112);
    ctx.fillRect(x - 54, y - 112, 108, 7); ctx.fillRect(x - 50, y - 96, 100, 5);
    ctx.fillStyle = shade(red, 0.25);
    for (let i = -40; i <= 40; i += 10) { ctx.fillRect(x + i - 1.5, y - 126, 3, 14); ctx.beginPath(); ctx.moveTo(x + i - 3.5, y - 126); ctx.lineTo(x + i, y - 134); ctx.lineTo(x + i + 3.5, y - 126); ctx.fill(); }
    ctx.fillStyle = '#e6b24a'; ctx.beginPath(); ctx.arc(x, y - 118, 6, 0, TAU); ctx.fill();
    ctx.restore();
    if (G.nearPortal === po || po.label) {
      const to = MAPS[po.to];
      const t = (po.label || to.name) + (to.lvl ? '  ' + to.lvl : '');
      tag(x, y - 150, t, G.nearPortal === po ? '#ffe08a' : '#f4ecda', 'rgba(22,19,31,0.8)');
      if (G.nearPortal === po) keyHint(x, y - 176, isTouch() ? '▲ 이동' : '↑ 또는 E 이동');
    }
  }
}

/* ================= props ================= */
function drawProps(back) {
  if (!back) return;
  for (const pr of G.W.props) {
    const x = sx(pr.x), y = sy(pr.y);
    if (x < -280 || x > VW + 280) continue;
    switch (pr.k) {
      case 'hanok': hanok(x, y, pr.seed); break;
      case 'tree': tree(x, y, pr.seed); break;
      case 'shrine': shrine(x, y); break;
      case 'lanterns': lanterns(x, y); break;
      case 'banner': banner2(x, y); break;
      case 'tent': ctx.fillStyle = '#efe6d2'; ctx.beginPath(); ctx.moveTo(x - 110, y); ctx.lineTo(x, y - 130); ctx.lineTo(x + 110, y); ctx.fill(); ctx.fillStyle = '#2a2a36'; ctx.beginPath(); ctx.moveTo(x - 24, y); ctx.lineTo(x, y - 60); ctx.lineTo(x + 24, y); ctx.fill(); ctx.strokeStyle = '#b8352a'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x - 110, y); ctx.lineTo(x, y - 130); ctx.lineTo(x + 110, y); ctx.stroke(); ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(x - 60, y - 70); ctx.lineTo(x, y - 130); ctx.lineTo(x + 60, y - 70); ctx.quadraticCurveTo(x, y - 86, x - 60, y - 70); ctx.fill(); break;
      case 'tavern': tavern(x, y); break;
      case 'jangdok': jangdok(x, y); break;
      case 'range': archeryRange(x, y); break;
      case 'stall': stall(x, y, pr.seed); break;
      case 'signs': signs(x, y); break;
      case 'pine': pineTree(x, y, pr.seed); break;
      case 'bell': bellPavilion(x, y); break;
    }
  }
}
function tavern(x, y) {
  hanok(x, y, 0.3);
  ctx.fillStyle = '#5a3c24'; ctx.fillRect(x + 140, y - 210, 6, 210);
  const wv = Math.sin(G.t * 2) * 4;
  ctx.fillStyle = '#f4ecda'; ctx.beginPath(); ctx.moveTo(x + 146, y - 206); ctx.lineTo(x + 196 + wv, y - 200); ctx.lineTo(x + 192 + wv, y - 130); ctx.lineTo(x + 146, y - 136); ctx.fill();
  ctx.strokeStyle = '#c23a2a'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#2a1a10'; ctx.font = `34px ${FONT_BRUSH}`; ctx.textAlign = 'center'; ctx.fillText('酒', x + 170 + wv / 2, y - 156);
  ctx.fillStyle = '#7a5a3a'; ctx.fillRect(x - 70, y - 40, 140, 10); ctx.fillRect(x - 64, y - 30, 8, 30); ctx.fillRect(x + 56, y - 30, 8, 30);
  ctx.fillStyle = '#efe4cc'; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.ellipse(x - 40 + i * 40, y - 44, 10, 4, 0, 0, TAU); ctx.fill(); }
}
function jangdok(x, y) {
  ctx.fillStyle = '#8a8478'; ctx.fillRect(x - 110, y - 18, 220, 18);
  const jars = [[-80, 54], [-30, 70], [26, 62], [76, 48], [-56, 40], [52, 36]];
  jars.forEach(([dx, hh], i) => {
    const yy = y - 18 - (i > 3 ? 4 : 0);
    const gr = ctx.createLinearGradient(x + dx - 24, 0, x + dx + 24, 0); gr.addColorStop(0, '#4a2a1a'); gr.addColorStop(0.4, '#8a5a3a'); gr.addColorStop(1, '#3a2014');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.moveTo(x + dx - 14, yy); ctx.quadraticCurveTo(x + dx - 30, yy - hh * 0.6, x + dx - 14, yy - hh); ctx.lineTo(x + dx + 14, yy - hh); ctx.quadraticCurveTo(x + dx + 30, yy - hh * 0.6, x + dx + 14, yy); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#2a1a10'; ctx.beginPath(); ctx.ellipse(x + dx, yy - hh, 17, 5, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,240,210,0.25)'; ctx.beginPath(); ctx.ellipse(x + dx - 8, yy - hh * 0.6, 4, hh * 0.25, 0, 0, TAU); ctx.fill();
  });
}
function archeryRange(x, y) {
  for (let i = 0; i < 3; i++) {
    const tx = x - 120 + i * 120;
    ctx.fillStyle = '#6a4a2c'; ctx.fillRect(tx - 3, y - 90, 6, 90);
    ctx.fillStyle = '#f4ecda'; ctx.fillRect(tx - 34, y - 160, 68, 80); ctx.fillStyle = '#2a2a36'; ctx.fillRect(tx - 24, y - 150, 48, 60);
    ctx.fillStyle = '#c94f3a'; ctx.beginPath(); ctx.arc(tx, y - 120, 16, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#6a4a2c'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(tx + 4, y - 122); ctx.lineTo(tx + 26, y - 134); ctx.stroke();
  }
  ctx.fillStyle = '#3f9a80'; ctx.fillRect(x - 170, y - 196, 340, 10);
  ctx.fillStyle = '#2a1a10'; ctx.font = `26px ${FONT_BRUSH}`; ctx.textAlign = 'center'; ctx.fillText('도화 활터', x, y - 202);
}
function stall(x, y, seed) {
  const cols = ['#c94f3a', '#3f6fb0', '#3f9a80'], c = cols[Math.floor((seed || 0) * 3) % 3];
  ctx.fillStyle = '#6a4a2c'; ctx.fillRect(x - 90, y - 120, 6, 120); ctx.fillRect(x + 84, y - 120, 6, 120);
  ctx.fillStyle = '#8a6438'; ctx.fillRect(x - 96, y - 50, 192, 12);
  ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(x - 110, y - 112); ctx.lineTo(x + 110, y - 112); ctx.lineTo(x + 96, y - 140); ctx.lineTo(x - 96, y - 140); ctx.fill();
  ctx.fillStyle = '#f4ecda'; for (let i = -100; i < 100; i += 30) { ctx.beginPath(); ctx.moveTo(x + i, y - 112); ctx.lineTo(x + i + 15, y - 112); ctx.lineTo(x + i + 7, y - 100); ctx.fill(); }
  const goods = ['#e8b040', '#c8352a', '#7fd48a', '#f4ecda', '#8a5a3a'];
  for (let i = 0; i < 6; i++) { ctx.fillStyle = goods[(i + Math.floor((seed || 0) * 9)) % 5]; ctx.beginPath(); ctx.arc(x - 70 + i * 28, y - 58, 10, Math.PI, TAU); ctx.fill(); }
}
function signs(x, y) {
  ctx.fillStyle = '#5a3c24'; ctx.fillRect(x - 3, y - 170, 6, 170);
  const t = ['한양', '백운산 ↑', '태백 ↑', '궁궐'];
  t.forEach((w, i) => { const dir = i % 2 ? 1 : -1; ctx.fillStyle = '#c0915a'; ctx.beginPath(); const yy = y - 160 + i * 30; ctx.moveTo(x, yy); ctx.lineTo(x + dir * 70, yy); ctx.lineTo(x + dir * 82, yy + 11); ctx.lineTo(x + dir * 70, yy + 22); ctx.lineTo(x, yy + 22); ctx.fill(); ctx.fillStyle = '#2a1a10'; ctx.font = `15px ${FONT_UI}`; ctx.textAlign = 'center'; ctx.fillText(w, x + dir * 38, yy + 16); });
}
function pineTree(x, y, seed) {
  ctx.fillStyle = '#5a3c24'; ctx.beginPath(); ctx.moveTo(x - 9, y); ctx.quadraticCurveTo(x - 20, y - 90, x + 4, y - 170); ctx.lineTo(x + 12, y - 170); ctx.quadraticCurveTo(x - 6, y - 90, x + 9, y); ctx.fill();
  const g2 = ['#2f5a3a', '#3a6a44', '#24482e'];
  for (let i = 0; i < 5; i++) { ctx.fillStyle = g2[i % 3]; ctx.beginPath(); ctx.ellipse(x + (i % 2 ? 40 : -30) + i * 4, y - 120 - i * 18, 54 - i * 6, 16, (i % 2 ? 0.15 : -0.15), 0, TAU); ctx.fill(); }
}
function bellPavilion(x, y) {
  ctx.fillStyle = '#8a8478'; ctx.fillRect(x - 80, y - 16, 160, 16);
  ctx.fillStyle = '#c23a2a'; ctx.fillRect(x - 66, y - 170, 10, 154); ctx.fillRect(x + 56, y - 170, 10, 154);
  ctx.fillStyle = '#3f9a80'; ctx.fillRect(x - 74, y - 180, 148, 10);
  ctx.fillStyle = '#3c3f48'; ctx.beginPath(); ctx.moveTo(x - 110, y - 176); ctx.quadraticCurveTo(x - 80, y - 170, x - 60, y - 172); ctx.lineTo(x + 60, y - 172); ctx.quadraticCurveTo(x + 80, y - 170, x + 110, y - 176); ctx.lineTo(x + 40, y - 226); ctx.lineTo(x - 40, y - 226); ctx.closePath(); ctx.fill();
  const sw = Math.sin(G.t * 1.2) * 0.04;
  ctx.save(); ctx.translate(x, y - 170); ctx.rotate(sw);
  ctx.fillStyle = '#5a6a4a'; ctx.beginPath(); ctx.moveTo(-26, 20); ctx.quadraticCurveTo(-30, 80, -36, 100); ctx.lineTo(36, 100); ctx.quadraticCurveTo(30, 80, 26, 20); ctx.quadraticCurveTo(0, 6, -26, 20); ctx.fill();
  ctx.fillStyle = '#7a8a62'; ctx.fillRect(-34, 90, 68, 8); ctx.fillStyle = '#e8c060'; ctx.beginPath(); ctx.arc(0, 60, 7, 0, TAU); ctx.fill();
  ctx.restore();
}
function hanok(x, y, seed) {
  const w = 260;
  ctx.fillStyle = '#8a8478'; ctx.fillRect(x - w / 2 + 10, y - 26, w - 20, 26);
  ctx.fillStyle = '#efe6d2'; ctx.fillRect(x - w / 2 + 24, y - 118, w - 48, 92);
  ctx.fillStyle = '#6a4a2c';
  for (let i = 0; i < 4; i++) ctx.fillRect(x - w / 2 + 24 + i * (w - 54) / 3, y - 118, 8, 92);
  ctx.fillRect(x - w / 2 + 24, y - 118, w - 48, 8);
  ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 1;
  for (let k = 0; k < 2; k++) { const dx = x - w / 2 + 50 + k * 100; ctx.strokeRect(dx, y - 96, 50, 58); for (let j = 1; j < 4; j++) { ctx.beginPath(); ctx.moveTo(dx, y - 96 + j * 14.5); ctx.lineTo(dx + 50, y - 96 + j * 14.5); ctx.stroke(); } }
  ctx.fillStyle = '#3c3f48';
  ctx.beginPath(); ctx.moveTo(x - w / 2 - 28, y - 132); ctx.quadraticCurveTo(x - w / 2, y - 116, x - w / 2 + 20, y - 114);
  ctx.lineTo(x + w / 2 - 20, y - 114); ctx.quadraticCurveTo(x + w / 2, y - 116, x + w / 2 + 28, y - 132);
  ctx.lineTo(x + w / 2 - 30, y - 176); ctx.lineTo(x - w / 2 + 30, y - 176); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#545a66'; ctx.fillRect(x - w / 2 + 26, y - 182, w - 52, 10);
  ctx.strokeStyle = '#2c2e36'; ctx.lineWidth = 2; for (let i = -w / 2 + 10; i < w / 2 - 10; i += 14) { ctx.beginPath(); ctx.moveTo(x + i, y - 170); ctx.lineTo(x + i * 1.08, y - 118); ctx.stroke(); }
}
function tree(x, y, seed) {
  ctx.fillStyle = '#5a3c24'; ctx.beginPath(); ctx.moveTo(x - 10, y); ctx.lineTo(x - 5, y - 120); ctx.lineTo(x + 6, y - 120); ctx.lineTo(x + 12, y); ctx.fill();
  if (G.W.theme === 'peach') { const pk = ['#f2b8c8', '#f8d2dc', '#e898ae']; for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; ctx.fillStyle = pk[i % 3]; ctx.beginPath(); ctx.arc(x + Math.cos(a) * 50, y - 150 + Math.sin(a) * 32, 40, 0, TAU); ctx.fill(); } ctx.fillStyle = '#fff4f8'; for (let i = 0; i < 12; i++) { ctx.beginPath(); ctx.arc(x + Math.cos(i * 2.4) * 58, y - 150 + Math.sin(i * 1.7) * 36, 4, 0, TAU); ctx.fill(); } return; }
  const greens = ['#4f8a4a', '#5f9e52', '#3f7a40'];
  for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; ctx.fillStyle = greens[i % 3]; ctx.beginPath(); ctx.arc(x + Math.cos(a) * 46, y - 150 + Math.sin(a) * 30, 40, 0, TAU); ctx.fill(); }
  ctx.fillStyle = '#ff8a3a'; for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.arc(x + Math.cos(i * 2.4) * 54, y - 150 + Math.sin(i * 1.7) * 34, 5, 0, TAU); ctx.fill(); }
}
function shrine(x, y) {
  ctx.fillStyle = '#8a8478'; ctx.fillRect(x - 90, y - 18, 180, 18);
  ctx.fillStyle = '#c23a2a'; ctx.fillRect(x - 70, y - 110, 10, 92); ctx.fillRect(x + 60, y - 110, 10, 92);
  ctx.fillStyle = '#efe6d2'; ctx.fillRect(x - 60, y - 100, 120, 82);
  ctx.fillStyle = '#3f9a80'; ctx.fillRect(x - 76, y - 118, 152, 10);
  ctx.fillStyle = '#3c3f48'; ctx.beginPath(); ctx.moveTo(x - 110, y - 116); ctx.quadraticCurveTo(x - 80, y - 110, x - 60, y - 112); ctx.lineTo(x + 60, y - 112); ctx.quadraticCurveTo(x + 80, y - 110, x + 110, y - 116); ctx.lineTo(x + 50, y - 160); ctx.lineTo(x - 50, y - 160); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e6b24a'; ctx.font = `28px ${FONT_BRUSH}`; ctx.textAlign = 'center'; ctx.fillText('道觀', x, y - 50);
}
function lanterns(x, y) {
  ctx.strokeStyle = '#3a2a1c'; ctx.lineWidth = 2;
  ctx.fillStyle = '#6a4a2c'; ctx.fillRect(x - 160, y - 200, 6, 200); ctx.fillRect(x + 154, y - 200, 6, 200);
  ctx.beginPath(); ctx.moveTo(x - 157, y - 196); ctx.quadraticCurveTo(x, y - 140, x + 157, y - 196); ctx.stroke();
  for (let i = 1; i < 8; i++) {
    const t = i / 8, lx = x - 157 + t * 314, ly = y - 196 + Math.sin(t * Math.PI) * 52 + 6 + Math.sin(G.t * 2 + i) * 2;
    ctx.fillStyle = i % 2 ? '#d4573b' : '#5b84d6'; rr(lx - 9, ly, 18, 24, 6); ctx.fill();
    ctx.fillStyle = 'rgba(255,220,140,0.35)'; ctx.beginPath(); ctx.arc(lx, ly + 12, 18, 0, TAU); ctx.fill();
  }
}
function banner2(x, y) {
  const m = G.map, ch = m === 'taebaek' ? '護' : '義';
  ctx.fillStyle = '#5a3c24'; ctx.fillRect(x - 3, y - 220, 6, 220);
  const wv = Math.sin(G.t * 2 + x) * 6;
  ctx.fillStyle = m === 'taebaek' ? '#2a3a6a' : '#b8352a';
  ctx.beginPath(); ctx.moveTo(x + 3, y - 216); ctx.lineTo(x + 76 + wv, y - 210); ctx.lineTo(x + 70 + wv, y - 120); ctx.lineTo(x + 3, y - 126); ctx.fill();
  ctx.fillStyle = '#f4ecda'; ctx.font = `40px ${FONT_BRUSH}`; ctx.textAlign = 'center'; ctx.fillText(ch, x + 38 + wv / 2, y - 152);
}

/* ================= sprites ================= */
function drawSprite(key, x, y, hgt, face, o) {
  const I = IMG[key]; if (!I) return;
  o = o || {};
  const s = hgt / I.h, w = I.w * s;
  const f = face * (I.left ? -1 : 1);
  ctx.save();
  ctx.translate(x + (o.dx || 0), y + (o.dy || 0));
  if (o.rot) ctx.rotate(o.rot * face);
  ctx.scale(f * (o.scx || 1), o.scy || 1);
  if (o.alpha != null) ctx.globalAlpha = Math.max(0, o.alpha);
  const ax = I.left ? 1 - I.ax : I.ax;
  const dx = -ax * w;
  const src = o.tint ? tinted(key, o.tint, o.tintK) : I.im;
  ctx.drawImage(src || I.im, dx, -hgt, w, hgt);
  if (o.flash > 0) { ctx.globalAlpha = (o.alpha == null ? 1 : o.alpha) * Math.min(1, o.flash); ctx.drawImage(I.white, dx, -hgt, w, hgt); }
  ctx.restore();
}
function shadowAt(x, y, r) { ctx.fillStyle = 'rgba(10,6,16,0.28)'; ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.3, 0, 0, TAU); ctx.fill(); }

/* ================= people drawn with the dress-up body ================= */
const PLAYER_H = 104;
function hexA(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }
/* the avatar state for a body in the world */
function bodyState(b) {
  const st = { face: b.face, t: G.t + (b.seed || 0), walk: (b.walkT || 0) * 3.1, landT: b.landT || 0 };
  switch (b.pose) {
    case 'dead': st.kind = 'dead'; break;
    case 'climb': st.kind = 'climb'; st.moving = !!b.climbing; break;
    case 'hit': st.kind = 'hit'; break;
    case 'atk': case 'cast': {
      st.style = b.atkStyle || 'swing';
      st.kind = st.style === 'drink' ? 'drink' : 'atk';
      st.k = b.atkDur > 0 ? 1 - Math.max(0, b.atkT) / b.atkDur : 1;
      break;
    }
    case 'jump': st.kind = b.vy < 0 ? 'jump' : 'fall'; break;
    case 'walk': st.kind = 'walk'; break;
    default: st.kind = 'stand';
  }
  return st;
}
function drawPlayer() {
  if (!P) return;
  drawPet();
  const J = curJob(), x = sx(P.x), y = sy(P.y);
  let alpha = 1;
  if (P.inv > 0 && !P.dead && Math.floor(G.t * 18) % 2) alpha = 0.45;
  if (P.dead) alpha = 0.75;
  const look = lookOf(S), st = bodyState(P);
  /* 그림자 분신 */
  if (ST.shadow > 0 && !P.dead) {
    const gst = Object.assign({}, st, { t: st.t - 0.2, k: st.k != null ? Math.max(0, st.k - 0.12) : st.k });
    if (heroFor(look)) drawHero(ctx, x - P.face * 34, y - 4, gst, { tint: '#2a3470', alpha: 0.5 });
    else drawAvatarTinted(ctx, x - P.face * 34, y - 4, look, gst, '#2a3470', 0.5);
  }
  if (J.tier > 0 && (P.buffs && Object.keys(P.buffs).length)) {
    const a = 0.25 + Math.sin(G.t * 3) * 0.1, gr = ctx.createRadialGradient(x, y - 44, 4, x, y - 44, 66);
    gr.addColorStop(0, hexA(J.col, a)); gr.addColorStop(1, hexA(J.col, 0)); ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(x, y - 44, 56, 70, 0, 0, TAU); ctx.fill();
  }
  if (ST.guard > 0) { ctx.strokeStyle = `rgba(200,180,255,${0.35 + Math.sin(G.t * 4) * 0.12})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(x, y - 48, 40, 58, 0, 0, TAU); ctx.stroke(); }
  if (st.kind !== 'climb' && st.kind !== 'dead') shadowAt(x, y + 2, 22);
  if (heroFor(look)) drawHero(ctx, x, y, st, { alpha, look, P });
  else drawAvatar(ctx, x, y, look, st, { alpha });
  if (P.flash > 0) { ctx.save(); ctx.globalAlpha = Math.min(0.7, P.flash * 3); ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.ellipse(x, y - 48, 26, 54, 0, 0, TAU); ctx.fill(); ctx.restore(); }
  tag(x, y + 8, S.name, '#ffffff', 'rgba(22,19,31,0.82)');
  if (S.title && TITLES[S.title]) tag(x, y + 30, TITLES[S.title].name, TITLES[S.title].col, 'rgba(22,19,31,0.7)');
  if (P.say && P.sayT > 0) bubble(x, y - PLAYER_H - 14, P.say, Math.min(1, P.sayT));
  if (P.castT > 0) { ctx.globalAlpha = Math.min(1, P.castT * 2); txt(P.castName, x, y - PLAYER_H - 18 - (1 - P.castT) * 16, 17, J.col, 'center', FONT_UI, true); ctx.globalAlpha = 1; }
}

function drawNpcs() {
  for (const n of G.W.npcs) {
    const x = sx(n.x), y = sy(n.y);
    if (x < -160 || x > VW + 160) continue;
    const d = n.def;
    let top = y - 122;
    if (d.board) { board(x, y); top = y - 150; }
    else if (d.obj === 'jangseung') { shadowAt(x, y + 2, 40); drawSprite('jangseung', x - 30, y + 4, 150, 1, {}); drawSprite('jangseung', x + 30, y + 4, 138, -1, {}); if (S && S.home === G.map) { ctx.fillStyle = `rgba(255,224,138,${0.25 + Math.sin(G.t * 3) * 0.1})`; ctx.beginPath(); ctx.ellipse(x, y, 70, 12, 0, 0, TAU); ctx.fill(); } top = y - 160; }
    else if (d.obj === 'sotdae') { sotdae(x, y, n.t); top = y - 230; }
    else if (d.look) {
      shadowAt(x, y + 2, 22);
      drawAvatar(ctx, x, y, d.look, { kind: 'stand', t: G.t + n.t, face: n.face });
    } else {
      shadowAt(x, y + 2, 22);
      let key = d.img;
      if (d.anim) key = d.anim[Math.floor((G.t + n.t) * 1.6) % 2];
      const hh = (key === 'sapsal' ? 62 : 98) * (SPR[key] && SPR[key].hr ? Math.min(1.1, SPR[key].hr) : 1);
      const k = Math.sin((G.t + n.t) * 2.2);
      drawSprite(key, x, y, hh, n.face, { scy: 1 + k * 0.012, scx: 1 - k * 0.006 });
      if (n.id === 'sapsal') top = y - 82;
    }
    const near = G.near === n;
    tagNpc(x, y + 8, d.title, d.name, near);
    const mk = S ? npcMark(n.id) : null;
    if (mk) questMark(x, top - 12 + Math.sin(G.t * 4) * 4, mk);
    if (near) keyHint(x, top - 44, isTouch() ? '▲ 또는 눌러서 말 걸기' : '↑ 또는 E 말 걸기');
  }
  for (const a of G.W.ambient) {
    const x = sx(a.x), y = sy(a.y); if (x < -120 || x > VW + 120) continue;
    shadowAt(x, y + 2, 18);
    const hop = Math.abs(Math.sin(G.t * 5 + a.t)) * 5;
    drawSprite(a.key, x, y - hop, 92, a.face, {});
  }
}
function board(x, y) {
  ctx.fillStyle = '#5a3c24'; ctx.fillRect(x - 56, y - 110, 8, 110); ctx.fillRect(x + 48, y - 110, 8, 110);
  ctx.fillStyle = '#8a6438'; ctx.fillRect(x - 64, y - 130, 128, 84);
  ctx.fillStyle = '#3c3f48'; ctx.beginPath(); ctx.moveTo(x - 76, y - 128); ctx.lineTo(x, y - 150); ctx.lineTo(x + 76, y - 128); ctx.fill();
  ctx.fillStyle = '#f4ecda'; ctx.fillRect(x - 54, y - 122, 46, 62); ctx.fillRect(x + 4, y - 118, 48, 56);
  ctx.fillStyle = '#2a1a10'; for (let i = 0; i < 4; i++) { ctx.fillRect(x - 48, y - 114 + i * 12, 34, 2); ctx.fillRect(x + 10, y - 110 + i * 11, 36, 2); }
}
/* 솟대: a tall pole with wooden birds that carry you between villages */
function sotdae(x, y, seed) {
  const free = S && S.flags && S.flags.sotdae;
  if (free) { const gr = ctx.createRadialGradient(x, y - 200, 4, x, y - 200, 70); gr.addColorStop(0, `rgba(170,230,255,${0.45 + Math.sin(G.t * 3) * 0.12})`); gr.addColorStop(1, 'rgba(170,230,255,0)'); ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y - 200, 70, 0, TAU); ctx.fill(); }
  ctx.fillStyle = '#8a8478'; ctx.beginPath(); ctx.ellipse(x, y - 4, 26, 8, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#6a4a2c'; ctx.fillRect(x - 4, y - 206, 8, 206);
  ctx.strokeStyle = '#4a3420'; ctx.lineWidth = 2; for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.moveTo(x - 4, y - 30 - i * 30); ctx.lineTo(x + 4, y - 40 - i * 30); ctx.stroke(); }
  const bird = (bx, by, s2, ph) => {
    const bob = Math.sin(G.t * 2 + ph) * 2;
    ctx.save(); ctx.translate(bx, by + bob); ctx.scale(s2, 1);
    ctx.fillStyle = '#8a6438'; ctx.beginPath(); ctx.ellipse(0, 0, 22, 8, -0.1, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.moveTo(18, -3); ctx.quadraticCurveTo(28, -18, 30, -22); ctx.lineTo(34, -20); ctx.quadraticCurveTo(30, -8, 22, 2); ctx.fill();
    ctx.fillStyle = '#c0915a'; ctx.beginPath(); ctx.moveTo(34, -22); ctx.lineTo(42, -20); ctx.lineTo(34, -18); ctx.fill();
    ctx.fillStyle = '#5a3c24'; ctx.beginPath(); ctx.moveTo(-18, -2); ctx.lineTo(-30, -8); ctx.lineTo(-28, 4); ctx.fill();
    ctx.fillStyle = '#2a1a10'; ctx.beginPath(); ctx.arc(31, -19, 1.5, 0, TAU); ctx.fill();
    ctx.restore();
  };
  bird(x + 4, y - 212, 1, seed);
  ctx.fillStyle = '#6a4a2c'; ctx.fillRect(x - 40, y - 176, 80, 5);
  bird(x - 30, y - 182, -0.7, seed + 1); bird(x + 34, y - 182, 0.7, seed + 2);
}

/* ================= monsters ================= */
function drawMobs() {
  for (const m of G.mobs) drawMob(m);
  if (G.boss) drawMob(G.boss);
}
function drawMob(m) {
  const x = sx(m.x), y = sy(m.y);
  const drawKey = m.draw || m.d.draw, imgKey = m.img || m.d.img;
  if (drawKey !== 'imugi' && (x < -280 || x > VW + 280 || y < -300 || y > VH + 300)) return;
  const o = { flash: m.flash > 0 ? m.flash * 7 : 0, tint: m.tint || m.d.tint, tintK: 0.85 };
  let alpha = 1;
  if (m.appear > 0) alpha = 1 - m.appear / 0.6;
  if (m.dead) { alpha = 1 - m.dieT / 0.7; o.dy = m.dieT * 30; o.rot = m.dieT * 0.6; }
  if (m.alpha != null && m.alpha < 1) alpha = Math.min(alpha, m.alpha);
  alpha = Math.max(0, alpha); o.alpha = alpha;
  const flying = m.ai === 'fly' || m.fly;
  if (flying && !m.boss) { o.dy = (o.dy || 0) + Math.sin(m.bob * 3) * 5; }
  else if (!m.dead) {
    if (m.st === 'walk') { const k = m.bob * (m.boss ? 7 : 9); o.dy = -Math.abs(Math.sin(k)) * 3; o.rot = Math.sin(k) * 0.04; }
    if (m.st === 'wind') { o.dx = Math.sin(G.t * 60) * 2.5; o.scy = 0.94; o.scx = 1.04; }
    if (m.vy < 0 && !drawKey) { o.scy = 1.06; o.scx = 0.95; }
  }
  if (m.stun > 0 && !m.boss) o.rot = Math.sin(G.t * 20) * 0.05;
  if (!flying && !m.dead && drawKey !== 'imugi') shadowAt(x, sy(m.plat ? m.plat.y : m.y) + 2, m.boss ? 70 : m.h * 0.3);
  if (m.boss && m.fly && drawKey !== 'imugi' && !m.dead) shadowAt(x, sy(G.W.gy) + 2, 50);
  if (m.guard && !m.dead && G.boss && G.boss.shield) {
    ctx.strokeStyle = `rgba(255,224,138,${0.4 + Math.sin(G.t * 6) * 0.2})`; ctx.lineWidth = 2; ctx.setLineDash([8, 6]);
    ctx.beginPath(); ctx.moveTo(x, y - m.h * 0.6); ctx.lineTo(sx(G.boss.x), sy(G.boss.y) - G.boss.h * 0.6); ctx.stroke(); ctx.setLineDash([]);
  }
  if (m.hitK > 0 && !m.dead) { const hk = m.hitK * (m.boss ? 0.35 : 1); o.scx = (o.scx || 1) * (1 - 0.16 * hk); o.scy = (o.scy || 1) * (1 + 0.12 * hk); }
  if (!m.dead && !m.boss && m.st === 'wind') drawTelegraph(m, x, y);
  drawElite(m, x, y);
  if (drawKey === 'imugi') { ctx.save(); ctx.globalAlpha = alpha; drawImugi(ctx, m, G.camX, G.camY); ctx.restore(); }
  else if (drawKey) {
    ctx.save(); ctx.translate(x + (o.dx || 0), y + (o.dy || 0));
    if (o.rot) ctx.rotate(o.rot * m.face);
    const [scx, scy] = squashOf(m);
    ctx.scale(m.face * scx * (o.scx || 1), scy * (o.scy || 1));
    ctx.globalAlpha = alpha;
    if (o.flash > 0) ctx.filter = 'brightness(2.2)';
    if (drawKey === 'wking') drawWking(ctx, m, m.h); else if (MOB_DRAW[drawKey]) MOB_DRAW[drawKey](ctx, m, m.h);
    ctx.filter = 'none';
    ctx.restore();
  } else {
    if (m.boss && m.heat > 0) { o.tint = '#ff7a3a'; o.tintK = 0.55; }
    drawSprite(imgKey, x, y, m.h, m.face, o);
  }
  if (m.boss && m.shield && !m.dead) {
    const r = m.h * 0.75, a = 0.35 + Math.sin(G.t * 4) * 0.1;
    ctx.strokeStyle = `rgba(255,224,138,${a + 0.3})`; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(x, y - m.h * 0.48, r * 0.7, r * 0.8, 0, 0, TAU); ctx.stroke();
    ctx.fillStyle = `rgba(255,224,138,${a * 0.35})`; ctx.fill();
    for (let i = 0; i < 6; i++) { const an = G.t * 1.5 + i * TAU / 6; txt('禁', x + Math.cos(an) * r * 0.7, y - m.h * 0.48 + Math.sin(an) * r * 0.8 + 6, 16, '#ffe08a', 'center', FONT_BRUSH, true); }
  }
  if (m.stun > 0 && !m.dead && !m.boss) { ctx.strokeStyle = '#ff6a6a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(x, y - m.h * 0.5, m.h * 0.34, 10, 0, 0, TAU); ctx.stroke(); }
  if (!m.boss && !m.dead && (m.hpT > 0 || m.add || m.elite)) {
    const w = 64, bx = x - w / 2, by = y - m.h - 22 + (flying ? Math.sin(m.bob * 3) * 5 : 0);
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; rr(bx - 1, by - 1, w + 2, 8, 3); ctx.fill();
    ctx.fillStyle = m.guard ? '#e8b040' : '#e0503a'; rr(bx, by, w * Math.max(0, m.hp / m.mhp), 6, 3); ctx.fill();
    txt((m.guard ? '수호병 ' : m.elite ? '정예 ' : '') + 'Lv.' + m.lv + ' ' + m.d.name, x, by - 5, 12, m.lv > S.lv + 5 ? '#ff9a8a' : '#f4ecda', 'center', FONT_UI, true);
  }
  if (m.boss) for (const r of m.rings) { ctx.strokeStyle = `rgba(255,255,255,${0.8 * (1 - r.r / r.max)})`; ctx.lineWidth = 6; ctx.beginPath(); ctx.ellipse(sx(r.x), sy(G.W.gy) - 8, r.r, r.r * 0.14, 0, 0, TAU); ctx.stroke(); }
}

/* a monster winding up shows where its blow will land, so it can be dodged */
function drawTelegraph(m, x, y) {
  const dur = m.ai === 'charge' ? 0.55 : 0.65, k = clamp(1 - m.t / dur, 0, 1), gy = sy(m.plat ? m.plat.y : m.y);
  ctx.save();
  if (m.ai === 'slam') {
    const R = m.d.slamR || 210;
    ctx.fillStyle = `rgba(255,70,50,${0.1 + 0.12 * k})`; ctx.beginPath(); ctx.ellipse(x, gy, R, R * 0.16, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,90,60,0.28)'; ctx.beginPath(); ctx.ellipse(x, gy, R * k, R * 0.16 * k, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(255,110,80,0.85)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(x, gy, R, R * 0.16, 0, 0, TAU); ctx.stroke();
  } else if (m.ai === 'charge') {
    const L = 330, F = m.face, top = gy - Math.min(70, m.h * 0.7), x0 = F > 0 ? x : x - L;
    ctx.fillStyle = `rgba(255,70,50,${0.08 + 0.1 * k})`; ctx.fillRect(x0, top, L, gy - top);
    ctx.fillStyle = 'rgba(255,90,60,0.26)'; ctx.fillRect(F > 0 ? x : x - L * k, top, L * k, gy - top);
    ctx.strokeStyle = 'rgba(255,120,90,0.8)'; ctx.lineWidth = 3;
    for (let i = 1; i <= 3; i++) { const cx = x + F * (L * i / 4), cy = (top + gy) / 2; ctx.beginPath(); ctx.moveTo(cx - F * 10, cy - 12); ctx.lineTo(cx + F * 4, cy); ctx.lineTo(cx - F * 10, cy + 12); ctx.stroke(); }
  }
  txt('!', x, y - m.h - 26 + Math.sin(G.t * 20) * 2, 30, '#ff5a3a', 'center', FONT_UI, true);
  ctx.restore();
}

/* ================= other players ================= */
function drawGhosts() {
  for (const g of GHOSTS.values()) {
    const x = sx(g.x), y = sy(g.y); if (x < -120 || x > VW + 120) continue;
    const b = { face: g.f, pose: g.p, walkT: g.walkT, vy: g.vy || 0, atkT: g.atkT || 0, atkDur: 0.45, seed: g.seed, atkStyle: 'swing' };
    shadowAt(x, y + 2, 22);
    drawAvatar(ctx, x, y, g.look || { g: 'm', hs: 'sangtu', hc: 0, sk: 0, ey: 0 }, bodyState(b), { alpha: 0.95 });
    tag(x, y + 8, g.n + ' · Lv.' + g.lv, '#bfe0ff', 'rgba(20,30,60,0.82)');
    if (g.sayT > 0) bubble(x, y - PLAYER_H - 14, g.say, Math.min(1, g.sayT));
  }
}

/* ================= weather drawn over the world ================= */
function drawWeather() {
  const T = THEMES[G.W.theme]; if (!T || !T.wx) return;
  const n = T.wxN || (T.wx === 'snow' ? 60 : T.wx === 'petals' ? 26 : 18), t = G.t;
  for (let i = 0; i < n; i++) {
    const r1 = ((i * 9301 + 49297) % 233280) / 233280, r2 = ((i * 4271 + 1237) % 1000) / 1000, r3 = ((i * 7919) % 97) / 97;
    if (T.wx === 'snow') {
      const x = ((r1 * VW * 1.4 + Math.sin(t * 0.8 + i) * 30 - G.camX * 0.3 + t * 18) % (VW + 40) + VW + 40) % (VW + 40) - 20, y = ((r2 * VH + t * (40 + r3 * 50)) % (VH + 20)) - 10;
      ctx.fillStyle = `rgba(255,255,255,${0.55 + r3 * 0.4})`; ctx.beginPath(); ctx.arc(x, y, 1.5 + r3 * 2.5, 0, TAU); ctx.fill();
    } else if (T.wx === 'petals' || T.wx === 'maple') {
      const x = ((r1 * VW * 1.4 - t * (30 + r3 * 30) - G.camX * 0.3) % (VW + 40) + VW + 40) % (VW + 40) - 20, y = ((r2 * VH + t * (26 + r3 * 30)) % (VH + 20)) - 10;
      ctx.save(); ctx.translate(x, y); ctx.rotate(t * (1 + r3) + i); ctx.fillStyle = T.wx === 'maple' ? ['#e05a2a', '#f08a3a', '#c8352a'][i % 3] : ['#f8c8d8', '#ffe4ee', '#f2a8c0'][i % 3];
      ctx.beginPath(); ctx.ellipse(0, 0, 5 + r3 * 2, 3, 0, 0, TAU); ctx.fill(); ctx.restore();
    } else if (T.wx === 'fireflies') {
      const x = (r1 * VW + Math.sin(t * 0.5 + i) * 60 + VW) % VW, y = VH * 0.3 + r2 * VH * 0.6 + Math.cos(t * 0.7 + i * 2) * 30;
      ctx.fillStyle = `rgba(255,236,140,${0.3 + 0.5 * Math.abs(Math.sin(t * 2 + i))})`; ctx.beginPath(); ctx.arc(x, y, 2.5, 0, TAU); ctx.fill();
    } else if (T.wx === 'wisps') {
      const x = (r1 * VW + Math.sin(t * 0.3 + i) * 80 + VW) % VW, y = VH - ((r2 * VH + t * (20 + r3 * 20)) % VH);
      const gr = ctx.createRadialGradient(x, y, 1, x, y, 10 + r3 * 8); gr.addColorStop(0, 'rgba(200,170,255,0.6)'); gr.addColorStop(1, 'rgba(160,120,255,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, 10 + r3 * 8, 0, TAU); ctx.fill();
    }
  }
}


/* ================= the dress-up body =================
   Everyone drawn here is made of parts so gear shows on the body.
   Facing right; angles for arms and legs are 0 = hanging down, + = toward the front. */
const SKIN = ['#f8dcc0', '#efc6a0', '#d6a476'];
const HAIR = ['#1e1a1c', '#4a3020', '#26283a', '#7a7470'];
const HAIR_NAME = ['먹빛', '밤색', '검푸른', '잿빛'];
const SKIN_NAME = ['뽀얀', '따스한', '구릿빛'];
const EYE_NAME = ['동글눈', '웃는눈', '매서운눈'];
const HAIR_STYLES = { m: [['sangtu', '상투'], ['deobeok', '더벅머리'], ['daenggi', '댕기머리']], f: [['daenggi', '댕기머리'], ['jjok', '쪽진머리'], ['danbal', '단발']] };
const OL = '#3e2e22';

const TOPS = {
  base_m:   { body: '#f6f2e6', sleeve: 'none', len: 'short', pants: '#f2ede0', pantsLen: 'knee', vest: 1 },
  base_f:   { body: '#f6f2e6', sleeve: 'short', len: 'short', pants: '#f2ede0', pantsLen: 'full' },
  jeogori:  { body: '#e6d8b8', sleeve: 'long', len: 'short', collar: '#fbf7ec', tie: '#c0603a', pants: '#e0d4b6', pantsLen: 'full', daenim: '#7a5a3a' },
  kwaeja:   { body: '#d8d4cc', sleeve: 'long', len: 'short', over: '#2c3550', overTrim: '#c0392b', overLen: 'knee', pants: '#2a2a34', pantsLen: 'full', wraps: '#e8e0d0' },
  cheollik: { body: '#2f4a7a', sleeve: 'long', len: 'knee', belt: '#b8402c', pants: '#f0ece0', pantsLen: 'full', pleat: 1 },
  jangsam:  { body: '#8c8a84', sleeve: 'wide', len: 'calf', sash: '#b8402c', pants: '#d8d4c8', pantsLen: 'full' },
  dopo:     { body: '#f4efe2', sleeve: 'wide', len: 'calf', belt: '#3a5ea8', pants: '#f8f4ea', pantsLen: 'full', collar: '#2c3a5c' },
  mubok:    { body: '#c8352a', sleeve: 'stripe', len: 'calf', skirt: '#2f5ab0', belt: '#f2c24a', pants: '#f0ece0', pantsLen: 'full' },
  armor:    { body: '#2f4a8a', sleeve: 'long', len: 'knee', belt: '#b8402c', studs: '#e8c060', trim: '#1e2a4a', pants: '#f0ece0', pantsLen: 'full' },
  heukkwae: { body: '#3a3a44', sleeve: 'long', len: 'short', over: '#141418', overTrim: '#d4573b', overLen: 'knee', pants: '#1e1e24', pantsLen: 'full', wraps: '#d4573b' },
  goldarmor:{ body: '#a8322a', sleeve: 'long', len: 'knee', belt: '#1e1e24', studs: '#ffe08a', trim: '#e8b040', pants: '#f0ece0', pantsLen: 'full' },
  hakchang: { body: '#f8f6f0', sleeve: 'wide', len: 'calf', belt: '#1e1e24', trim: '#1e1e24', pants: '#f8f4ea', pantsLen: 'full' },
};
function topSpec(look) {
  const id = look.top;
  if (!id) return look.g === 'f' ? TOPS.base_f : TOPS.base_m;
  if (id.startsWith('chima')) { const [, a, b] = id.split(':'); return { body: a || '#c8576a', sleeve: 'long', len: 'ankle', skirt: b || '#f4ecda', chima: 1, collar: '#fbf7ec', tie: '#8a2a3a', pants: '#f2ede0', pantsLen: 'full' }; }
  return TOPS[id] || TOPS.base_m;
}
function lighten(hex, k) { return shade(hex, k); }

/* pose → angles. k is 0..1 through an attack */
function avatarPose(st) {
  const p = { legF: 0, legB: 0, armF: 0.18, armB: -0.2, bob: 0, lean: 0, wAng: null, spin: 0, squash: 1, armBx: 0 };
  const t = st.t || 0;
  switch (st.kind) {
    case 'walk': { const s = Math.sin(st.walk * 2.4); p.legF = s * 0.7; p.legB = -s * 0.7; p.armF = -s * 0.5 + 0.15; p.armB = s * 0.5 - 0.1; p.bob = -Math.abs(Math.cos(st.walk * 2.4)) * 3; p.lean = 0.06; break; }
    case 'jump': p.legF = 0.75; p.legB = -0.3; p.armF = -0.7; p.armB = -1.3; break;
    case 'fall': p.legF = 0.3; p.legB = 0.15; p.armF = -1.5; p.armB = -1.8; break;
    case 'climb': { const s = Math.sin(t * 9) * (st.moving ? 1 : 0.2); p.armF = 2.8 + s * 0.3; p.armB = 2.8 - s * 0.3; p.legF = 0.4 + s * 0.4; p.legB = 0.4 - s * 0.4; p.lean = 0; break; }
    case 'hit': p.lean = -0.25; p.armF = -1.6; p.armB = -1.9; p.legF = 0.3; p.legB = -0.3; break;
    case 'dead': break;
    case 'drink': p.armF = 2.55; p.lean = -0.08; p.armB = -0.3; break;
    case 'atk': {
      const k = clamp(st.k || 0, 0, 1), sty = st.style || 'swing';
      p.legF = 0.35; p.legB = -0.35; p.armB = -0.5;
      if (sty === 'swing' || sty === 'overhead' || sty === 'throw') {
        const top = sty === 'overhead' ? -3.0 : -2.5, end = sty === 'overhead' ? 1.6 : sty === 'throw' ? 1.5 : 1.25;
        if (k < 0.28) p.armF = lerp(0.2, top, easeOutC(k / 0.28));
        else if (k < 0.55) p.armF = lerp(top, end, easeOutC((k - 0.28) / 0.27));
        else p.armF = lerp(end, 0.6, (k - 0.55) / 0.45);
        p.lean = k < 0.28 ? -0.08 : k < 0.55 ? 0.16 : 0.08; p.wAng = p.armF;
        if (sty === 'throw') p.wAng = null;
      } else if (sty === 'thrust' || sty === 'punch') {
        const e = k < 0.3 ? -k / 0.3 : k < 0.6 ? (k - 0.3) / 0.3 : 1 - (k - 0.6) / 0.4;
        p.armF = 1.57 - 0.35 + e * 0.35; p.armBx = -e * 6; p.lean = 0.05 + e * 0.12; p.wAng = 1.57; p.thrustX = Math.max(0, e) * 10;
        if (sty === 'punch') { p.armB = -0.9; p.wAng = null; }
      } else if (sty === 'bow') {
        const pull = k < 0.4 ? k / 0.4 : 1 - (k - 0.4) / 0.6;
        p.armF = 1.57; p.armB = 1.57 - 0.05; p.bowPull = pull; p.lean = -0.02;
      } else if (sty === 'shoulder') {
        p.armF = 1.2; p.armB = 1.0; p.lean = k < 0.3 ? 0 : -0.12 * (1 - k); p.shoulder = 1;
      } else if (sty === 'cast' || sty === 'palm') {
        const e = Math.sin(Math.min(1, k * 1.4) * Math.PI);
        p.armF = lerp(0.6, sty === 'palm' ? 1.57 : 2.2, Math.min(1, k * 2.2)); p.lean = 0.06 * e;
        if (sty === 'palm') { p.armB = 1.45; p.lean = 0.14 * e; }
        else p.armB = -0.5 - e * 0.6;
        p.glow = e;
      } else if (sty === 'spin') {
        p.spin = k; p.armF = 1.6; p.armB = -1.6; p.legF = 0.5; p.legB = -0.5;
      } else if (sty === 'flick') {
        p.armF = lerp(-0.4, 1.55, easeOutC(Math.min(1, k * 1.8))); p.lean = 0.08;
      } else if (sty === 'roar') {
        const e = Math.sin(k * Math.PI); p.armF = 2.3 * e + 0.2; p.armB = 2.0 * e; p.lean = -0.15 * e;
      } else { p.armF = 1.4; }
      break;
    }
    default: { const k = Math.sin(t * 2.6); p.bob = k * 1.1; p.armF = 0.18 + k * 0.03; p.armB = -0.2 - k * 0.03; }
  }
  if (st.landT > 0) p.squash = 1 - st.landT * 0.7;
  return p;
}
const easeOutC = t => 1 - Math.pow(1 - t, 3);

function limbTo(c, x, y, ang, len) { return { x: x + Math.sin(ang) * len, y: y + Math.cos(ang) * len }; }
function stroke(c, x0, y0, x1, y1, w, col) { c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); }

/* main entry: draws a whole person with feet at (x,y) */
function drawAvatar(c, x, y, look, st, opt) {
  opt = opt || {};
  const sc = opt.scale || 1.18, face = st.face || 1;
  const P = avatarPose(st);
  const skin = SKIN[look.sk | 0] || SKIN[0], hair = HAIR[look.hc | 0] || HAIR[0];
  const T = topSpec(look);
  c.save();
  c.translate(x, y);
  if (opt.alpha != null) c.globalAlpha *= opt.alpha;
  if (st.kind === 'dead') { c.rotate(-face * 1.45); c.translate(0, 6); }
  c.scale(sc * face * (P.spin ? Math.cos(P.spin * Math.PI * 4) : 1), sc * P.squash);
  c.translate((P.thrustX || 0) * 0.5, P.bob);
  c.rotate(P.lean);
  const hip = { x: 0, y: -24 }, sh = { x: 1, y: -47 };
  const long = T.len !== 'short' || T.chima;
  const sway = st.kind === 'walk' ? Math.sin(st.walk * 2.4) * 3 : (st.kind === 'jump' || st.kind === 'fall') ? -4 : 0;

  /* back leg and foot */
  drawLeg(c, hip.x - 3, hip.y, P.legB, look, T, skin, true);
  /* back arm */
  const hb = drawArm(c, sh.x - 4 + P.armBx, sh.y, P.armB, T, skin, true);
  /* hair that hangs behind */
  drawHairBack(c, look, hair, st);
  /* front leg goes under long robes */
  if (long) drawLeg(c, hip.x + 3, hip.y, P.legF, look, T, skin, false);
  /* body */
  drawTorso(c, look, T, sway, skin);
  if (!long) drawLeg(c, hip.x + 3, hip.y, P.legF, look, T, skin, false);
  /* the back hand holds the bow string or the far end of a tube */
  if (P.shoulder && look.wpn === 'rocket') drawWeapon(c, 'rocket', sh.x + 6, sh.y - 6, 1.57, { st, P, hb });
  /* head */
  drawHead(c, look, skin, hair, st, P);
  /* front arm and what it holds */
  const fa = limbTo(c, sh.x + 3 + (P.thrustX || 0) * 0.4, sh.y, P.armF, 20);
  const wk = st.kind === 'climb' || st.kind === 'dead' ? null : (st.kind === 'drink' ? 'gourd' : look.wpn);
  const wAng = P.wAng != null ? P.wAng : idleWeaponAngle(wk, P.armF);
  const behind = wk === 'bow' || wk === 'rocket' && P.shoulder;
  if (wk && wk !== 'rocket' && behind) drawWeapon(c, wk, fa.x, fa.y, wAng, { st, P, hb });
  drawArm(c, sh.x + 3 + (P.thrustX || 0) * 0.4, sh.y, P.armF, T, skin, false);
  if (wk && !behind && !(wk === 'rocket' && P.shoulder)) drawWeapon(c, wk, fa.x, fa.y, wAng, { st, P, hb });
  if (P.glow > 0.05) { c.fillStyle = `rgba(255,236,170,${0.55 * P.glow})`; c.beginPath(); c.arc(fa.x, fa.y, 9 + P.glow * 6, 0, TAU); c.fill(); }
  /* 노리개 on the sash */
  if (look.acc) drawNorigae(c, look.acc, sway);
  c.restore();
}
function idleWeaponAngle(k, armF) {
  switch (k) {
    case 'spear': case 'staff': case 'broom': case 'beads': return 3.0;
    case 'bow': return 3.14;
    case 'rocket': return 2.4;
    case 'blade': case 'flail': case 'sickle': return armF + 1.6;
    default: return armF + 0.9;
  }
}

function drawLeg(c, x, y, ang, look, T, skin, back) {
  const end = limbTo(c, x, y, ang, 22);
  const pantsCol = back ? shade(T.pants, -0.08) : T.pants;
  if (T.pantsLen === 'knee') {
    const mid = { x: x + (end.x - x) * 0.55, y: y + (end.y - y) * 0.55 };
    stroke(c, mid.x, mid.y, end.x, end.y, 7.5, back ? shade(skin, -0.08) : skin);
    stroke(c, x, y, mid.x, mid.y, 10, pantsCol);
  } else {
    stroke(c, x, y, end.x, end.y, 9.5, pantsCol);
    if (T.daenim) { c.fillStyle = T.daenim; c.beginPath(); c.ellipse(end.x, end.y - 4, 5, 2, ang, 0, TAU); c.fill(); }
    if (T.wraps) { stroke(c, x + (end.x - x) * 0.55, y + (end.y - y) * 0.55, end.x, end.y - 2, 9, T.wraps); }
  }
  drawFoot(c, end.x, end.y, look.shoe, skin, back);
}
function drawFoot(c, x, y, shoe, skin, back) {
  const d = back ? -0.08 : 0;
  switch (shoe) {
    case 'jipsin': case 'mituri': {
      c.fillStyle = shade(shoe === 'jipsin' ? '#d9b46a' : '#e4d0a0', d); c.beginPath(); c.ellipse(x + 3, y + 1, 7.5, 3.4, 0, 0, TAU); c.fill();
      c.fillStyle = skin; c.beginPath(); c.ellipse(x + 2, y - 1, 5, 2.4, 0, 0, TAU); c.fill();
      c.strokeStyle = '#8a6a34'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(x - 2, y - 2); c.lineTo(x + 6, y - 1); c.stroke();
      break;
    }
    case 'gajuk': c.fillStyle = shade('#2a2224', d); c.beginPath(); c.ellipse(x + 3, y, 8, 4, 0, 0, TAU); c.fill(); break;
    case 'mokhwa': c.fillStyle = shade('#1e1a1c', d); rrPath(c, x - 5, y - 13, 10, 14, 3); c.fill(); c.beginPath(); c.ellipse(x + 3, y, 8, 3.8, 0, 0, TAU); c.fill(); c.fillStyle = '#b8402c'; c.fillRect(x - 5, y - 13, 10, 2); break;
    case 'taesa': c.fillStyle = shade('#2c3a6a', d); c.beginPath(); c.ellipse(x + 3, y, 8, 3.8, 0, 0, TAU); c.fill(); c.fillStyle = '#d4573b'; c.beginPath(); c.arc(x + 9, y - 2, 2, 0, TAU); c.fill(); c.fillStyle = '#f2c24a'; c.fillRect(x - 1, y - 2, 4, 1.5); break;
    default: c.fillStyle = shade(skin, d - 0.04); c.beginPath(); c.ellipse(x + 3, y, 6.5, 3, 0, 0, TAU); c.fill(); /* bare feet */
  }
}
function drawArm(c, x, y, ang, T, skin, back) {
  const end = limbTo(c, x, y, ang, 20);
  const col = back ? shade(T.body, -0.12) : T.body;
  if (T.sleeve === 'none') stroke(c, x, y, end.x, end.y, 7.5, back ? shade(skin, -0.08) : skin);
  else if (T.sleeve === 'short') { const m = { x: x + (end.x - x) * 0.45, y: y + (end.y - y) * 0.45 }; stroke(c, m.x, m.y, end.x, end.y, 7.5, back ? shade(skin, -0.08) : skin); stroke(c, x, y, m.x, m.y, 10, col); }
  else if (T.sleeve === 'wide') {
    stroke(c, x, y, end.x, end.y, 11, col);
    c.fillStyle = col; c.beginPath(); c.moveTo(x, y); c.lineTo(end.x + Math.cos(ang) * 8, end.y - Math.sin(ang) * 8); c.lineTo(end.x - Math.cos(ang) * 5 + Math.sin(ang) * 3, end.y + Math.sin(ang) * 5 + Math.cos(ang) * 3); c.closePath(); c.fill();
  } else if (T.sleeve === 'stripe') {
    stroke(c, x, y, end.x, end.y, 11, col);
    const cols = ['#f2c24a', '#3f9a80', '#f4ecda', '#2f5ab0'];
    for (let i = 0; i < 4; i++) { const k = 0.35 + i * 0.15; const px = x + (end.x - x) * k, py = y + (end.y - y) * k; c.fillStyle = cols[i]; c.beginPath(); c.arc(px, py, 5.2, 0, TAU); c.fill(); }
  } else stroke(c, x, y, end.x, end.y, 10, col);
  c.fillStyle = back ? shade(skin, -0.08) : skin; c.beginPath(); c.arc(end.x, end.y, 4, 0, TAU); c.fill();
  return end;
}
function drawTorso(c, look, T, sway, skin) {
  c.lineWidth = 1.4; c.strokeStyle = OL;
  /* the upper garment */
  c.fillStyle = T.body;
  c.beginPath(); c.moveTo(-9, -50); c.lineTo(10, -50); c.lineTo(11, -26); c.lineTo(-10, -26); c.closePath(); c.fill(); c.stroke();
  if (T.vest) { /* 등거리: arms and shoulders bare */
    c.fillStyle = skin; c.beginPath(); c.moveTo(-3, -50); c.lineTo(5, -50); c.lineTo(1, -42); c.closePath(); c.fill();
    c.strokeStyle = '#d8d0bc'; c.lineWidth = 1; c.beginPath(); c.moveTo(-6, -40); c.lineTo(8, -40); c.stroke();
  }
  /* long hems and skirts */
  const bottom = T.chima ? -1 : T.len === 'calf' ? -6 : T.len === 'knee' ? -12 : null;
  if (bottom != null) {
    c.fillStyle = T.chima ? T.skirt : (T.skirt || T.body);
    c.beginPath(); c.moveTo(-10, -28); c.lineTo(11, -28); c.lineTo(15 + sway * 0.3, bottom); c.quadraticCurveTo(2, bottom + 3, -15 - sway, bottom); c.closePath(); c.fill(); c.stroke();
    if (T.pleat) { c.strokeStyle = shade(T.body, -0.25); c.lineWidth = 1; for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(i * 3.5, -26); c.lineTo(i * 5 + sway * 0.2, bottom - 1); c.stroke(); } }
    if (T.trim) { c.strokeStyle = T.trim; c.lineWidth = 2.2; c.beginPath(); c.moveTo(15 + sway * 0.3, bottom); c.quadraticCurveTo(2, bottom + 3, -15 - sway, bottom); c.stroke(); }
    if (T.chima && look.apron) { c.fillStyle = '#f4efe2'; c.beginPath(); c.moveTo(-6, -27); c.lineTo(10, -27); c.lineTo(11, -10); c.lineTo(-4, -10); c.closePath(); c.fill(); }
  }
  /* an over-vest (쾌자) */
  if (T.over) {
    c.fillStyle = T.over; c.beginPath(); c.moveTo(-9, -50); c.lineTo(6, -50); c.lineTo(9, -14); c.lineTo(-13 - sway, -12); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = T.overTrim; c.lineWidth = 2; c.beginPath(); c.moveTo(6, -50); c.lineTo(9, -14); c.stroke();
  }
  /* studs of armour */
  if (T.studs) { c.fillStyle = T.studs; for (let r = 0; r < 4; r++) for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(-6 + i * 6 + (r % 2) * 3, -46 + r * 9, 1.4, 0, TAU); c.fill(); } }
  /* collar */
  if (T.collar && !T.vest) { c.strokeStyle = T.collar; c.lineWidth = 3; c.beginPath(); c.moveTo(-5, -50); c.lineTo(5, -37); c.lineTo(9, -50); c.stroke(); }
  if (T.tie) { c.strokeStyle = T.tie; c.lineWidth = 2; c.beginPath(); c.moveTo(4, -40); c.quadraticCurveTo(10, -34, 7, -28); c.stroke(); }
  /* belt or sash */
  if (T.belt) { c.fillStyle = T.belt; c.fillRect(-10, -31, 22, 4); c.strokeStyle = T.belt; c.lineWidth = 2; c.beginPath(); c.moveTo(-8, -28); c.quadraticCurveTo(-14 - sway, -20, -12 - sway * 1.4, -12); c.stroke(); }
  if (T.sash) { c.strokeStyle = T.sash; c.lineWidth = 4; c.beginPath(); c.moveTo(-8, -50); c.lineTo(10, -28); c.stroke(); }
  if (!T.belt && !T.sash && T !== TOPS.base_m && T !== TOPS.base_f && !T.chima) { c.fillStyle = shade(T.body, -0.3); c.fillRect(-10, -30, 21, 2.5); }
}
function drawHairBack(c, look, hair, st) {
  const swing = st.kind === 'walk' ? Math.sin(st.walk * 2.4) * 0.15 : st.kind === 'jump' ? -0.4 : st.kind === 'fall' ? 0.5 : 0;
  if (look.hs === 'daenggi') {
    c.save(); c.translate(-8, -60); c.rotate(0.25 + swing);
    c.strokeStyle = hair; c.lineWidth = 5; c.lineCap = 'round'; c.beginPath(); c.moveTo(0, 0); c.lineTo(-2, 30); c.stroke();
    c.strokeStyle = shade(hair, 0.15); c.lineWidth = 1; for (let i = 4; i < 28; i += 5) { c.beginPath(); c.moveTo(-3, i); c.lineTo(1, i + 3); c.stroke(); }
    c.fillStyle = '#c8352a'; c.beginPath(); c.moveTo(-4, 30); c.lineTo(2, 30); c.lineTo(3, 40); c.lineTo(-1, 37); c.lineTo(-5, 40); c.closePath(); c.fill();
    c.restore();
  }
  if (look.hs === 'jjok') { c.fillStyle = hair; c.beginPath(); c.ellipse(-10, -56, 6, 5, 0, 0, TAU); c.fill(); stroke(c, -18, -55, -2, -57, 2, '#e8c060'); }
}
function drawHead(c, look, skin, hair, st, P) {
  const hx = 2, hy = -62;
  c.fillStyle = skin; c.strokeStyle = OL; c.lineWidth = 1.4;
  c.beginPath(); c.arc(hx, hy, 13, 0, TAU); c.fill(); c.stroke();
  /* ear */
  c.fillStyle = shade(skin, -0.06); c.beginPath(); c.ellipse(hx - 4, hy + 1, 3, 4, 0, 0, TAU); c.fill();
  /* hair cap */
  c.fillStyle = hair;
  c.beginPath(); c.arc(hx, hy, 13.4, Math.PI * 1.02, Math.PI * 1.98); c.quadraticCurveTo(hx + 6, hy - 6, hx - 2, hy - 4); c.lineTo(hx - 13, hy + 2); c.closePath(); c.fill();
  if (look.hs === 'deobeok') { for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(hx - 12 + i * 5, hy - 10); c.lineTo(hx - 10 + i * 5, hy - 17 - (i % 2) * 3); c.lineTo(hx - 7 + i * 5, hy - 10); c.fill(); } }
  if (look.hs === 'danbal') { c.beginPath(); c.moveTo(hx - 13, hy - 4); c.lineTo(hx - 14, hy + 9); c.lineTo(hx - 6, hy + 9); c.lineTo(hx - 4, hy - 2); c.fill(); }
  if (look.hs === 'sangtu' && !look.hat) { c.beginPath(); c.ellipse(hx - 1, hy - 15, 4.5, 5.5, 0, 0, TAU); c.fill(); }
  if (look.hs === 'sangtu') { c.fillStyle = '#2a2224'; c.fillRect(hx - 12, hy - 7, 24, 3); }
  if (look.hs === 'jjok' || (look.g === 'f' && look.hs === 'daenggi')) { c.strokeStyle = shade(hair, 0.2); c.lineWidth = 1; c.beginPath(); c.moveTo(hx + 1, hy - 13); c.lineTo(hx + 2, hy - 8); c.stroke(); }
  /* face */
  const ex = hx + 7, ey = hy - 1, hurt = st.kind === 'hit' || st.kind === 'dead';
  c.fillStyle = '#1e1a1c'; c.strokeStyle = '#1e1a1c';
  if (hurt) { c.lineWidth = 1.6; c.beginPath(); c.moveTo(ex - 2.5, ey - 2.5); c.lineTo(ex + 2.5, ey + 2.5); c.moveTo(ex + 2.5, ey - 2.5); c.lineTo(ex - 2.5, ey + 2.5); c.stroke(); }
  else if (look.ey === 1) { c.lineWidth = 1.6; c.beginPath(); c.arc(ex, ey + 1, 2.6, Math.PI * 1.1, Math.PI * 1.9); c.stroke(); }
  else if (look.ey === 2) { c.beginPath(); c.ellipse(ex, ey, 1.6, 2.3, 0, 0, TAU); c.fill(); c.lineWidth = 1.6; c.beginPath(); c.moveTo(ex - 3, ey - 5); c.lineTo(ex + 3, ey - 3.5); c.stroke(); }
  else { c.beginPath(); c.ellipse(ex, ey, 1.9, 2.7, 0, 0, TAU); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(ex + 0.6, ey - 1, 0.7, 0, TAU); c.fill(); }
  if (look.g === 'f' && !hurt) { c.strokeStyle = '#1e1a1c'; c.lineWidth = 1; c.beginPath(); c.moveTo(ex + 1, ey - 2.5); c.lineTo(ex + 3.5, ey - 3.5); c.stroke(); }
  c.fillStyle = 'rgba(240,130,130,0.45)'; c.beginPath(); c.ellipse(hx + 6, hy + 6, 3.4, 2, 0, 0, TAU); c.fill();
  c.strokeStyle = '#7a4a3a'; c.lineWidth = 1.3; c.beginPath();
  if (hurt) c.ellipse(hx + 9, hy + 7, 1.6, 2, 0, 0, TAU); else c.arc(hx + 9, hy + 6, 2, 0.2, Math.PI - 0.6);
  c.stroke();
  if (look.mustache) { c.strokeStyle = '#2a2224'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(hx + 6, hy + 4); c.quadraticCurveTo(hx + 10, hy + 2, hx + 13, hy + 5); c.stroke(); }
  if (look.hat) drawHat(c, look.hat, hx, hy);
}
function drawHat(c, kind, hx, hy) {
  switch (kind) {
    case 'paeraengi':
      c.fillStyle = '#b88a4a'; c.beginPath(); c.ellipse(hx, hy - 9, 19, 4.5, 0, 0, TAU); c.fill();
      c.fillStyle = '#c99a58'; c.beginPath(); c.ellipse(hx, hy - 14, 10, 8, 0, Math.PI, TAU); c.fill(); c.fillRect(hx - 10, hy - 14, 20, 4);
      c.strokeStyle = '#8a6430'; c.lineWidth = 1; for (let i = -8; i <= 8; i += 4) { c.beginPath(); c.moveTo(hx + i, hy - 10); c.lineTo(hx + i * 0.6, hy - 21); c.stroke(); }
      break;
    case 'dugeon':
      c.fillStyle = '#2a2a3a'; c.beginPath(); c.arc(hx, hy - 3, 14.2, Math.PI * 1.0, Math.PI * 2.0); c.lineTo(hx + 14, hy - 1); c.lineTo(hx - 14, hy - 1); c.fill();
      c.beginPath(); c.moveTo(hx - 13, hy - 4); c.quadraticCurveTo(hx - 24, hy - 2, hx - 26, hy + 6); c.lineTo(hx - 21, hy + 4); c.quadraticCurveTo(hx - 20, hy - 1, hx - 12, hy - 1); c.fill();
      c.fillStyle = '#d4573b'; c.fillRect(hx - 13, hy - 5, 27, 2.5);
      break;
    case 'satgat':
      c.fillStyle = '#c9a05a'; c.beginPath(); c.moveTo(hx - 27, hy - 7); c.lineTo(hx, hy - 30); c.lineTo(hx + 27, hy - 7); c.quadraticCurveTo(hx, hy - 3, hx - 27, hy - 7); c.fill();
      c.strokeStyle = '#8a6430'; c.lineWidth = 1; for (let i = -20; i <= 20; i += 6) { c.beginPath(); c.moveTo(hx + i, hy - 7); c.lineTo(hx, hy - 29); c.stroke(); }
      break;
    case 'gokkal':
      c.fillStyle = '#efe6d2'; c.strokeStyle = OL; c.lineWidth = 1.2; c.beginPath(); c.moveTo(hx - 14, hy - 6); c.quadraticCurveTo(hx - 6, hy - 30, hx + 4, hy - 32); c.quadraticCurveTo(hx + 10, hy - 20, hx + 14, hy - 6); c.closePath(); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(hx + 4, hy - 32); c.lineTo(hx + 2, hy - 7); c.stroke();
      break;
    case 'gat': case 'jurip': {
      const col = kind === 'jurip' ? '#a8322a' : 'rgba(26,22,24,0.92)';
      c.fillStyle = col; c.beginPath(); c.ellipse(hx, hy - 10, 25, 5.5, -0.04, 0, TAU); c.fill();
      c.fillStyle = kind === 'jurip' ? '#8a2a22' : '#1e1a1c'; rrPath(c, hx - 9, hy - 28, 18, 19, 5); c.fill();
      if (kind === 'jurip') { c.fillStyle = '#e8c060'; for (let i = 0; i < 7; i++) { c.beginPath(); c.arc(hx - 10 + i * 0.5, hy - 6 + i * 3.3, 1.6, 0, TAU); c.fill(); } }
      else { c.strokeStyle = '#8a3b2a'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(hx - 8, hy - 8); c.quadraticCurveTo(hx - 6, hy + 10, hx + 2, hy + 13); c.stroke(); }
      break;
    }
    case 'jeollip':
      c.fillStyle = '#2a2420'; c.beginPath(); c.ellipse(hx, hy - 10, 22, 5, -0.05, 0, TAU); c.fill();
      c.beginPath(); c.ellipse(hx, hy - 17, 10, 9, 0, Math.PI, TAU); c.fill(); c.fillRect(hx - 10, hy - 17, 20, 7);
      c.fillStyle = '#d4573b'; c.beginPath(); c.arc(hx, hy - 27, 4, 0, TAU); c.fill();
      c.strokeStyle = '#d4573b'; c.lineWidth = 2; for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(hx, hy - 27); c.lineTo(hx + i * 3, hy - 19); c.stroke(); }
      c.strokeStyle = '#efe6d2'; c.lineWidth = 2; c.beginPath(); c.moveTo(hx - 4, hy - 24); c.quadraticCurveTo(hx - 14, hy - 38, hx - 6, hy - 44); c.stroke();
      break;
    case 'tugu':
      c.fillStyle = '#8a8f9a'; c.strokeStyle = '#3a3e48'; c.lineWidth = 1.4;
      c.beginPath(); c.arc(hx, hy - 4, 14.5, Math.PI, TAU); c.lineTo(hx + 15, hy - 1); c.lineTo(hx - 15, hy - 1); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#6a6f7a'; c.beginPath(); c.moveTo(hx - 15, hy - 2); c.lineTo(hx - 17, hy + 10); c.lineTo(hx - 8, hy + 8); c.lineTo(hx - 6, hy - 2); c.fill();
      c.fillStyle = '#e8c060'; c.fillRect(hx - 2, hy - 22, 4, 6); c.fillStyle = '#d4573b'; c.beginPath(); c.moveTo(hx, hy - 22); c.lineTo(hx - 3, hy - 34); c.lineTo(hx + 4, hy - 28); c.fill();
      break;
    case 'geumgwan':
      c.fillStyle = '#e8c060'; c.strokeStyle = '#8a6420'; c.lineWidth = 1.2;
      c.beginPath(); c.moveTo(hx - 13, hy - 8); c.lineTo(hx - 12, hy - 20); c.lineTo(hx - 6, hy - 14); c.lineTo(hx, hy - 26); c.lineTo(hx + 6, hy - 14); c.lineTo(hx + 12, hy - 20); c.lineTo(hx + 13, hy - 8); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#3f9a80'; c.beginPath(); c.arc(hx, hy - 15, 2.2, 0, TAU); c.fill(); c.fillStyle = '#d4573b'; c.beginPath(); c.arc(hx - 7, hy - 11, 1.6, 0, TAU); c.arc(hx + 7, hy - 11, 1.6, 0, TAU); c.fill();
      break;
  }
}
function drawNorigae(c, kind, sway) {
  const col = { knot: '#d4573b', amber: '#e8a040', jade: '#5fd39a', coral: '#ff7a6a', chilbo: '#9cc6ff' }[kind] || '#d4573b';
  const x = 9, y = -28;
  stroke(c, x, y, x + 1 + sway * 0.3, y + 6, 1.2, '#8a2a22');
  c.fillStyle = col; c.beginPath(); c.arc(x + 1 + sway * 0.3, y + 8, 2.6, 0, TAU); c.fill();
  c.strokeStyle = col; c.lineWidth = 1; for (let i = -1; i <= 1; i++) { c.beginPath(); c.moveTo(x + 1 + sway * 0.3, y + 10); c.lineTo(x + 1 + sway * 0.4 + i * 1.5, y + 17); c.stroke(); }
}

/* weapons hang from the hand at (x,y) pointing along ang */
function drawWeapon(c, k, x, y, ang, o) {
  const dx = Math.sin(ang), dy = Math.cos(ang), px = Math.cos(ang), py = -Math.sin(ang);
  const at = (d, s) => ({ x: x + dx * d + px * (s || 0), y: y + dy * d + py * (s || 0) });
  const line = (a, b, w, col) => stroke(c, a.x, a.y, b.x, b.y, w, col);
  switch (k) {
    case 'gourd': { const g = at(6); c.fillStyle = '#c98a3a'; c.beginPath(); c.arc(g.x, g.y, 6, 0, TAU); c.fill(); c.beginPath(); c.arc(g.x + dx * 7, g.y + dy * 7, 4, 0, TAU); c.fill(); c.fillStyle = '#d4573b'; c.fillRect(g.x - 2, g.y - 2, 4, 4); break; }
    case 'broom': {
      line(at(-10), at(46), 3.2, '#8a6438');
      const b = at(46); c.fillStyle = '#d9b46a'; c.beginPath(); c.moveTo(b.x - px * 3, b.y - py * 3); c.lineTo(b.x + dx * 18 - px * 10, b.y + dy * 18 - py * 10); c.lineTo(b.x + dx * 18 + px * 10, b.y + dy * 18 + py * 10); c.lineTo(b.x + px * 3, b.y + py * 3); c.closePath(); c.fill();
      c.strokeStyle = '#a8843a'; c.lineWidth = 1; for (let i = -2; i <= 2; i++) { const e = at(64, i * 4.5); c.beginPath(); c.moveTo(b.x, b.y); c.lineTo(e.x, e.y); c.stroke(); }
      break;
    }
    case 'branch': {
      const e = at(50); line(at(-4), e, 3.5, '#6b4226');
      const m = at(30), tw = { x: m.x + Math.sin(ang + 0.7) * 14, y: m.y + Math.cos(ang + 0.7) * 14 };
      line(m, tw, 2, '#6b4226');
      for (const [bx, by, r] of [[e.x, e.y, 4], [tw.x, tw.y, 3.2]]) { c.fillStyle = '#ff9fb6'; for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; c.beginPath(); c.arc(bx + Math.cos(a) * r, by + Math.sin(a) * r, r * 0.8, 0, TAU); c.fill(); } c.fillStyle = '#fff1a8'; c.beginPath(); c.arc(bx, by, r * 0.5, 0, TAU); c.fill(); }
      break;
    }
    case 'staff': line(at(-14), at(50), 4, '#7a5030'); c.fillStyle = '#5a3a20'; { const e = at(50); c.beginPath(); c.arc(e.x, e.y, 4.5, 0, TAU); c.fill(); } break;
    case 'spear': {
      line(at(-18), at(56), 3.2, '#7a5030');
      const t0 = at(56), t1 = at(72); c.fillStyle = '#dfe2ea'; c.beginPath(); c.moveTo(t0.x - px * 3.5, t0.y - py * 3.5); c.lineTo(t1.x, t1.y); c.lineTo(t0.x + px * 3.5, t0.y + py * 3.5); c.closePath(); c.fill();
      const q = at(54); c.fillStyle = '#d4573b'; c.beginPath(); c.arc(q.x, q.y, 3.5, 0, TAU); c.fill();
      break;
    }
    case 'flail': {
      line(at(-8), at(28), 3.4, '#7a5030');
      const e = at(28), swing = Math.sin((o.st.t || 0) * 8) * 0.6 + (o.P.wAng != null ? -0.8 : 0.4);
      const a2 = ang + swing, e2 = { x: e.x + Math.sin(a2) * 22, y: e.y + Math.cos(a2) * 22 };
      c.strokeStyle = '#8a8f9a'; c.setLineDash([2, 2]); c.lineWidth = 1.6; c.beginPath(); c.moveTo(e.x, e.y); c.lineTo(e.x + Math.sin(a2) * 6, e.y + Math.cos(a2) * 6); c.stroke(); c.setLineDash([]);
      stroke(c, e.x + Math.sin(a2) * 6, e.y + Math.cos(a2) * 6, e2.x, e2.y, 4, '#5a3a20');
      break;
    }
    case 'blade': {
      const big = 1;
      line(at(-6), at(6), 4, '#3a2a1c');
      c.fillStyle = '#e8c060'; const g = at(6); c.beginPath(); c.ellipse(g.x, g.y, 5, 2, -ang, 0, TAU); c.fill();
      const b0 = at(7), b1 = at(62 * big, 4), tip = at(68 * big, 1);
      c.fillStyle = '#e4e8f0'; c.strokeStyle = '#8a8f9a'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(b0.x - px * 3, b0.y - py * 3); c.lineTo(b1.x - px * 3, b1.y - py * 3); c.lineTo(tip.x, tip.y); c.lineTo(b1.x + px * 1, b1.y + py * 1); c.lineTo(b0.x + px * 3, b0.y + py * 3); c.closePath(); c.fill(); c.stroke();
      break;
    }
    case 'dagger': {
      line(at(-4), at(5), 3.4, '#3a2a1c');
      const b0 = at(5), tip = at(24); c.fillStyle = '#e4e8f0'; c.beginPath(); c.moveTo(b0.x - px * 2.5, b0.y - py * 2.5); c.lineTo(tip.x, tip.y); c.lineTo(b0.x + px * 2.5, b0.y + py * 2.5); c.closePath(); c.fill();
      break;
    }
    case 'sickle': {
      line(at(-4), at(22), 3.2, '#3a2a1c');
      const e = at(22); c.strokeStyle = '#d8dce6'; c.lineWidth = 3.5; c.beginPath(); c.arc(e.x + px * 7, e.y + py * 7, 9, -ang - 2.6, -ang - 0.2); c.stroke();
      c.strokeStyle = '#8a8f9a'; c.lineWidth = 1.4; c.setLineDash([2.5, 2]); const h0 = at(-4); c.beginPath(); c.moveTo(h0.x, h0.y); c.quadraticCurveTo(h0.x - 10, h0.y + 22, o.hb ? o.hb.x : h0.x - 6, o.hb ? o.hb.y : h0.y + 10); c.stroke(); c.setLineDash([]);
      break;
    }
    case 'bow': {
      const pull = o.P.bowPull || 0, top = at(-2, 30), bot = at(-2, -30);
      c.strokeStyle = '#6b4226'; c.lineWidth = 3.2; c.beginPath(); c.moveTo(top.x, top.y); c.quadraticCurveTo(x + dx * 12, y + dy * 12, bot.x, bot.y); c.stroke();
      c.strokeStyle = '#d4573b'; c.lineWidth = 2; c.beginPath(); const m1 = at(-2, 2), m2 = at(-2, -2); c.moveTo(m1.x, m1.y); c.lineTo(m2.x, m2.y); c.stroke();
      const sx2 = x - dx * (6 + pull * 14), sy2 = y - dy * (6 + pull * 14);
      c.strokeStyle = 'rgba(250,246,236,0.9)'; c.lineWidth = 1; c.beginPath(); c.moveTo(top.x, top.y); c.lineTo(sx2, sy2); c.lineTo(bot.x, bot.y); c.stroke();
      if (pull > 0.05) { stroke(c, sx2, sy2, x + dx * 18, y + dy * 18, 1.8, '#8a6438'); }
      break;
    }
    case 'rocket': {
      const len = 40; c.save(); c.translate(x, y); c.rotate(-ang + Math.PI / 2);
      c.fillStyle = '#7a5030'; c.strokeStyle = '#3a2a1c'; c.lineWidth = 1.2; rrPath(c, -14, -6, len, 12, 3); c.fill(); c.stroke();
      c.fillStyle = '#c8352a'; for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(len - 14, -3 + i * 3, 1.6, 0, TAU); c.fill(); }
      c.fillStyle = '#e8c060'; c.fillRect(-4, -6, 3, 12); c.fillRect(12, -6, 3, 12);
      c.restore();
      break;
    }
    case 'fan': {
      line(at(-2), at(8), 3, '#3a2a1c');
      const e = at(8); c.save(); c.translate(e.x, e.y); c.rotate(-ang + Math.PI / 2);
      c.fillStyle = '#f4ecda'; c.strokeStyle = '#8a6438'; c.lineWidth = 1; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 22, -1.0, 1.0); c.closePath(); c.fill(); c.stroke();
      c.strokeStyle = '#c8352a'; c.lineWidth = 1.2; for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(i * 0.4) * 21, Math.sin(i * 0.4) * 21); c.stroke(); }
      c.fillStyle = '#c8352a'; c.font = `9px ${FONT_BRUSH}`; c.textAlign = 'center'; c.fillText('符', 14, 3);
      c.restore();
      break;
    }
    case 'bell': {
      line(at(-2), at(16), 3, '#d4573b');
      const e = at(18); for (let i = 0; i < 5; i++) { c.fillStyle = '#e8c060'; c.strokeStyle = '#8a6420'; c.lineWidth = 0.8; c.beginPath(); c.arc(e.x + (i % 3 - 1) * 5, e.y + Math.floor(i / 3) * 5 + Math.sin((o.st.t || 0) * 20 + i) * 0.8, 3.2, 0, TAU); c.fill(); c.stroke(); }
      for (let i = 0; i < 3; i++) { const a = at(-2, -2 + i * 2); stroke(c, a.x, a.y, a.x - dx * 14 + i * 2, a.y - dy * 14 + 4, 1.5, ['#d4573b', '#3f9a80', '#f2c24a'][i]); }
      break;
    }
    case 'beads': {
      line(at(-16), at(52), 3.4, '#8a6420');
      const e = at(52); c.strokeStyle = '#e8c060'; c.lineWidth = 2; c.beginPath(); c.arc(e.x, e.y + 4, 7, 0, TAU); c.stroke();
      for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(e.x + (i - 1) * 5, e.y + 11, 2.4, 0, TAU); c.stroke(); }
      c.fillStyle = '#7a4a2a'; for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; c.beginPath(); c.arc(x + Math.cos(a) * 6, y + Math.sin(a) * 6 + 4, 2.3, 0, TAU); c.fill(); }
      break;
    }
  }
}
function rrPath(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }

/* a person's look from the save and what they wear */
function lookOf(save) {
  const L = Object.assign({}, save.look || { g: 'm', hs: 'sangtu', hc: 0, sk: 0, ey: 0 });
  const e = save.eq || {};
  L.hat = e.hat ? e.hat.look : null; L.top = e.top ? e.top.look : null; L.shoe = e.shoe ? e.shoe.look : null;
  L.wpn = e.wpn ? e.wpn.look : null; L.acc = e.acc ? e.acc.look : null;
  return L;
}
/* tinted copies (분신, 원혼 같은 것) are drawn off-screen first */
const GHOST_CV = document.createElement('canvas'); GHOST_CV.width = 260; GHOST_CV.height = 290;
function drawAvatarTinted(c, x, y, look, st, tint, alpha) {
  const g = GHOST_CV.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, 260, 290);
  g.setTransform(2, 0, 0, 2, 0, 0);
  drawAvatar(g, 65, 136, look, st);
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-atop'; g.fillStyle = tint; g.fillRect(0, 0, 260, 290); g.globalCompositeOperation = 'source-over';
  c.save(); c.globalAlpha *= alpha; c.drawImage(GHOST_CV, x - 65, y - 136, 130, 145); c.restore();
}


/* ================= monsters drawn in code =================
   Each draws with feet at (0,0), facing right, height about h. */
function squashOf(m) {
  if (m.dead) return [1 + m.dieT * 0.8, 1 - m.dieT * 0.9];
  if (m.vy < -30) { const s = clamp(-m.vy / 900, 0, 0.6); return [1 - s * 0.18, 1 + s * 0.25]; }
  const k = m.land || 0; return [1 + k * 0.26, 1 - k * 0.3];
}
const MOB_DRAW = {
  meju(c, m, h) {
    const w = h * 1.14;
    const gr = c.createLinearGradient(0, -h, 0, 0); gr.addColorStop(0, '#e8bf74'); gr.addColorStop(1, '#a8723a');
    c.fillStyle = gr; c.strokeStyle = '#5e3c1c'; c.lineWidth = 2;
    rrPath(c, -w / 2, -h, w, h, 10); c.fill(); c.stroke();
    c.fillStyle = 'rgba(255,240,200,0.35)'; rrPath(c, -w / 2 + 5, -h + 4, w * 0.4, h * 0.2, 5); c.fill();
    c.fillStyle = 'rgba(110,72,34,0.55)';
    for (let i = 0; i < 6; i++) { const r = ((m.seed * 97 + i * 31) % 10) / 10, r2 = ((m.seed * 53 + i * 17) % 10) / 10; c.beginPath(); c.arc(-w / 2 + (0.12 + r * 0.76) * w, -h + (0.18 + r2 * 0.66) * h, 1.6 + r * 2.4, 0, TAU); c.fill(); }
    c.strokeStyle = '#e4cf8a'; c.lineWidth = 4;
    c.beginPath(); c.moveTo(-w * 0.12, -h - 1); c.lineTo(-w * 0.12, -1); c.moveTo(-w / 2 + 1, -h * 0.62); c.lineTo(w / 2 - 1, -h * 0.62); c.stroke();
    c.lineWidth = 3; c.beginPath(); c.ellipse(-w * 0.12, -h - 7, 5, 7, 0.3, 0, TAU); c.stroke();
    mobFace(c, m, 4, -h * 0.42, 11);
  },
  squirrel(c, m, h) {
    const t = G.t + m.seed;
    c.fillStyle = '#b8743a'; c.strokeStyle = '#5a3418'; c.lineWidth = 1.6;
    c.beginPath(); c.moveTo(-8, -6); c.bezierCurveTo(-34, -10, -40, -52, -18, -h * 1.05 + Math.sin(t * 4) * 2); c.bezierCurveTo(-6, -h * 0.9, -20, -30, -6, -14); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#e8b878'; c.beginPath(); c.ellipse(-22, -36, 6, 12, -0.4, 0, TAU); c.fill();
    c.fillStyle = '#c8823e'; c.beginPath(); c.ellipse(2, -h * 0.34, 13, 15, 0, 0, TAU); c.fill(); c.stroke();
    c.fillStyle = '#f2d6a8'; c.beginPath(); c.ellipse(6, -h * 0.3, 7, 10, 0, 0, TAU); c.fill();
    c.fillStyle = '#c8823e'; c.beginPath(); c.arc(6, -h * 0.72, 11, 0, TAU); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(-2, -h * 0.86); c.lineTo(-3, -h * 1.02); c.lineTo(4, -h * 0.9); c.fill(); c.stroke();
    /* acorn cap hat */
    c.fillStyle = '#7a5230'; c.beginPath(); c.ellipse(6, -h * 0.86, 9, 4, -0.1, Math.PI, TAU); c.fill();
    c.strokeStyle = '#5a3418'; c.lineWidth = 1; for (let i = -6; i <= 6; i += 3) { c.beginPath(); c.moveTo(6 + i, -h * 0.86); c.lineTo(6 + i * 0.7, -h * 0.94); c.stroke(); }
    stroke(c, 6, -h * 0.95, 8, -h * 1.02, 1.6, '#5a3418');
    /* acorn in paws */
    c.fillStyle = '#9a6a3a'; c.beginPath(); c.ellipse(13, -h * 0.42, 4, 5, 0, 0, TAU); c.fill(); c.fillStyle = '#5a3418'; c.fillRect(9, -h * 0.52, 8, 3);
    mobFace(c, m, 9, -h * 0.74, 7, true);
  },
  rabbit(c, m, h) {
    const wind = m.st === 'wind', k = wind ? Math.min(1, (0.65 - m.t) / 0.65) : 0;
    c.fillStyle = '#f6f2ea'; c.strokeStyle = '#6a5a5a'; c.lineWidth = 1.6;
    c.beginPath(); c.ellipse(-4, -h * 0.3, 15, 18, 0, 0, TAU); c.fill(); c.stroke();
    c.beginPath(); c.arc(4, -h * 0.66, 12, 0, TAU); c.fill(); c.stroke();
    for (const [ex, a] of [[-2, -0.25], [6, 0.1]]) { c.save(); c.translate(ex, -h * 0.78); c.rotate(a + Math.sin(G.t * 3 + m.seed) * 0.08); c.fillStyle = '#f6f2ea'; c.beginPath(); c.ellipse(0, -12, 4.5, 13, 0, 0, TAU); c.fill(); c.stroke(); c.fillStyle = '#f2b2c0'; c.beginPath(); c.ellipse(0, -12, 2, 9, 0, 0, TAU); c.fill(); c.restore(); }
    c.fillStyle = '#f6f2ea'; c.beginPath(); c.ellipse(-10, -2, 9, 4, 0, 0, TAU); c.ellipse(6, -2, 9, 4, 0, 0, TAU); c.fill();
    /* 절굿공이 */
    c.save(); c.translate(10, -h * 0.4); c.rotate(wind ? -1.6 * k - 0.4 : 0.5);
    c.fillStyle = '#8a5a30'; rrPath(c, -3, -34, 6, 34, 3); c.fill(); rrPath(c, -6, -44, 12, 14, 4); c.fill(); c.restore();
    const angry = m.aggro > 0 || m.d.lv > 20;
    mobFace(c, m, 9, -h * 0.68, 7, false, angry ? '#e03a3a' : null);
    if (angry) { c.fillStyle = 'rgba(40,20,40,0.25)'; c.beginPath(); c.arc(4, -h * 0.45, 26, 0, TAU); c.fill(); }
  },
  geuseun(c, m, h) {
    const dark = m.d.skin === 'dark', flap = Math.sin(G.t * 12 + m.seed) * 0.5;
    const straw = dark ? '#5a5048' : '#d9b46a', deep = dark ? '#2a2420' : '#a8843a';
    for (const s of [-1, 1]) { c.save(); c.translate(-4, -h * 0.6); c.rotate(s * (0.6 + flap) - 0.2); c.fillStyle = straw; c.beginPath(); c.moveTo(0, 0); c.lineTo(-30, -14 * s); c.lineTo(-26, -4 * s); c.lineTo(-32, 2 * s); c.closePath(); c.fill(); c.strokeStyle = deep; c.lineWidth = 1; for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(0, 0); c.lineTo(-28, (-12 + i * 4) * s); c.stroke(); } c.restore(); }
    c.fillStyle = straw; c.beginPath(); c.ellipse(0, -h * 0.55, 20, 13, -0.15, 0, TAU); c.fill();
    c.strokeStyle = deep; c.lineWidth = 1.2; for (let i = -16; i <= 14; i += 4) { c.beginPath(); c.moveTo(i, -h * 0.55 - 10); c.lineTo(i + 4, -h * 0.55 + 10); c.stroke(); }
    c.strokeStyle = dark ? '#8a2a3a' : '#8a5a30'; c.lineWidth = 3; c.beginPath(); c.moveTo(-6, -h * 0.55 - 12); c.lineTo(-3, -h * 0.55 + 12); c.stroke();
    c.fillStyle = '#e8a040'; c.beginPath(); c.moveTo(18, -h * 0.6); c.lineTo(28, -h * 0.55); c.lineTo(18, -h * 0.5); c.fill();
    c.strokeStyle = straw; c.lineWidth = 2; for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(-18, -h * 0.55); c.lineTo(-30 - i * 2, -h * 0.4 + i * 3); c.stroke(); }
    c.fillStyle = dark ? '#ff5a6a' : '#ffe08a'; c.beginPath(); c.arc(10, -h * 0.62, 3, 0, TAU); c.fill();
    c.fillStyle = 'rgba(255,240,180,0.35)'; c.beginPath(); c.arc(10, -h * 0.62, 6, 0, TAU); c.fill();
  },
  eoduk(c, m, h) {
    const skin = m.d.skin, g = m.grow || 1, t = G.t + m.seed;
    const base = skin === 'snow' ? ['#e8eef6', '#c8d4e4', '#a8b8cc'] : skin === 'dark' ? ['#2a1a3a', '#1a1024', '#3e2a54'] : ['#3a3a4a', '#24242e', '#4a4a5c'];
    const R = h * 0.42;
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * TAU + t * 0.6, rr2 = R * (0.55 + 0.15 * Math.sin(t * 2 + i));
      c.fillStyle = base[i % 3]; c.globalAlpha *= 0.95;
      c.beginPath(); c.arc(Math.cos(a) * R * 0.55, -h * 0.5 + Math.sin(a) * R * 0.4, rr2, 0, TAU); c.fill();
      c.globalAlpha /= 0.95;
    }
    c.fillStyle = base[0]; c.beginPath(); c.ellipse(0, -h * 0.48, R * 0.9, R * 0.75, 0, 0, TAU); c.fill();
    for (let i = 0; i < 5; i++) { c.fillStyle = base[1]; c.beginPath(); c.ellipse(-R * 0.8 + i * R * 0.4, -h * 0.12 + Math.sin(t * 3 + i) * 3, R * 0.18, R * 0.3, 0, 0, TAU); c.fill(); }
    const eyeCol = skin === 'snow' ? '#3a7ad8' : skin === 'dark' ? '#ff4a5a' : '#ffe08a';
    c.fillStyle = eyeCol;
    for (const ex of [R * 0.15, R * 0.55]) { c.beginPath(); c.ellipse(ex, -h * 0.55, 3.5 * Math.sqrt(g), 5 * Math.sqrt(g), 0, 0, TAU); c.fill(); }
    c.fillStyle = hexA(eyeCol, 0.25); c.beginPath(); c.arc(R * 0.35, -h * 0.55, 14 * g, 0, TAU); c.fill();
    if (g > 1.15) { c.strokeStyle = eyeCol; c.lineWidth = 2; c.beginPath(); c.arc(R * 0.35, -h * 0.38, 6, 0.2, Math.PI - 0.2); c.stroke(); }
  },
};
function mobFace(c, m, x, y, gap, small, eyeCol) {
  const hurt = m.flash > 0 || m.stun > 0 || m.kb > 0, chase = m.aggro > 0;
  const s = small ? 0.8 : 1;
  c.fillStyle = eyeCol || '#2a1a10'; c.strokeStyle = '#2a1a10'; c.lineWidth = 2 * s;
  if (hurt) { for (const ex of [x, x + gap]) { c.beginPath(); c.moveTo(ex - 3 * s, y - 3 * s); c.lineTo(ex + 2 * s, y); c.lineTo(ex - 3 * s, y + 3 * s); c.stroke(); } }
  else {
    for (const ex of [x, x + gap]) { c.beginPath(); c.ellipse(ex, y, 2.6 * s, 3.6 * s, 0, 0, TAU); c.fill(); }
    c.fillStyle = '#fff'; for (const ex of [x + 1, x + gap + 1]) { c.beginPath(); c.arc(ex, y - 1.4 * s, 1 * s, 0, TAU); c.fill(); }
    if (chase) { c.lineWidth = 1.8 * s; c.beginPath(); c.moveTo(x - 4 * s, y - 7 * s); c.lineTo(x + 3 * s, y - 4 * s); c.moveTo(x + gap + 4 * s, y - 7 * s); c.lineTo(x + gap - 3 * s, y - 4 * s); c.stroke(); }
  }
  c.fillStyle = 'rgba(232,110,90,0.45)'; c.beginPath(); c.ellipse(x - 4, y + 6, 3.2, 1.8, 0, 0, TAU); c.ellipse(x + gap + 4, y + 6, 3.2, 1.8, 0, 0, TAU); c.fill();
  c.strokeStyle = '#2a1a10'; c.lineWidth = 1.5; c.beginPath();
  if (hurt) c.ellipse(x + gap / 2, y + 8, 2.2, 2.8, 0, 0, TAU); else c.arc(x + gap / 2, y + 5, 2.6, 0.2, Math.PI - 0.2);
  c.stroke();
}

/* ================= bosses drawn in code ================= */
function drawWking(c, b, h) {
  const t = G.t, rolling = b.st === 'roll';
  if (rolling) {
    const r = h * 0.42; c.save(); c.translate(0, -r); c.rotate(b.x / r);
    c.fillStyle = '#2f7a3a'; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
    c.strokeStyle = '#1a4a22'; c.lineWidth = 7; for (let i = 0; i < 6; i++) { c.beginPath(); c.ellipse(0, 0, r * Math.abs(Math.cos(i / 6 * Math.PI)), r, 0, 0, TAU); c.stroke(); }
    c.restore(); return;
  }
  const wind = b.st === 'wind';
  /* body: a watermelon belly */
  c.fillStyle = '#4f8ad8'; c.strokeStyle = '#1e2a4a'; c.lineWidth = 3;
  c.beginPath(); c.ellipse(-24, -18, 14, 18, 0, 0, TAU); c.ellipse(24, -18, 14, 18, 0, 0, TAU); c.fill(); c.stroke();
  c.fillStyle = '#e8b040'; c.beginPath(); c.ellipse(0, -40, 46, 20, 0, 0, TAU); c.fill();
  c.strokeStyle = '#2a2018'; c.lineWidth = 4; for (let i = -36; i <= 36; i += 14) { c.beginPath(); c.moveTo(i, -52); c.lineTo(i + 6, -28); c.stroke(); }
  c.fillStyle = '#2f7a3a'; c.beginPath(); c.arc(0, -h * 0.5, h * 0.33, 0, TAU); c.fill();
  c.strokeStyle = '#1a4a22'; c.lineWidth = 6; for (let i = -2; i <= 2; i++) { c.beginPath(); c.ellipse(i * 11, -h * 0.5, 7, h * 0.32, 0, 0, TAU); c.stroke(); }
  /* head */
  const hy = -h * 0.84;
  c.fillStyle = '#4f8ad8'; c.strokeStyle = '#1e2a4a'; c.lineWidth = 3; c.beginPath(); c.arc(6, hy, 30, 0, TAU); c.fill(); c.stroke();
  c.fillStyle = '#f2e6c8'; c.beginPath(); c.moveTo(0, hy - 26); c.lineTo(8, hy - 54); c.lineTo(16, hy - 24); c.fill(); c.stroke();
  /* a crown carved from rind */
  c.fillStyle = '#e8506a'; c.strokeStyle = '#2f7a3a'; c.lineWidth = 4;
  c.beginPath(); c.moveTo(-22, hy - 20); c.lineTo(-18, hy - 38); c.lineTo(-8, hy - 26); c.lineTo(2, hy - 42); c.lineTo(12, hy - 26); c.lineTo(22, hy - 38); c.lineTo(28, hy - 20); c.closePath(); c.fill(); c.stroke();
  c.fillStyle = '#1e1a1c'; for (let i = 0; i < 4; i++) { c.beginPath(); c.ellipse(-12 + i * 10, hy - 28, 1.4, 2.4, 0, 0, TAU); c.fill(); }
  /* face */
  const mad = b.hp / b.mhp < 0.4;
  c.fillStyle = '#fff'; c.beginPath(); c.ellipse(14, hy - 2, 8, 9, 0, 0, TAU); c.fill();
  c.fillStyle = mad ? '#e03a3a' : '#1e1a1c'; c.beginPath(); c.arc(16, hy - 1, 4, 0, TAU); c.fill();
  c.strokeStyle = '#1e1a1c'; c.lineWidth = 3; c.beginPath(); c.moveTo(4, hy - 13); c.lineTo(24, hy - 9); c.stroke();
  c.fillStyle = '#8a2a2a'; c.beginPath(); c.ellipse(16, hy + 16, 12, wind ? 9 : 5, 0, 0, TAU); c.fill();
  c.fillStyle = '#fff'; c.fillRect(8, hy + 11, 4, 5); c.fillRect(20, hy + 11, 4, 5);
  /* the club */
  const ca = wind ? -2.4 : b.st === 'rest' ? 1.2 : 0.4 + Math.sin(t * 3) * 0.1;
  c.save(); c.translate(36, -h * 0.55); c.rotate(ca);
  c.fillStyle = '#7a5030'; c.strokeStyle = '#3a2418'; c.lineWidth = 2; rrPath(c, -8, -10, 16, 90, 7); c.fill(); c.stroke();
  c.fillStyle = '#e8c060'; for (let i = 0; i < 5; i++) { c.beginPath(); c.arc((i % 2 ? 6 : -6), 40 + i * 9, 3, 0, TAU); c.fill(); }
  c.restore();
  c.fillStyle = '#4f8ad8'; c.strokeStyle = '#1e2a4a'; c.lineWidth = 3; c.beginPath(); c.arc(36, -h * 0.55, 10, 0, TAU); c.fill(); c.stroke();
}
/* 이무기: body rises out of the ground toward the head at (b.x, b.y) */
function drawImugi(c, b, camX, camY) {
  const base = { x: b.baseX, y: G.W.gy + 30 };
  const head = { x: b.x, y: b.y - b.h * 0.5 };
  const n = 26, pts = [];
  for (let i = 0; i <= n; i++) {
    const k = i / n;
    const x = lerp(base.x, head.x, k) + Math.sin(k * 6 + G.t * 2) * 60 * (1 - k) * 1.2;
    const y = lerp(base.y, head.y, Math.pow(k, 0.8)) + Math.sin(k * 4 + G.t * 1.6) * 30 * (1 - k);
    pts.push({ x: x - camX, y: y - camY, r: lerp(52, 30, k) });
  }
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    c.fillStyle = i % 2 ? '#1e4a50' : '#245a60'; c.beginPath(); c.arc(p.x, p.y, p.r, 0, TAU); c.fill();
    c.fillStyle = 'rgba(232,210,150,0.85)'; c.beginPath(); c.ellipse(p.x + 6, p.y + p.r * 0.45, p.r * 0.5, p.r * 0.25, 0, 0, TAU); c.fill();
    if (i % 3 === 0) { c.strokeStyle = 'rgba(120,40,160,0.7)'; c.lineWidth = 3; c.beginPath(); c.arc(p.x, p.y, p.r * 0.7, -2.2, -0.9); c.stroke(); }
  }
  const hx = head.x - camX, hy = head.y - camY, f = b.face, open = b.st === 'wind' && (b.move === 'breath' || b.move === 'bite') ? 1 : b.st === 'bite' ? 0.7 : 0.15;
  c.save(); c.translate(hx, hy); c.scale(f, 1);
  if (b.flash > 0) c.filter = 'brightness(1.8)';
  c.fillStyle = '#245a60'; c.strokeStyle = '#0e2a2e'; c.lineWidth = 3;
  c.beginPath(); c.ellipse(10, -6, 62, 34, -0.1, 0, TAU); c.fill(); c.stroke();
  c.save(); c.rotate(0.3 * open); c.beginPath(); c.ellipse(40, 14, 52, 14, 0.1, 0, TAU); c.fillStyle = '#1e4a50'; c.fill(); c.stroke(); c.restore();
  c.fillStyle = '#8a1a2a'; c.beginPath(); c.ellipse(50, 6, 36 * open + 2, 12 * open + 1, 0.15, 0, TAU); c.fill();
  c.fillStyle = '#f2ead8'; for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(30 + i * 10, -2); c.lineTo(34 + i * 10, 6 + open * 6); c.lineTo(38 + i * 10, -2); c.fill(); }
  c.fillStyle = '#ffe08a'; c.beginPath(); c.ellipse(28, -20, 9, 7, 0, 0, TAU); c.fill();
  c.fillStyle = '#7a1aa8'; c.beginPath(); c.ellipse(30, -20, 3, 6, 0, 0, TAU); c.fill();
  c.strokeStyle = '#e8d6a0'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(62, -6); c.quadraticCurveTo(100, -24 + Math.sin(G.t * 3) * 8, 120, -6); c.moveTo(60, 2); c.quadraticCurveTo(96, 20 + Math.sin(G.t * 3 + 1) * 8, 118, 10); c.stroke();
  c.fillStyle = '#3a8a8a'; for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(-30 + i * 14, -36); c.lineTo(-24 + i * 14, -54 + (i % 2) * 6); c.lineTo(-18 + i * 14, -36); c.fill(); }
  c.fillStyle = '#ffe08a'; c.beginPath(); c.arc(-44, 18, 12, 0, TAU); c.fill(); c.fillStyle = 'rgba(255,224,138,0.35)'; c.beginPath(); c.arc(-44, 18, 22, 0, TAU); c.fill();
  c.filter = 'none';
  c.restore();
}

/* summons and helpers drawn in code */
function drawCart(c, x, y, face, t, fire) {
  c.save(); c.translate(x, y); c.scale(face, 1);
  c.fillStyle = '#5a3a20'; c.beginPath(); c.arc(-22, -12, 12, 0, TAU); c.arc(22, -12, 12, 0, TAU); c.fill();
  c.strokeStyle = '#3a2418'; c.lineWidth = 2; for (const wx of [-22, 22]) for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(wx, -12); c.lineTo(wx + Math.cos(i * 0.8 + t * 6) * 11, -12 + Math.sin(i * 0.8 + t * 6) * 11); c.stroke(); }
  c.fillStyle = '#8a5a30'; c.fillRect(-36, -30, 72, 14);
  c.save(); c.translate(0, -34); c.rotate(-0.5);
  c.fillStyle = '#7a5030'; c.strokeStyle = '#3a2418'; rrPath(c, -24, -26, 54, 30, 4); c.fill(); c.stroke();
  c.fillStyle = '#2a1a10'; for (let r = 0; r < 4; r++) for (let i = 0; i < 6; i++) { c.beginPath(); c.arc(28, -21 + r * 7 + (i % 2) * 0, 2, 0, TAU); c.fill(); }
  if (fire > 0) { c.fillStyle = `rgba(255,180,80,${fire})`; c.beginPath(); c.arc(32, -11, 14 * fire, 0, TAU); c.fill(); }
  c.restore(); c.restore();
}
function drawWindSpirit(c, x, y, t, face) {
  c.save(); c.translate(x, y);
  for (let i = 0; i < 3; i++) { c.strokeStyle = `rgba(160,240,200,${0.7 - i * 0.2})`; c.lineWidth = 3; c.beginPath(); c.arc(0, 0, 14 + i * 6, t * (4 + i) + i, t * (4 + i) + i + 3.6); c.stroke(); }
  c.fillStyle = 'rgba(200,255,220,0.85)'; c.beginPath(); c.ellipse(0, 0, 10, 13, 0, 0, TAU); c.fill();
  c.fillStyle = '#2a5a4a'; c.beginPath(); c.arc(face * 3, -3, 1.8, 0, TAU); c.arc(face * 8, -3, 1.8, 0, TAU); c.fill();
  c.restore();
}

/* ================= Gemini 주인공 스프라이트 =================
   hero_idle, hero_walk1, hero_walk2, hero_jump, hero_atk1, hero_atk2, hero_hit
   모든 프레임은 같은 캔버스에서 잘라서 발 위치(fx, fy)가 같다. 그림은 오른쪽을 본다. */
const HERO_BODY_H = 100;   /* 게임 안에서 머리 꼭대기부터 발까지 높이 */

function heroReady() { return !!(IMG.hero_idle && IMG.hero_walk1); }
function heroFor(look) { return heroReady() && (!look || look.g !== 'f'); }

function heroFrame(st) {
  const t = st.t || 0;
  switch (st.kind) {
    case 'walk': { const ph = Math.floor((st.walk || 0) * 2.4 / Math.PI) & 1; return { k: ph ? 'hero_walk2' : 'hero_walk1', bob: ph ? -2.5 : 0 }; }
    case 'jump': case 'fall': return { k: 'hero_jump', bob: 0 };
    case 'hit': return { k: 'hero_hit', bob: 0 };
    case 'atk': {
      const k = st.k || 0;
      /* bare fists: guard first, then the jab lands. a weapon: raised behind, then swung through */
      if (st.style === 'punch' || st.style === 'flick') return k < 0.25 ? { k: 'hero_atk2', bob: 0, dx: -4 } : { k: 'hero_atk1', bob: 0, dx: 7 * (1 - Math.max(0, k - 0.45) / 0.55) };
      return k < 0.22 ? { k: 'hero_atk1', bob: 0, dx: -3 } : { k: 'hero_atk2', bob: 0, dx: 6 * (1 - Math.max(0, k - 0.5) / 0.5) };
    }
    /* on a rope: arms up with the front fist on the rope, hand over hand while moving */
    case 'climb': return { k: 'hero_jump', bob: st.moving ? (Math.floor(t * 7) & 1 ? -3 : 2) : 0, dx: -22 };
    default: return { k: 'hero_idle', bob: Math.sin(t * 2.6) * 1.0, breathe: Math.sin(t * 2.6) * 0.012 };
  }
}

/* where things attach in each frame, in the frame's own pixels
   head: [x, y, tilt] centre of the head (hats), hand: [x, y, angle] the fist that holds the weapon */
const HERO_RIG = {
  hero_idle:  { head: [107, 46, 0], hand: [142, 162, 2.55], feet: 228 },
  hero_walk1: { head: [107, 46, 0], hand: [156, 164, 2.45], feet: 226 },
  hero_walk2: { head: [107, 46, 0], hand: [133, 161, 2.6], feet: 228 },
  hero_jump:  { head: [107, 46, 0], hand: [166, 46, 2.9], feet: 178 },
  hero_atk1:  { head: [107, 46, 0], hand: [57, 46, -2.3], feet: 228 },
  hero_atk2:  { head: [107, 46, 0], hand: [176, 146, 1.3], feet: 228 },
  hero_hit:   { head: [52, 78, -0.45], hand: [150, 85, 2.4], feet: 185 },
};
const HERO_HEAD_R = 42, HAT_K = HERO_HEAD_R / 13;
const SHOE_COL = { jipsin: '#d9b46a', mituri: '#e4d0a0', gajuk: '#3a2e2c', mokhwa: '#26201f', taesa: '#2c3a6a' };

/* which pixels are shirt (1), trousers (2) and bare feet (3); worked out once per frame from the picture */
const HERO_MASK = {};
function heroMask(k) {
  if (HERO_MASK[k] !== undefined) return HERO_MASK[k];
  const I = IMG[k], R = HERO_RIG[k];
  if (!I || !I.im || !R) return null;
  const w = I.im.naturalWidth || I.im.width, h = I.im.naturalHeight || I.im.height;
  if (!w || !h) return null;
  try {
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d'); g.drawImage(I.im, 0, 0);
    const data = g.getImageData(0, 0, w, h), d = data.data, m = new Uint8Array(w * h), lum = new Float32Array(w * h);
    const [hx, hy] = R.head, hr2 = (HERO_HEAD_R + 6) ** 2;
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      const o = i * 4; if (d[o + 3] < 40) continue;
      const r = d[o], gg = d[o + 1], b = d[o + 2], mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
      const v = mx / 255, sat = mx ? (mx - mn) / mx : 0;
      let hue = 0;
      if (mx !== mn) { hue = mx === r ? ((gg - b) / (mx - mn)) % 6 : mx === gg ? (b - r) / (mx - mn) + 2 : (r - gg) / (mx - mn) + 4; hue *= 60; if (hue < 0) hue += 360; }
      lum[i] = (0.3 * r + 0.59 * gg + 0.11 * b) / 255;
      const head = (x - hx) ** 2 + (y - hy) ** 2 < hr2;
      if (!head && sat < 0.09 && v > 0.33 && v < 0.82) m[i] = 2;
      else if (!head && hue >= 30 && hue <= 52 && sat >= 0.1 && sat <= 0.34 && v > 0.55) m[i] = 1;
      else if (y >= R.feet && hue <= 32 && sat >= 0.16 && v > 0.3) m[i] = 3;
    }
    /* keep only the big patches (the vest, the trousers); stray pixels on the arms that happen to share the colour stay skin */
    const seen = new Uint8Array(w * h);
    for (const cl of [1, 2]) {
      const comps = [];
      for (let i = 0; i < m.length; i++) {
        if (m[i] !== cl || seen[i]) continue;
        const list = [i]; seen[i] = 1;
        for (let j = 0; j < list.length; j++) {
          const q = list[j], qx = q % w, qy = (q / w) | 0;
          for (const [nx, ny] of [[qx + 1, qy], [qx - 1, qy], [qx, qy + 1], [qx, qy - 1]]) {
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
            const n = ny * w + nx; if (m[n] === cl && !seen[n]) { seen[n] = 1; list.push(n); }
          }
        }
        comps.push(list);
      }
      const big = comps.reduce((a2, b2) => Math.max(a2, b2.length), 0);
      for (const cp of comps) if (cp.length < big * (cl === 2 ? 0.05 : 0.2)) for (const q of cp) m[q] = 0;
    }
    return (HERO_MASK[k] = { w, h, m, lum, data });
  } catch (e) { return (HERO_MASK[k] = null); }
}
const hexRgb = hx => { const n = parseInt(hx.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
/* the body picture with the worn clothes and shoes painted over the base outfit */
const HERO_DRESS = new Map();
function heroDressed(k, look) {
  const I = IMG[k];
  if (!look || (!look.top && !look.shoe)) return I.im;
  const key = k + '|' + (look.top || '') + '|' + (look.shoe || '');
  if (HERO_DRESS.has(key)) return HERO_DRESS.get(key);
  const M = heroMask(k); if (!M) return I.im;
  const T = look.top ? topSpec(look) : null;
  const cols = [null,
    T ? hexRgb(T.over || T.body) : null,
    T ? hexRgb(['knee', 'calf', 'ankle'].includes(T.len) ? T.body : T.pants) : null,
    look.shoe && SHOE_COL[look.shoe] ? hexRgb(SHOE_COL[look.shoe]) : null];
  const ref = [0, 0.83, 0.6, 0.8];
  const cv = document.createElement('canvas'); cv.width = M.w; cv.height = M.h;
  const g = cv.getContext('2d'), out = g.createImageData(M.w, M.h), d = out.data;
  d.set(M.data.data);
  for (let i = 0; i < M.m.length; i++) {
    const cl = M.m[i], C = cols[cl]; if (!C) continue;
    const k2 = clamp(M.lum[i] / ref[cl], 0.3, 1.3), o = i * 4;
    d[o] = Math.min(255, C[0] * k2); d[o + 1] = Math.min(255, C[1] * k2); d[o + 2] = Math.min(255, C[2] * k2);
  }
  g.putImageData(out, 0, 0);
  if (HERO_DRESS.size > 60) HERO_DRESS.clear();
  HERO_DRESS.set(key, cv);
  return cv;
}

/* 발밑이 (x, y). opt.look puts the worn weapon, hat, clothes and shoes on */
function drawHero(c, x, y, st, opt) {
  opt = opt || {};
  const f = heroFrame(st), I = IMG[f.k] || IMG.hero_idle, S = SPR[f.k] || SPR.hero_idle, R = HERO_RIG[f.k] || HERO_RIG.hero_idle;
  const face = st.face || 1, sc = HERO_BODY_H / S.bh * (opt.scale || 1);
  const squash = st.landT > 0 ? 1 - st.landT * 0.5 : 1, look = opt.look || null;
  c.save();
  c.translate(x + (f.dx || 0) * face, y + f.bob);
  if (opt.alpha != null) c.globalAlpha *= opt.alpha;
  if (st.kind === 'dead') { c.rotate(-face * 1.45); c.translate(0, 6); }
  c.scale(sc * face * (2 - squash), sc * squash * (1 + (f.breathe || 0)));
  /* the weapon goes behind the body so the fist in the picture closes over the grip */
  const wk = !look || st.kind === 'climb' || st.kind === 'dead' ? null : (st.kind === 'drink' ? 'gourd' : look.wpn);
  if (wk) {
    c.save(); c.translate(R.hand[0] - S.fx, R.hand[1] - S.fy); c.scale(1.15 / sc, 1.15 / sc);
    const sway = st.kind === 'walk' ? Math.sin((st.walk || 0) * 2.4) * 0.08 : st.kind === 'stand' ? Math.sin((st.t || 0) * 2.6) * 0.03 : 0;
    try { drawWeapon(c, wk, 0, 0, R.hand[2] + sway, { st, P: opt.P || {}, hb: null }); } catch (e) { /* a weapon that needs more pose data than a sprite has */ }
    c.restore();
  }
  const img = opt.tint ? (tinted(f.k, opt.tint, 1) || I.im) : heroDressed(f.k, look);
  c.drawImage(img, -S.fx, -S.fy);
  if (look && look.hat && !opt.tint) {
    c.save(); c.translate(R.head[0] - S.fx, R.head[1] - S.fy); c.rotate(R.head[2]); c.scale(HAT_K, HAT_K);
    drawHat(c, look.hat, 0, 0); c.restore();
  }
  if (look && look.acc && !opt.tint && st.kind !== 'hit') {
    c.save(); c.translate(R.head[0] - S.fx + 18, 146 - S.fy); c.scale(2.6, 2.6); c.translate(-9, 28);
    drawNorigae(c, look.acc, st.kind === 'walk' ? Math.sin((st.walk || 0) * 2.4) * 3 : 0); c.restore();
  }
  c.restore();
}


/* ================= timers ================= */
const TIMERS = [];
function schedule(t, fn) { TIMERS.push({ t, fn }); }
function updateTimers(dt) {
  for (const T of TIMERS) { T.t -= dt; if (T.t <= 0 && !T.done) { T.done = true; try { T.fn(); } catch (e) { console.error(e); } } }
  for (let i = TIMERS.length - 1; i >= 0; i--) if (TIMERS[i].done) TIMERS.splice(i, 1);
}

/* ================= text helpers ================= */
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function txt(t, x, y, size, col, align, font, stroke) {
  ctx.font = `${size}px ${font || FONT_UI}`; ctx.textAlign = align || 'center'; ctx.textBaseline = 'alphabetic';
  if (stroke) { ctx.lineWidth = Math.max(3, size / 5); ctx.strokeStyle = 'rgba(10,6,16,0.85)'; ctx.lineJoin = 'round'; ctx.strokeText(t, x, y); }
  ctx.fillStyle = col; ctx.fillText(t, x, y);
}
function tag(x, y, t, col, bg) {
  ctx.font = `13px ${FONT_UI}`; const w = ctx.measureText(t).width + 14;
  ctx.fillStyle = bg; rr(x - w / 2, y, w, 19, 6); ctx.fill();
  ctx.fillStyle = col; ctx.textAlign = 'center'; ctx.fillText(t, x, y + 14);
}
function tagNpc(x, y, title, name, near) {
  ctx.font = `11px ${FONT_UI}`; const w1 = ctx.measureText(title).width + 12;
  ctx.font = `14px ${FONT_UI}`; const w2 = ctx.measureText(name).width + 16;
  ctx.fillStyle = 'rgba(22,19,31,0.78)'; rr(x - w1 / 2, y, w1, 16, 5); ctx.fill();
  ctx.fillStyle = '#d9cfb8'; ctx.font = `11px ${FONT_UI}`; ctx.textAlign = 'center'; ctx.fillText(title, x, y + 12);
  ctx.fillStyle = near ? 'rgba(138,59,37,0.95)' : 'rgba(22,19,31,0.86)'; rr(x - w2 / 2, y + 18, w2, 21, 6); ctx.fill();
  ctx.fillStyle = '#ffe08a'; ctx.font = `14px ${FONT_UI}`; ctx.fillText(name, x, y + 34);
}
function questMark(x, y, mk) {
  const col = mk === '?' ? '#7fe0a0' : mk === '!' ? '#ffd24a' : '#b3aa98';
  ctx.fillStyle = 'rgba(22,19,31,0.7)'; ctx.beginPath(); ctx.arc(x, y - 10, 15, 0, TAU); ctx.fill();
  txt(mk, x, y, mk === '…' ? 20 : 26, col, 'center', FONT_UI, true);
}
function keyHint(x, y, t) {
  ctx.font = `13px ${FONT_UI}`; const w = ctx.measureText(t).width + 16;
  ctx.fillStyle = 'rgba(230,178,74,0.95)'; rr(x - w / 2, y - 16, w, 22, 8); ctx.fill();
  ctx.fillStyle = '#2a1a10'; ctx.textAlign = 'center'; ctx.fillText(t, x, y);
}
function bubble(x, y, t, a) {
  const lines = []; for (let i = 0; i < t.length && lines.length < 3; i += 16) lines.push(t.slice(i, i + 16));
  ctx.save(); ctx.globalAlpha = clamp(a, 0, 1); ctx.font = `14px ${FONT_UI}`;
  const w = Math.max(...lines.map(l => ctx.measureText(l).width)) + 20, hgt = lines.length * 18 + 12, top = y - hgt - 8;
  rr(x - w / 2, top, w, hgt, 10); ctx.fillStyle = '#fbf5e6'; ctx.fill(); ctx.strokeStyle = 'rgba(42,26,16,0.5)'; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - 6, top + hgt - 0.5); ctx.lineTo(x, top + hgt + 8); ctx.lineTo(x + 6, top + hgt - 0.5); ctx.fill();
  ctx.fillStyle = '#2a1a10'; ctx.textAlign = 'center';
  lines.forEach((l, i) => ctx.fillText(l, x, top + 21 + i * 18));
  ctx.restore();
}
function plate(x, y, r, rot, col) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  ctx.fillStyle = '#f4ecda'; ctx.beginPath(); ctx.ellipse(0, 0, r, r * 0.45, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#5b84d6'; ctx.beginPath(); ctx.ellipse(0, 0, r * 0.4, r * 0.18, 0, 0, TAU); ctx.fill();
  ctx.restore();
}

/* ================= particles and numbers ================= */
function spark(x, y, col) {
  for (let i = 0; i < 6; i++) { const a = rand(0, TAU), v = rand(120, 320); G.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.28, t: 0, col, size: rand(2, 4), grav: 0, streak: 1 }); }
}
function puff(x, y, col, n) {
  for (let i = 0; i < n; i++) { const a = rand(0, TAU), v = rand(30, 160); G.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, life: rand(0.4, 0.8), t: 0, col, size: rand(5, 11), grav: -60, soft: 1 }); }
}
function burst(x, y, n, col, sp, life) {
  for (let i = 0; i < n; i++) { const a = rand(0, TAU), v = rand(sp * 0.3, sp); G.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(life * 0.5, life), t: 0, col, size: rand(2, 5), grav: 300 }); }
}
/* 먹물 조각: hits splash ink shards, deaths burst into ink */
function inkHit(x, y, dir, crit) {
  const n = crit ? 12 : 7;
  for (let i = 0; i < n; i++) { const a = (dir > 0 ? 0 : Math.PI) + rand(-0.9, 0.9), v = rand(160, crit ? 520 : 380); G.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, life: rand(0.25, 0.5), t: 0, col: pick(['#1a1420', '#2a2030', '#3a2a40']), size: rand(2, 4.5), grav: 900, shard: 1, rot: rand(0, TAU) }); }
  if (crit) for (let i = 0; i < 5; i++) { const a = rand(0, TAU), v = rand(100, 300); G.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.3, t: 0, col: '#ff8a3a', size: rand(2, 3), grav: 0, streak: 1 }); }
  fxAdd({ kind: 'inkSplat', x, y, face: dir, r: crit ? 34 : 24, dur: 0.28, seed: Math.random() * 9 });
}
function inkBurst(x, y, n) {
  for (let i = 0; i < n; i++) { const a = rand(0, TAU), v = rand(80, 360); G.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, life: rand(0.4, 0.9), t: 0, col: pick(['#1a1420', '#2a2030', '#3a2a40', '#4a3a5a']), size: rand(2.5, 6), grav: 700, shard: 1, rot: rand(0, TAU) }); }
  for (let i = 0; i < Math.ceil(n / 3); i++) { const a = rand(0, TAU), v = rand(20, 80); G.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30, life: rand(0.6, 1.0), t: 0, col: 'rgba(40,30,50,0.55)', size: rand(8, 14), grav: -40, soft: 1 }); }
}
/* a 부적 that failed burns away into ash */
function FX_ash(x, y) {
  for (let i = 0; i < 26; i++) G.parts.push({ x: x + rand(-14, 14), y: y + rand(-10, 10), vx: rand(-40, 40), vy: rand(-140, -40), life: rand(0.8, 1.6), t: 0, col: pick(['#6a6460', '#8a847c', '#3a3430', '#b0a89a']), size: rand(2, 4), grav: -20, shard: 1, rot: rand(0, TAU) });
  for (let i = 0; i < 10; i++) G.parts.push({ x: x + rand(-10, 10), y, vx: rand(-60, 60), vy: rand(-200, -80), life: rand(0.4, 0.8), t: 0, col: pick(['#ffb040', '#ff7a2a']), size: rand(1.5, 3), grav: -50 });
  fxAdd({ kind: 'burnCharm', x, y, dur: 0.9 });
}
function cloudPuff(x, y) {
  for (let i = 0; i < 8; i++) { const a = rand(Math.PI, TAU), v = rand(30, 120); G.parts.push({ x: x + rand(-20, 20), y: y - rand(0, 10), vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.3, life: rand(0.5, 0.9), t: 0, col: 'rgba(255,255,255,0.85)', size: rand(8, 14), grav: -20, soft: 1 }); }
}
function updateParts(dt) {
  for (const p of G.parts) { p.t += dt; p.vy += (p.grav || 0) * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.96; }
  G.parts = G.parts.filter(p => p.t < p.life);
  if (G.parts.length > 700) G.parts.splice(0, G.parts.length - 700);
}
function drawParts() {
  for (const p of G.parts) {
    const a = 1 - p.t / p.life; const x = sx(p.x), y = sy(p.y);
    ctx.globalAlpha = a; ctx.fillStyle = p.col;
    if (p.streak) { ctx.strokeStyle = p.col; ctx.lineWidth = p.size; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - p.vx * 0.03, y - p.vy * 0.03); ctx.stroke(); }
    else if (p.shard) { const r = p.size, a2 = p.rot + p.t * 9; ctx.beginPath(); ctx.moveTo(x + Math.cos(a2) * r * 1.6, y + Math.sin(a2) * r * 1.6); ctx.lineTo(x + Math.cos(a2 + 2.3) * r, y + Math.sin(a2 + 2.3) * r); ctx.lineTo(x + Math.cos(a2 + 3.9) * r * 0.8, y + Math.sin(a2 + 3.9) * r * 0.8); ctx.closePath(); ctx.fill(); }
    else { ctx.beginPath(); ctx.arc(x, y, p.size * (p.soft ? 1 + p.t : 1), 0, TAU); ctx.fill(); }
  }
  ctx.globalAlpha = 1;
}
function numAdd(x, y, v, kind) { G.nums.push({ x, y, v, kind, t: 0 }); }
function updateNums(dt) { for (const n of G.nums) n.t += dt; G.nums = G.nums.filter(n => n.t < 1.0); }
const NUM_STYLE = { hit: ['#ffab3d', '#4a1a06', 27], crit: ['#ff5a2a', '#3a0806', 34], me: ['#c27bff', '#22063a', 27], heal: ['#8fffaf', '#0a3a1a', 24], mp: ['#9cc4ff', '#0a1a3a', 24], block: ['#ffe08a', '#3a2a06', 22] };
function drawNums() {
  for (const n of G.nums) {
    const st = NUM_STYLE[n.kind] || NUM_STYLE.hit;
    const nt = n.t, a = nt < 0.75 ? 1 : 1 - (nt - 0.75) / 0.25;
    const pop = nt < 0.1 ? 1.6 - nt * 7 : nt < 0.16 ? 0.9 + (nt - 0.1) * 1.67 : 1;
    const x = sx(n.x), y = sy(n.y) - 54 * (1 - Math.pow(1 - Math.min(1, nt / 0.6), 3));
    ctx.globalAlpha = a;
    const t = n.kind === 'block' ? '결계' : (n.kind === 'heal' || n.kind === 'mp' ? '+' : '') + fmtN(n.v);
    ctx.font = `${Math.round(st[2] * pop)}px ${FONT_UI}`; ctx.textAlign = 'center';
    ctx.lineWidth = 5; ctx.strokeStyle = st[1]; ctx.lineJoin = 'round'; ctx.strokeText(t, x, y);
    ctx.fillStyle = st[0]; ctx.fillText(t, x, y);
    if (n.kind === 'crit') { ctx.font = `16px ${FONT_UI}`; ctx.strokeText('치명!', x, y - 28); ctx.fillStyle = '#ffd24a'; ctx.fillText('치명!', x, y - 28); }
  }
  ctx.globalAlpha = 1;
}

/* ================= effects ================= */
function fxAdd(f) { f.t = 0; f.dur = f.dur || 0.3; G.fx.push(f); }
function slashFx(kind, w, h, col) { fxAdd({ kind: kind || 'swipe', x: P.x, y: P.y - 46, face: P.face, w, h, col, dur: kind === 'stabs' ? 0.3 : 0.2 }); }
function bigFx(kind, box, col, sk) {
  const cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2;
  fxAdd({ kind, x: cx, y: cy, w: box.x1 - box.x0, h: box.y1 - box.y0, col, face: P.face, dur: sk && sk.glyph ? 1.05 : kind === 'beads' || kind === 'whirl' ? 0.6 : 0.5, gy: P.y, glyph: sk && sk.glyph, cols: sk && sk.cols });
}
function slamFx(x, y, r, col) { fxAdd({ kind: 'landRing', x, y, r, col, dur: 0.45 }); }
function updateFx(dt) { for (const f of G.fx) f.t += dt; G.fx = G.fx.filter(f => f.t < f.dur); }
function arcSlash(x, y, r, a0, a1, width, col, alpha) {
  ctx.save(); ctx.globalAlpha = alpha; ctx.strokeStyle = col; ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) { ctx.lineWidth = width * (1 - i * 0.3); ctx.globalAlpha = alpha * (1 - i * 0.25); ctx.beginPath(); ctx.arc(x, y, r - i * 6, a0, a1); ctx.stroke(); }
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = width * 0.25; ctx.globalAlpha = alpha; ctx.beginPath(); ctx.arc(x, y, r, a0 + (a1 - a0) * 0.2, a1); ctx.stroke();
  ctx.restore();
}
function drawFx() {
  for (const f of G.fx) {
    const k = f.t / f.dur, a = 1 - k, x = sx(f.x), y = sy(f.y), F = f.face || 1;
    ctx.save();
    switch (f.kind) {
      case 'swipe': case 'slash': case 'sweep': case 'petals': {
        const r = (f.w || 150) * 0.62, cx = x + F * 10;
        const a0 = F > 0 ? -1.3 : Math.PI + 1.3, a1 = F > 0 ? 1.1 : Math.PI - 1.1;
        const s0 = a0 + (a1 - a0) * Math.max(0, k - 0.3), s1 = a0 + (a1 - a0) * Math.min(1, k * 1.8);
        arcSlash(cx, y, r, Math.min(s0, s1), Math.max(s0, s1), f.kind === 'sweep' ? 18 : 14, f.col, a);
        if (f.kind === 'petals' && Math.random() < 0.7) G.parts.push({ x: f.x + F * rand(20, f.w), y: f.y + rand(-50, 50), vx: F * rand(40, 140), vy: rand(-60, 30), life: 0.8, t: 0, col: pick(['#ff8ab0', '#ffc2d6', '#fff0f5']), size: rand(3, 5), grav: 80 });
        break;
      }
      case 'thrust': case 'stab': case 'stabs': {
        const n = f.kind === 'stabs' ? 4 : 1;
        for (let i = 0; i < n; i++) {
          const kk = clamp(k * n - i, 0, 1); if (kk <= 0) continue;
          const len = (f.w || 160) * (0.4 + 0.6 * Math.sin(kk * Math.PI)), yy = y + (n > 1 ? (i - 1.5) * 10 : 0);
          ctx.globalAlpha = 1 - kk * 0.6; ctx.strokeStyle = f.col; ctx.lineWidth = 8; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(x + F * 20, yy); ctx.lineTo(x + F * len, yy); ctx.stroke();
          ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x + F * 40, yy); ctx.lineTo(x + F * len, yy); ctx.stroke();
        }
        break;
      }
      case 'smash': {
        const cx = x + F * 70;
        ctx.globalAlpha = a; ctx.strokeStyle = f.col; ctx.lineWidth = 6;
        ctx.beginPath(); ctx.ellipse(cx, sy(P ? P.y : f.y + 46) - 4, 30 + k * 70, 8 + k * 14, 0, 0, TAU); ctx.stroke();
        arcSlash(x, y - 10, 70, F > 0 ? -2 : Math.PI + 2, F > 0 ? 0.6 : Math.PI - 0.6, 14, f.col, a);
        break;
      }
      case 'ring': { ctx.globalAlpha = a; ctx.strokeStyle = f.col; ctx.lineWidth = 6 * a + 1; const r = (f.r || f.w * 0.5) * (0.3 + k * 0.7); ctx.beginPath(); ctx.ellipse(x + F * (f.r ? 0 : f.w * 0.35), y, r, r * 0.6, 0, 0, TAU); ctx.stroke(); ctx.beginPath(); ctx.ellipse(x + F * (f.r ? 0 : f.w * 0.35), y, r * 0.7, r * 0.42, 0, 0, TAU); ctx.stroke(); break; }
      case 'ribbon': case 'ribbonSpin': {
        const r = f.kind === 'ribbonSpin' ? f.w * 0.45 : (f.w || 170) * 0.55, cx = f.kind === 'ribbonSpin' ? x : x + F * 40;
        ctx.globalAlpha = a; ctx.lineWidth = 5; ctx.lineCap = 'round';
        for (let i = 0; i < 3; i++) { ctx.strokeStyle = ['#ffffff', '#ff6a6a', '#5b84d6'][i]; const s = G.t * 14 + i * 2.1; ctx.beginPath(); ctx.ellipse(cx, y - 10, r, r * 0.35, 0, s, s + 3.6); ctx.stroke(); }
        break;
      }
      case 'quake': {
        const gy = sy(f.gy);
        ctx.globalAlpha = a; ctx.strokeStyle = f.col; ctx.lineWidth = 8;
        ctx.beginPath(); ctx.ellipse(x, gy - 4, f.w * 0.5 * (0.3 + k * 0.7), 14 + k * 10, 0, 0, TAU); ctx.stroke();
        ctx.fillStyle = '#6a5a48';
        for (let i = 0; i < 6; i++) { const xx = x + (i - 2.5) * f.w / 7; ctx.beginPath(); ctx.moveTo(xx - 10, gy); ctx.lineTo(xx, gy - 30 * Math.sin(k * Math.PI)); ctx.lineTo(xx + 10, gy); ctx.fill(); }
        break;
      }
      case 'landRing': case 'slam': { ctx.globalAlpha = a; ctx.strokeStyle = f.col || '#fff'; ctx.lineWidth = 7; ctx.beginPath(); ctx.ellipse(x, y - 4, (f.r || 160) * (0.2 + k * 0.8), (f.r || 160) * 0.16 * (0.2 + k * 0.8), 0, 0, TAU); ctx.stroke(); break; }
      case 'dashTrail': case 'flash': break;
      case 'arrowRain': {
        ctx.globalAlpha = a; ctx.strokeStyle = f.col; ctx.lineWidth = 3;
        for (let i = 0; i < 16; i++) { const xx = x - f.w / 2 + ((i * 53) % f.w), yy = y - f.h / 2 + ((k * 2 + i * 0.17) % 1) * f.h; ctx.beginPath(); ctx.moveTo(xx, yy - 26); ctx.lineTo(xx + 4, yy); ctx.stroke(); }
        break;
      }
      case 'darkCircle': {
        const gy = sy(f.gy);
        ctx.globalAlpha = a * 0.9; const gr = ctx.createRadialGradient(x, gy, 4, x, gy, f.w * 0.5);
        gr.addColorStop(0, 'rgba(40,0,10,0.9)'); gr.addColorStop(0.7, 'rgba(160,30,40,0.5)'); gr.addColorStop(1, 'rgba(160,30,40,0)');
        ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(x, gy, f.w * 0.5, 40, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = '#ff6a6a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(x, gy, f.w * 0.45 * (1 - k * 0.3), 30, 0, G.t * 3, G.t * 3 + 5); ctx.stroke();
        for (let i = 0; i < 5; i++) { ctx.strokeStyle = 'rgba(255,90,90,0.7)'; ctx.beginPath(); const xx = x + (i - 2) * f.w * 0.18; ctx.moveTo(xx, gy); ctx.quadraticCurveTo(xx + 20, gy - 60 * k, xx - 10, gy - 110 * k); ctx.stroke(); }
        break;
      }
      case 'obang': case 'ledger': case 'sacheon': {
        const cols = f.kind === 'obang' ? ['#ff6a50', '#6fa8ff', '#ffd84a', '#f4f0e6', '#7fd48a'] : f.kind === 'ledger' ? ['#ff6a6a', '#2a1a1a', '#ff6a6a'] : ['#ffd27a', '#ff8a5a', '#9cd0ff', '#7fd48a'];
        ctx.globalAlpha = a * 0.25; ctx.fillStyle = f.kind === 'ledger' ? '#200008' : '#fff6d0'; ctx.fillRect(0, 0, VW, VH);
        const n = cols.length;
        for (let i = 0; i < n; i++) {
          const xx = x + (i - (n - 1) / 2) * (f.w / n), top = y - f.h / 2;
          const yy = top + (1 - Math.min(1, k * 3)) * -200;
          ctx.globalAlpha = a; const gr = ctx.createLinearGradient(xx, yy, xx, y + f.h / 2);
          gr.addColorStop(0, hexA(cols[i] === '#2a1a1a' ? '#ff6a6a' : cols[i], 0)); gr.addColorStop(0.3, hexA(cols[i] === '#2a1a1a' ? '#ff6a6a' : cols[i], 0.8)); gr.addColorStop(1, hexA(cols[i] === '#2a1a1a' ? '#ff6a6a' : cols[i], 0.1));
          ctx.fillStyle = gr; ctx.fillRect(xx - 34, yy, 68, y + f.h / 2 - yy);
        }
        const glyph = f.kind === 'obang' ? '五方' : f.kind === 'ledger' ? '冥簿' : '四天王';
        ctx.globalAlpha = Math.min(1, a * 1.5); txt(glyph, VW / 2, VH * 0.36, 110, f.kind === 'ledger' ? '#ff6a6a' : '#ffe08a', 'center', FONT_BRUSH, true);
        break;
      }
      case 'pillar': {
        const top = sy(f.y) - 420, h = f.h || 90;
        ctx.globalAlpha = a; const gr = ctx.createLinearGradient(0, top, 0, y);
        gr.addColorStop(0, hexA(f.col, 0)); gr.addColorStop(0.6, hexA(f.col, 0.75)); gr.addColorStop(1, hexA('#ffffff', 0.95));
        ctx.fillStyle = gr; const w = 46 * (1 - k * 0.5); ctx.fillRect(x - w / 2, top, w, y - top);
        ctx.strokeStyle = f.col; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(x, y - 4, 50 * (0.5 + k), 12 * (0.5 + k), 0, 0, TAU); ctx.stroke();
        break;
      }
      case 'lightning': {
        const top = f.top != null ? sy(f.top) : y - 460;
        ctx.globalAlpha = a; ctx.strokeStyle = f.col; ctx.lineWidth = 5; ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(x + rand(-10, 10), top);
        const segs = 7; for (let i = 1; i <= segs; i++) ctx.lineTo(x + (i === segs ? 0 : rand(-26, 26)), top + (y - (f.h || 80) * 0.5 - top) * i / segs);
        ctx.stroke(); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = hexA(f.col, 0.4 * a); ctx.beginPath(); ctx.arc(x, y - (f.h || 80) * 0.5, 40, 0, TAU); ctx.fill();
        break;
      }
      case 'buffUp': case 'healRing': {
        ctx.globalAlpha = a; ctx.strokeStyle = f.col; ctx.lineWidth = 3;
        for (let i = 0; i < 3; i++) { const yy = y - k * 110 - i * 26; ctx.beginPath(); ctx.ellipse(x, yy, 36 - i * 6, 10 - i, 0, 0, TAU); ctx.stroke(); }
        break;
      }
      case 'lvup': {
        ctx.globalAlpha = a;
        const gr = ctx.createLinearGradient(0, y - 360, 0, y);
        gr.addColorStop(0, 'rgba(255,224,138,0)'); gr.addColorStop(1, hexA(f.col || '#ffe08a', 0.65));
        ctx.fillStyle = gr; ctx.fillRect(x - 46, y - 360, 92, 360);
        txt('LEVEL UP', x, y - 150 - k * 60, 34, '#ffe08a', 'center', FONT_UI, true);
        break;
      }
      case 'claw': {
        ctx.globalAlpha = a; ctx.strokeStyle = f.col; ctx.lineWidth = 7; ctx.lineCap = 'round';
        for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(x - f.w / 2, y - 30 + i * 22); ctx.quadraticCurveTo(x, y - 60 + i * 22 + k * 30, x + f.w / 2, y - 20 + i * 22); ctx.stroke(); }
        break;
      }
      case 'inkSplat': {
        const R = f.r * (0.55 + k * 0.7);
        ctx.globalAlpha = a * 0.75; ctx.fillStyle = '#1a1420';
        for (let i = 0; i < 5; i++) { const an = f.seed + i * 1.37, d = R * (i % 2 ? 0.55 : 0.25); ctx.beginPath(); ctx.arc(x + Math.cos(an) * d, y + Math.sin(an) * d, R * (0.42 - i * 0.05), 0, TAU); ctx.fill(); }
        ctx.globalAlpha = a; ctx.fillStyle = '#fff4d8'; star(x, y, R * 0.7 * (1 - k), 4);
        break;
      }
      case 'burnCharm': {
        const h2 = 36 * (1 - k), top = y - 18 + (36 - h2);
        ctx.fillStyle = '#ffe27a'; ctx.fillRect(x - 13, top, 26, h2);
        ctx.strokeStyle = '#c23a2a'; ctx.lineWidth = 2; if (h2 > 12) { ctx.beginPath(); ctx.moveTo(x - 7, top + h2 - 8); ctx.lineTo(x + 7, top + h2 - 8); ctx.stroke(); }
        ctx.fillStyle = '#2a2020'; ctx.fillRect(x - 13, top - 3, 26, 4);
        ctx.fillStyle = `rgba(255,140,40,${0.9 - k * 0.5})`; for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(x - 13 + i * 8, top - 2); ctx.lineTo(x - 9 + i * 8, top - 12 - Math.random() * 8); ctx.lineTo(x - 5 + i * 8, top - 2); ctx.fill(); }
        break;
      }
      case 'impact': {
        /* the spot a blow lands: a white star and speed lines thrown away from the hitter */
        const R = (f.big ? 36 : f.crit ? 32 : 24) * (0.6 + k * 0.8);
        ctx.globalAlpha = Math.min(1, a * 1.5);
        ctx.fillStyle = f.crit ? '#ffe27a' : '#ffffff'; star(x, y, R, 4);
        ctx.fillStyle = f.crit ? 'rgba(255,140,60,0.5)' : 'rgba(255,246,216,0.45)'; ctx.beginPath(); ctx.arc(x, y, R * 0.55, 0, TAU); ctx.fill();
        ctx.strokeStyle = f.crit ? '#ff8a3a' : '#fff6d8'; ctx.lineCap = 'round'; ctx.lineWidth = 1 + 3.5 * a;
        for (let i = 0; i < 5; i++) {
          const an = (F > 0 ? 0 : Math.PI) + (i - 2) * 0.42, r0 = R * 0.7 + k * 18, r1 = R * 1.5 + k * 34;
          ctx.beginPath(); ctx.moveTo(x + Math.cos(an) * r0, y + Math.sin(an) * r0); ctx.lineTo(x + Math.cos(an) * r1, y + Math.sin(an) * r1); ctx.stroke();
        }
        break;
      }
      case 'shock': {
        /* the third punch of a chain pushes a ring of air ahead */
        ctx.globalAlpha = a; ctx.strokeStyle = f.col || '#fff1b0'; ctx.lineWidth = 2 + 7 * a;
        ctx.beginPath(); ctx.ellipse(x + F * k * 30, y, 14 + k * 46, 26 + k * 52, 0, F > 0 ? -1.2 : Math.PI - 1.2, F > 0 ? 1.2 : Math.PI + 1.2); ctx.stroke();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1 + 3 * a; ctx.stroke();
        break;
      }
      case 'punch': {
        const cx = x + F * 52;
        ctx.globalAlpha = a; ctx.fillStyle = '#fff6d8'; star(cx, y, 22 * (0.6 + k), 5);
        ctx.strokeStyle = f.col || '#ffd27a'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(cx, y, 14 + k * 26, 0, TAU); ctx.stroke();
        break;
      }
      case 'chain': {
        const L = (f.w || 200) * Math.sin(Math.min(1, k * 1.2) * Math.PI), ex = x + F * L;
        ctx.globalAlpha = Math.min(1, a * 1.6); ctx.strokeStyle = '#9a9aa8'; ctx.lineWidth = 3;
        for (let i = 0; i < L; i += 12) { ctx.beginPath(); ctx.ellipse(x + F * i, y + Math.sin(i * 0.08) * 6, 6, 3.5, 0, 0, TAU); ctx.stroke(); }
        ctx.strokeStyle = '#e8e8f0'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(ex, y - 6, 22, F > 0 ? -2.4 : -0.7, F > 0 ? 0.6 : 2.4 + 0.3); ctx.stroke();
        ctx.strokeStyle = f.col; ctx.lineWidth = 2; ctx.stroke();
        break;
      }
      case 'claw3': {
        ctx.globalAlpha = a; ctx.lineCap = 'round';
        for (let i = 0; i < 3; i++) {
          const ox = x + F * (20 + i * 16), w = (f.w || 160) * 0.8;
          ctx.strokeStyle = f.col; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(ox, y - 44 + i * 10); ctx.quadraticCurveTo(ox + F * w * 0.5, y - 10 + i * 12, ox + F * w * Math.min(1, k * 2), y + 34 + i * 8); ctx.stroke();
          ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke();
        }
        break;
      }
      case 'bigSlash': {
        const r = (f.w || 230) * 0.6, cx = x + F * 14;
        const a0 = F > 0 ? -1.6 : Math.PI + 1.6, a1 = F > 0 ? 1.3 : Math.PI - 1.3;
        const s1 = a0 + (a1 - a0) * Math.min(1, k * 1.6);
        arcSlash(cx, y, r, Math.min(a0, s1), Math.max(a0, s1), 22, f.col, a);
        arcSlash(cx, y + 10, r * 0.72, Math.min(a0, s1), Math.max(a0, s1), 12, '#ffffff', a * 0.8);
        break;
      }
      case 'whirl': {
        ctx.globalAlpha = a; ctx.lineCap = 'round';
        for (let i = 0; i < 3; i++) { const s0 = G.t * 16 + i * 2.1; ctx.strokeStyle = i ? f.col : '#ffffff'; ctx.lineWidth = 10 - i * 2; ctx.beginPath(); ctx.ellipse(x, y + 10 - i * 18, f.w * 0.46, f.w * 0.14, 0, s0, s0 + 3.4); ctx.stroke(); }
        break;
      }
      case 'ult': case 'split': case 'ghostWave': case 'arrowStorm': case 'bombard': case 'palmDrop': {
        const cols = f.cols || [f.col, '#ffffff', f.col];
        ctx.globalAlpha = a * 0.28; ctx.fillStyle = f.kind === 'ghostWave' ? '#140810' : '#0a0610'; ctx.fillRect(0, 0, VW, VH);
        const top = y - f.h / 2, bot = y + f.h / 2;
        if (f.kind === 'ult') {
          const n = cols.length;
          for (let i = 0; i < n; i++) {
            const xx = x + (i - (n - 1) / 2) * (f.w / n), yy = top + (1 - Math.min(1, k * 3)) * -220;
            ctx.globalAlpha = a; const gr = ctx.createLinearGradient(xx, yy, xx, bot);
            gr.addColorStop(0, hexA(cols[i], 0)); gr.addColorStop(0.35, hexA(cols[i], 0.85)); gr.addColorStop(1, hexA(cols[i], 0.1));
            ctx.fillStyle = gr; ctx.fillRect(xx - 30, yy, 60, bot - yy);
          }
          ctx.strokeStyle = cols[0]; ctx.lineWidth = 5; ctx.globalAlpha = a; ctx.beginPath(); ctx.ellipse(x, bot - 30, f.w * 0.45 * Math.min(1, k * 2), 40, 0, 0, TAU); ctx.stroke();
        } else if (f.kind === 'split') {
          const lx = x + (k - 0.5) * 40;
          ctx.globalAlpha = a; ctx.fillStyle = '#ffffff'; ctx.fillRect(lx - 4 - 40 * (1 - k), 0, 8 + 80 * (1 - k), VH);
          ctx.fillStyle = hexA(cols[1], 0.6); ctx.fillRect(0, y - 6, VW, 12 * (1 - k) + 2);
          for (let i = 0; i < 10; i++) { ctx.fillStyle = '#6a5a48'; const xx = x + (i - 4.5) * f.w / 10; ctx.beginPath(); ctx.moveTo(xx - 12, sy(f.gy)); ctx.lineTo(xx, sy(f.gy) - 50 * Math.sin(k * Math.PI)); ctx.lineTo(xx + 12, sy(f.gy)); ctx.fill(); }
        } else if (f.kind === 'ghostWave') {
          for (let i = 0; i < 9; i++) { const kk = clamp(k * 1.5 - i * 0.05, 0, 1); const xx = x - F * f.w / 2 + F * f.w * kk; drawSprite('foe_f7', xx, sy(f.gy) - 20 - (i % 3) * 40, 100, F, { alpha: (1 - kk) * 0.75, tint: i % 2 ? '#ff6a7a' : '#9fc6ff', tintK: 0.8 }); }
        } else if (f.kind === 'arrowStorm') {
          ctx.globalAlpha = a; ctx.strokeStyle = '#f4ecda'; ctx.lineWidth = 3;
          for (let i = 0; i < 46; i++) { const xx = x - f.w / 2 + ((i * 97) % f.w), yy = top + ((k * 2.4 + i * 0.13) % 1) * f.h; ctx.beginPath(); ctx.moveTo(xx - 8, yy - 40); ctx.lineTo(xx, yy); ctx.stroke(); }
          ctx.strokeStyle = cols[0]; ctx.lineWidth = 2; for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.arc(x + (i - 2.5) * f.w / 6, top + 60, 30, G.t * 6 + i, G.t * 6 + i + 3); ctx.stroke(); }
        } else if (f.kind === 'bombard') {
          for (let i = 0; i < 12; i++) { const kk = clamp(k * 1.4 - i * 0.06, 0, 1); if (kk <= 0 || kk >= 1) continue; const xx = x - f.w / 2 + ((i * 211) % f.w), yy = bot - 30 - (i % 3) * 50, r = 90 * (0.3 + kk * 0.7); ctx.globalAlpha = 1 - kk; const gr = ctx.createRadialGradient(xx, yy, 4, xx, yy, r); gr.addColorStop(0, 'rgba(255,240,180,0.95)'); gr.addColorStop(0.5, 'rgba(255,130,40,0.75)'); gr.addColorStop(1, 'rgba(120,40,20,0)'); ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(xx, yy, r, 0, TAU); ctx.fill(); }
          ctx.globalAlpha = a; ctx.strokeStyle = '#ffcf6a'; ctx.lineWidth = 3; for (let i = 0; i < 14; i++) { const xx = x - f.w / 2 + ((i * 131) % f.w), yy = top + ((k * 2 + i * 0.21) % 1) * f.h * 0.6; ctx.beginPath(); ctx.moveTo(xx - 30, yy - 30); ctx.lineTo(xx, yy); ctx.stroke(); }
        } else {
          const py = lerp(top - 360, bot - 180, easeOutC(Math.min(1, k * 2.2)));
          ctx.globalAlpha = a; ctx.save(); ctx.translate(x, py); ctx.fillStyle = 'rgba(255,214,110,0.9)'; ctx.strokeStyle = '#fff1b0'; ctx.lineWidth = 6;
          ctx.beginPath(); rrPath(ctx, -150, -120, 300, 240, 60); ctx.fill(); ctx.stroke();
          for (let i = 0; i < 4; i++) { ctx.beginPath(); rrPath(ctx, -140 + i * 74, -300, 60, 200, 28); ctx.fill(); ctx.stroke(); }
          ctx.beginPath(); rrPath(ctx, 130, -100, 120, 56, 28); ctx.fill(); ctx.stroke();
          ctx.restore();
          if (k > 0.45) { ctx.globalAlpha = a; ctx.strokeStyle = '#ffe08a'; ctx.lineWidth = 8; ctx.beginPath(); ctx.ellipse(x, bot - 20, f.w * 0.5 * (k - 0.3), 40, 0, 0, TAU); ctx.stroke(); }
        }
        if (f.glyph) { ctx.globalAlpha = Math.min(1, a * 1.6); txt(f.glyph, VW / 2, VH * 0.36, 104, cols[0], 'center', FONT_BRUSH, true); }
        break;
      }
      case 'beads': {
        const n = 14, R = f.w * 0.42 * (0.3 + Math.min(1, k * 1.8) * 0.7);
        ctx.globalAlpha = a;
        for (let i = 0; i < n; i++) { const an = i / n * TAU + G.t * 3; const bx = x + Math.cos(an) * R, by = y + Math.sin(an) * R * 0.45; ctx.fillStyle = '#7a4a2a'; ctx.beginPath(); ctx.arc(bx, by, 12, 0, TAU); ctx.fill(); ctx.fillStyle = '#ffd36b'; ctx.beginPath(); ctx.arc(bx - 3, by - 3, 4, 0, TAU); ctx.fill(); }
        if (k > 0.5) { const gr = ctx.createRadialGradient(x, y, 4, x, y, R); gr.addColorStop(0, 'rgba(255,240,180,0.8)'); gr.addColorStop(1, 'rgba(255,200,90,0)'); ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(x, y, R, R * 0.6, 0, 0, TAU); ctx.fill(); }
        break;
      }
      case 'clones': {
        if (!S) break;
        const look = lookOf(S);
        for (let i = 0; i < 8; i++) {
          const kk = clamp(k * 1.6 - i * 0.08, 0, 1); if (kk <= 0) continue;
          const xx = x - F * f.w / 2 + F * f.w * kk, yy = sy(f.gy) - (i % 3) * 18;
          drawAvatarTinted(ctx, xx, yy, look, { kind: 'atk', k: (kk * 3) % 1, style: 'swing', face: F, t: G.t }, '#2a3470', (1 - kk) * 0.85);
          arcSlash(xx + F * 30, yy - 50, 50, F > 0 ? -1.2 : Math.PI + 1.2, F > 0 ? 1 : Math.PI - 1, 8, '#9cc6ff', (1 - kk));
        }
        break;
      }
      case 'cloneHit': {
        if (!S) break;
        const xx = x - F * 40 * (1 - k);
        drawAvatarTinted(ctx, xx, y, lookOf(S), { kind: 'atk', k, style: 'swing', face: F, t: G.t }, '#2a3470', a * 0.8);
        arcSlash(xx + F * 34, y - (f.h || 60) * 0.5, 54, F > 0 ? -1.3 : Math.PI + 1.3, F > 0 ? 1.1 : Math.PI - 1.1, 10, '#9cc6ff', a);
        break;
      }
      case 'chainPull': {
        const x2 = sx(f.x2), y2 = sy(f.y2), kk = Math.min(1, k * 2);
        const ex = lerp(x2, x, kk), ey = lerp(y2, y, kk);
        ctx.globalAlpha = a; ctx.strokeStyle = '#9a9aa8'; ctx.lineWidth = 3;
        const L = Math.hypot(ex - x2, ey - y2), n = Math.max(1, Math.floor(L / 12));
        for (let i = 0; i <= n; i++) { const t2 = i / n; ctx.beginPath(); ctx.ellipse(lerp(x2, ex, t2), lerp(y2, ey, t2), 5, 3, 0, 0, TAU); ctx.stroke(); }
        ctx.strokeStyle = '#ff6a7a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(ex, ey, 10, 0, TAU); ctx.stroke();
        break;
      }
      case 'warnCol': {
        const gy = sy(G.W.gy);
        ctx.globalAlpha = 0.25 + Math.sin(G.t * 30) * 0.12; ctx.fillStyle = '#ff3a2a'; ctx.fillRect(x - f.w / 2, gy - 300, f.w, 300);
        ctx.globalAlpha = 0.8; ctx.fillRect(x - f.w / 2, gy - 6, f.w, 8);
        break;
      }
      case 'tailUp': {
        const gy = sy(G.W.gy), hh = 300 * Math.sin(Math.min(1, k * 1.4) * Math.PI);
        ctx.globalAlpha = 1; ctx.fillStyle = '#245a60'; ctx.strokeStyle = '#0e2a2e'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(x - 44, gy); ctx.quadraticCurveTo(x - 30, gy - hh * 0.6, x + 8, gy - hh); ctx.quadraticCurveTo(x + 30, gy - hh * 0.55, x + 44, gy); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = 'rgba(232,210,150,0.8)'; for (let i = 1; i < 6; i++) { ctx.beginPath(); ctx.ellipse(x + 2, gy - hh * i / 6, 14 - i * 2, 4, 0, 0, TAU); ctx.fill(); }
        ctx.fillStyle = '#6a5a48'; for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.arc(x + (i - 2.5) * 22, gy - 10 - Math.sin(k * Math.PI + i) * 30, 6, 0, TAU); ctx.fill(); }
        break;
      }
      case 'explosion': {
        ctx.globalAlpha = a; const r = (f.r || 150) * (0.3 + k * 0.7);
        const gr = ctx.createRadialGradient(x, y, 4, x, y, r); gr.addColorStop(0, 'rgba(255,240,180,0.95)'); gr.addColorStop(0.5, 'rgba(255,130,40,0.7)'); gr.addColorStop(1, 'rgba(120,40,20,0)');
        ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
        break;
      }
    }
    ctx.restore();
  }
}

/* ================= projectiles ================= */
function updateProjs(dt) {
  for (const p of G.projs) {
    p.t += dt;
    if (p.owner === 'p') {
      if (p.home) {
        const tg = nearestMobs(340, 1, p.x, p.y)[0];
        if (tg) { const dx = tg.x - p.x, dy = (tg.y - tg.h / 2) - p.y, d = Math.hypot(dx, dy) || 1, sp = Math.hypot(p.vx, p.vy); p.vx = lerp(p.vx, dx / d * sp, Math.min(1, dt * 5)); p.vy = lerp(p.vy, dy / d * sp, Math.min(1, dt * 5)); }
      }
      if (p.lob) p.vy += GRAV * 0.8 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      const traveled = Math.abs(p.x - p.x0);
      if (!p.lob && traveled >= p.range) { if (p.blast) explode(p); else p.dead = true; continue; }
      if (p.lob) {
        const s = surfaceBelow(G.W.plats, p.x, p.y - 30);
        if (p.vy > 0 && p.y >= s.y - 4) {
          if (p.r || p.blast) { explode(p); continue; }
          if (p.bounce > 0) { p.bounce--; p.y = s.y - 5; p.vy = -Math.abs(p.vy) * 0.5; p.vx *= 0.8; sfx('land', 0.5); puff(p.x, s.y, '#d8cfb8', 3); }
          else { p.dead = true; puff(p.x, s.y, '#d8cfb8', 4); continue; }
        }
      }
      for (const m of targets()) {
        if (p.dead || m.dead || m.appear > 0 || p.hit.has(m)) continue;
        const b = mobBox(m);
        if (p.x > b.x0 - 8 && p.x < b.x1 + 8 && p.y > b.y0 - 8 && p.y < b.y1 + 8) {
          if (p.r || p.blast) { explode(p); break; }
          p.hit.add(m);
          damageMob(m, p.pct, { dir: Math.sign(p.vx) || 1, stun: p.stun, col: p.col, kb: p.kb || (p.kind === 'palm' ? 260 : 160), hx: p.x, hy: p.y });
          if (p.kind === 'stone') { spark(p.x, p.y, '#fff6d8'); puff(p.x, p.y, '#d8cfb8', 3); }
          if (--p.tg <= 0) p.dead = true;
        }
      }
      if (p.t > p.life) p.dead = true;
    } else if (p.owner === 'm') {
      if (p.strike) {
        if (p.warn > 0) { p.warn -= dt; if (p.warn <= 0) { fxAdd({ kind: 'lightning', x: p.x, y: G.W.gy, h: 10, top: G.W.gy - 700, col: '#c9a6ff', dur: 0.35 }); sfx('thunder', 0.6); G.shake = Math.max(G.shake, 5); if (P && !P.dead && Math.abs(P.x - p.x) < 58) hurtPlayer(p.dmg, p.x); p.dead = true; } }
        continue;
      }
      if (p.fall) {
        if (p.warn > 0) { p.warn -= dt; continue; }
        p.vy = Math.min(p.vy + GRAV * dt, 1300); p.y += p.vy * dt;
        if (p.y >= G.W.gy) { p.dead = true; fxAdd({ kind: 'landRing', x: p.x, y: G.W.gy, r: 60, col: p.kind === 'icicle' ? '#cfeaff' : '#c8c8d0', dur: 0.3 }); if (p.kind === 'icicle') burst(p.x, G.W.gy - 10, 8, '#e8f6ff', 260, 0.5); }
      } else {
        if (p.seek && p.t < p.seek && P && !P.dead) { const dx = P.x - p.x, dy = (P.y - 40) - p.y, d = Math.hypot(dx, dy) || 1; p.vx = lerp(p.vx, dx / d * 300, Math.min(1, dt * 2.2)); p.vy = lerp(p.vy, dy / d * 300, Math.min(1, dt * 2.2)); }
        if (p.grav) p.vy += p.grav * dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.grav && p.vy > 0) { const s = surfaceBelow(G.W.plats, p.x, p.y - 20); if (p.y >= s.y) { p.dead = true; puff(p.x, s.y, p.kind === 'seed' ? '#2a1a10' : '#b8743a', 4); } }
      }
      if (!p.dead && P && !P.dead && Math.abs(p.x - P.x) < PW + 10 && p.y > P.y - PH && p.y < P.y + 4) { hurtPlayer(p.dmg, p.x); p.dead = true; }
      if (p.t > p.life || p.x < -50 || p.x > G.W.w + 50) p.dead = true;
    }
  }
  G.projs = G.projs.filter(p => !p.dead);
}
function explode(p) {
  if (p.dead) return;
  p.dead = true;
  const r = p.r || p.blast || 100;
  fxAdd({ kind: 'explosion', x: p.x, y: p.y, r: r * 1.1, dur: 0.45 });
  if (p.kind === 'bead') { fxAdd({ kind: 'beads', x: p.x, y: p.y, w: r * 2, dur: 0.4 }); sfx('magic', 0.7); }
  else sfx('boom', 0.7);
  G.shake = Math.max(G.shake, 5);
  const list = targets().filter(m => !m.dead && m.appear <= 0 && Math.hypot(m.x - p.x, (m.y - m.h / 2) - p.y) < r + m.h * 0.35).slice(0, Math.max(p.tg, 6));
  hitMany(list, p.pct, 1, { col: '#ffb070', kb: 220 });
}
function drawProjs() {
  for (const p of G.projs) {
    const x = sx(p.x), y = sy(p.y);
    if (x < -60 || x > VW + 60) continue;
    const ang = Math.atan2(p.vy, p.vx);
    ctx.save(); ctx.translate(x, y);
    switch (p.kind) {
      case 'arrow': case 'bigArrow': {
        ctx.rotate(ang); const L = p.kind === 'bigArrow' ? 60 : 38;
        if (p.kind === 'bigArrow') { ctx.fillStyle = 'rgba(255,190,110,0.35)'; ctx.fillRect(-L - 60, -6, 60, 12); }
        ctx.strokeStyle = '#6a4a2c'; ctx.lineWidth = p.kind === 'bigArrow' ? 5 : 3; ctx.beginPath(); ctx.moveTo(-L, 0); ctx.lineTo(0, 0); ctx.stroke();
        ctx.fillStyle = '#d8d8e0'; ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(-6, -5); ctx.lineTo(-6, 5); ctx.fill();
        ctx.fillStyle = '#f4ecda'; ctx.beginPath(); ctx.moveTo(-L, 0); ctx.lineTo(-L - 8, -6); ctx.lineTo(-L + 6, 0); ctx.lineTo(-L - 8, 6); ctx.fill();
        break;
      }
      case 'bullet': { ctx.rotate(ang); ctx.fillStyle = 'rgba(255,220,140,0.5)'; ctx.fillRect(-34, -2, 34, 4); ctx.fillStyle = '#fff6d0'; ctx.beginPath(); ctx.ellipse(0, 0, 6, 3, 0, 0, TAU); ctx.fill(); break; }
      case 'wind': case 'gust': {
        const r = p.kind === 'gust' ? 34 : 22; ctx.rotate(Math.sign(p.vx) < 0 ? Math.PI : 0);
        for (let i = 0; i < 3; i++) { ctx.strokeStyle = `rgba(${i ? '255,240,200' : '255,210,110'},${0.8 - i * 0.2})`; ctx.lineWidth = 4 - i; ctx.beginPath(); ctx.arc(-i * 10, 0, r - i * 5, -1.2 + p.t * 10, 1.2 + p.t * 10); ctx.stroke(); }
        break;
      }
      case 'spark': { ctx.rotate(p.t * 12); ctx.fillStyle = '#ffe08a'; star(0, 0, 12, 5); ctx.fillStyle = 'rgba(255,240,180,0.4)'; ctx.beginPath(); ctx.arc(0, 0, 18, 0, TAU); ctx.fill(); break; }
      case 'redrope': case 'bigRope': {
        ctx.rotate(Math.sign(p.vx) < 0 ? Math.PI : 0); const L = p.kind === 'bigRope' ? 70 : 44;
        ctx.strokeStyle = '#e04040'; ctx.lineWidth = p.kind === 'bigRope' ? 5 : 4; ctx.beginPath();
        for (let i = 0; i <= L; i += 4) ctx.lineTo(-i, Math.sin(i * 0.3 + p.t * 30) * 4); ctx.stroke();
        ctx.fillStyle = '#ff7a7a'; ctx.beginPath(); ctx.arc(0, 0, 6, 0, TAU); ctx.fill();
        break;
      }
      case 'knife': { ctx.rotate(ang); ctx.fillStyle = '#e8e8f0'; ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(-6, -4); ctx.lineTo(-6, 4); ctx.fill(); ctx.fillStyle = '#6a4a2c'; ctx.fillRect(-14, -2.5, 8, 5); break; }
      case 'talisman': { ctx.rotate(Math.sin(p.t * 10) * 0.3 + ang); ctx.fillStyle = '#ffe27a'; ctx.fillRect(-14, -8, 28, 16); ctx.strokeStyle = '#c23a2a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-9, -4); ctx.lineTo(9, -4); ctx.moveTo(-9, 1); ctx.lineTo(6, 1); ctx.moveTo(-9, 5); ctx.lineTo(9, 5); ctx.stroke(); ctx.fillStyle = 'rgba(255,230,120,0.35)'; ctx.beginPath(); ctx.arc(0, 0, 20, 0, TAU); ctx.fill(); break; }
      case 'plate': case 'bigPlate': ctx.restore(); plate(x, y, p.kind === 'bigPlate' ? 24 : 16, p.t * 18, '#ffe08a'); continue;
      case 'stone': { const sd = Math.sign(p.vx) || 1; ctx.strokeStyle = 'rgba(255,246,216,0.55)'; ctx.lineCap = 'round'; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(-sd * 40, 0); ctx.lineTo(-sd * 6, 0); ctx.stroke(); ctx.rotate(p.t * 26 * sd); ctx.fillStyle = '#8a8478'; ctx.beginPath(); ctx.arc(0, 0, 8, 0, TAU); ctx.fill(); ctx.fillStyle = '#b0aa9c'; ctx.beginPath(); ctx.arc(-2, -2, 3, 0, TAU); ctx.fill(); break; }
      case 'wave': { const s = Math.sign(p.vx) || 1; for (let i = 0; i < 3; i++) { ctx.strokeStyle = `rgba(201,166,255,${0.85 - i * 0.25})`; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(-s * i * 14, 0, 26 + i * 6, s > 0 ? -1 : Math.PI - 1, s > 0 ? 1 : Math.PI + 1); ctx.stroke(); } break; }
      case 'bomb': { ctx.rotate(p.t * 8); ctx.fillStyle = '#3a2a22'; ctx.beginPath(); ctx.arc(0, 0, 13, 0, TAU); ctx.fill(); ctx.fillStyle = '#8a5a3a'; ctx.fillRect(-5, -18, 10, 6); ctx.fillStyle = '#ffd24a'; ctx.beginPath(); ctx.arc(0, -22, 4 + Math.random() * 3, 0, TAU); ctx.fill(); break; }
      case 'wisp': case 'foxfire': {
        const c = p.kind === 'foxfire' ? '255,160,80' : '150,220,255';
        const gr = ctx.createRadialGradient(0, 0, 2, 0, 0, 22); gr.addColorStop(0, `rgba(255,255,255,0.95)`); gr.addColorStop(0.4, `rgba(${c},0.85)`); gr.addColorStop(1, `rgba(${c},0)`);
        ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, 0, 22, 0, TAU); ctx.fill();
        if (Math.random() < 0.5) G.parts.push({ x: p.x, y: p.y, vx: rand(-20, 20), vy: rand(-60, -20), life: 0.4, t: 0, col: `rgb(${c})`, size: 3, grav: 0 });
        break;
      }
      case 'spike': {
        ctx.restore();
        if (p.warn > 0) { ctx.fillStyle = `rgba(255,60,40,${0.35 + Math.sin(G.t * 30) * 0.15})`; ctx.fillRect(x - 22, sy(G.W.gy) - 6, 44, 8); ctx.fillRect(x - 2, 0, 4, sy(G.W.gy)); continue; }
        ctx.save(); ctx.translate(x, y);
        ctx.fillStyle = '#6a6e78'; ctx.beginPath(); ctx.moveTo(-12, -40); ctx.lineTo(12, -40); ctx.lineTo(0, 16); ctx.fill(); ctx.strokeStyle = '#2a2c34'; ctx.lineWidth = 2; ctx.stroke();
        break;
      }
      case 'rocket': {
        ctx.rotate(ang); ctx.fillStyle = 'rgba(255,170,80,0.5)'; ctx.beginPath(); ctx.moveTo(-14, -5); ctx.lineTo(-44 - Math.random() * 14, 0); ctx.lineTo(-14, 5); ctx.fill();
        ctx.strokeStyle = '#6a4a2c'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(-26, 0); ctx.lineTo(10, 0); ctx.stroke();
        ctx.fillStyle = '#a8322a'; rr(-12, -5, 20, 10, 3); ctx.fill(); ctx.fillStyle = '#d8d8e0'; ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(8, -4); ctx.lineTo(8, 4); ctx.fill();
        if (Math.random() < 0.6) G.parts.push({ x: p.x - Math.cos(ang) * 20, y: p.y - Math.sin(ang) * 20, vx: rand(-20, 20), vy: rand(-30, 10), life: 0.45, t: 0, col: 'rgba(120,110,100,0.5)', size: rand(4, 7), grav: -30, soft: 1 });
        break;
      }
      case 'bead': { ctx.rotate(p.t * 10); ctx.fillStyle = '#6a3a1a'; ctx.beginPath(); ctx.arc(0, 0, 13, 0, TAU); ctx.fill(); ctx.fillStyle = '#ffd36b'; ctx.beginPath(); ctx.arc(-4, -4, 4, 0, TAU); ctx.fill(); ctx.strokeStyle = 'rgba(255,224,138,0.6)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 18, 0, TAU); ctx.stroke(); break; }
      case 'palm': {
        const s2 = Math.sign(p.vx) || 1; ctx.scale(s2, 1);
        const gr = ctx.createRadialGradient(0, 0, 4, 0, 0, 46); gr.addColorStop(0, 'rgba(255,244,200,0.95)'); gr.addColorStop(1, 'rgba(255,200,90,0)'); ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, 0, 46, 0, TAU); ctx.fill();
        ctx.fillStyle = 'rgba(255,214,110,0.9)'; rr(-16, -22, 30, 44, 10); ctx.fill(); for (let i = 0; i < 4; i++) { rr(10, -22 + i * 11, 22, 9, 4); ctx.fill(); }
        break;
      }
      case 'swordWave': {
        const s2 = Math.sign(p.vx) || 1;
        for (let i = 0; i < 3; i++) { ctx.strokeStyle = i ? hexA(p.col || '#ff6f6f', 0.7 - i * 0.2) : '#ffffff'; ctx.lineWidth = 10 - i * 3; ctx.beginPath(); ctx.arc(-s2 * (20 + i * 12), 0, 46 - i * 4, s2 > 0 ? -1.2 : Math.PI - 1.2, s2 > 0 ? 1.2 : Math.PI + 1.2); ctx.stroke(); }
        break;
      }
      case 'spiritKnife': {
        ctx.rotate(ang); ctx.fillStyle = 'rgba(255,138,176,0.35)'; ctx.fillRect(-40, -5, 40, 10);
        ctx.fillStyle = '#f0f0f8'; ctx.beginPath(); ctx.moveTo(20, 0); ctx.lineTo(-4, -7); ctx.lineTo(-4, 7); ctx.fill();
        ctx.fillStyle = '#c23a2a'; ctx.fillRect(-16, -3, 12, 6); for (let i = 0; i < 3; i++) { ctx.fillStyle = ['#ff6a50', '#ffd84a', '#5b84d6'][i]; ctx.fillRect(-22 - i * 4, -8 + i * 5, 6, 3); }
        break;
      }
      case 'windArrow': {
        ctx.rotate(ang); ctx.strokeStyle = 'rgba(160,240,200,0.6)'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(-40, 0); ctx.lineTo(0, 0); ctx.stroke();
        ctx.strokeStyle = '#e8fff4'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(-30, 0); ctx.lineTo(8, 0); ctx.stroke(); ctx.fillStyle = '#e8fff4'; ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(0, -5); ctx.lineTo(0, 5); ctx.fill();
        break;
      }
      case 'acorn': { ctx.rotate(p.t * 8); ctx.fillStyle = '#9a6030'; ctx.beginPath(); ctx.ellipse(0, 2, 7, 9, 0, 0, TAU); ctx.fill(); ctx.fillStyle = '#5a3a1a'; ctx.beginPath(); ctx.ellipse(0, -5, 8, 4.5, 0, 0, TAU); ctx.fill(); break; }
      case 'seed': { ctx.rotate(p.t * 9); ctx.fillStyle = '#1e1a1c'; ctx.beginPath(); ctx.ellipse(0, 0, 6, 9, 0, 0, TAU); ctx.fill(); ctx.fillStyle = '#c23a2a'; ctx.beginPath(); ctx.arc(0, 0, 2.4, 0, TAU); ctx.fill(); break; }
      case 'darkTalis': { ctx.rotate(Math.sin(p.t * 10) * 0.3 + ang); ctx.fillStyle = 'rgba(160,80,255,0.35)'; ctx.beginPath(); ctx.arc(0, 0, 20, 0, TAU); ctx.fill(); ctx.fillStyle = '#3a2a4a'; ctx.fillRect(-13, -8, 26, 16); ctx.strokeStyle = '#c9a6ff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-8, -4); ctx.lineTo(8, -4); ctx.moveTo(0, -6); ctx.lineTo(0, 6); ctx.moveTo(-8, 4); ctx.lineTo(8, 4); ctx.stroke(); break; }
      case 'inkball': { const gr = ctx.createRadialGradient(0, 0, 2, 0, 0, 18); gr.addColorStop(0, '#5a2a7a'); gr.addColorStop(0.6, 'rgba(30,20,40,0.9)'); gr.addColorStop(1, 'rgba(30,20,40,0)'); ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, 0, 18, 0, TAU); ctx.fill(); break; }
      case 'icicle': {
        ctx.restore();
        if (p.warn > 0) { ctx.fillStyle = `rgba(160,220,255,${0.35 + Math.sin(G.t * 30) * 0.15})`; ctx.fillRect(x - 20, sy(G.W.gy) - 6, 40, 8); ctx.fillRect(x - 1.5, 0, 3, sy(G.W.gy)); continue; }
        ctx.save(); ctx.translate(x, y);
        ctx.fillStyle = '#dff2ff'; ctx.beginPath(); ctx.moveTo(-11, -46); ctx.lineTo(11, -46); ctx.lineTo(0, 16); ctx.fill(); ctx.strokeStyle = '#7ab0d8'; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fillRect(-3, -40, 3, 30);
        break;
      }
      case 'strike': {
        ctx.restore();
        const gy2 = sy(G.W.gy), k2 = clamp(1 - Math.max(0, p.warn) / 0.9, 0, 1);
        ctx.fillStyle = `rgba(190,140,255,${0.18 + k2 * 0.3 + Math.sin(G.t * 28) * 0.08})`; ctx.fillRect(x - 46, gy2 - 520, 92, 520);
        ctx.strokeStyle = 'rgba(220,190,255,0.9)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(x, gy2 - 4, 50 * k2 + 6, 10, 0, 0, TAU); ctx.stroke();
        continue;
      }
      case 'firejar': { ctx.rotate(p.t * 6); ctx.fillStyle = '#7a4a2a'; ctx.beginPath(); ctx.arc(0, 0, 12, 0, TAU); ctx.fill(); ctx.fillStyle = '#ff9a3a'; ctx.beginPath(); ctx.arc(0, -14, 6 + Math.random() * 4, 0, TAU); ctx.fill(); break; }
    }
    ctx.restore();
  }
}
function star(x, y, r, n) { ctx.beginPath(); for (let i = 0; i < n * 2; i++) { const a = i * Math.PI / n - Math.PI / 2, rr2 = i % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * rr2, y + Math.sin(a) * rr2); } ctx.closePath(); ctx.fill(); }

/* ================= summons ================= */
function drawSums() {
  for (const s of G.sums) {
    const x = sx(s.x), y = sy(s.y), fade = Math.max(0, Math.min(1, (s.dur - s.t) * 2, s.t * 4));
    if (s.kind === 'ghosts') {
      const bob = Math.sin(G.t * 3 + s.bob) * 6;
      drawSprite('foe_f7', x + (s.atk > 0 ? s.face * 10 : 0), y - 18 + bob, 78, s.face, { alpha: 0.7 * fade, tint: '#9fc6ff', tintK: 0.6, rot: s.atk > 0 ? 0.15 : 0 });
    } else if (s.kind === 'spirit') {
      ctx.globalAlpha = fade; drawWindSpirit(ctx, x, y, G.t, s.face); ctx.globalAlpha = 1;
    } else if (s.kind === 'cart') {
      ctx.globalAlpha = fade; shadowAt(x, y + 2, 40); drawCart(ctx, x, y, s.face, s.t, s.fire); ctx.globalAlpha = 1;
    } else if (s.kind === 'jangun') {
      const lift = s.slam > 0 ? Math.sin(s.slam * Math.PI) * 30 : 0;
      const gr = ctx.createRadialGradient(x, y - 120, 10, x, y - 120, 170); gr.addColorStop(0, `rgba(255,224,138,${0.35 * fade})`); gr.addColorStop(1, 'rgba(255,224,138,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y - 120, 170, 0, TAU); ctx.fill();
      drawSprite(s.slam > 0.5 ? 'gf_idle1' : 'gwakjaewoo', x, y - lift, 240, s.face, { alpha: 0.82 * fade, tint: '#ffd36b', tintK: 0.55 });
    }
  }
  ctx.globalAlpha = 1;
}

/* ================= boss bar, banners, cinematic text ================= */
function drawBossBar() {
  const b = G.boss; if (!b || b.dead) return;
  const w = Math.min(560, VW - 360), x = VW / 2 - w / 2, y = 16;
  ctx.fillStyle = 'rgba(14,12,20,0.86)'; rr(x - 10, y - 6, w + 20, 52, 12); ctx.fill();
  txt(b.stageName || b.d.name, x, y + 14, 22, '#ffe08a', 'left', FONT_UI, false);
  txt(b.stage ? b.stage + ' / 3 단계' : b.d.title, x + w, y + 13, 12, '#b3aa98', 'right', FONT_UI, false);
  ctx.fillStyle = 'rgba(0,0,0,0.6)'; rr(x, y + 22, w, 16, 7); ctx.fill();
  const k = Math.max(0, b.hp / b.mhp);
  const gr = ctx.createLinearGradient(x, 0, x + w, 0); gr.addColorStop(0, '#c8361f'); gr.addColorStop(1, '#ff7a5e');
  ctx.fillStyle = gr; rr(x, y + 22, w * k, 16, 7); ctx.fill();
  txt(Math.ceil(k * 100) + '%', x + w / 2, y + 35, 12, '#fff', 'center', FONT_UI, true);
  if (b.shield) { ctx.strokeStyle = '#ffe08a'; ctx.lineWidth = 3; rr(x - 2, y + 20, w + 4, 20, 8); ctx.stroke(); txt('금군 결계 · 수호병을 먼저 쓰러뜨려요', x + w / 2, y + 60, 14, '#ffe08a', 'center', FONT_UI, true); }
}
function banner(big, sub) { G.banner = { big, sub, t: 0, dur: 2.6 }; G.mapTitle = null; }
function drawBanner(dt) {
  const B = G.banner; if (!B) return;
  B.t += dt; if (B.t > B.dur) { G.banner = null; return; }
  const a = B.t < 0.25 ? B.t / 0.25 : B.t > B.dur - 0.5 ? (B.dur - B.t) / 0.5 : 1;
  ctx.globalAlpha = a;
  const y = VH * 0.24;
  const gr = ctx.createLinearGradient(0, 0, VW, 0); gr.addColorStop(0, 'rgba(14,12,20,0)'); gr.addColorStop(0.5, 'rgba(14,12,20,0.75)'); gr.addColorStop(1, 'rgba(14,12,20,0)');
  ctx.fillStyle = gr; ctx.fillRect(0, y - 62, VW, 104);
  txt(B.big, VW / 2, y, 58, '#ffe08a', 'center', FONT_BRUSH, true);
  if (B.sub) txt(B.sub, VW / 2, y + 30, 16, '#f4ecda', 'center', FONT_UI, true);
  ctx.globalAlpha = 1;
}


/* ================= little pictures for items ================= */
const ICONS = {};
function iconCanvas(draw) { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.lineCap = 'round'; g.lineJoin = 'round'; draw(g); return c.toDataURL(); }
function iconFor(it) {
  const key = it.t === 'eq' ? 'eq_' + it.slot + '_' + (it.look || 'x') + '_' + tierOf(it.ilv) : it.t + '_' + it.id;
  if (ICONS[key]) return ICONS[key];
  const OL2 = '#2a1a10';
  const url = iconCanvas(g => {
    g.strokeStyle = OL2; g.lineWidth = 3;
    const fillStroke = c => { g.fillStyle = c; g.fill(); g.stroke(); };
    if (it.t === 'eq') {
      const tc = ['#b8a88a', '#9cc6ff', '#e6b24a', '#ff8a5a', '#d9a6ff'][tierOf(it.ilv)];
      const bg = g.createRadialGradient(32, 32, 4, 32, 32, 34); bg.addColorStop(0, 'rgba(255,244,220,0.32)'); bg.addColorStop(1, 'rgba(255,244,220,0)'); g.fillStyle = bg; g.fillRect(0, 0, 64, 64);
      if (it.slot === 'wpn') {
        /* the same drawing the body holds, laid diagonally */
        const [sc, cen] = { bow: [1.2, 0], rocket: [1.3, 12], fan: [1.6, 12], bell: [1.8, 10], dagger: [2.0, 10], sickle: [1.7, 12], flail: [1.3, 22], beads: [0.8, 20], spear: [0.76, 26], blade: [0.84, 30] }[it.look] || [0.84, 22];
        g.save(); g.translate(32 - cen * sc * 0.707, 32 + cen * sc * 0.707); g.scale(sc, sc);
        drawWeapon(g, it.look, 0, 0, Math.PI * 0.75, { icon: 1, st: { kind: 'stand' }, P: {} });
        g.restore();
        g.fillStyle = tc; g.beginPath(); g.arc(54, 54, 6, 0, TAU); g.fill();
      } else if (it.slot === 'hat') { g.save(); g.translate(32, 50); g.scale(1.6, 1.6); drawHat(g, it.look, 0, 0); g.restore(); g.fillStyle = tc; g.beginPath(); g.arc(54, 54, 6, 0, TAU); g.fill(); }
      else if (it.slot === 'top') {
        const T = TOPS[it.look] || TOPS.jeogori;
        g.beginPath(); g.moveTo(14, 18); g.lineTo(26, 10); g.lineTo(38, 10); g.lineTo(50, 18); g.lineTo(58, 36); g.lineTo(48, 40); g.lineTo(46, T.len === 'short' ? 50 : 60); g.lineTo(18, T.len === 'short' ? 50 : 60); g.lineTo(16, 40); g.lineTo(6, 36); g.closePath(); fillStroke(T.body);
        if (T.over) { g.beginPath(); g.moveTo(22, 12); g.lineTo(42, 12); g.lineTo(44, 58); g.lineTo(20, 58); g.closePath(); fillStroke(T.over); }
        g.beginPath(); g.moveTo(26, 10); g.lineTo(32, 30); g.lineTo(38, 10); g.stroke();
        if (T.belt || T.sash) { g.fillStyle = T.belt || T.sash; g.fillRect(17, 36, 30, 5); }
        if (T.studs) { g.fillStyle = T.studs; for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(22 + (i % 3) * 10, 22 + Math.floor(i / 3) * 10, 2, 0, TAU); g.fill(); } }
        g.fillStyle = tc; g.beginPath(); g.arc(54, 54, 6, 0, TAU); g.fill();
      }
      else if (it.slot === 'shoe') { const c = { jipsin: '#d8c088', mituri: '#c8a870', gajuk: '#6a4a2c', mokhwa: '#2a2a34', taesa: '#a8322a' }[it.look] || tc; g.beginPath(); g.moveTo(8, 44); g.quadraticCurveTo(10, 30, 30, 30); g.lineTo(56, 38); g.quadraticCurveTo(60, 48, 50, 50); g.lineTo(12, 50); g.closePath(); fillStroke(c); if (it.look === 'jipsin' || it.look === 'mituri') { g.lineWidth = 1.5; for (let i = 14; i < 50; i += 6) { g.beginPath(); g.moveTo(i, 34); g.lineTo(i + 3, 48); g.stroke(); } } g.fillStyle = tc; g.beginPath(); g.arc(54, 14, 6, 0, TAU); g.fill(); }
      else { const c = { knot: '#c94f3a', amber: '#e8a030', jade: '#5fd3a0', coral: '#ff7a6a', chilbo: '#7a8aff' }[it.look] || tc; g.beginPath(); g.arc(32, 18, 9, 0, TAU); fillStroke('#c94f3a'); g.beginPath(); g.moveTo(32, 27); g.lineTo(32, 36); g.stroke(); g.beginPath(); g.ellipse(32, 40, 9, 7, 0, 0, TAU); fillStroke(c); g.strokeStyle = '#c94f3a'; g.lineWidth = 2; for (let i = -6; i <= 6; i += 3) { g.beginPath(); g.moveTo(32 + i * 0.6, 47); g.lineTo(32 + i, 60); g.stroke(); } }
      return;
    }
    if (it.t === 'use') {
      const U = USE[it.id], k = U.g;
      if (drawUseIconX(g, k, U, fillStroke)) return;
      if (k === 'scroll') { g.beginPath(); g.rect(18, 8, 28, 48); fillStroke('#ffe27a'); g.strokeStyle = '#c23a2a'; g.beginPath(); g.moveTo(24, 18); g.lineTo(40, 18); g.moveTo(24, 28); g.lineTo(38, 28); g.moveTo(32, 18); g.lineTo(32, 48); g.stroke(); }
      else if (k === 'charm') {
        g.beginPath(); g.rect(16, 6, 32, 52); fillStroke('#ffe27a');
        g.fillStyle = U.col; g.fillRect(19, 9, 26, 8);
        g.fillStyle = '#c23a2a'; g.font = '26px serif'; g.textAlign = 'center'; g.fillText(U.ench === 'wpn' ? '劍' : '甲', 32, 44);
        g.fillStyle = '#2a1a10'; g.font = 'bold 12px sans-serif'; g.fillText(Math.round(U.rate * 100) + '%', 32, 56);
      } else {
        g.beginPath(); g.moveTo(8, 28); g.lineTo(56, 28); g.quadraticCurveTo(54, 54, 32, 54); g.quadraticCurveTo(10, 54, 8, 28); g.closePath(); fillStroke(it.id === 'gukbap' ? '#3a3a3a' : '#a8946c');
        g.beginPath(); g.ellipse(32, 28, 24, 6, 0, 0, TAU); fillStroke(U.col || '#efe4cc');
        if (it.id === 'gukbap') { g.fillStyle = '#f4ecda'; for (let i = 0; i < 5; i++) g.fillRect(20 + i * 5, 26 + (i % 2) * 2, 3, 2); }
        if (it.id === 'sikhye') { g.fillStyle = '#fff'; for (let i = 0; i < 6; i++) g.fillRect(22 + i * 4, 26 + (i % 2) * 2, 2, 2); }
        if (it.id === 'insam' || it.id === 'sujeong') { g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 2; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(22 + i * 10, 18); g.quadraticCurveTo(26 + i * 10, 12, 22 + i * 10, 6); g.stroke(); } }
      }
      return;
    }
    const E = { meju: ['chunk', '#c8924a'], acorn: ['acorn', '#9a6030'], pill: ['orb', '#2a2224'], club: ['club', '#3f6fb0'], packet: ['packet', '#efe4cc'], straw: ['fur', '#d8c088'], ink: ['wisp', '#2a2030'],
      iron: ['chunk', '#8a8e98'], soul: ['wisp', '#c8d0ff'], blackpill: ['orb', '#4a2a6a'], badge: ['plate', '#6a6e78'], melon: ['melon', '#2f7a3a'], foxbead: ['orb', '#ff9a3a'], tigerfur: ['fur', '#f4f4f4'],
      seal2: ['seal', '#c23a2a'], dragonpearl: ['orb', '#ffd36b'], seal: ['seed', '#1e1a1c'], letter: ['page', '#f4ecda'] }[it.id] || ['orb', '#ccc'];
    const [shape, c] = E;
    switch (shape) {
      case 'club': g.beginPath(); g.moveTo(14, 54); g.lineTo(26, 40); g.lineTo(46, 12); g.lineTo(56, 22); g.lineTo(32, 46); g.closePath(); fillStroke(c); break;
      case 'acorn': g.beginPath(); g.ellipse(32, 38, 14, 17, 0, 0, TAU); fillStroke(c); g.beginPath(); g.ellipse(32, 24, 17, 9, 0, 0, TAU); fillStroke('#5a3a1a'); g.beginPath(); g.moveTo(32, 15); g.lineTo(34, 8); g.stroke(); break;
      case 'packet': g.beginPath(); g.rect(14, 14, 36, 40); fillStroke(c); g.fillStyle = '#c23a2a'; g.fillRect(26, 28, 12, 12); g.fillStyle = '#2a2224'; g.beginPath(); g.arc(22, 48, 3, 0, TAU); g.arc(42, 46, 3, 0, TAU); g.fill(); break;
      case 'wisp': g.beginPath(); g.moveTo(32, 8); g.quadraticCurveTo(54, 30, 40, 54); g.quadraticCurveTo(32, 46, 24, 54); g.quadraticCurveTo(10, 30, 32, 8); fillStroke(c); break;
      case 'fur': g.beginPath(); g.ellipse(32, 34, 24, 16, 0.3, 0, TAU); fillStroke(c); g.beginPath(); for (let i = 0; i < 5; i++) { g.moveTo(16 + i * 8, 30); g.lineTo(20 + i * 8, 40); } g.stroke(); break;
      case 'orb': g.beginPath(); g.arc(32, 32, 20, 0, TAU); fillStroke(c); g.fillStyle = 'rgba(255,255,255,0.7)'; g.beginPath(); g.arc(25, 25, 6, 0, TAU); g.fill(); break;
      case 'chunk': g.beginPath(); g.moveTo(12, 40); g.lineTo(22, 14); g.lineTo(46, 12); g.lineTo(54, 34); g.lineTo(38, 54); g.closePath(); fillStroke(c); break;
      case 'melon': g.beginPath(); g.arc(32, 34, 22, 0, TAU); fillStroke(c); g.strokeStyle = '#1a4a22'; g.lineWidth = 4; for (let i = -1; i <= 1; i++) { g.beginPath(); g.ellipse(32 + i * 9, 34, 4, 21, 0, 0, TAU); g.stroke(); } break;
      case 'seed': g.beginPath(); g.ellipse(32, 32, 12, 18, 0.3, 0, TAU); fillStroke(c); g.fillStyle = '#c23a2a'; g.fillRect(27, 27, 10, 10); break;
      case 'seal': g.beginPath(); g.rect(16, 16, 32, 32); fillStroke(c); g.fillStyle = '#ffe08a'; g.font = '20px serif'; g.textAlign = 'center'; g.fillText('昭', 32, 40); break;
      case 'page': g.beginPath(); g.rect(16, 8, 32, 48); fillStroke(c); g.strokeStyle = '#2a1a10'; g.lineWidth = 2; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(40 - i * 6, 14); g.lineTo(40 - i * 6, 48); g.stroke(); } g.fillStyle = '#c23a2a'; g.fillRect(18, 44, 10, 10); break;
      case 'plate': g.beginPath(); g.rect(14, 10, 36, 44); fillStroke(c); g.fillStyle = '#ffe08a'; g.font = '22px serif'; g.textAlign = 'center'; g.fillText('牌', 32, 40); break;
    }
  });
  return (ICONS[key] = url);
}
function statLines(it) {
  const out = [];
  for (const k in it.st) out.push(STAT_NAME[k] + ' +' + it.st[k] + (STAT_PCT[k] ? '%' : ''));
  for (const k in it.opt) out.push('<span style="color:#9fe8cf">' + OPT[k].name + ' +' + it.opt[k] + (OPT[k].unit || '') + '</span>');
  for (const k in it.en || {}) out.push('<span style="color:#ffd36b">강화 ' + STAT_NAME[k] + ' +' + it.en[k] + (STAT_PCT[k] ? '%' : '') + '</span>');
  return out.join('<br>');
}

/* ================= a small yes/no box (window.confirm is refused in the frame) ================= */
function ask(text, yes, yesLabel) {
  const ov = h('div', { class: 'ov', style: 'z-index:60;background:rgba(8,6,12,.7)' });
  const close = () => ov.remove();
  ov.append(h('div', { class: 'win', style: 'position:relative;left:auto;top:auto;transform:none;width:min(380px,92vw)' },
    h('div', { class: 'body', style: 'padding:18px 16px 14px;font-size:15px;line-height:1.6;text-align:center' }, text,
      h('div', { style: 'display:flex;gap:8px;justify-content:center;margin-top:14px' },
        h('button', { class: 'btn', onclick: close }, '아니요'),
        h('button', { class: 'btn red', onclick: () => { close(); yes(); } }, yesLabel || '네')))));
  ov.addEventListener('pointerdown', e => e.stopPropagation());
  $('stage').append(ov);
}

/* ================= toasts and the feed ================= */
function notice(t) {
  const box = $('toast');
  for (const c of box.children) if (c.textContent === t) { clearTimeout(c._t); c._t = setTimeout(() => c.remove(), 2200); return; }
  const d = h('div', null, t); box.append(d);
  while (box.children.length > 2) box.firstChild.remove();
  d._t = setTimeout(() => d.remove(), 2200);
}
function feed(t, col) {
  const box = $('feed'); const d = h('div', { style: 'color:' + (col || '#f4ecda') }, t); box.append(d);
  while (box.children.length > 7) box.firstChild.remove();
  setTimeout(() => { d.style.opacity = 0; }, 2600); setTimeout(() => d.remove(), 3400);
}
function chatLine(name, text, sys) {
  const box = $('chatlog'); const d = h('div', { class: sys ? 'sys' : '' }, sys ? text : [h('b', { style: 'color:#bfe0ff' }, name + ' '), text]);
  box.append(d); while (box.children.length > 7) box.firstChild.remove();
  setTimeout(() => d.classList.add('old'), 14000); setTimeout(() => d.remove(), 16000);
}
function chatSys(t) { chatLine('', t, true); }

/* ================= HUD ================= */
const HUD = {};
function refreshHud(force) {
  if (!S || !P) return;
  const set = (id, v, prop) => { if (HUD[id] !== v || force) { HUD[id] = v; const e = $(id); if (prop === 'w') e.style.width = v; else e.textContent = v; } };
  set('hLv', 'Lv.' + S.lv); set('hName', S.name); set('hJob', curJob().name);
  const hp = Math.max(0, Math.round(S.hp)), mp = Math.max(0, Math.round(S.mp));
  set('hHp', (hp / ST.mhp * 100).toFixed(1) + '%', 'w'); set('hHpLag', (hp / ST.mhp * 100).toFixed(1) + '%', 'w'); set('hHpT', fmtN(hp) + ' / ' + fmtN(ST.mhp));
  set('hMp', (mp / ST.mmp * 100).toFixed(1) + '%', 'w'); set('hMpT', fmtN(mp) + ' / ' + fmtN(ST.mmp));
  const ek = S.lv >= MAXLV ? 100 : S.exp / expNeed(S.lv) * 100;
  set('hExp', ek.toFixed(2) + '%', 'w'); set('hExpT', S.lv >= MAXLV ? 'MAX' : fmtN(S.exp) + ' / ' + fmtN(expNeed(S.lv)) + '  (' + ek.toFixed(1) + '%)');
  $('spDot').hidden = !(S.sp > 0); if (S.sp > 0) set('spDot', String(S.sp));
  const bar = hotbar();
  const sig = bar.join(',') + '|' + S.job + '|' + isTouch();
  if (HUD.bar !== sig || force) { HUD.bar = sig; if (isTouch()) buildPad(bar); else buildQuick(bar); }
  const upd = (el, id) => {
    if (!el) return;
    const sk = SK[id], l = S.sk[id] || 0, cd = P.cds[id] || 0;
    el.classList.toggle('off', !l);
    el.classList.toggle('nomp', l > 0 && S.mp < skMp(sk, l));
    const cdEl = el.querySelector('.cd'), cdt = el.querySelector('.cdt');
    const pct = sk.cd && cd > 0 ? cd / sk.cd * 100 : 0;
    if (cdEl) cdEl.style.setProperty('--cd', pct + '%');
    if (cdt) cdt.textContent = cd > 0.05 && sk.cd > 1.5 ? Math.ceil(cd) : '';
  };
  bar.forEach((id, i) => { upd(QUICK[i], id); upd(PADSK[i], id); });
  const hpN = HP_POTS.reduce((a, k) => a + countItem('use', k), 0), mpN = MP_POTS.reduce((a, k) => a + countItem('use', k), 0);
  if (!isTouch()) { set('qHpN', String(hpN)); set('qMpN', String(mpN)); } else { set('pHpN', String(hpN)); set('pMpN', String(mpN)); }
}
let QUICK = [], PADSK = [];
function skillIcon(id, size) {
  const sk = SK[id]; const J = Object.values(JOBS).find(j => j.skills.includes(id)) || JOBS.nagne;
  const d = h('div', { class: 'ic', style: `background:linear-gradient(160deg,${J.col},${shade(J.col, -0.45)});color:#1a1020;width:${size}px;height:${size}px;font-size:${Math.round(size * 0.66)}px` }, sk.g);
  return d;
}
function buildQuick(bar) {
  const q = $('quick'); q.innerHTML = ''; QUICK = [];
  SLOT_KEYS.forEach((k, i) => {
    const id = bar[i];
    const el = h('button', { class: 'qs', title: id ? SK[id].name : '', onclick: () => { audioOn(); useSkill(i); } }, h('span', { class: 'k' }, k));
    if (id) { el.append(skillIcon(id, 36), h('div', { class: 'cd' }), h('div', { class: 'cdt' })); }
    else el.classList.add('off');
    q.append(el); QUICK.push(id ? el : null);
  });
  const pot = (k, kind, idn, url) => h('button', { class: 'qs', title: kind === 'hp' ? '체력 약' : '기력 약', onclick: () => { audioOn(); quaff(kind); } }, h('span', { class: 'k' }, k), h('img', { src: url, alt: '' }), h('span', { class: 'n num', id: idn }, '0'));
  q.append(pot('Q', 'hp', 'qHpN', iconFor({ t: 'use', id: 'makgeolli' })), pot('W', 'mp', 'qMpN', iconFor({ t: 'use', id: 'sikhye' })), autoButton(false));
  HUD.qHpN = HUD.qMpN = null;
}

/* ================= touch pad ================= */
const TOUCH = {};
function buildPad(bar) {
  const acts = $('acts'); acts.innerHTML = ''; PADSK = [];
  acts.style.width = '232px'; acts.style.height = '210px';
  const btn = (cls, label, k, style) => h('button', { class: cls, style, 'data-k': k }, label);
  acts.append(btn('atk', '공격', 'atk', 'width:76px;height:76px;right:58px;bottom:0;font-size:26px'), btn('jmp', '점프', 'jump', 'width:60px;height:60px;right:0;bottom:58px;font-size:21px'));
  const pos = [[138, 0], [142, 54], [118, 108], [66, 86], [14, 126]];
  bar.forEach((id, i) => {
    const sk = SK[id];
    const b = btn('sk', '', 'sk' + i, `width:50px;height:50px;right:${pos[i][0]}px;bottom:${pos[i][1]}px;background:linear-gradient(160deg,${hexA(curJob().col, 0.55)},rgba(32,27,44,.7))`);
    b.append(h('div', { class: 'cd' }), h('span', null, sk.name.length > 4 ? sk.name.slice(0, 4) : sk.name));
    acts.append(b); PADSK.push(b);
  });
  for (const b of acts.querySelectorAll('button')) bindTouch(b);
  const pots = $('pots'); pots.innerHTML = '';
  const pb = (k, id, idn) => { const b = h('button', { 'data-k': k }, h('img', { src: iconFor({ t: 'use', id }), alt: '' }), h('span', { class: 'num', id: idn }, '0')); bindTouch(b); return b; };
  pots.append(pb('potH', 'makgeolli', 'pHpN'), pb('potM', 'sikhye', 'pMpN'), autoButton(true));
  HUD.pHpN = HUD.pMpN = null;
}
function bindTouch(b) {
  const k = b.dataset.k;
  const down = e => { e.preventDefault(); audioOn(); if (k !== 'potH' && k !== 'potM') autoNudge(); b.classList.add('on'); IN.held.add(k); IN.pressed.add(k); try { b.setPointerCapture(e.pointerId); } catch (er) {} };
  const up = e => { e.preventDefault(); b.classList.remove('on'); IN.held.delete(k); };
  b.addEventListener('pointerdown', down); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
  b.addEventListener('contextmenu', e => e.preventDefault());
}

/* ================= windows ================= */
let WIN = null;
function closeWin() { if (WIN) { WIN.el.remove(); if (WIN.onClose) WIN.onClose(); WIN = null; } G.busy = false; }
function winFrame(name, title, sub, body, opts) {
  closeWin();
  const el = h('div', { class: 'win', id: opts && opts.id ? opts.id : null },
    h('header', null, h('h2', null, title), sub ? h('span', { class: 'sub' }, sub) : null, h('button', { class: 'x', onclick: () => { sfx('click'); closeWin(); } }, '✕')),
    h('div', { class: 'body' }, body));
  $('wins').append(el);
  WIN = { name, el, onClose: opts && opts.onClose };
  if (opts && opts.busy) G.busy = true;
  el.addEventListener('pointerdown', e => e.stopPropagation());
  return el;
}
function toggleWin(name) {
  if (G.mode !== 'play') return;
  if (WIN && WIN.name === name) { closeWin(); return; }
  sfx('click');
  if (name === 'inv') openInv();
  else if (name === 'skill') openSkills();
  else if (name === 'quest') openQuests();
  else if (name === 'map') openMap();
  else if (name === 'opt') openOpt();
  else if (name === 'chat') openChat();
  else if (name === 'mission') openMission();
  else if (name === 'stat') openStat();
}

/* ---------- 가방 ---------- */
let invTab = 'eq', invSel = null;
function openInv() {
  const body = h('div');
  winFrame('inv', '가방', '', body, {});
  renderInv(body);
}
function renderInv(body) {
  body = body || (WIN && WIN.name === 'inv' && WIN.el.querySelector('.body'));
  if (!body) return;
  body.innerHTML = '';
  const pv = avatarCanvas(lookOf(S), 92, 118);
  pv.style.flex = 'none'; pv.style.background = 'radial-gradient(circle at 50% 70%,rgba(255,224,138,.18),rgba(0,0,0,0) 70%)'; pv.style.borderRadius = '10px';
  const eqRow = h('div', { class: 'eqrow', style: 'flex:1' });
  for (const slot of EQ_SLOTS) {
    const it = S.eq[slot];
    const c = h('div', { class: 'cell' + (invSel === it && it ? ' sel' : ''), onclick: () => { invSel = it; renderInv(); } }, h('span', { class: 'lab' }, EQ_NAME[slot]));
    if (it) { c.append(h('img', { src: iconFor(it), alt: '' }), h('div', { class: 'r', style: 'background:' + RAR[it.rar].col })); }
    eqRow.append(c);
  }
  const stats = h('div', { class: 'statgrid' },
    h('div', null, h('span', null, '공격력'), h('span', { class: 'num' }, fmtN(ST.atk))), h('div', null, h('span', null, '방어력'), h('span', { class: 'num' }, fmtN(ST.def))),
    h('div', null, h('span', null, '최대 체력'), h('span', { class: 'num' }, fmtN(ST.mhp))), h('div', null, h('span', null, '최대 기력'), h('span', { class: 'num' }, fmtN(ST.mmp))),
    h('div', null, h('span', null, '치명타'), h('span', { class: 'num' }, ST.crit.toFixed(1) + '%')), h('div', null, h('span', null, '이동 속도'), h('span', { class: 'num' }, Math.round(ST.spd * 100) + '%')));
  const tabs = h('div', { class: 'tabs' }, ...[['eq', '장비'], ['use', '소비'], ['etc', '기타']].map(([k, n]) => h('button', { class: invTab === k ? 'on' : '', onclick: () => { invTab = k; invSel = null; renderInv(); } }, n + ' ' + S.inv[k].length)));
  const grid = h('div', { class: 'grid' });
  for (const it of S.inv[invTab]) {
    const c = h('div', { class: 'cell' + (invSel === it ? ' sel' : ''), onclick: () => { invSel = it; renderInv(); }, ondblclick: () => { if (it.t === 'eq') { equip(it); invSel = null; renderInv(); } else if (it.t === 'use') { useItem(it.id); renderInv(); } } }, h('img', { src: iconFor(it), alt: '' }));
    if (it.n > 1) c.append(h('span', { class: 'n num' }, it.n));
    if (it.t === 'eq') c.append(h('div', { class: 'r', style: 'background:' + RAR[it.rar].col }));
    grid.append(c);
  }
  for (let i = S.inv[invTab].length; i < Math.max(15, S.inv[invTab].length); i++) grid.append(h('div', { class: 'cell', style: 'opacity:.35' }));
  const det = h('div', { class: 'detail' });
  const it = invSel;
  if (!it) det.append(h('div', { style: 'color:var(--hanji-dim)' }, '물건을 누르면 자세히 보여요. 두 번 누르면 바로 장착하거나 써요.'));
  else {
    const equipped = it.t === 'eq' && S.eq[it.slot] === it;
    if (it.t === 'eq') {
      det.append(h('div', { class: 't', style: 'color:' + RAR[it.rar].col }, it.name + ' '), h('div', { style: 'font-size:12px;color:var(--hanji-dim)' }, RAR[it.rar].name + ' ' + EQ_NAME[it.slot] + ' · Lv.' + it.ilv + (it.grp ? ' · ' + GROUPS[it.grp].name + ' 무기' : '') + ' · 강화 칸 ' + (it.slots || 0)), h('div', { html: statLines(it), style: 'margin-top:4px' }));
      const why = canEquip(it);
      det.append(h('div', { class: 'acts' },
        equipped ? h('button', { class: 'btn', onclick: () => { unequip(it.slot); invSel = null; renderInv(); } }, '벗기') : h('button', { class: 'btn red', disabled: why ? 'disabled' : null, onclick: () => { equip(it); invSel = null; renderInv(); } }, why || '장착'),
        equipped ? null : h('button', { class: 'btn', onclick: () => ask(josa(it.name, '을', '를') + ' 버릴까요?', () => { S.inv.eq = S.inv.eq.filter(x => x !== it); invSel = null; save(); renderInv(); }, '버리기') }, '버리기')));
    } else if (it.t === 'use') {
      det.append(h('div', { class: 't' }, USE[it.id].name + ' ×' + it.n), h('div', null, USE[it.id].desc), h('div', { class: 'acts' }, h('button', { class: 'btn red', onclick: () => { useItem(it.id); if (!hasItem('use', it.id)) invSel = null; renderInv(); } }, '쓰기')));
    } else {
      const E = ETC[it.id];
      det.append(h('div', { class: 't' }, E.name + ' ×' + it.n), h('div', { style: 'color:var(--hanji-dim)' }, E.quest ? '퀘스트에 쓰는 물건이에요' : '상인에게 ' + E.price + '전에 팔 수 있어요. 퀘스트에 쓰이기도 해요'));
    }
  }
  body.append(h('div', { style: 'display:flex;gap:8px;align-items:center' }, pv, eqRow), stats, h('div', { style: 'height:10px' }), tabs, grid, det, h('div', { class: 'coins', style: 'margin-top:10px' }, '엽전 ', h('b', { class: 'num' }, fmtN(S.coins))));
}

/* ---------- 스킬 ---------- */
function openSkills() { const body = h('div'); winFrame('skill', '스킬', '', body, {}); renderSkills(body); }
function renderSkills(body) {
  body = body || (WIN && WIN.name === 'skill' && WIN.el.querySelector('.body')); if (!body) return;
  body.innerHTML = '';
  const J0 = curJob();
  body.append(h('div', { style: 'display:flex;justify-content:space-between;align-items:center;margin-bottom:6px' }, h('div', null, J0.name + ' · ' + (J0.group ? GROUPS[J0.group].name + ' 계열' : '아직 길을 정하지 않았어요')), h('div', { style: 'color:var(--gold)' }, '스킬 포인트 ' + S.sp)));
  const bar = hotbar();
  const jobs = S.job === 'nagne' ? ['nagne'] : [S.job, 'nagne'];
  for (const jid of jobs) {
    const J = JOBS[jid];
    body.append(h('div', { class: 'tierh' }, J.tier === 0 ? '나그네 · 길 위의 기술' : J.name + ' · ' + GROUPS[J.group].name));
    for (const id of J.skills) {
      const sk = SK[id], l = S.sk[id] || 0, open = skillOpen(sk);
      const key = bar.indexOf(id);
      const can = S.sp > 0 && l < sk.max && open && (J.tier > 0 || S.job === 'nagne');
      body.append(h('div', { class: 'skl', style: open ? '' : 'opacity:.55' }, skillIcon(id, 44),
        h('div', { class: 'tx' }, h('div', { class: 't' }, sk.name, key >= 0 ? h('span', { class: 'key' }, SLOT_KEYS[key]) : null, sk.kind === 'passive' ? h('span', { class: 'key' }, '늘 켜짐') : null, open ? null : h('span', { class: 'key', style: 'background:#5a2a2a;color:#ffd0c0' }, 'Lv.' + sk.req + '에 열림')),
          h('div', { class: 'lvl' }, 'Lv.' + l + ' / ' + sk.max + (isActive(sk) && sk.mp ? '  ·  기력 ' + skMp(sk, Math.max(1, l)) : '') + (sk.cd ? '  ·  재사용 ' + skCd(sk, Math.max(1, l)) + '초' : '')),
          h('div', { class: 'd' }, (l ? '' : '(Lv.1) ') + skDesc(sk, Math.max(1, l)))),
        h('button', { class: 'plus', disabled: can ? null : 'disabled', onclick: () => { if (!can) return; S.sk[id] = l + 1; S.sp--; sfx('click'); recalc(); save(); renderSkills(); refreshHud(true); } }, '+')));
    }
  }
  if (J0.tier === 0) body.append(h('div', { class: 'tierh', style: 'margin-top:12px' }, 'Lv.' + ADV_LV + '이 되면 네 스승 가운데 한 분을 찾아 전직해요. 전사 한석 · 도적 홍길동 · 궁수 월명 · 마법사 백운 진인'));
  else body.append(h('div', { class: 'tierh', style: 'margin-top:12px' }, '스킬은 Lv.10, 20, 30, 40에 차례로 열려요. 나그네 기술은 이제 가방 속 추억이에요'));
}

/* ---------- 퀘스트 ---------- */
let qTab = 'on';
function openQuests() { const body = h('div'); winFrame('quest', '퀘스트', '', body, {}); renderQuests(body); }
function npcWhere(nid) { for (const id in MAPS) for (const [n] of MAPS[id].npcs || []) if (npcMatch(n, nid)) return MAPS[id].name; return ''; }
function renderQuests(body) {
  body = body || (WIN && WIN.name === 'quest' && WIN.el.querySelector('.body')); if (!body) return;
  body.innerHTML = '';
  const lists = { on: QUESTS.filter(q => qOn(q)), can: QUESTS.filter(q => qAvail(q)), done: QUESTS.filter(q => qDone(q.id)) };
  body.append(h('div', { class: 'tabs' }, ...[['on', '진행 중'], ['can', '받을 수 있음'], ['done', '마침']].map(([k, n]) => h('button', { class: qTab === k ? 'on' : '', onclick: () => { qTab = k; renderQuests(); } }, n + ' ' + lists[k].length))));
  const L = lists[qTab];
  if (!L.length) body.append(h('div', { style: 'color:var(--hanji-dim);padding:10px' }, qTab === 'can' ? '지금 받을 수 있는 퀘스트가 없어요. 레벨을 올리거나 이어지는 이야기를 먼저 마쳐요' : '아직 없어요'));
  for (const q of L) {
    const giver = NPCS[q.npc], ender = NPCS[q.end];
    let prog = '';
    if (qOn(q)) {
      const c = qCount(q), n = qNeed(q);
      prog = q.type === 'stat' ? (q.what || '') + ' ' + c + '/' + n : q.type === 'kill' ? MOBS[q.mob].name + ' ' + c + '/' + n : q.type === 'collect' ? ETC[q.item].name + ' ' + c + '/' + n : q.type === 'boss' ? BOSSES[q.boss].name + (c ? ' 물리침' : ' 물리치기') : q.type === 'item' ? ETC[q.item].name + '을 ' + ender.name + '에게' : q.type === 'adv' ? '스승을 찾아 전직' + (c ? ' 마침' : ' 하기') : q.type === 'pay' ? '엽전 ' + fmtN(c) + ' / ' + fmtN(q.coins) : ender.name + '에게 가기';
      if (qReady(q)) prog = '다 했어요 · ' + ender.name + ' (' + npcWhere(q.end) + ')에게 가요';
    }
    body.append(h('div', { class: 'qrow' },
      h('div', { class: 't' }, q.main ? h('span', { class: 'tag main' }, '이야기') : q.rep ? h('span', { class: 'tag' }, '되풀이') : h('span', { class: 'tag' }, '부탁'), q.name, h('span', { style: 'margin-left:auto;font-size:12px;color:var(--hanji-dim)' }, 'Lv.' + q.lv)),
      h('div', { class: 'd' }, (qOn(q) ? q.prog || '' : q.text.split('\n')[0]) + ' (' + giver.name + ' · ' + npcWhere(q.npc) + ')'),
      prog ? h('div', { class: 'p' }, prog) : null,
      h('div', { class: 'd', style: 'color:#ffe08a' }, '보상 ' + qRewardText(q)),
      qOn(q) ? h('div', { style: 'display:flex;gap:6px;margin-top:6px' },
        questGoal(q) ? h('button', { class: 'btn ' + (NAV.q === q.id ? '' : 'green'), style: 'height:30px', onclick: () => { navToggle(q.id); if (NAV.q === q.id) closeWin(); else renderQuests(); } }, NAV.q === q.id ? '이동 멈추기' : '자동 이동') : null,
        !q.main ? h('button', { class: 'btn', style: 'height:30px', onclick: () => { qGiveUp(q); renderQuests(); } }, '포기') : null) : null));
  }
}
function refreshQuestUI() {
  if (!S) return;
  const tr = $('tracker'); tr.innerHTML = '';
  const on = QUESTS.filter(q => qOn(q)).sort((a, b) => (b.main || 0) - (a.main || 0)).slice(0, 4);
  for (const q of on) {
    const c = qCount(q), n = qNeed(q), ok = qReady(q);
    let t = q.name;
    if (ok) t += ' · ' + NPCS[q.end].name + '에게';
    else if (q.type === 'kill' || q.type === 'collect' || q.type === 'stat') t += ' ' + c + '/' + n;
    else if (q.type === 'boss') t += ' · ' + BOSSES[q.boss].name;
    else if (q.type === 'item') t += ' · ' + NPCS[q.end].name + '에게';
    else if (q.type === 'adv') t += ' · 스승을 찾아 전직';
    else if (q.type === 'pay') t += ' ' + fmtN(c) + '/' + fmtN(q.coins) + '냥';
    const nav = NAV.q === q.id, can = !!questGoal(q);
    tr.append(h('div', { class: (ok ? 'ok ' : '') + (q.main ? 'main ' : '') + (nav ? 'nav ' : '') + (can ? 'go' : ''), title: can ? '누르면 자동으로 이동해요' : '', onclick: can ? () => { audioOn(); navToggle(q.id); } : null }, (nav ? '▶ ' : '') + t + (nav ? ' · 이동 중' : can ? ' ›' : '')));
  }
  /* between story quests: say what comes next and take you there */
  const nm = nextMain();
  if (nm && !on.some(q => q.main) && (!nm.req || qDone(nm.req))) {
    const id = qAvail(nm) ? '_npc:' + nm.npc : S.lv < nm.lv ? '_hunt' : null;
    if (id) {
      const t = id === '_hunt' ? '다음 이야기는 Lv.' + nm.lv + '부터 · 사냥하기' : '새 이야기 · ' + NPCS[nm.npc].name + '에게', nav = NAV.q === id;
      tr.prepend(h('div', { class: 'main go' + (nav ? ' nav' : ''), title: '누르면 자동으로 이동해요', onclick: () => { audioOn(); navToggle(id); } }, (nav ? '▶ ' : '') + t + (nav ? ' · 이동 중' : ' ›')));
    }
  }
  if (WIN && WIN.name === 'quest') renderQuests();
}

/* ---------- 지도 ---------- */
function openMap() {
  const c = h('canvas', { width: 1000, height: 560 });
  const el = winFrame('map', '풍류 팔도 지도', '지금 ' + MAPS[G.map].name, h('div', null, c, h('div', { class: 'wmlegend' }, '큰 동그라미는 장승이 지키는 마을이에요. 마을에서는 아무도 다치지 않아요. 붉은 테는 우두머리가 있는 곳이에요. 마을 솟대에 손을 얹으면 다른 마을로 날아가요.')), { id: 'wmap' });
  el.style.width = 'min(920px,96vw)';
  const g = c.getContext('2d'); g.fillStyle = '#1d1828'; g.fillRect(0, 0, 1000, 560);
  const P2 = id => [WMAP[id][0] * 920 + 40, WMAP[id][1] * 480 + 40];
  g.strokeStyle = 'rgba(244,236,218,0.25)'; g.lineWidth = 4;
  const seen = new Set();
  for (const id in MAPS) for (const po of MAPS[id].portals || []) { const k = [id, po.to].sort().join(); if (seen.has(k)) continue; seen.add(k); const a = P2(id), b = P2(po.to); g.setLineDash(MAPS[po.to].type === 'boss' || MAPS[id].type === 'boss' ? [6, 6] : []); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
  g.setLineDash([]);
  for (const id in MAPS) {
    const M = MAPS[id], [x, y] = P2(id), town = M.type === 'town', boss = M.type === 'boss', vis = S.visited[id];
    g.beginPath(); g.arc(x, y, town ? 20 : 12, 0, TAU);
    g.fillStyle = town ? '#d4573b' : boss ? '#3a1a2a' : '#3b3550'; g.globalAlpha = vis ? 1 : 0.5; g.fill();
    g.lineWidth = 3; g.strokeStyle = boss ? '#ff6a6a' : '#f4ecda'; g.stroke();
    g.font = (town ? '20px ' : '15px ') + FONT_UI; g.textAlign = 'center'; g.fillStyle = '#f4ecda'; g.fillText(M.name, x, y + (town ? 42 : 32));
    if (!town) { g.font = '12px ' + FONT_UI; g.fillStyle = '#b3aa98'; g.fillText(M.lvl, x, y + (town ? 58 : 47)); }
    g.globalAlpha = 1;
    if (id === G.map) { g.strokeStyle = '#ffe08a'; g.lineWidth = 4; g.beginPath(); g.arc(x, y, (town ? 20 : 12) + 8 + Math.sin(G.t * 4) * 2, 0, TAU); g.stroke(); g.fillStyle = '#ffe08a'; g.font = '14px ' + FONT_UI; g.fillText('여기', x, y - 30); }
  }
}

/* ---------- 설정 ---------- */
function openOpt() {
  const body = h('div', null,
    h('div', { class: 'acts', style: 'display:flex;flex-direction:column;gap:8px' },
      h('button', { class: 'btn', onclick: () => { muted = !muted; SAVE.mute = muted; writeSave(); if (muted) musicStop(); else musicPlay(MAPS[G.map].music); openOpt(); } }, muted ? '소리 켜기' : '소리 끄기'),
      h('button', { class: 'btn', onclick: () => { musicOff = !musicOff; SAVE.musicOff = musicOff; writeSave(); if (musicOff) musicStop(); else { MUS.key = null; musicPlay(MAPS[G.map].music); } openOpt(); } }, musicOff ? '음악 켜기' : '음악 끄기'),
      h('button', { class: 'btn', onclick: () => { SAVE.hideOthers = !SAVE.hideOthers; writeSave(); openOpt(); } }, SAVE.hideOthers ? '다른 사람 보이기' : '다른 사람 숨기기'),
      h('button', { class: 'btn', onclick: () => { const L = [0, 30, 40, 50, 70]; S.opts.autoHp = L[(L.indexOf(S.opts.autoHp) + 1) % L.length]; save(); openOpt(); } }, S.opts.autoHp ? '자동 물약 · 체력 ' + S.opts.autoHp + '% 아래에서 마시기' : '자동 물약 · 체력 꺼짐'),
      h('button', { class: 'btn', onclick: () => { const L = [0, 20, 30, 50]; S.opts.autoMp = L[(L.indexOf(S.opts.autoMp) + 1) % L.length]; save(); openOpt(); } }, S.opts.autoMp ? '자동 물약 · 기력 ' + S.opts.autoMp + '% 아래에서 마시기' : '자동 물약 · 기력 꺼짐'),
      h('button', { class: 'btn red', onclick: () => { save(); closeWin(); toTitle(); } }, '저장하고 처음 화면으로')),
    h('div', { class: 'keys', html: KEY_HELP, style: 'margin-top:14px' }),
    h('div', { style: 'margin-top:10px;font-size:12px;color:var(--hanji-dim);line-height:1.6' }, ROOM ? '같은 링크를 연 친구는 같은 맵에서 서로 보이고, 대화로 말을 걸 수 있어요. 몬스터와 전리품은 저마다 따로예요.' : '혼자 하는 중이에요. 이 페이지를 연 친구가 있으면 같은 맵에서 서로 보여요.'));
  winFrame('opt', '설정', '', body, {});
}
const KEY_HELP = '<kbd>←</kbd><kbd>→</kbd> 걷기 · <kbd>↑</kbd> 또는 <kbd>E</kbd> 위 (줄 타기, 문 지나기, 말 걸기) · <kbd>↓</kbd> 또는 <kbd>C</kbd> 아래<br><kbd>Z</kbd> 공격 · <kbd>X</kbd> <kbd>Space</kbd> <kbd>Alt</kbd> 점프 · 아래+점프 발판 아래로<br><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd><kbd>F</kbd><kbd>G</kbd> 스킬 · <kbd>Q</kbd> 체력 음식 · <kbd>W</kbd> 기력 음료<br><kbd>I</kbd> 가방 · <kbd>K</kbd> 스킬 · <kbd>H</kbd> 능력치 · <kbd>L</kbd> 퀘스트 · <kbd>O</kbd> 임무 · <kbd>M</kbd> 지도 · <kbd>Enter</kbd> 대화 · <kbd>Esc</kbd> 닫기<br><kbd>V</kbd> 자동 사냥 · 왼쪽 퀘스트 알림을 누르면 자동 이동';

/* ---------- 대화 ---------- */
function openChat() {
  const box = $('chatbox'); box.hidden = false; const inp = $('chatIn'); inp.value = ''; inp.focus();
}
function sendChat() {
  const inp = $('chatIn'); const t = CLEAN(inp.value).trim().slice(0, 60);
  $('chatbox').hidden = true; inp.blur();
  if (!t) return;
  P.say = t; P.sayT = 6; P.sayId = (P.sayId || 0) + 1;
  chatLine(S.name, t);
  netNow();
}

/* ================= NPC conversation ================= */
function avatarCanvas(look, w, hh, st) {
  const c = h('canvas', { width: w * 2, height: hh * 2 }); c.style.width = w + 'px'; c.style.height = hh + 'px';
  const g = c.getContext('2d'); g.scale(2, 2);
  if (heroFor(look)) drawHero(g, w / 2, hh - 6, st || { kind: 'stand', t: 0, face: 1 }, { scale: (hh - 8) / 100, look });
  else drawAvatar(g, w / 2, hh - 6, look, st || { kind: 'stand', t: 0, face: 1 }, { scale: (hh - 8) / 100 });
  return c;
}
function portraitFor(d) {
  if (d.look) return avatarCanvas(d.look, 120, 150);
  if (d.obj === 'jangseung') return h('img', { src: spriteURL('jangseung'), alt: '' });
  if (d.img) return h('img', { src: spriteURL(d.anim ? d.anim[0] : d.img), alt: '' });
  return h('div', { style: 'font-size:64px;font-family:var(--f-brush)' }, d.board ? '榜' : '鳥');
}
function openNpc(n) {
  if (!n || G.mode !== 'play') return;
  const d = NPCS[n.id] || n.def;
  sfx('click');
  const say = h('div', { class: 'say' }), opts = h('div', { class: 'opts' }), rw = h('div', { class: 'rw' });
  const el = winFrame('talk', d.name, d.title, h('div', { class: 'tbody' }, h('div', { class: 'por' }, portraitFor(d)), h('div', { style: 'flex:1;min-width:0' }, say, rw, opts)), { id: 'talk', busy: true });
  el.querySelector('.body').style.padding = '0';
  const back = () => mainMenu();
  const opt = (label, mark, fn) => opts.append(h('button', { onclick: () => { sfx('click'); fn(); } }, mark ? h('span', { class: 'm' }, mark) : null, label));
  const setSay = t => { say.textContent = t; rw.textContent = ''; opts.innerHTML = ''; };
  function mainMenu() {
    setSay(pick(d.lines));
    const ready = QUESTS.filter(q => q.end === n.id && qReady(q));
    const avail = QUESTS.filter(q => q.npc === n.id && qAvail(q));
    const going = QUESTS.filter(q => q.npc === n.id && qOn(q) && !qReady(q));
    for (const q of ready) opt(q.name, '완료', () => showDone(q));
    if (d.mentor) { const off = mentorOffer(d.mentor); if (off) opt(GROUPS[d.mentor].name + '의 길로 전직', '전직', () => showAdvance(off)); }
    for (const q of avail) opt(q.name, q.main ? '이야기' : '부탁', () => showOffer(q));
    for (const q of going) opt(q.name, '진행 중', () => { setSay(q.prog || q.text); if (q.type === 'pay') rw.textContent = '지금 엽전 ' + fmtN(S.coins) + ' / ' + fmtN(q.coins) + '냥'; opt('알겠어요', '', back); });
    if (d.mentor && curJob().tier === 0 && S.lv < ADV_LV) opt(GROUPS[d.mentor].name + '의 길이 궁금해요', '', () => { setSay(GROUPS[d.mentor].blurb + '.\n' + JOBS_OF(d.mentor).map(j => JOBS[j].name).join(', ') + ' 가운데 하나를 고를 수 있다.\nLv.' + ADV_LV + '이 되면 다시 찾아와라.'); opt('알겠어요', '', back); });
    if (d.save) opt('장승에 손 얹기', S.home === G.map ? '지금 여기' : '저장', () => { S.home = G.map; save(); sfx('save'); puff(n.x, n.y - 80, '#ffe08a', 16); setSay('장승이 고개를 끄덕인 것 같아요.\n이제 쓰러지면 ' + MAPS[G.map].name + ' 장승 앞에서 다시 일어나요. 귀환 부적도 여기로 데려와요.'); opt('고마워요', '', back); });
    if (d.station) opt('솟대 새 타기', S.flags.sotdae ? '공짜' : '이동', () => showTravel());
    if (d.shop) opt(d.shop === 'gear' ? '장비 보기' : '물건 사고팔기', '가게', () => openShop(d.shop, d.name));
    if (d.craft) opt(d.craft === 'gear' ? '주사위와 부적 만들기 · 장비 합성' : '음식과 약 만들기', '제작', () => openCraft(d.craft, d.name));
    if (n.id === 'board' && !avail.length && !ready.length && !going.length) setSay('지금 붙어 있는 방이 없어요. 레벨을 올리면 새 일거리가 붙어요');
    opt('그만 이야기하기', '', closeWin);
  }
  function showOffer(q) {
    setSay(q.text); rw.textContent = '보상 · ' + qRewardText(q);
    opt('받을게요', '수락', () => { qAccept(q); if (q.type === 'talk' && q.end === n.id) showDone(q); else mainMenu(); });
    opt('다음에요', '', back);
  }
  function showDone(q) {
    setSay(q.done); rw.textContent = '보상 · ' + qRewardText(q);
    opt('보상 받기', '완료', () => { const err = qFinish(q); if (err) { notice(err); sfx('deny'); return; } mainMenu(); });
  }
  function showAdvance(list) {
    setSay(MENTOR_TALK[d.mentor]);
    for (const jid of list) { const J = JOBS[jid]; opt(J.name + ' · ' + J.desc, '전직', () => confirmAdv(J)); }
    opt('조금 더 생각해 볼게요', '', back);
  }
  function confirmAdv(J) {
    setSay(josa(J.name, '으로', '로') + ' 전직할까요?\n' + J.desc + '\n\n익힐 기술: ' + J.skills.map(id => SK[id].name + '(Lv.' + SK[id].req + ')').join(', ') + '\n한 번 정한 길은 바꿀 수 없어요.');
    opt('전직할게요', '전직', () => { advanceTo(J.id); setSay('좋다. 이제 너는 ' + J.name + '이다. 새 무기를 쥐여 주마. K 키로 기술을 익혀라.'); opt('고맙습니다', '', back); });
    opt('다시 볼게요', '', back);
  }
  function showTravel() {
    const free = !!S.flags.sotdae;
    setSay(free ? '솟대 위 나무 새가 날개를 폅니다. 어느 마을로 날아갈까요?' : '나무 새가 삯을 달라는 듯 고개를 갸웃해요. 멀수록 엽전이 더 들어요.');
    const here = TOWN_IDS.indexOf(G.map);
    for (const id of TOWN_IDS) {
      if (id === G.map) continue;
      const cost = free ? 0 : 30 * Math.max(1, Math.abs(TOWN_IDS.indexOf(id) - here));
      opt(MAPS[id].name + (cost ? '  ·  ' + cost + '냥' : '  ·  공짜') + (S.visited[id] ? '' : '  ·  처음'), '솟대', () => {
        if (S.coins < cost) { notice('엽전이 모자라요'); sfx('deny'); return; }
        S.coins -= cost; closeWin(); sfx('portal'); cloudPuff(P.x, P.y); goMap(id, null, { spawn: true, at: 'sotdae' });
      });
    }
    opt('안 갈래요', '', back);
  }
  mainMenu();
}

/* ================= 부적 강화 ================= */
function openEnchant(scrollId) {
  const U = USE[scrollId]; if (!U) return;
  const body = h('div');
  winFrame('ench', '부적 강화', U.name, body, {});
  const render = () => {
    body.innerHTML = '';
    const n = countItem('use', scrollId);
    body.append(h('div', { style: 'margin-bottom:8px;line-height:1.6' }, U.desc, h('br'), h('span', { style: 'color:var(--hanji-dim);font-size:13px' }, '붙이면 강화 칸이 하나 줄어요. 실패하면 부적은 재가 되고 칸만 줄어요. 남은 부적 ' + n + '장')));
    const all = [...EQ_SLOTS.map(s2 => S.eq[s2]).filter(Boolean), ...S.inv.eq].filter(it => (U.ench === 'wpn') === (it.slot === 'wpn'));
    if (!all.length) body.append(h('div', { style: 'color:var(--hanji-dim)' }, U.ench === 'wpn' ? '붙일 무기가 없어요' : '붙일 방어구가 없어요'));
    const list = h('div', { class: 'shoplist' });
    for (const it of all) {
      const worn = S.eq[it.slot] === it;
      list.append(h('div', { class: 'shopit' }, h('img', { src: iconFor(it), alt: '' }),
        h('div', { class: 't', style: 'color:' + RAR[it.rar].col }, itemName(it) + (worn ? ' (입는 중)' : ''), h('small', null, '강화 칸 ' + (it.slots || 0) + ' · ' + statLines(it).replace(/<br>/g, ', ').replace(/<[^>]+>/g, ''))),
        h('div', { class: 'qty' }, h('button', { disabled: n > 0 && it.slots > 0 ? null : 'disabled', onclick: () => { const ok = enchant(scrollId, it); if (ok == null) return; render(); refreshHud(true); } }, '붙이기'))));
    }
    body.append(list);
  };
  render();
}

/* ================= 1부 끝 ================= */
function showEnding() {
  const body = h('div', { style: 'text-align:center;line-height:1.9;padding:6px 4px' },
    h('div', { style: 'font-family:var(--f-brush);font-size:46px;color:var(--gold)' }, '풍류 1부 끝'),
    h('div', null, '사방 결계가 다시 빛나고, 팔도의 영수들이 제자리로 돌아갔어요.'),
    h('div', null, '외상값 삼백 냥으로 시작한 나그네는 이제 ' + josa(curJob().name, '이', '가') + ' 되었어요.'),
    h('div', { style: 'color:var(--hanji-dim);font-size:13px;margin-top:6px' }, '이름도 기억도 아직 돌아오지 않았어요. 2부 백귀야행 랭킹 탑에서 이어져요.'),
    h('div', { style: 'color:var(--hanji-dim);font-size:13px' }, '여기서 계속 사냥하고 강화하며 놀 수 있어요.'),
    h('button', { class: 'big', style: 'margin-top:14px;width:100%', onclick: () => { sfx('click'); closeWin(); } }, '계속 풍류를 즐기기'));
  winFrame('end', '풍류(風流)', '고맙습니다', body, {});
  musicPlay('peach'); burst(P.x, P.y - 80, 80, '#ffe08a', 600, 1.4);
}

/* ================= shops ================= */
let shopTab = 'buy';
function shopStock(kind) {
  if (kind === 'pots') return [...HP_POTS, ...MP_POTS, 'hongsam', 'ssanghwa', 'homing', 's100w', 's100a', 's60w', 's60a', 'apreset'].map(id => ({ t: 'use', id, n: 1, price: USE[id].price }));
  const tier = tierOf(S.lv), out = [], grp = curGroup();
  for (let t = 0; t <= tier; t++) {
    const ilv = ILV[t];
    out.push(Object.assign(makeEquip('wpn', ilv, 0, grp), { price: Math.round((60 + ilv * 40) * 1.4) }));
    for (const s2 of ['hat', 'top', 'shoe', 'acc']) out.push(Object.assign(makeEquip(s2, ilv, 0, null), { price: 50 + ilv * 32 }));
  }
  return out;
}
function openShop(kind, who) {
  const body = h('div'); shopTab = 'buy';
  winFrame('shop', who, kind === 'gear' ? '장비 가게' : '음식과 부적', body, { busy: true });
  const stock = shopStock(kind);
  const render = () => {
    body.innerHTML = '';
    body.append(h('div', { class: 'tabs' }, h('button', { class: shopTab === 'buy' ? 'on' : '', onclick: () => { shopTab = 'buy'; render(); } }, '사기'), h('button', { class: shopTab === 'sell' ? 'on' : '', onclick: () => { shopTab = 'sell'; render(); } }, '팔기')));
    body.append(h('div', { class: 'coins', style: 'margin-bottom:8px' }, '엽전 ', h('b', { class: 'num' }, fmtN(S.coins))));
    const list = h('div', { class: 'shoplist' });
    if (shopTab === 'buy') {
      for (const it of stock) {
        const name = itemName(it), sub = it.t === 'eq' ? 'Lv.' + it.ilv + ' · ' + statLines(it).replace(/<br>/g, ', ').replace(/<[^>]+>/g, '') : USE[it.id].desc;
        const buy = n => {
          const cost = it.price * n; if (S.coins < cost) { notice('엽전이 모자라요'); sfx('deny'); return; }
          const item = it.t === 'eq' ? Object.assign({}, it, { uid: uid(), price: undefined, st: Object.assign({}, it.st), opt: {}, en: {} }) : { t: 'use', id: it.id, n };
          if (!bagAdd(item)) { notice('가방이 가득 찼어요'); return; }
          S.coins -= cost; sfx('coin'); save(); render(); refreshHud(true);
        };
        list.append(h('div', { class: 'shopit' }, h('img', { src: iconFor(it), alt: '' }), h('div', { class: 't' }, name, h('small', null, sub.replace(/<br>/g, ', '))), h('div', { class: 'pr num' }, fmtN(it.price) + '전'),
          h('div', { class: 'qty' }, it.t === 'eq' ? h('button', { onclick: () => buy(1) }, '사기') : [h('button', { onclick: () => buy(1) }, '1'), h('button', { onclick: () => buy(10) }, '10'), h('button', { onclick: () => buy(50) }, '50')])));
      }
    } else {
      const all = [...S.inv.eq, ...S.inv.use, ...S.inv.etc].filter(it => !(it.t === 'etc' && ETC[it.id].quest));
      if (!all.length) list.append(h('div', { style: 'color:var(--hanji-dim)' }, '팔 물건이 없어요'));
      for (const it of all) {
        const p = itemPrice(it);
        const sell = n => { n = Math.min(n, it.n || 1); if (it.t === 'eq') S.inv.eq = S.inv.eq.filter(x => x !== it); else takeItem(it.t, it.id, n); S.coins += p * n; sfx('coin'); save(); render(); refreshHud(true); };
        list.append(h('div', { class: 'shopit' }, h('img', { src: iconFor(it), alt: '' }), h('div', { class: 't', style: it.t === 'eq' ? 'color:' + RAR[it.rar].col : '' }, itemName(it) + (it.n > 1 ? ' ×' + it.n : ''), h('small', null, it.t === 'eq' ? RAR[it.rar].name + ' · Lv.' + it.ilv : '')), h('div', { class: 'pr num' }, fmtN(p) + '전'),
          h('div', { class: 'qty' }, h('button', { onclick: () => sell(1) }, '팔기'), it.n > 1 ? h('button', { onclick: () => sell(it.n) }, '모두') : null)));
      }
    }
    body.append(list);
  };
  render();
}

/* ================= title screen and the character maker ================= */
const NAMES = ['돌쇠', '마당쇠', '개똥이', '삼월이', '꽃분이', '덕구', '순돌이', '막동이', '바우', '언년이', '갑돌이', '을순이', '복동이', '끝순이', '억쇠', '칠복이', '봉순이', '먹쇠', '달래', '두꺼비'];
let MAKER = null;
function renderTitle() {
  const box = $('slots'); box.innerHTML = '';
  if (MAKER) { renderMaker(box); return; }
  (SAVE.chars || []).forEach((c, i) => {
    const J = JOBS[c.job] || JOBS.nagne;
    const pic = avatarCanvas(lookOf(c), 46, 56); pic.style.flex = 'none';
    box.append(h('div', { class: 'slot' }, pic,
      h('div', null, h('div', { class: 't' }, c.name), h('div', { class: 's' }, 'Lv.' + c.lv + ' ' + J.name + ' · ' + (MAPS[c.map] ? MAPS[c.map].name : ''))),
      h('button', { class: 'go', onclick: () => { audioOn(); startChar(i); } }, '시작'),
      h('button', { class: 'del', title: '지우기', onclick: () => ask(c.name + ' 캐릭터를 지울까요? 되돌릴 수 없어요', () => { SAVE.chars.splice(i, 1); writeSave(); renderTitle(); }, '지우기') }, '✕')));
  });
  if ((SAVE.chars || []).length < 3) {
    box.append(h('div', { style: 'margin-top:10px;color:var(--hanji-dim);font-size:13px' }, (SAVE.chars || []).length ? '새 나그네 만들기' : '사흘 내리 막걸리를 마시고 장독대 옆에서 눈을 떴어요. 이름도 기억나지 않아요'),
      h('button', { class: 'big', style: 'margin-top:10px;width:100%', onclick: () => { audioOn(); sfx('click'); MAKER = randomLook(); MAKER.name = ''; renderTitle(); } }, '나그네 만들기'));
  }
  const kh = $('keysHelp'), help = isTouch() ? '왼쪽 십자 단추로 걷고 줄을 타요. 오른쪽 단추로 공격, 점프, 스킬을 써요.<br>사람 앞에서 ▲ 단추를 누르거나 사람을 눌러 말을 걸어요.<br>왼쪽 퀘스트 알림을 누르면 자동으로 이동하고, 자동 단추로 자동 사냥을 켜요.' : KEY_HELP;
  kh.innerHTML = '';
  const body = h('div', { html: help, style: 'margin-top:8px', hidden: '' });
  const btn = h('button', { class: 'btn', style: 'height:32px;padding:0 14px;font-size:13px', onclick: () => { body.hidden = !body.hidden; btn.textContent = body.hidden ? '조작법 보기' : '조작법 닫기'; } }, '조작법 보기');
  kh.append(btn, body);
}
function randomLook() {
  const g = 'm'; /* 아낙은 새 그림이 오기 전까지 고를 때만 */
  return { g, hs: pick(HAIR_STYLES[g])[0], hc: irand(0, 2), sk: irand(0, 2), ey: irand(0, 2) };
}
function renderMaker(box) {
  const L = MAKER;
  const cv2 = h('canvas', { width: 300, height: 340 }); cv2.style.cssText = 'width:150px;height:170px;flex:none;background:radial-gradient(circle at 50% 75%,rgba(255,224,138,.2),rgba(0,0,0,0) 70%);border-radius:12px';
  const g2 = cv2.getContext('2d');
  let t0 = performance.now();
  const loop = () => {
    if (!cv2.isConnected) return;
    const t = (performance.now() - t0) / 1000;
    g2.setTransform(2, 0, 0, 2, 0, 0); g2.clearRect(0, 0, 150, 170);
    g2.fillStyle = 'rgba(10,6,16,0.3)'; g2.beginPath(); g2.ellipse(75, 156, 30, 7, 0, 0, TAU); g2.fill();
    const k = Math.floor(t / 2.5) % 3;
    const st2 = k === 1 ? { kind: 'walk', walk: t * 3.1, t, face: 1 } : { kind: 'stand', t, face: k === 2 ? -1 : 1 };
    if (heroFor(L)) drawHero(g2, 75, 156, st2, { scale: 1.42 }); else drawAvatar(g2, 75, 156, L, st2, { scale: 1.45 });
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  const row = (label, items, cur, set) => h('div', { class: 'mkrow' }, h('span', { class: 'mkl' }, label), h('div', { class: 'mkopts' }, ...items.map(([v, nm, sw]) => h('button', { class: 'mkb' + (cur === v ? ' on' : ''), style: sw ? 'background:' + sw : '', onclick: () => { sfx('click'); set(v); renderTitle(); } }, nm))));
  const inp = h('input', { maxlength: 8, placeholder: '이름 (최대 8자)', value: L.name || '' });
  inp.addEventListener('input', () => { L.name = inp.value; });
  const make = () => {
    audioOn();
    const nm = CLEAN(inp.value).trim().slice(0, 8) || pick(NAMES);
    const look = { g: L.g, hs: L.hs, hc: L.hc, sk: L.sk, ey: L.ey };
    MAKER = null;
    SAVE.chars = SAVE.chars || []; SAVE.chars.push(newChar(nm, look)); writeSave(); startChar(SAVE.chars.length - 1);
  };
  inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') make(); });
  box.append(
    h('div', { class: 'mkwrap' }, cv2,
      h('div', { style: 'flex:1;min-width:0' },
        row('몸', [['m', '사내'], ['f', '아낙']], L.g, v => { L.g = v; if (!HAIR_STYLES[v].some(x => x[0] === L.hs)) L.hs = HAIR_STYLES[v][0][0]; }),
        ...(heroFor(L) ? [h('div', { class: 'mknote', style: 'font-size:12.5px;color:var(--hanji-dim);line-height:1.6;margin-top:6px' }, '새 그림 나그네예요. 머리 모양과 눈매는 헤어 그림이 들어오면 고를 수 있어요.')] : [
        h('div', { class: 'mknote', style: 'font-size:12.5px;color:#ff9a8a;line-height:1.6;margin-top:6px' }, '아낙은 새 그림을 준비 중이라 지금은 예전 그림으로 나와요.'),
        row('머리', HAIR_STYLES[L.g].map(x => [x[0], x[1]]), L.hs, v => { L.hs = v; }),
        row('머리색', HAIR.map((c, i) => [i, HAIR_NAME[i], c]), L.hc, v => { L.hc = v; }),
        row('살결', SKIN.map((c, i) => [i, SKIN_NAME[i], c]), L.sk, v => { L.sk = v; }),
        row('눈매', EYE_NAME.map((n2, i) => [i, n2]), L.ey, v => { L.ey = v; })]))),
    h('div', { class: 'mknote', style: 'font-size:12px;color:var(--hanji-dim);margin:8px 0 4px' }, '처음엔 등거리와 잠방이 차림에 맨발, 맨손이에요. 장비를 얻으면 몸에 그대로 보여요'),
    h('div', { class: 'newc mk' }, inp, h('button', { class: 'btn', onclick: () => { inp.value = pick(NAMES); L.name = inp.value; } }, '아무 이름'), h('button', { class: 'btn', onclick: () => { const nm = inp.value; MAKER = randomLook(); MAKER.name = nm; renderTitle(); } }, '아무 생김새')),
    h('div', { style: 'display:flex;gap:8px;margin-top:10px' }, h('button', { class: 'btn', style: 'flex:none', onclick: () => { MAKER = null; renderTitle(); } }, '뒤로'), h('button', { class: 'big', style: 'flex:1', onclick: make }, '깨어나기')));
}


/* ================= other wanderers, through the page's room =================
   Each player sends where they stand; monsters and loot stay on each screen. */
let ROOM = null, presAt = 0, presLast = '';
const GHOSTS = new Map();
const POSES = new Set(['stand', 'walk', 'jump', 'climb', 'atk', 'cast', 'hit', 'dead']);
function netInit() {
  const use = window.claude && window.claude.use;
  if (typeof use !== 'function') return;
  Promise.resolve().then(() => window.claude.use('room')).then(r => {
    ROOM = r || null; if (!ROOM) return;
    try { ROOM.onConnection(c => { G.net = !!c; }); } catch (e) { /* alone is fine */ }
    netNow();
  }).catch(() => { ROOM = null; });
}
function netNow() { presLast = ''; netTick(true); }
function netTick(force) {
  if (!ROOM || !S || !P || G.mode !== 'play') return;
  const now = performance.now(); if (!force && now - presAt < 110) return;
  const L = lookOf(S);
  const o = { v: 2, m: G.map, n: S.name, j: S.job, lv: S.lv, x: Math.round(P.x), y: Math.round(P.y), f: P.face, p: P.pose, s: P.say || '', si: P.sayId || 0, l: [L.g, L.hs, L.hc, L.sk, L.ey, L.hat || '', L.top || '', L.shoe || '', L.wpn || '', L.acc || ''].join('|') };
  const js = JSON.stringify(o); if (!force && js === presLast) return;
  presLast = js; presAt = now;
  try { ROOM.presence(o).catch(() => {}); } catch (e) { /* ignore */ }
}
/* only parts the game knows are drawn */
const WPN_SET = new Set(['broom', 'branch', 'staff', 'spear', 'flail', 'blade', 'dagger', 'sickle', 'bow', 'rocket', 'fan', 'bell', 'beads']);
function safeLook(str) {
  const a = String(str).slice(0, 160).split('|');
  const L = { g: a[0] === 'f' ? 'f' : 'm' };
  L.hs = HAIR_STYLES[L.g].some(x => x[0] === a[1]) ? a[1] : HAIR_STYLES[L.g][0][0];
  L.hc = clamp(a[2] | 0, 0, HAIR.length - 1); L.sk = clamp(a[3] | 0, 0, SKIN.length - 1); L.ey = clamp(a[4] | 0, 0, 2);
  L.hat = HAT_LOOKS.some(x => x[0] === a[5]) ? a[5] : null;
  L.top = TOPS[a[6]] && !a[6].startsWith('base') ? a[6] : null;
  L.shoe = SHOE_BY_TIER.some(x => x[0] === a[7]) ? a[7] : null;
  L.wpn = WPN_SET.has(a[8]) ? a[8] : null;
  L.acc = ACC_BY_TIER.some(x => x[0] === a[9]) ? a[9] : null;
  return L;
}
function netLeave() { if (ROOM) try { ROOM.presence({ v: 0 }).catch(() => {}); } catch (e) {} GHOSTS.clear(); }
function syncGhosts(dt) {
  if (!ROOM || !S || SAVE.hideOthers) { GHOSTS.clear(); return; }
  let list = [];
  try { list = ROOM.peers() || []; } catch (e) { list = []; }
  const seen = new Set();
  for (const pe of list) {
    if (!pe || pe.isMe || pe.kind === 'agent') continue;
    const o = pe.presence || {};
    if (o.v !== 2 || o.m !== G.map) continue;
    const x = Number(o.x), y = Number(o.y); if (!isFinite(x) || !isFinite(y)) continue;
    seen.add(pe.peer);
    let g = GHOSTS.get(pe.peer);
    if (!g) { g = { x, y, walkT: 0, seed: Math.random() * 9, si: o.si | 0, sayT: 0 }; GHOSTS.set(pe.peer, g); puff(x, y - 40, '#bfe0ff', 10); }
    g.tx = clamp(x, 0, G.W.w); g.ty = clamp(y, 0, G.W.h);
    g.f = o.f === -1 ? -1 : 1;
    g.p = POSES.has(o.p) ? o.p : 'stand';
    g.j = typeof o.j === 'string' && JOBS[o.j] ? o.j : 'nagne';
    g.n = typeof o.n === 'string' ? CLEAN(o.n).slice(0, 8) || '나그네' : '나그네';
    g.lv = clamp(o.lv | 0, 1, MAXLV);
    if (typeof o.l === 'string' && o.l !== g.lk) { g.lk = o.l; g.look = safeLook(o.l); }
    const si = o.si | 0;
    if (si !== g.si) { g.si = si; const t = typeof o.s === 'string' ? CLEAN(o.s).slice(0, 60) : ''; if (t) { g.say = t; g.sayT = 6; chatLine(g.n, t); } }
  }
  for (const [k, g] of GHOSTS) {
    if (!seen.has(k)) { GHOSTS.delete(k); continue; }
    const kk = Math.min(1, dt * 10), dx = g.tx - g.x;
    g.x += dx * kk; g.y += (g.ty - g.y) * kk;
    if (g.p === 'walk') g.walkT += dt; else g.walkT = 0;
    if (g.sayT > 0) g.sayT -= dt;
  }
}

/* ================= 메이플식 시스템 =================
   능력치(AP), 일일 임무, 업적과 칭호, 몬스터 도감, 출석, 자동 사냥과 자동 이동, 자동 물약,
   제작과 장비 합성, 주사위(추가 옵션 다시 굴리기), 버프 음식과 부적, 정예 몬스터, 콤보, 삽살이 동료.
   The rest of the game calls in through a handful of hooks: onKill, onPotion, onSkill, onEnchant,
   onQuestDone, onCoins, onLevelUp, onDie, onMapLoad, onCharStart, systemsTick, extraStats. */

/* ---------- new things to carry ---------- */
Object.assign(USE, {
  hongsam:   { name: '홍삼 정과', buff: { atkP: 10 }, dur: 300, price: 300, desc: '5분 동안 공격력이 10% 올라요', g: 'jar', col: '#c0502e' },
  ssanghwa:  { name: '쌍화탕', buff: { defP: 20, mhpP: 10 }, dur: 300, price: 260, desc: '5분 동안 방어력 20%, 최대 체력 10%가 올라요', g: 'bowl', col: '#6a3420' },
  bokbu:     { name: '복 부적', buff: { expP: 50 }, dur: 1800, price: 0, desc: '30분 동안 사냥 경험치가 50% 더 들어와요', g: 'tali', col: '#e0503a', mark: '福' },
  haengun:   { name: '행운 부적', buff: { dropP: 50 }, dur: 1800, price: 0, desc: '30분 동안 물건과 엽전이 더 잘 떨어져요', g: 'tali', col: '#3f9a80', mark: '運' },
  dice:      { name: '운명의 주사위', dice: 'opt', price: 0, desc: '장비 하나의 추가 옵션을 새로 굴려요', g: 'dice', col: '#f4ecda' },
  dice2:     { name: '황금 주사위', dice: 'rar', price: 0, desc: '추가 옵션을 새로 굴리고, 열에 하나는 장비 등급이 한 단계 올라요', g: 'dice', col: '#e6b24a' },
  apreset:   { name: '능력치 되돌림 부적', apreset: 1, price: 600, desc: '손으로 나눈 능력치를 모두 되돌려요', g: 'tali', col: '#7a8aff', mark: '還' },
  box_daily: { name: '일일 보상 상자', box: 'daily', price: 0, desc: '엽전과 약이 들어 있고, 가끔 주사위나 장비가 나와요', g: 'box', col: '#c94f3a' },
  box_elite: { name: '정예의 보따리', box: 'elite', price: 0, desc: '정예 몬스터가 지니고 있던 보따리예요', g: 'box', col: '#7a4a9a' },
  box_rare:  { name: '희귀 장비 상자', box: 'rare', price: 0, desc: '지금 레벨에 맞는 희귀 장비가 하나 나와요', g: 'box', col: '#3f9a80' },
  box_hero:  { name: '영웅 장비 상자', box: 'hero', price: 0, desc: '지금 레벨에 맞는 영웅 장비가 하나 나와요', g: 'box', col: '#5b84d6' },
});
const BUFF_SHORT = { hongsam: '홍삼', ssanghwa: '쌍화', bokbu: '복', haengun: '행운' };

/* item pictures for the new kinds (called from iconFor) */
function drawUseIconX(g, k, U, fillStroke) {
  if (k === 'jar') {
    g.beginPath(); g.moveTo(20, 18); g.quadraticCurveTo(8, 34, 16, 54); g.lineTo(48, 54); g.quadraticCurveTo(56, 34, 44, 18); g.closePath(); fillStroke(U.col);
    g.beginPath(); g.rect(20, 10, 24, 9); fillStroke('#e8d4a8');
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.ellipse(26, 32, 4, 10, 0.2, 0, TAU); g.fill();
    return true;
  }
  if (k === 'tali') {
    g.beginPath(); g.rect(16, 6, 32, 52); fillStroke('#ffe27a');
    g.fillStyle = U.col; g.fillRect(19, 9, 26, 7);
    g.fillStyle = U.col; g.font = '28px serif'; g.textAlign = 'center'; g.fillText(U.mark || '符', 32, 46);
    return true;
  }
  if (k === 'dice') {
    g.beginPath(); g.moveTo(32, 8); g.lineTo(54, 20); g.lineTo(54, 44); g.lineTo(32, 56); g.lineTo(10, 44); g.lineTo(10, 20); g.closePath(); fillStroke(U.col);
    g.beginPath(); g.moveTo(10, 20); g.lineTo(32, 32); g.lineTo(54, 20); g.moveTo(32, 32); g.lineTo(32, 56); g.stroke();
    g.fillStyle = '#c23a2a'; for (const [x, y] of [[32, 19], [20, 34], [24, 44], [44, 34], [40, 44], [42, 39]]) { g.beginPath(); g.arc(x, y, 3, 0, TAU); g.fill(); }
    return true;
  }
  if (k === 'box') {
    g.beginPath(); g.rect(10, 26, 44, 28); fillStroke(U.col);
    g.beginPath(); g.rect(8, 18, 48, 11); fillStroke(shade(U.col, 0.18));
    g.fillStyle = '#ffe08a'; g.fillRect(28, 18, 8, 36);
    g.beginPath(); g.ellipse(24, 14, 8, 5, -0.4, 0, TAU); g.ellipse(40, 14, 8, 5, 0.4, 0, TAU); g.fillStyle = '#ffe08a'; g.fill(); g.stroke();
    return true;
  }
  return false;
}

/* ---------- small helpers ---------- */
function todayStr() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
const SYS = { achT: 0, dayT: 30, hudT: 0, attAsked: '' };
const mobMaps = k => Object.keys(MAPS).filter(id => (MAPS[id].mobs || []).some(([m]) => m === k));
const bossMap = k => Object.keys(MAPS).find(id => MAPS[id].boss === k);
const npcMaps = nid => Object.keys(MAPS).filter(id => (MAPS[id].npcs || []).some(([n]) => n === nid));
function shuffled(a) { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }
function freeSlots(t) { return BAG_CAP - S.inv[t].length; }
function giveUse(id, n) { if (!bagAdd({ t: 'use', id, n })) { notice('가방이 가득 찼어요'); return false; } feed(USE[id].name + (n > 1 ? ' ×' + n : '') + ' 얻음', '#f4ecda'); return true; }
function giveEq(it) { if (!bagAdd(it)) { notice('가방이 가득 찼어요'); return false; } feed(itemName(it) + ' 얻음', RAR[it.rar].col); return true; }
function giveCoins(n) { S.coins += n; feed('엽전 +' + fmtN(n), '#ffd36b'); }
function newSave(c) {
  c.ap = c.ap || { str: 0, dex: 0, int: 0, luk: 0 };
  for (const k of ['str', 'dex', 'int', 'luk']) c.ap[k] = c.ap[k] | 0;
  if (c.apAuto == null) c.apAuto = true;
  c.stat = Object.assign({ elite: 0, boss: 0, enchOk: 0, enchFail: 0, potions: 0, skills: 0, coins: 0, combo: 0, crafts: 0, days: 0, quests: 0, deaths: 0, dailyClaims: 0, dice: 0 }, c.stat || {});
  c.ach = c.ach || {}; c.col = c.col || {}; c.colGot = c.colGot || {};
  c.ibuf = c.ibuf || {}; for (const k in c.ibuf) if (!USE[k] || !USE[k].buff || !(c.ibuf[k] > 0)) delete c.ibuf[k];
  c.att = c.att || { day: '', n: 0 };
  c.opts = Object.assign({ autoHp: 40, autoMp: 20 }, c.opts || {});
  if (c.title && !TITLES[c.title]) c.title = null;
  return c;
}

/* ================= 능력치 (AP) ================= */
const AP_PER_LV = 5;
const AP_KEYS = ['str', 'dex', 'int', 'luk'];
const AP_INFO = {
  str: { name: '힘', grp: 'war', desc: '최대 체력 +2 · 전사는 공격력 +0.12%' },
  dex: { name: '민첩', grp: 'archer', desc: '치명타 +0.04% · 궁수는 공격력 +0.12%' },
  int: { name: '지능', grp: 'mage', desc: '최대 기력 +2 · 마법사는 공격력 +0.12%' },
  luk: { name: '운', grp: 'thief', desc: '치명타 +0.03% · 도적은 공격력 +0.12%' },
};
const mainStat = () => ({ war: 'str', thief: 'luk', archer: 'dex', mage: 'int' })[curGroup()] || 'str';
const apTotal = () => Math.max(0, (S.lv - 1) * AP_PER_LV);
const apUsed = () => AP_KEYS.reduce((n, k) => n + (S.ap[k] || 0), 0);
const apFree = () => S.apAuto ? 0 : Math.max(0, apTotal() - apUsed());
function apAlloc() {
  if (!S.apAuto) return S.ap;
  const a = { str: 0, dex: 0, int: 0, luk: 0 }; a[mainStat()] = apTotal(); return a;
}
function apAdd(k, n) {
  if (S.apAuto) return;
  n = Math.min(n, apFree()); if (n <= 0) return;
  S.ap[k] += n; sfx('click'); recalc(); save(); refreshSysHud(true);
}
function apSetAuto(on) {
  if (on === S.apAuto) return;
  if (!on) { S.ap = apAlloc(); S.apAuto = false; }
  else { S.apAuto = true; S.ap = { str: 0, dex: 0, int: 0, luk: 0 }; }
  recalc(); save(); refreshSysHud(true);
}
function apReset(free) {
  if (S.apAuto || !apUsed()) return false;
  S.ap = { str: 0, dex: 0, int: 0, luk: 0 }; recalc(); save(); refreshSysHud(true);
  if (!free) feed('능력치를 모두 되돌렸어요', '#9fe8cf');
  return true;
}
/* everything outside gear and skills that changes the numbers: AP, 칭호, 도감, item buffs */
function extraStats(s) {
  if (!S || !S.ap) return;
  const a = apAlloc(), m = mainStat();
  s.mhp += a.str * 2; s.mmp += a.int * 2; s.crit += a.dex * 0.04 + a.luk * 0.03;
  s.atkP += (a[m] || 0) * 0.12;
  const add = st => { for (const k in st) if (k in s) s[k] += st[k]; };
  const T = S.title && TITLES[S.title]; if (T) add(T.st);
  add(colBonus());
  for (const id in S.ibuf) if (S.ibuf[id] > 0 && USE[id] && USE[id].buff) add(USE[id].buff);
}
/* expP and dropP live outside the stat block */
function bonusP(k) {
  if (!S || !S.ibuf) return 0;
  let v = 0;
  const T = S.title && TITLES[S.title]; if (T && T.st[k]) v += T.st[k];
  for (const id in S.ibuf) if (S.ibuf[id] > 0 && USE[id] && USE[id].buff && USE[id].buff[k]) v += USE[id].buff[k];
  if (k === 'expP') v += Object.keys(S.colGot).length * 0.5;
  return v;
}
const dropMul = () => 1 + bonusP('dropP') / 100;

/* ================= 업적과 칭호 ================= */
const ACH = [
  { id: 'lv10', name: '네 갈래 길', desc: 'Lv.10 달성', test: () => S.lv >= 10, t: ['길 떠난 나그네', '#cfc6b4', { mhp: 40 }], c: 300 },
  { id: 'lv25', name: '이름난 협객', desc: 'Lv.25 달성', test: () => S.lv >= 25, t: ['팔도 협객', '#5fd39a', { atk: 6 }], c: 2000 },
  { id: 'lv40', name: '풍류객', desc: 'Lv.40 달성', test: () => S.lv >= 40, t: ['풍류객', '#7aa2ff', { atkP: 3, crit: 2 }], c: 6000 },
  { id: 'lv60', name: '풍류의 끝', desc: 'Lv.60 달성', test: () => S.lv >= 60, t: ['풍류 명인', '#f2b84a', { atkP: 6, mhpP: 5 }], c: 20000 },
  { id: 'k500', name: '들판 사냥꾼', desc: '몬스터 500마리 잡기', test: () => S.kills >= 500, t: ['들판 사냥꾼', '#cfc6b4', { atk: 3 }], c: 500 },
  { id: 'k3000', name: '산전수전', desc: '몬스터 3,000마리 잡기', test: () => S.kills >= 3000, t: ['산전수전', '#5fd39a', { atkP: 2 }], c: 3000 },
  { id: 'k10000', name: '백전노장', desc: '몬스터 10,000마리 잡기', test: () => S.kills >= 10000, t: ['백전노장', '#f2b84a', { atkP: 4, def: 10 }], c: 10000 },
  { id: 'meju', name: '메주 장인', desc: '메주 정령 100마리 잡기', test: () => (S.col.meju || 0) >= 100, t: ['메주 장인', '#c8924a', { mhp: 60 }], c: 300 },
  { id: 'b_wking', name: '골목대장', desc: '복수박 왕도깨비 물리치기', test: () => (S.col.wking || 0) > 0, t: ['골목대장', '#5fd39a', { atk: 4 }], c: 1500 },
  { id: 'b_gumiho', name: '여우 사냥꾼', desc: '천년 구미호 물리치기', test: () => (S.col.gumiho || 0) > 0, t: ['여우 사냥꾼', '#ff9a3a', { crit: 3 }], c: 3000 },
  { id: 'b_sangun', name: '범 잡은 나그네', desc: '타락한 산군 물리치기', test: () => (S.col.sangun || 0) > 0, t: ['범 잡은 나그네', '#f4f4f4', { mhpP: 4 }], c: 5000 },
  { id: 'b_dojejo', name: '소격서 토벌', desc: '소격서 도제조 물리치기', test: () => (S.col.dojejo || 0) > 0, t: ['소격서 토벌대', '#b9a0ff', { atkP: 3 }], c: 8000 },
  { id: 'b_yun', name: '나라를 구한 나그네', desc: '영의정 윤대감 물리치기', test: () => (S.col.yun || 0) > 0, t: ['구국의 영웅', '#ff6b4a', { atkP: 5, mhpP: 5, crit: 2 }], c: 20000 },
  { id: 'elite10', name: '흑단약 추격자', desc: '정예 몬스터 10마리 잡기', test: () => S.stat.elite >= 10, t: ['흑단약 추격자', '#c69bff', { atk: 8 }], c: 3000 },
  { id: 'ench10', name: '부적 장인', desc: '강화 10번 성공', test: () => S.stat.enchOk >= 10, t: ['부적 장인', '#ffd36b', { def: 8 }], c: 1500 },
  { id: 'burn10', name: '재투성이', desc: '강화 10번 실패', test: () => S.stat.enchFail >= 10, t: ['재투성이', '#a8acb6', { crit: 1, mhp: 30 }], c: 800 },
  { id: 'combo100', name: '질풍노도', desc: '콤보 100 넘기기', test: () => S.stat.combo >= 100, t: ['질풍노도', '#9fe8cf', { spdP: 5 }], c: 1000 },
  { id: 'rich', name: '만석꾼', desc: '엽전 10만 냥 모으기', test: () => S.coins >= 100000, t: ['만석꾼', '#e6b24a', { dropP: 10 }], c: 0 },
  { id: 'travel', name: '팔도 유람', desc: '모든 곳에 가 보기', test: () => Object.keys(MAPS).every(id => S.visited[id]), t: ['팔도 유람객', '#7fd0ff', { spdP: 6 }], c: 5000 },
  { id: 'daily10', name: '성실한 일꾼', desc: '일일 임무 보상 10번 받기', test: () => S.stat.dailyClaims >= 10, t: ['성실한 일꾼', '#9fe8cf', { expP: 5 }], c: 1000 },
  { id: 'att7', name: '개근상', desc: '7일 출석하기', test: () => S.stat.days >= 7, t: ['개근 나그네', '#ffe08a', { expP: 3, mhp: 30 }], c: 1000 },
  { id: 'col10', name: '도감 수집가', desc: '도감 10칸 등록', test: () => Object.keys(S.colGot).length >= 10, t: ['도감 수집가', '#7aa2ff', { expP: 5 }], c: 2000 },
  { id: 'craft20', name: '손재주꾼', desc: '물건 20번 만들기', test: () => S.stat.crafts >= 20, t: ['손재주꾼', '#c8a870', { mmp: 60 }], c: 1000 },
  { id: 'q30', name: '해결사', desc: '퀘스트 30개 마치기', test: () => S.stat.quests >= 30, t: ['해결사', '#ffe08a', { atk: 4, def: 4 }], c: 2000 },
  { id: 'die1', name: '칠전팔기', desc: '처음으로 쓰러지기', test: () => S.stat.deaths >= 1, t: ['칠전팔기', '#ff9a8a', { mhp: 20 }], c: 100 },
  { id: 'pet', name: '삽살이 친구', desc: '새끼 삽살이 데려오기', test: () => !!S.flags.pet, t: ['삽살이 친구', '#d8c088', { dropP: 5 }], c: 200 },
];
const TITLES = {}; for (const a of ACH) TITLES[a.id] = { name: a.t[0], col: a.t[1], st: a.t[2] };
const TITLE_STAT = { mhp: ['최대 체력', ''], mmp: ['최대 기력', ''], atk: ['공격력', ''], def: ['방어력', ''], crit: ['치명타', '%'], atkP: ['공격력', '%'], mhpP: ['최대 체력', '%'], defP: ['방어력', '%'], spdP: ['이동 속도', '%'], expP: ['경험치', '%'], dropP: ['드롭', '%'] };
const stText = st => Object.keys(st).map(k => (TITLE_STAT[k] || [k, ''])[0] + ' +' + st[k] + (TITLE_STAT[k] || [0, ''])[1]).join(', ');
function achSoon() { SYS.achT = 0.4; }
function achCheck() {
  if (!S || !S.ach) return;
  for (const a of ACH) {
    if (S.ach[a.id]) continue;
    let ok = false; try { ok = a.test(); } catch (e) { ok = false; }
    if (!ok) continue;
    S.ach[a.id] = Date.now();
    if (a.c) S.coins += a.c;
    if (!S.title) S.title = a.id;
    sfx('quest');
    banner('업적 달성 · ' + a.name, '칭호 「' + a.t[0] + '」' + (a.c ? ' · 엽전 ' + fmtN(a.c) : ''));
    chatSys(S.name + '님이 업적 「' + a.name + '」을 이뤘어요');
    recalc(); save(); refreshSysHud(true);
    break; /* one banner at a time; the next check picks up the rest */
  }
  if (ACH.some(a => !S.ach[a.id] && (() => { try { return a.test(); } catch (e) { return false; } })())) SYS.achT = 2.8;
}
function setTitle(id) { S.title = id; recalc(); save(); sfx('click'); }

/* ================= 몬스터 도감 ================= */
const colEntries = () => [...Object.keys(MOBS).map(k => ({ key: k, d: MOBS[k], boss: false })), ...Object.keys(BOSSES).map(k => ({ key: k, d: BOSSES[k], boss: true }))];
const colNeed = e => e.boss ? 1 : 50;
function colReward(e) {
  if (e.boss) return { atkP: 1, mhp: 40 };
  const lv = e.d.lv;
  return lv < 10 ? { mhp: 25 } : lv < 20 ? { atk: 2 } : lv < 30 ? { mhp: 60 } : lv < 40 ? { atk: 3 } : { atkP: 1 };
}
function colBonus() {
  const out = {};
  for (const k in S.colGot) { const e = colEntries().find(x => x.key === k); if (!e) continue; const r = colReward(e); for (const s in r) out[s] = (out[s] || 0) + r[s]; }
  return out;
}
const colReady = () => colEntries().filter(e => !S.colGot[e.key] && (S.col[e.key] || 0) >= colNeed(e));
function colClaim(key) {
  const e = colEntries().find(x => x.key === key); if (!e || S.colGot[key] || (S.col[key] || 0) < colNeed(e)) return;
  S.colGot[key] = 1; sfx('quest'); feed('도감 등록 · ' + e.d.name + ' (' + stText(colReward(e)) + ', 경험치 +0.5%)', '#9fe8cf');
  recalc(); save(); achSoon(); refreshSysHud(true);
}
const THUMBS = {};
function mobThumb(key, boss) {
  if (THUMBS[key] !== undefined) return THUMBS[key];
  let url = null;
  try {
    const d = boss ? BOSSES[key] : MOBS[key];
    const c = document.createElement('canvas'); c.width = c.height = 96; const g = c.getContext('2d');
    if (d.img && IMG[d.img]) {
      const I = IMG[d.img], s = 84 / Math.max(I.w, I.h);
      const src = d.tint ? (tinted(d.img, d.tint, 0.85) || I.im) : I.im;
      g.save(); g.translate(48, 92); if (I.left) g.scale(-1, 1); g.drawImage(src, -I.w * s / 2, -I.h * s, I.w * s, I.h * s); g.restore();
    } else if (d.draw && (MOB_DRAW[d.draw] || d.draw === 'wking')) {
      const m = mkMob(boss ? 'meju' : key, { x: 0, y: 0, w: 100 }, 0); if (boss) m.d = d;
      m.face = 1; m.st = 'idle'; m.t = 0; m.bob = 0; m.vy = 0; m.land = 0; m.grow = 1;
      if (d.skin) m.skin = d.skin;
      const hh = 72; g.translate(48, 90);
      if (d.draw === 'wking') drawWking(g, m, hh); else MOB_DRAW[d.draw](g, m, hh);
    } else url = '';
    if (url === null) url = c.toDataURL();
  } catch (e) { url = ''; }
  return (THUMBS[key] = url);
}

/* ================= 일일 임무 ================= */
function dailyName(m) {
  switch (m.type) {
    case 'kill': return '몬스터 ' + m.n + '마리 잡기';
    case 'mob': return (MOBS[m.mob] ? MOBS[m.mob].name : '몬스터') + ' ' + m.n + '마리 잡기';
    case 'potion': return '물약 ' + m.n + '번 마시기';
    case 'skill': return '스킬 ' + m.n + '번 쓰기';
    case 'coin': return '엽전 ' + fmtN(m.n) + '냥 줍기';
    case 'combo': return '콤보 ' + m.n + ' 넘기기';
    case 'quest': return '퀘스트 ' + m.n + '개 마치기';
    case 'craft': return '물건 ' + m.n + '번 만들기';
    case 'elite': return '정예 몬스터 ' + m.n + '마리 잡기';
    case 'boss': return '우두머리 ' + m.n + '번 물리치기';
  }
  return m.type;
}
const dailyExp = () => Math.round(expNeed(Math.min(S.lv, MAXLV - 1)) * 0.05);
const dailyCoins = () => 40 + S.lv * 15;
function genDaily(day) {
  const lv = S.lv, list = [];
  const seen = Object.keys(MOBS).filter(k => mobMaps(k).some(id => S.visited[id]));
  const pool0 = seen.length ? seen : ['meju'];
  const mob = pool0.slice().sort((a, b) => Math.abs(MOBS[a].lv - lv + 1) - Math.abs(MOBS[b].lv - lv + 1))[0];
  list.push({ type: 'kill', n: clamp(Math.round(50 + lv * 2), 50, 180) });
  list.push({ type: 'mob', mob, n: 40 });
  const pool = ['potion', 'skill', 'coin', 'combo', 'quest'];
  if (lv >= 5) pool.push('craft');
  if (lv >= 8) pool.push('elite');
  if (Object.keys(BOSSES).some(k => BOSSES[k].lv <= lv + 2 && S.visited[bossMap(k)])) pool.push('boss');
  const N = { potion: 10, skill: 40, coin: 150 + lv * 40, combo: lv < 10 ? 20 : 30, quest: 2, craft: 1, elite: 1, boss: 1 };
  for (const t of shuffled(pool).slice(0, 3)) list.push({ type: t, n: N[t] });
  return { day, list: list.map(x => Object.assign({ c: 0, got: false }, x)), all: false };
}
function dailyCheck() {
  if (!S) return;
  const day = todayStr();
  if (!S.daily || S.daily.day !== day) { S.daily = genDaily(day); if (G.mode === 'play') chatSys('오늘의 일일 임무가 새로 붙었어요 · 임무 창(O)'); save(); }
  refreshSysHud(true);
}
function mission(type, amt, key) {
  if (!S || !S.daily) return;
  for (const m of S.daily.list) {
    if (m.type !== type || m.c >= m.n) continue;
    if (type === 'mob' && m.mob !== key) continue;
    m.c = type === 'combo' ? Math.max(m.c, Math.min(m.n, amt)) : Math.min(m.n, m.c + (amt || 1));
    if (m.c >= m.n) { feed('일일 임무 완료 · ' + dailyName(m) + ' (임무 창에서 보상)', '#9fe8cf'); sfx('quest'); refreshSysHud(true); }
  }
}
function dailyClaim(i) {
  const m = S.daily && S.daily.list[i]; if (!m || m.got || m.c < m.n) return;
  m.got = true; S.stat.dailyClaims++;
  giveCoins(dailyCoins()); gainExp(dailyExp());
  sfx('coin'); save(); achSoon(); refreshSysHud(true); refreshQuestUI();
}
function dailyBonus() {
  const D = S.daily; if (!D || D.all || !D.list.every(m => m.got)) return;
  if (freeSlots('use') < 2) { notice('소비 칸을 2칸 비워 주세요'); return; }
  D.all = true; giveUse('box_daily', 1); giveUse('bokbu', 1);
  banner('일일 임무 모두 마침!', '일일 보상 상자와 복 부적을 받았어요'); sfx('lvup'); save(); refreshSysHud(true);
}
const dailyReady = () => S && S.daily ? S.daily.list.filter(m => !m.got && m.c >= m.n).length + (!S.daily.all && S.daily.list.every(m => m.got) ? 1 : 0) : 0;

/* ================= 출석 ================= */
const ATT = [
  { label: '막걸리 · 식혜 20개', give: () => { giveUse(HP_POTS[potTier()], 20); giveUse(MP_POTS[potTier()], 20); } },
  { label: '엽전 꾸러미', give: () => giveCoins(300 + S.lv * 60) },
  { label: '강화 부적 60% 2장', give: () => { giveUse('s60w', 1); giveUse('s60a', 1); } },
  { label: '복 부적 2장', give: () => giveUse('bokbu', 2) },
  { label: '운명의 주사위 3개', give: () => giveUse('dice', 3) },
  { label: '홍삼 정과 · 쌍화탕', give: () => { giveUse('hongsam', 3); giveUse('ssanghwa', 3); } },
  { label: '영웅 장비 상자', give: () => giveUse('box_hero', 1) },
];
const potTier = () => S.lv >= 25 ? 2 : S.lv >= 10 ? 1 : 0;
const attReady = () => S && S.att && S.att.day !== todayStr();
function attClaim() {
  if (!attReady()) return;
  if (freeSlots('use') < 3) { notice('소비 칸을 3칸 비워 주세요'); return; }
  const i = S.att.n % 7;
  S.att.day = todayStr(); S.att.n = i + 1; S.stat.days++;
  ATT[i].give();
  sfx('lvup'); banner('출석 ' + (i + 1) + '일째', ATT[i].label); save(); achSoon(); refreshSysHud(true);
}

/* ================= 제작과 합성 ================= */
const RECIPES = {
  food: [
    { out: ['makgeolli', 10], need: [['meju', 4]], coins: 10, lv: 1 },
    { out: ['sikhye', 10], need: [['acorn', 4]], coins: 10, lv: 1 },
    { out: ['gukbap', 10], need: [['pill', 4], ['meju', 4]], coins: 60, lv: 6 },
    { out: ['sujeong', 10], need: [['acorn', 6], ['club', 2]], coins: 80, lv: 8 },
    { out: ['hongsam', 2], need: [['pill', 6], ['ink', 2]], coins: 150, lv: 10 },
    { out: ['insam', 5], need: [['straw', 6], ['ink', 3]], coins: 200, lv: 14 },
    { out: ['ssanghwa', 2], need: [['iron', 3], ['straw', 3]], coins: 150, lv: 20 },
    { out: ['omija', 5], need: [['soul', 4], ['straw', 4]], coins: 220, lv: 30 },
  ],
  gear: [
    { out: ['dice', 1], need: [['acorn', 12], ['meju', 12]], coins: 150, lv: 3 },
    { out: ['s60w', 1], need: [['club', 8]], coins: 120, lv: 8 },
    { out: ['s60a', 1], need: [['packet', 8]], coins: 120, lv: 10 },
    { out: ['dice', 3], need: [['ink', 10], ['straw', 6]], coins: 500, lv: 16 },
    { out: ['dice2', 1], need: [['foxbead', 1], ['straw', 10]], coins: 1500, lv: 24 },
    { out: ['s10w', 1], need: [['tigerfur', 1], ['iron', 10]], coins: 800, lv: 30 },
    { out: ['s10a', 1], need: [['seal2', 1], ['blackpill', 10]], coins: 800, lv: 40 },
    { fuse: 0, out: ['box_rare', 1], coins: 100, lv: 1 },
    { fuse: 1, out: ['box_hero', 1], coins: 600, lv: 10 },
  ],
};
const fuseList = rar => S.inv.eq.filter(it => it.rar === rar).sort((a, b) => a.ilv - b.ilv || (a.up || 0) - (b.up || 0));
function canCraft(r) {
  if (S.lv < r.lv) return 'Lv.' + r.lv + '부터';
  if (S.coins < r.coins) return '엽전이 모자라요';
  if (r.fuse != null) { if (fuseList(r.fuse).length < 3) return RAR[r.fuse].name + ' 장비 3개 필요'; }
  else for (const [id, n] of r.need) if (countItem('etc', id) < n) return '재료가 모자라요';
  if (!S.inv.use.some(x => x.id === r.out[0]) && freeSlots('use') < 1) return '가방이 가득 찼어요';
  return null;
}
function doCraft(r) {
  const why = canCraft(r); if (why) { notice(why); sfx('deny'); return; }
  S.coins -= r.coins;
  if (r.fuse != null) { const gone = fuseList(r.fuse).slice(0, 3); S.inv.eq = S.inv.eq.filter(x => !gone.includes(x)); }
  else for (const [id, n] of r.need) takeItem('etc', id, n);
  bagAdd({ t: 'use', id: r.out[0], n: r.out[1] });
  S.stat.crafts++; mission('craft', 1);
  sfx('lvup'); burst(P.x, P.y - 60, 18, '#ffe08a', 300, 0.8);
  feed(USE[r.out[0]].name + ' ×' + r.out[1] + ' 만들었어요', '#ffe08a');
  save(); achSoon(); refreshQuestUI(); refreshHud(true);
}
function openCraft(kind, who) {
  const body = h('div');
  winFrame('craft', who, kind === 'gear' ? '부적, 주사위, 장비 합성' : '음식과 약 만들기', body, { busy: true });
  const render = () => {
    body.innerHTML = '';
    body.append(h('div', { class: 'coins', style: 'margin-bottom:8px' }, '엽전 ', h('b', { class: 'num' }, fmtN(S.coins))));
    if (kind === 'gear') body.append(h('div', { class: 'hint' }, '안 쓰는 장비 3개를 넣으면 한 단계 높은 등급의 장비 상자로 바꿔 줘요. 낀 장비는 안 들어가요.'));
    const list = h('div', { class: 'shoplist' });
    for (const r of RECIPES[kind]) {
      const U = USE[r.out[0]], why = canCraft(r), locked = S.lv < r.lv;
      const needTxt = r.fuse != null
        ? RAR[r.fuse].name + ' 장비 3개 (가방에 ' + fuseList(r.fuse).length + '개)'
        : r.need.map(([id, n]) => ETC[id].name + ' ' + Math.min(countItem('etc', id), n) + '/' + n).join(' · ');
      list.append(h('div', { class: 'shopit', style: locked ? 'opacity:.45' : '' },
        h('img', { src: iconFor({ t: 'use', id: r.out[0] }), alt: '' }),
        h('div', { class: 't' }, U.name + ' ×' + r.out[1], h('small', null, needTxt + (r.coins ? ' · 엽전 ' + fmtN(r.coins) : '')), locked ? h('small', { style: 'color:#ff9a8a' }, 'Lv.' + r.lv + '부터 만들 수 있어요') : null),
        h('div', { class: 'qty' }, h('button', { class: why ? '' : 'go', disabled: why ? 'disabled' : null, onclick: () => { doCraft(r); render(); } }, '만들기'))));
    }
    body.append(list);
  };
  render();
}

/* ================= 주사위 (추가 옵션) ================= */
function rollOpts(it) {
  it.opt = {};
  const keys = Object.keys(OPT);
  for (let i = 0; i < Math.min(3, Math.max(1, it.rar)); i++) {
    const k = pick(keys), o = OPT[k];
    it.opt[k] = (it.opt[k] || 0) + Math.round(rand(o.r[0], o.r[1]) + (o.lv ? o.lv * it.ilv : 0));
  }
}
function rollDice(id, it) {
  const U = USE[id]; if (!U || !U.dice || !takeItem('use', id, 1)) return null;
  let up = false;
  if (U.dice === 'rar' && it.rar < 4 && chance(0.1)) {
    const k = RAR[it.rar + 1].mul / RAR[it.rar].mul;
    for (const s in it.st) if (s !== 'spdP' && s !== 'crit') it.st[s] = Math.round(it.st[s] * k);
    it.rar++; it.slots++; up = true;
  }
  rollOpts(it);
  S.stat.dice++;
  sfx(up ? 'lvup' : 'magic'); burst(P.x, P.y - 60, up ? 40 : 18, up ? '#ffd36b' : '#9fe8cf', 340, 0.9);
  if (up) banner('등급이 올랐어요!', RAR[it.rar].name + ' ' + it.name);
  recalc(); save(); achSoon(); refreshQuestUI();
  return up;
}
function openDice(id) {
  const U = USE[id];
  const body = h('div');
  winFrame('dice', U.name, '굴릴 장비를 고르세요', body, {});
  let last = null;
  const render = () => {
    body.innerHTML = '';
    const n = countItem('use', id);
    body.append(h('div', { style: 'margin-bottom:8px;line-height:1.6' }, U.desc, h('br'), h('span', { style: 'color:var(--hanji-dim);font-size:13px' }, '남은 ' + U.name + ' ' + n + '개 · 일반 장비는 옵션 1줄, 희귀부터 등급만큼(최대 3줄) 굴려요')));
    const all = [...EQ_SLOTS.map(s2 => S.eq[s2]).filter(Boolean), ...S.inv.eq];
    if (!all.length) body.append(h('div', { style: 'color:var(--hanji-dim)' }, '굴릴 장비가 없어요'));
    const list = h('div', { class: 'shoplist' });
    for (const it of all) {
      const worn = S.eq[it.slot] === it;
      const opts = Object.keys(it.opt).map(k => OPT[k].name + ' +' + it.opt[k] + (OPT[k].unit || '')).join(', ') || '옵션 없음';
      list.append(h('div', { class: 'shopit', style: last === it ? 'outline:2px solid var(--gold)' : '' },
        h('img', { src: iconFor(it), alt: '' }),
        h('div', { class: 't', style: 'color:' + RAR[it.rar].col }, itemName(it) + (worn ? ' (착용 중)' : ''), h('small', { style: 'color:#9fe8cf' }, opts)),
        h('div', { class: 'qty' }, h('button', { disabled: n > 0 ? null : 'disabled', onclick: () => { last = it; rollDice(id, it); render(); } }, '굴리기'))));
    }
    body.append(list);
  };
  render();
}

/* ================= 상자 열기, 버프 음식 ================= */
function openBox(kind) {
  const lv = S.lv, grp = curGroup();
  const gear = rar => { const slot = pick(EQ_SLOTS); return makeEquip(slot, slot === 'wpn' ? lv : Math.max(1, lv - 1), rar, slot === 'wpn' ? (grp || null) : null); };
  sfx('coin'); burst(P.x, P.y - 60, 24, '#ffe08a', 320, 0.9);
  if (kind === 'daily') {
    giveCoins(irand(lv * 20, lv * 40) + 100);
    giveUse(HP_POTS[potTier()], 10);
    if (chance(0.35)) giveUse(pick(['s60w', 's60a']), 1);
    if (chance(0.3)) giveUse('dice', 1);
    if (chance(0.12)) giveEq(gear(1));
  } else if (kind === 'elite') {
    giveCoins(irand(lv * 30, lv * 50));
    if (chance(0.5)) giveUse(pick(['s60w', 's60a', 's100w', 's100a']), 1);
    if (chance(0.35)) giveUse('dice', 1);
    if (chance(0.06)) giveUse('dice2', 1);
    if (chance(0.6)) giveEq(gear(Math.max(1, rollRar(false))));
  } else if (kind === 'rare') giveEq(gear(1));
  else if (kind === 'hero') giveEq(gear(2));
}
function useItemX(id) {
  const U = USE[id]; if (!U) return false;
  if (U.dice) { openDice(id); return true; }
  if (U.box) {
    if (freeSlots('eq') < 1 || freeSlots('use') < 2) { notice('가방에 빈칸을 만들어 주세요'); sfx('deny'); return true; }
    if (!takeItem('use', id, 1)) return true;
    openBox(U.box); save(); return true;
  }
  if (U.buff) {
    if (!takeItem('use', id, 1)) return true;
    S.ibuf[id] = Math.max(S.ibuf[id] || 0, U.dur);
    recalc(); sfx('buff'); fxAdd({ kind: 'buffUp', x: P.x, y: P.y, col: U.col || '#ffe08a', dur: 0.9 });
    feed(U.name + ' · ' + U.desc, '#ffe08a'); save(); refreshSysHud(true);
    return true;
  }
  if (U.apreset) {
    if (S.apAuto || !apUsed()) { notice('되돌릴 능력치가 없어요 (자동 배분 중이면 필요 없어요)'); sfx('deny'); return true; }
    if (!takeItem('use', id, 1)) return true;
    apReset(); sfx('magic'); return true;
  }
  return false;
}

/* ================= 정예 몬스터, 콤보 ================= */
function spawnElite() {
  if (!G.W || !G.W.spawns.length || G.mobs.some(m => m.elite && !m.dead)) return;
  const s = pick(G.W.spawns), pl = s.plat;
  const x = clamp(P ? P.x + rand(-500, 500) : s.x, pl.x + 60, pl.x + pl.w - 60);
  const m = mkMob(s.mob, pl, x, 3);
  m.elite = 1; m.mhp = m.hp = m.mhp * 14; m.atk = m.baseAtk = Math.round(m.atk * 1.4); m.exp *= 14;
  m.def = Math.round(m.def * 1.3); m.h = Math.round(m.h * 1.45); m.wpx *= 1.45; m.appear = 0.8; m.aggro = 3;
  G.mobs.push(m);
  banner('정예 몬스터 출현!', '흑단약에 취한 ' + josa(m.d.name, '이', '가') + ' 나타났어요');
  chatSys('흑단약에 취한 정예 ' + josa(m.d.name, '이', '가') + ' 나타났어요');
  sfx('roar'); G.shake = Math.max(G.shake, 6);
}
function eliteLoot(m) {
  const x = m.x, y = m.y - m.h * 0.5;
  for (let i = 0; i < 5; i++) addDrop('coin', x, y, { n: irand(m.lv * 6, m.lv * 10) });
  addDrop('item', x, y, { item: { t: 'use', id: 'box_elite', n: 1 }, vy: -460 });
  if (chance(0.4)) addDrop('item', x, y, { item: makeEquip(pick(EQ_SLOTS), clamp(m.lv, 1, MAXLV), Math.max(1, rollRar(false)), curGroup() && chance(0.7) ? curGroup() : null) });
}
const comboMul = () => 1 + Math.min(G.combo ? G.combo.n : 0, 100) * 0.003;

/* ================= the hooks ================= */
/* called by killMob before the experience is given; returns the experience multiplier */
function onKill(m) {
  if (!S || !S.stat) return 1;
  G.combo = G.combo || { n: 0, t: 0 };
  G.combo.n = G.combo.t > 0 ? G.combo.n + 1 : 1; G.combo.t = 4; G.combo.pop = 0.3;
  if (G.combo.n > S.stat.combo) S.stat.combo = G.combo.n;
  if (!m.add) S.col[m.key] = (S.col[m.key] || 0) + 1;
  mission('kill', 1); mission('mob', 1, m.key); mission('combo', G.combo.n);
  if (m.elite) { S.stat.elite++; mission('elite', 1); eliteLoot(m); banner('정예 몬스터를 잡았어요!', '정예의 보따리를 주워요'); }
  if (m.boss) { S.stat.boss++; mission('boss', 1); }
  if (MAPS[G.map].type === 'field' && !m.elite && !m.add && !m.boss) {
    G.eliteK = (G.eliteK || 0) + 1;
    if (G.eliteK >= (G.eliteNext || 90)) { G.eliteK = 0; G.eliteNext = irand(70, 100); spawnElite(); }
  }
  achSoon();
  return (1 + bonusP('expP') / 100) * comboMul();
}
function onPotion() { if (!S || !S.stat) return; S.stat.potions++; mission('potion', 1); }
function onSkill() { if (!S || !S.stat) return; S.stat.skills++; mission('skill', 1); }
function onEnchant(ok) { if (!S || !S.stat) return; if (ok) S.stat.enchOk++; else S.stat.enchFail++; achSoon(); }
function onQuestDone() { if (!S || !S.stat) return; S.stat.quests++; mission('quest', 1); achSoon(); }
function onCoins(n) { if (!S || !S.stat) return; S.stat.coins += n; mission('coin', n); }
function onLevelUp() { if (!S) return; achSoon(); if (!S.apAuto) feed('능력치 +' + AP_PER_LV + ' · 능력치 창(H)에서 나눠 주세요', '#ffe08a'); refreshSysHud(true); }
function onDie() { if (!S) return; S.stat.deaths++; achSoon(); if (AUTO.on) { setAuto(false, true); } stopNav(); }
function onAdvance() { if (!S) return; if (!S.apAuto && apUsed()) { apReset(true); feed('전직 기념으로 능력치를 모두 되돌려 드렸어요 (H)', '#ffe08a'); } achSoon(); }
function onMapLoad() {
  G.eliteK = 0; G.eliteNext = irand(70, 100); G.combo = { n: 0, t: 0 };
  AUTO.tgt = null; AUTO.skip.clear(); AUTO.edge = null; NAV.info = null; NAV.t = 0;
  if (G.W) buildPGraph();
  if (G.pet && P) { G.pet.x = P.x - 50; G.pet.y = P.y; }
  achSoon();
}
function onCharStart() {
  AUTO.on = false; AUTO.pause = 0; NAV.q = null; NAV.info = null; G.pet = null;
  dailyCheck(); achSoon(); recalc();
  if (attReady() && S.q.q1) setTimeout(() => { if (G.mode === 'play' && !WIN && attReady()) openMission('att'); }, 1500);
  refreshSysHud(true);
}

/* ================= the per-frame part ================= */
function systemsTick(dt) {
  if (!S || !S.stat) return;
  autoTick(dt);
  autoPotion(dt);
  let ch = false;
  for (const id in S.ibuf) { S.ibuf[id] -= dt; if (S.ibuf[id] <= 0) { delete S.ibuf[id]; ch = true; feed(USE[id].name + ' 효과가 끝났어요', '#b3aa98'); } }
  if (ch) recalc();
  if (G.combo && G.combo.t > 0) { G.combo.t -= dt; if (G.combo.pop > 0) G.combo.pop -= dt; if (G.combo.t <= 0) G.combo.n = 0; }
  petTick(dt);
  SYS.dayT -= dt; if (SYS.dayT <= 0) { SYS.dayT = 30; if (!S.daily || S.daily.day !== todayStr()) dailyCheck(); }
  if (SYS.achT > 0) { SYS.achT -= dt; if (SYS.achT <= 0) achCheck(); }
  SYS.hudT -= dt; if (SYS.hudT <= 0) { SYS.hudT = 0.5; refreshSysHud(); }
}
const AUTO = { on: false, pause: 0, keys: new Set(), tgt: null, plan: 0, skip: new Set(), skipT: 0, jumpCd: 0, potT: 0, lastX: 0, stuckT: 0, wander: 1, climb: null, prefer: null, edge: null, sk: 0, idleMsg: 0 };
function autoPotion(dt) {
  AUTO.potT -= dt;
  if (AUTO.potT > 0 || !P || P.dead || G.mode !== 'play' || MAPS[G.map].type === 'town' || !S.opts) return;
  if (S.opts.autoHp && S.hp < ST.mhp * S.opts.autoHp / 100 && HP_POTS.some(x => hasItem('use', x))) { quaff('hp'); AUTO.potT = 0.7; return; }
  if (S.opts.autoMp && S.mp < ST.mmp * S.opts.autoMp / 100 && MP_POTS.some(x => hasItem('use', x))) { quaff('mp'); AUTO.potT = 0.7; }
}

/* ================= 삽살이 동료 ================= */
function petTick(dt) {
  if (!S.flags.pet || !P) { G.pet = null; return; }
  if (!G.pet) G.pet = { x: P.x - 50, y: P.y, face: 1, t: 0, moving: false, say: 0 };
  const p = G.pet; p.t += dt;
  const tx = P.x - P.face * 52, dx = tx - p.x, far = Math.abs(dx) > 220;
  const step = Math.min(Math.abs(dx), (far ? 900 : 270) * dt);
  p.x += Math.sign(dx) * step; p.moving = Math.abs(dx) > 6;
  p.face = p.moving ? Math.sign(dx) : P.face;
  p.y = lerp(p.y, P.climb ? P.y : P.y, Math.min(1, dt * 7));
  if (Math.abs(P.x - p.x) > 700 || Math.abs(P.y - p.y) > 420) { p.x = tx; p.y = P.y; }
  p.say -= dt;
}
function drawPet() {
  const p = G.pet; if (!p || !IMG.sapsal) return;
  const hop = p.moving ? -Math.abs(Math.sin(p.t * 12)) * 6 : -Math.abs(Math.sin(p.t * 2.2)) * 1.5;
  shadowAt(sx(p.x), sy(p.y) + 2, 15);
  drawSprite('sapsal', sx(p.x), sy(p.y) + hop, 40, p.face, {});
}

/* ================= 발판 사이 길 찾기 =================
   Platforms are one-way: you can jump up through them, drop down with ↓ + jump, or climb a rope. */
function buildPGraph() {
  const W = G.W, plats = W.plats, E = new Map();
  for (const p of plats) E.set(p, []);
  for (const a of plats) for (const b of plats) {
    if (a === b) continue;
    const lo = Math.max(a.x + 10, b.x + 18), hi = Math.min(a.x + a.w - 10, b.x + b.w - 18);
    if (hi - lo < 24) continue;
    if (b.y < a.y && a.y - b.y <= 138) E.get(a).push({ to: b, type: 'jump', lo, hi });
    if (b.y > a.y && !a.ground) {
      const mid = (lo + hi) / 2, below = surfaceBelow(plats.filter(q => q !== a), mid, a.y + 1);
      if (below === b) E.get(a).push({ to: b, type: 'drop', lo, hi });
    }
  }
  for (const r of W.ropes) {
    if (r.bot && E.has(r.bot)) E.get(r.bot).push({ to: r.top, type: 'up', x: r.x, r });
    if (r.top && E.has(r.top)) E.get(r.top).push({ to: r.bot, type: 'down', x: r.x, r });
  }
  W.pgraph = E;
}
function platStep(from, to) {
  const E = G.W.pgraph; if (!E || !from || !to || from === to) return null;
  const prev = new Map([[from, null]]), q = [from];
  while (q.length) {
    const a = q.shift(); if (a === to) break;
    for (const e of E.get(a) || []) if (!prev.has(e.to)) { prev.set(e.to, { a, e }); q.push(e.to); }
  }
  if (!prev.has(to)) return null;
  let n = to, first = null;
  while (prev.get(n)) { first = prev.get(n).e; n = prev.get(n).a; }
  return first;
}
const platAt = (x, y) => G.W.plats.find(p => Math.abs(p.y - y) < 4 && x >= p.x - 4 && x <= p.x + p.w + 4) || G.W.plats[0];
const mobPlat = m => m.plat || surfaceBelow(G.W.plats, m.x, m.y - 2);
function autoHold(k) { IN.held.add(k); AUTO.keys.add(k); }
function autoTap(k) { if (!IN.held.has(k)) IN.pressed.add(k); autoHold(k); }
function walkTo(x) { if (Math.abs(P.x - x) > 5) autoHold(x > P.x ? 'right' : 'left'); }
/* one step toward standing on plat at x; true once there */
function moveTo(x, plat) {
  if (P.climb) { autoHold(AUTO.climb || 'up'); return false; }
  if (!P.on) { if (AUTO.airX != null) walkTo(AUTO.airX); return false; }
  AUTO.airX = null;
  if (P.on === plat || (P.on.ground && plat.ground)) {
    const tx = clamp(x, plat.x + 8, plat.x + plat.w - 8);
    if (Math.abs(P.x - tx) <= 14) return true;
    walkTo(tx); return false;
  }
  const e = platStep(P.on, plat);
  if (!e) return null;
  doEdge(e);
  return false;
}
function doEdge(e) {
  AUTO.edge = e;
  if (e.type === 'jump' || e.type === 'drop') {
    const x = clamp(P.x, e.lo + 4, e.hi - 4);
    if (Math.abs(P.x - x) > 4) { walkTo(x); return; }
    if (AUTO.jumpCd > 0 || P.atkT > 0) return;
    if (e.type === 'drop') autoHold('down');
    autoTap('jump'); AUTO.jumpCd = 0.7; AUTO.airX = x;
    return;
  }
  if (Math.abs(P.x - e.x) > 7) { walkTo(e.x); return; }
  AUTO.climb = e.type === 'up' ? 'up' : 'down';
  autoHold(AUTO.climb);
}

/* ================= 자동 사냥 ================= */
function setAuto(on, quiet) {
  AUTO.on = !!on; AUTO.tgt = null; AUTO.pause = 0; AUTO.prefer = on ? AUTO.prefer : null;
  if (!on) AUTO.fromQ = null;
  if (!quiet) { notice(on ? '자동 사냥을 켰어요 · 방향키를 누르면 잠깐 멈춰요' : '자동 사냥을 껐어요'); sfx('click'); }
  for (const k of AUTO.keys) IN.held.delete(k); AUTO.keys.clear();
  refreshSysHud(true);
}
function autoNudge() { if (AUTO.on || NAV.q) AUTO.pause = 1.6; }
function autoTick(dt) {
  for (const k of AUTO.keys) IN.held.delete(k);
  AUTO.keys.clear();
  if (AUTO.jumpCd > 0) AUTO.jumpCd -= dt;
  if (AUTO.skipT > 0) { AUTO.skipT -= dt; if (AUTO.skipT <= 0) AUTO.skip.clear(); }
  if (!P || P.dead || G.mode !== 'play' || (!AUTO.on && !NAV.q)) return;
  if (G.busy || G.fade) return;
  if (IN.held.size) { AUTO.pause = 1.2; return; }
  if (AUTO.pause > 0) { AUTO.pause -= dt; return; }
  if (!P.climb) AUTO.climb = null;
  if (NAV.q) { navTick(dt); return; }
  if (AUTO.on && AUTO.fromQ === '_hunt') {
    const nm = nextMain();
    if (nm && qAvail(nm)) { AUTO.fromQ = null; notice('Lv.' + S.lv + ' · 다음 이야기가 열렸어요'); navToggle('_npc:' + nm.npc); return; }
  } else if (AUTO.on && AUTO.fromQ) {
    const q = QUEST[AUTO.fromQ];
    if (!q || !qOn(q)) AUTO.fromQ = null;
    else if (qReady(q)) { AUTO.fromQ = null; notice(q.name + ' 다 했어요 · 맡긴 사람에게 돌아가요'); navToggle(q.id); return; }
  }
  huntTick(dt);
}
function attackRange() {
  const spec = basicSpec();
  return spec.kind === 'proj' ? Math.min(spec.range || 420, 460) * 0.8 : (spec.w || 100) * 0.72;
}
function pickTarget() {
  let best = null, bs = 1e9;
  for (const m of targets()) {
    if (m.dead || m.appear > 0 || AUTO.skip.has(m)) continue;
    const mp = mobPlat(m), dx = Math.abs(m.x - P.x), dy = Math.abs(mp.y - P.y);
    let sc = dx + dy * 2.2 + (mp === P.on ? 0 : 260);
    if (AUTO.prefer && m.key === AUTO.prefer) sc -= 700;
    if (m.boss || m.elite) sc -= 250;
    if (sc < bs) { bs = sc; best = m; }
  }
  return best;
}
function autoFight(m) {
  const bar = hotbar();
  const ok = id => { const sk = SK[id], l = S.sk[id] || 0; return sk && l > 0 && skillOpen(sk) && !(P.cds[id] > 0) && S.mp >= skMp(sk, l); };
  for (let i = 0; i < bar.length; i++) {
    const id = bar[i], sk = SK[id]; if (!ok(id)) continue;
    if (sk.kind === 'buff' && !(P.buffs && P.buffs[id])) { autoHold('sk' + i); return; }
    if (sk.kind === 'heal' && S.hp < ST.mhp * 0.55) { autoHold('sk' + i); return; }
  }
  const atkKinds = ['melee', 'proj', 'aoe', 'mapwide', 'smite', 'pull', 'summon', 'acorn'];
  const list = [];
  for (let i = 0; i < bar.length; i++) if (ok(bar[i]) && atkKinds.includes(SK[bar[i]].kind)) list.push(i);
  if (list.length && S.mp > ST.mmp * 0.12) { AUTO.sk = (AUTO.sk + 1) % list.length; autoHold('sk' + list[AUTO.sk]); return; }
  autoHold('atk');
}
function huntTick(dt) {
  if (MAPS[G.map].type === 'town') { AUTO.idleMsg -= dt; if (AUTO.idleMsg <= 0) { AUTO.idleMsg = 20; notice('마을에서는 자동 사냥이 쉬어요 · 사냥터로 나가면 다시 움직여요'); } return; }
  AUTO.plan -= dt;
  const m0 = AUTO.tgt;
  if (AUTO.plan <= 0 || !m0 || m0.dead) { AUTO.tgt = pickTarget(); AUTO.plan = 0.4; }
  const m = AUTO.tgt;
  /* stuck: same spot for a while while trying to go somewhere */
  if (Math.abs(P.x - AUTO.lastX) > 3 || P.atkT > 0 || P.climb) { AUTO.lastX = P.x; AUTO.stuckT = 0; }
  else if ((AUTO.stuckT += dt) > 2.2) { AUTO.stuckT = 0; if (m) { AUTO.skip.add(m); AUTO.skipT = 6; } AUTO.tgt = null; AUTO.wander *= -1; if (P.on && !P.on.ground && chance(0.5)) { autoHold('down'); autoTap('jump'); } else autoTap('jump'); return; }
  if (P.climb) { autoHold(AUTO.climb || 'up'); return; }
  if (P.on) AUTO.airAtk = false;
  if (!P.on) {
    if (m && AUTO.airAtk) { const want = m.x >= P.x ? 1 : -1; if (P.face !== want && P.atkT <= 0) autoHold(want > 0 ? 'right' : 'left'); else autoFight(m); }
    else if (m) walkTo(m.x);
    return;
  }
  /* pick up what is lying close by when nothing is right next to us */
  const near = m && Math.abs(m.x - P.x) < 260 && mobPlat(m) === P.on;
  if (!near) {
    const d = G.drops.find(d => !d.gone && d.on === P.on && d.t > 0.5 && Math.abs(d.x - P.x) < 380 && !(d.kind === 'item' && d.item.t === 'eq' && freeSlots('eq') <= 0));
    if (d) { walkTo(d.x); return; }
  }
  if (!m) {
    const pl = P.on, lo = pl.ground ? 60 : pl.x + 24, hi = pl.ground ? G.W.w - 60 : pl.x + pl.w - 24;
    if (P.x < lo + 10) AUTO.wander = 1; else if (P.x > hi - 10) AUTO.wander = -1;
    autoHold(AUTO.wander > 0 ? 'right' : 'left');
    return;
  }
  /* a target that will not lose health (out of reach, shielded) gets dropped for a while */
  if (m === AUTO.watchM) {
    if (m.hp < AUTO.watchHp) { AUTO.watchHp = m.hp; AUTO.watchT = 0; }
    else if ((AUTO.watchT += dt) > 7) {
      AUTO.watchT = 0;
      if (m.boss) AUTO.jumpT = 6; /* a boss is never skipped: try hitting it from the air instead */
      else { AUTO.skip.add(m); AUTO.skipT = 8; AUTO.tgt = null; return; }
    }
  }
  else { AUTO.watchM = m; AUTO.watchHp = m.hp; AUTO.watchT = 0; }
  const mp = mobPlat(m);
  const same = mp === P.on || (Math.abs(mp.y - P.y) < 8 && m.x >= P.on.x && m.x <= P.on.x + P.on.w) || m.boss;
  if (!same) {
    const tx = clamp(m.x, mp.x + 20, mp.x + mp.w - 20);
    if (moveTo(tx, mp) === null) { AUTO.skip.add(m); AUTO.skipT = 6; AUTO.tgt = null; }
    return;
  }
  const dx = m.x - P.x, want = dx >= 0 ? 1 : -1;
  if (AUTO.jumpT > 0) AUTO.jumpT -= dt;
  /* something hovering above head height: jump and swing near the top of the jump */
  const high = (m.y - m.h * 0.4) < P.y - 115 || AUTO.jumpT > 0;
  if (high && Math.abs(dx) < attackRange() + 60) {
    if (P.face !== want && P.atkT <= 0) { autoHold(want > 0 ? 'right' : 'left'); return; }
    if (AUTO.jumpCd <= 0 && P.atkT <= 0) { autoTap('jump'); AUTO.jumpCd = 0.8; AUTO.airAtk = true; return; }
    autoFight(m); return;
  }
  if (Math.abs(dx) > attackRange()) { autoHold(want > 0 ? 'right' : 'left'); return; }
  if (P.face !== want && P.atkT <= 0) { autoHold(want > 0 ? 'right' : 'left'); return; }
  autoFight(m);
}

/* ================= 퀘스트 길 안내와 자동 이동 ================= */
const NAV = { q: null, info: null, t: 0 };
function mapGraph() {
  const adj = {};
  for (const id in MAPS) { adj[id] = []; for (const po of MAPS[id].portals || []) if (po.to && MAPS[po.to]) adj[id].push({ to: po.to, kind: 'portal', pid: po.id }); }
  if (S.flags.sotdae || S.coins >= 150) for (const a of TOWN_IDS) for (const b of TOWN_IDS) if (a !== b) adj[a].push({ to: b, kind: 'sotdae' });
  return adj;
}
function mapPath(from, goals) {
  if (goals.includes(from)) return [];
  const adj = mapGraph(), prev = { [from]: null }, q = [from];
  let hit = null;
  while (q.length && !hit) {
    const a = q.shift();
    /* walking edges first so a short walk beats a 솟대 flight */
    for (const e of adj[a].slice().sort((x, y) => (x.kind === 'sotdae') - (y.kind === 'sotdae'))) {
      if (e.to in prev) continue;
      prev[e.to] = { a, e }; q.push(e.to);
      if (goals.includes(e.to)) { hit = e.to; break; }
    }
  }
  if (!hit) return null;
  const path = []; let n = hit;
  while (prev[n]) { path.unshift(prev[n].e); n = prev[n].a; }
  return path;
}
/* the strongest monster you can comfortably hunt for coins */
function coinMob() {
  let best = null;
  for (const k in MOBS) if (MOBS[k].lv <= S.lv + 1 && mobMaps(k).length && (!best || MOBS[k].lv > MOBS[best].lv)) best = k;
  return best || 'meju';
}
function questGoal(q) {
  if (!q || !qOn(q)) return null;
  if (q.type === 'pay' && !qReady(q)) { const mk = coinMob(); return { kind: 'hunt', mob: mk, maps: mobMaps(mk) }; }
  if (q.type === 'item' && !qReady(q)) { const bk = Object.keys(BOSSES).find(k => BOSSES[k].quest === q.item); if (bk) return { kind: 'boss', boss: bk, maps: [bossMap(bk)] }; }
  if (q.type === 'adv' && !qReady(q)) { const ms = ['hanseok', 'hong', 'wolmyeong', 'jinin']; return { kind: 'npc', npcs: ms, maps: [...new Set(ms.flatMap(npcMaps))] }; }
  if (qReady(q) || ['talk', 'item', 'pay'].includes(q.type)) return { kind: 'npc', npcs: [q.end], maps: npcMaps(q.end) };
  if (q.type === 'kill') return { kind: 'hunt', mob: q.mob, maps: mobMaps(q.mob) };
  if (q.type === 'collect') {
    const mk = Object.keys(MOBS).find(k => MOBS[k].etc === q.item); if (mk) return { kind: 'hunt', mob: mk, maps: mobMaps(mk) };
    const bk = Object.keys(BOSSES).find(k => BOSSES[k].etc === q.item); if (bk) return { kind: 'boss', boss: bk, maps: [bossMap(bk)] };
  }
  if (q.type === 'boss') return { kind: 'boss', boss: q.boss, maps: [bossMap(q.boss)] };
  return null;
}
/* the next story quest nobody has taken yet */
function nextMain() { return QUESTS.find(q => q.main && !S.q[q.id]) || null; }
function navCompute() {
  let g;
  if (NAV.q === '_hunt') { const mk = coinMob(); g = { kind: 'hunt', mob: mk, maps: mobMaps(mk) }; }
  else if (String(NAV.q).startsWith('_npc:')) { const nid = NAV.q.slice(5); g = { kind: 'npc', npcs: [nid], maps: npcMaps(nid) }; }
  else {
    const q = QUEST[NAV.q];
    if (!q || !qOn(q)) return { err: '그 퀘스트는 이제 진행 중이 아니에요' };
    g = questGoal(q);
  }
  if (!g || !g.maps.length) return { err: '어디서든 할 수 있는 퀘스트예요' };
  const path = mapPath(G.map, g.maps);
  if (!path) return { err: '갈 수 있는 길을 못 찾았어요' };
  if (!path.length) return { goal: g, here: true };
  return { goal: g, step: path[0], dest: path[path.length - 1].to, hops: path.length };
}
function navToggle(qid) {
  if (NAV.q === qid) { stopNav(); notice('자동 이동을 멈췄어요'); return; }
  NAV.q = qid; NAV.info = null; NAV.t = 0; AUTO.pause = 0;
  const I = navCompute();
  if (I.err) { notice(I.err); NAV.q = null; return; }
  /* the tip about pausing is only worth saying the first few times */
  G.navTips = (G.navTips || 0) + 1;
  notice(I.here ? '이 지역에 있어요 · 자동으로 움직여요' : MAPS[I.dest].name + '까지 자동으로 가요' + (G.navTips <= 2 ? ' · 방향키를 누르면 잠깐 멈춰요' : ''));
  sfx('click'); refreshQuestUI();
}
function stopNav() { if (!NAV.q) return; NAV.q = null; NAV.info = null; for (const k of AUTO.keys) IN.held.delete(k); AUTO.keys.clear(); refreshQuestUI(); }
/* where the guide arrow points in this map */
function navPoint() {
  const I = NAV.info; if (!I || I.err || !G.W) return null;
  if (I.here) {
    if (I.goal.kind === 'npc') { const n = G.W.npcs.find(x => I.goal.npcs.includes(x.id)); return n ? { x: n.x, y: n.y, label: n.def.name, kind: 'npc', n } : null; }
    return null;
  }
  if (I.step.kind === 'portal') { const po = G.W.portals.find(p => p.id === I.step.pid); return po ? { x: po.x, y: po.y, label: MAPS[I.step.to].name, kind: 'portal', po } : null; }
  const ob = G.W.npcs.find(n => n.obj === 'sotdae'); return ob ? { x: ob.x, y: ob.y, label: '솟대 타고 ' + MAPS[I.step.to].name, kind: 'sotdae', to: I.step.to } : null;
}
function navTick(dt) {
  NAV.t -= dt;
  if (NAV.t <= 0 || !NAV.info) { NAV.info = navCompute(); NAV.t = 0.5; }
  const I = NAV.info;
  if (I.err) { notice(I.err); stopNav(); return; }
  if (I.here && I.goal.kind !== 'npc') {
    const g = I.goal; AUTO.fromQ = NAV.q; stopNav();
    AUTO.prefer = g.mob || g.boss || null; setAuto(true, true);
    notice('도착했어요 · 자동 사냥을 시작해요');
    return;
  }
  const pt = navPoint();
  if (!pt) { notice('길이 끊겼어요'); stopNav(); return; }
  const r = moveTo(pt.x + (pt.kind === 'npc' ? (P.x < pt.x ? -36 : 36) : 0), platAt(pt.x, pt.y));
  if (r === null) { notice('그쪽으로 가는 발판을 못 찾았어요'); stopNav(); return; }
  if (!r) return;
  if (pt.kind === 'portal') { usePortal(pt.po); NAV.info = null; NAV.t = 0.6; }
  else if (pt.kind === 'sotdae') {
    const here = TOWN_IDS.indexOf(G.map), cost = S.flags.sotdae ? 0 : 30 * Math.max(1, Math.abs(TOWN_IDS.indexOf(pt.to) - here));
    if (S.coins < cost) { notice('솟대 삯 ' + cost + '냥이 모자라요'); stopNav(); return; }
    S.coins -= cost; sfx('portal'); cloudPuff(P.x, P.y); goMap(pt.to, null, { spawn: true, at: 'sotdae' }); NAV.info = null; NAV.t = 0.6;
  } else { const n = pt.n; stopNav(); openNpc(n); }
}
function drawNav() {
  if (!NAV.q || !NAV.info || NAV.info.err || !P) return;
  const pt = navPoint(); if (!pt) return;
  const x = sx(pt.x), y = sy(pt.y) - (pt.kind === 'npc' ? 150 : 120), bob = Math.sin(G.t * 5) * 6;
  ctx.save();
  if (x > 30 && x < VW - 30 && y > 20 && y < VH) {
    ctx.fillStyle = '#ffe08a'; ctx.strokeStyle = '#8a3b25'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x - 14, y + bob); ctx.lineTo(x + 14, y + bob); ctx.lineTo(x, y + 20 + bob); ctx.closePath(); ctx.stroke(); ctx.fill();
    tag(x, y - 26 + bob, pt.label, '#ffe08a', 'rgba(122,46,40,0.92)');
  } else {
    const left = x <= 30, ex = left ? 26 : VW - 26, ey = clamp(sy(P.y) - 110, 90, VH - 90);
    ctx.fillStyle = '#ffe08a'; ctx.strokeStyle = '#8a3b25'; ctx.lineWidth = 3;
    const d = left ? -1 : 1, k = Math.sin(G.t * 6) * 4;
    ctx.beginPath(); ctx.moveTo(ex + d * (14 + k), ey); ctx.lineTo(ex - d * (6 - k), ey - 15); ctx.lineTo(ex - d * (6 - k), ey + 15); ctx.closePath(); ctx.stroke(); ctx.fill();
    ctx.font = `13px ${FONT_UI}`; const w = ctx.measureText(pt.label).width + 14;
    tag(left ? ex + 12 + w / 2 : ex - 12 - w / 2, ey + 18, pt.label, '#ffe08a', 'rgba(122,46,40,0.92)');
  }
  ctx.restore();
}

/* ================= drawing bits ================= */
function drawCombo() {
  const C = G.combo; if (!C || C.n < 3) return;
  const a = Math.min(1, C.t / 0.6), pop = C.pop > 0 ? 1 + C.pop * 0.8 : 1;
  ctx.save(); ctx.globalAlpha = a;
  const x = isTouch() ? VW / 2 : VW - 150, y = isTouch() ? VH * 0.26 : VH * 0.38;
  ctx.translate(x, y); ctx.scale(pop, pop);
  txt(C.n + ' 콤보', 0, 0, 30, C.n >= 100 ? '#ff8a5a' : C.n >= 50 ? '#ffd36b' : '#f4ecda', 'center', FONT_BRUSH, true);
  txt('경험치 +' + Math.round((comboMul() - 1) * 100) + '%', 0, 18, 12, '#9fe8cf', 'center', FONT_UI, true);
  ctx.restore();
}
function drawElite(m, x, y) {
  if (!m.elite || m.dead) return;
  const r = m.h * 0.62, a = 0.28 + Math.sin(G.t * 5) * 0.1;
  const gr = ctx.createRadialGradient(x, y - m.h * 0.45, 4, x, y - m.h * 0.45, r * 1.25);
  gr.addColorStop(0, `rgba(176,110,255,${a + 0.15})`); gr.addColorStop(1, 'rgba(176,110,255,0)');
  ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(x, y - m.h * 0.45, r, r * 1.15, 0, 0, TAU); ctx.fill();
  for (let i = 0; i < 4; i++) { const an = G.t * 2 + i * TAU / 4; ctx.fillStyle = 'rgba(210,170,255,0.8)'; ctx.beginPath(); ctx.arc(x + Math.cos(an) * r * 0.9, y - m.h * 0.45 + Math.sin(an) * r * 0.5, 3.5, 0, TAU); ctx.fill(); }
}

/* ================= HUD bits: menu dots, buff chips, the 자동 button ================= */
function refreshSysHud(force) {
  if (!S || !S.stat) return;
  const ms = dailyReady() + (attReady() ? 1 : 0) + colReady().length;
  const md = $('msDot'); if (md) { md.hidden = !ms; if (ms) md.textContent = String(ms); }
  const ad = $('apDot'); if (ad) { const f = apFree(); ad.hidden = !f; if (f) ad.textContent = String(f); }
  const bf = $('bufs');
  if (bf) {
    const ids = Object.keys(S.ibuf).filter(id => S.ibuf[id] > 0);
    const sig = ids.map(id => id + Math.ceil(S.ibuf[id] / 1)).join('|');
    if (force || bf.dataset.sig !== sig) {
      bf.dataset.sig = sig; bf.innerHTML = '';
      for (const id of ids) { const t = Math.ceil(S.ibuf[id]); bf.append(h('span', { style: 'border-color:' + (USE[id].col || '#ffe08a') }, (BUFF_SHORT[id] || USE[id].name) + ' ' + Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'))); }
    }
  }
  for (const b of document.querySelectorAll('.autoBtn')) b.classList.toggle('on', AUTO.on);
  if (WIN && WIN.name === 'mission' && force && WIN.rerender) WIN.rerender();
}
function autoButton(touch) {
  const b = h('button', { class: (touch ? '' : 'qs ') + 'autoBtn' + (AUTO.on ? ' on' : ''), title: '자동 사냥 (V)', onclick: e => { e.preventDefault(); audioOn(); setAuto(!AUTO.on); } },
    touch ? '자동' : [h('span', { class: 'k' }, 'V'), h('div', { class: 'ic', style: 'font-size:15px;font-family:var(--f-ui);background:rgba(212,87,59,.35)' }, '자동')]);
  b.addEventListener('pointerdown', e => e.stopPropagation());
  return b;
}

/* ================= windows: 임무, 능력치 ================= */
let msTab = 'daily';
function openMission(tab) {
  if (tab) msTab = tab;
  const body = h('div');
  const el = winFrame('mission', '임무', '일일 임무 · 업적과 칭호 · 도감 · 출석', body, {});
  el.style.width = 'min(620px,96vw)';
  WIN.rerender = () => renderMission(body);
  renderMission(body);
}
function renderMission(body) {
  body.innerHTML = '';
  const dots = { daily: dailyReady(), ach: 0, col: colReady().length, att: attReady() ? 1 : 0 };
  body.append(h('div', { class: 'tabs' }, ...[['daily', '일일 임무'], ['ach', '업적'], ['col', '도감'], ['att', '출석']].map(([k, n]) =>
    h('button', { class: msTab === k ? 'on' : '', onclick: () => { msTab = k; renderMission(body); } }, n + (dots[k] ? ' ●' : '')))));
  const R = () => renderMission(body);
  if (msTab === 'daily') {
    const D = S.daily;
    body.append(h('div', { class: 'hint' }, '매일 자정에 새 임무가 붙어요. 하나 마칠 때마다 경험치 ' + fmtN(dailyExp()) + ', 엽전 ' + fmtN(dailyCoins()) + '. 다섯 개 모두 마치면 상자를 하나 더 줘요.'));
    D.list.forEach((m, i) => {
      const done = m.c >= m.n;
      body.append(h('div', { class: 'qrow mrow' + (m.got ? ' got' : '') },
        h('div', { class: 't' }, dailyName(m), h('span', { class: 'mprog num' }, fmtN(m.c) + ' / ' + fmtN(m.n))),
        h('div', { class: 'pbar' }, h('i', { style: 'width:' + Math.round(m.c / m.n * 100) + '%' })),
        m.got ? h('div', { class: 'p' }, '보상 받음') : h('button', { class: 'btn' + (done ? ' red' : ''), disabled: done ? null : 'disabled', style: 'margin-top:6px;height:30px', onclick: () => { dailyClaim(i); R(); } }, done ? '보상 받기' : '진행 중')));
    });
    const allGot = D.list.every(m => m.got);
    body.append(h('div', { class: 'qrow', style: 'border-color:rgba(230,178,74,.5)' },
      h('div', { class: 't' }, '모두 마치면', h('span', { class: 'mprog' }, '일일 보상 상자 · 복 부적')),
      h('button', { class: 'btn' + (allGot && !D.all ? ' gold' : ''), disabled: allGot && !D.all ? null : 'disabled', style: 'margin-top:6px;height:30px', onclick: () => { dailyBonus(); R(); } }, D.all ? '받음' : allGot ? '받기' : D.list.filter(m => m.got).length + ' / 5')));
  } else if (msTab === 'ach') {
    const T = S.title && TITLES[S.title];
    body.append(h('div', { class: 'hint' }, '업적을 이루면 칭호가 생겨요. 칭호는 하나만 달 수 있고, 단 칭호의 능력치가 붙어요. 지금 칭호 · ', T ? h('b', { style: 'color:' + T.col }, T.name + ' (' + stText(T.st) + ')') : '없음'));
    const got = ACH.filter(a => S.ach[a.id]), not = ACH.filter(a => !S.ach[a.id]);
    for (const a of [...got, ...not]) {
      const has = !!S.ach[a.id], on = S.title === a.id;
      body.append(h('div', { class: 'qrow mrow' + (has ? '' : ' dim') },
        h('div', { class: 't' }, a.name, h('span', { class: 'mprog', style: 'color:' + a.t[1] }, '「' + a.t[0] + '」')),
        h('div', { class: 'd' }, a.desc + ' · ' + stText(a.t[2]) + (a.c ? ' · 엽전 ' + fmtN(a.c) : '')),
        has ? h('button', { class: 'btn' + (on ? '' : ' green'), style: 'margin-top:6px;height:30px', onclick: () => { setTitle(on ? null : a.id); R(); } }, on ? '칭호 떼기' : '칭호 달기') : null));
    }
  } else if (msTab === 'col') {
    const E = colEntries(), n = Object.keys(S.colGot).length;
    body.append(h('div', { class: 'hint' }, '몬스터를 50마리(우두머리는 한 번) 잡으면 도감에 등록할 수 있어요. 등록할 때마다 능력치가 영구히 붙고 사냥 경험치가 0.5%씩 늘어요. 등록 ' + n + ' / ' + E.length));
    const grid = h('div', { class: 'colgrid' });
    for (const e of E) {
      const k = S.col[e.key] || 0, need = colNeed(e), got = !!S.colGot[e.key], seen = k > 0;
      const th = seen ? mobThumb(e.key, e.boss) : '';
      grid.append(h('div', { class: 'colcard' + (got ? ' got' : '') + (seen ? '' : ' unseen') },
        th ? h('img', { src: th, alt: '' }) : h('div', { class: 'ph' }, seen ? e.d.name[0] : '?'),
        h('div', { class: 'nm' }, seen ? e.d.name : '???'),
        h('div', { class: 'lv' }, (e.boss ? '우두머리 · ' : '') + 'Lv.' + e.d.lv + ' · ' + Math.min(k, need) + '/' + need),
        h('div', { class: 'rw' }, stText(colReward(e))),
        got ? h('div', { class: 'ok' }, '등록됨') : k >= need ? h('button', { class: 'btn red', style: 'height:28px;padding:0 10px;margin-top:4px', onclick: () => { colClaim(e.key); R(); } }, '등록') : null));
    }
    body.append(grid);
  } else {
    const ready = attReady(), cyc = S.att.n % 7, full = !ready && S.att.n > 0 && cyc === 0, i = cyc;
    body.append(h('div', { class: 'hint' }, '하루에 한 번 출석 보상을 받아요. 7일째 보상을 받으면 다시 1일부터 시작해요. 지금까지 ' + S.stat.days + '일 출석'));
    const grid = h('div', { class: 'attgrid' });
    ATT.forEach((a, j) => {
      const done = full || j < cyc, today = ready && j === cyc;
      grid.append(h('div', { class: 'attcell' + (today ? ' today' : '') + (done ? ' done' : '') }, h('b', null, (j + 1) + '일'), h('span', null, a.label)));
    });
    body.append(grid, h('button', { class: 'btn ' + (ready ? 'red' : ''), disabled: ready ? null : 'disabled', style: 'margin-top:12px;width:100%;height:42px;font-size:16px', onclick: () => { attClaim(); R(); } }, ready ? (i + 1) + '일째 보상 받기' : '오늘은 받았어요 · 내일 또 와요'));
  }
}
function openStat() {
  const body = h('div');
  winFrame('stat', '능력치', S.name + ' · Lv.' + S.lv + ' ' + curJob().name, body, {});
  const render = () => {
    body.innerHTML = '';
    const a = apAlloc(), free = apFree(), main = mainStat();
    body.append(h('div', { class: 'aphead' },
      h('div', null, h('span', { style: 'color:var(--hanji-dim)' }, '남은 능력치 '), h('b', { class: 'num', style: 'font-size:22px;color:var(--gold)' }, String(free))),
      h('button', { class: 'btn ' + (S.apAuto ? 'green' : ''), onclick: () => { if (S.apAuto) apSetAuto(false); else ask('자동 배분으로 바꾸면 지금 나눈 능력치가 모두 주 능력치(' + AP_INFO[main].name + ')로 다시 모여요. 바꿀까요?', () => { apSetAuto(true); render(); }, '바꾸기'); render(); } }, S.apAuto ? '자동 배분 켜짐' : '자동 배분 꺼짐')));
    body.append(h('div', { class: 'hint' }, S.apAuto ? '레벨이 오를 때마다 받는 능력치 ' + AP_PER_LV + '를 주 능력치에 알아서 넣어요. 직접 나누고 싶으면 자동 배분을 꺼요.' : '레벨마다 능력치 ' + AP_PER_LV + '를 받아요. 지금 직업의 주 능력치는 ' + AP_INFO[main].name + '이에요. 잘못 나눴으면 능력치 되돌림 부적(상점)을 써요.'));
    for (const k of AP_KEYS) {
      const I = AP_INFO[k];
      body.append(h('div', { class: 'aprow' + (k === main ? ' main' : '') },
        h('div', { class: 'nm' }, I.name, k === main ? h('span', { class: 'tagm' }, '주') : null),
        h('div', { class: 'v num' }, String(a[k] || 0)),
        h('div', { class: 'ds' }, I.desc),
        S.apAuto ? null : h('div', { class: 'pl' },
          h('button', { disabled: free > 0 ? null : 'disabled', onclick: () => { apAdd(k, 1); render(); } }, '+1'),
          h('button', { disabled: free > 0 ? null : 'disabled', onclick: () => { apAdd(k, Math.min(free, 5)); render(); } }, '+5'))));
    }
    const sx2 = (l, v) => h('div', null, h('span', null, l), h('span', { class: 'num' }, v));
    body.append(h('div', { class: 'statgrid', style: 'margin-top:12px' },
      sx2('공격력', fmtN(ST.atk)), sx2('방어력', fmtN(ST.def)), sx2('최대 체력', fmtN(ST.mhp)), sx2('최대 기력', fmtN(ST.mmp)),
      sx2('치명타', ST.crit.toFixed(1) + '%'), sx2('이동 속도', Math.round(ST.spd * 100) + '%'),
      sx2('사냥 경험치', '+' + bonusP('expP').toFixed(1) + '%'), sx2('드롭', '+' + Math.round(bonusP('dropP')) + '%')));
    const T = S.title && TITLES[S.title], cb = colBonus();
    body.append(h('div', { class: 'hint', style: 'margin-top:10px' },
      '칭호 · ', T ? h('b', { style: 'color:' + T.col }, T.name + ' (' + stText(T.st) + ')') : '없음 (임무 창 업적에서 달아요)', h('br'),
      '도감 · ' + Object.keys(S.colGot).length + '칸 등록' + (Object.keys(cb).length ? ' (' + stText(cb) + ')' : ''), h('br'),
      '버프 · ' + (Object.keys(S.ibuf).map(id => USE[id].name).join(', ') || '없음')));
  };
  render();
}


/* ================= saving ================= */
const SAVE_KEY = 'pungryu-v1';
let SAVE = { chars: [], mute: false, musicOff: false, hideOthers: false }, CUR = -1, saveAt = 0;
function readSave() {
  try { const t = localStorage.getItem(SAVE_KEY); if (t) { const o = JSON.parse(t); if (o && Array.isArray(o.chars)) SAVE = Object.assign(SAVE, o); } } catch (e) { /* storage may be off */ }
  muted = !!SAVE.mute; musicOff = !!SAVE.musicOff;
}
function writeSave() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(SAVE)); } catch (e) { /* keep playing */ } }
function save(throttle) {
  if (!S || CUR < 0) return;
  if (P && G.W && !P.dead) { S.map = G.map; S.x = Math.round(P.x); S.y = Math.round(P.y); }
  const now = performance.now();
  if (throttle && now - saveAt < 3000) return;
  saveAt = now;
  SAVE.chars[CUR] = S; writeSave();
}
function migrate(c) {
  c.inv = c.inv || { eq: [], use: [], etc: [] };
  for (const k of ['eq', 'use', 'etc']) c.inv[k] = c.inv[k] || [];
  c.eq = c.eq || {}; for (const s of EQ_SLOTS) if (!(s in c.eq)) c.eq[s] = null;
  c.q = c.q || {}; c.flags = c.flags || {}; c.sk = c.sk || {}; c.visited = c.visited || {};
  if (!JOBS[c.job]) c.job = 'nagne';
  if (!MAPS[c.map]) c.map = 'dohwa';
  if (!c.look) c.look = { g: 'm', hs: 'sangtu', hc: 0, sk: 0, ey: 0 };
  if (!MAPS[c.home] || MAPS[c.home].type !== 'town') c.home = 'dohwa';
  for (const it of [...c.inv.eq, ...EQ_SLOTS.map(s2 => c.eq[s2]).filter(Boolean)]) { it.en = it.en || {}; if (it.slots == null) it.slots = RAR[it.rar] ? RAR[it.rar].slots : 5; }
  c.inv.use = c.inv.use.filter(x => USE[x.id]); c.inv.etc = c.inv.etc.filter(x => ETC[x.id]);
  for (const id in c.sk) if (!SK[id]) delete c.sk[id];
  c.sp = c.sp | 0; c.coins = c.coins | 0;
  return newSave(c);
}

/* ================= input ================= */
const IN = { held: new Set(), pressed: new Set() };
const KEYS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', KeyE: 'up', KeyC: 'down', KeyZ: 'atk', KeyX: 'jump', Space: 'jump', AltLeft: 'jump', AltRight: 'jump', KeyA: 'sk0', KeyS: 'sk1', KeyD: 'sk2', KeyF: 'sk3', KeyG: 'sk4', KeyQ: 'potH', KeyW: 'potM' };
const WIN_KEYS = { KeyI: 'inv', KeyK: 'skill', KeyL: 'quest', KeyM: 'map', KeyO: 'mission', KeyH: 'stat' };
const typing = () => { const a = document.activeElement; return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA'); };
window.addEventListener('keydown', e => {
  audioOn();
  if (typing()) {
    if (e.target.id === 'chatIn') { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); sendChat(); } else if (e.key === 'Escape') { $('chatbox').hidden = true; e.target.blur(); } }
    return;
  }
  if (G.mode !== 'play') return;
  if (e.code === 'KeyV') { e.preventDefault(); if (!e.repeat) setAuto(!AUTO.on); return; }
  const k = KEYS[e.code];
  if (k) { e.preventDefault(); if (k !== 'potH' && k !== 'potM') autoNudge(); if (!IN.held.has(k)) IN.pressed.add(k); IN.held.add(k); return; }
  if (WIN_KEYS[e.code]) { e.preventDefault(); toggleWin(WIN_KEYS[e.code]); return; }
  if (e.key === 'Enter') { e.preventDefault(); if (WIN && WIN.name === 'talk') return; openChat(); return; }
  if (e.key === 'Escape') { closeWin(); return; }
});
window.addEventListener('keyup', e => { const k = KEYS[e.code]; if (k) IN.held.delete(k); });
window.addEventListener('blur', () => { IN.held.clear(); });
for (const b of document.querySelectorAll('#dpad button')) bindTouch(b);
for (const b of document.querySelectorAll('#menu .mbtn')) b.addEventListener('click', () => { audioOn(); toggleWin(b.dataset.win); });
$('chatGo').addEventListener('click', sendChat);
$('reviveBtn').addEventListener('click', () => { audioOn(); revive(); });
cv.addEventListener('pointerdown', e => {
  audioOn();
  if (G.mode !== 'play' || !G.W) return;
  const r = cv.getBoundingClientRect();
  const wx = (e.clientX - r.left) / SCALE + G.camX, wy = (e.clientY - r.top) / SCALE + G.camY;
  for (const n of G.W.npcs) {
    if (Math.abs(wx - n.x) < 50 && wy > n.y - 130 && wy < n.y + 44) {
      if (Math.abs(P.x - n.x) < 700) openNpc(n); else notice('조금 더 가까이 가요');
      return;
    }
  }
});

/* ================= maps ================= */
function goMap(id, tp, opts) {
  G.fade = 1; $('fade').style.opacity = 1;
  G.busy = true;
  setTimeout(() => { loadMap(id, tp, opts || {}); $('fade').style.opacity = 0; G.busy = false; G.fade = 0; }, 260);
}
function loadMap(id, tp, opts) {
  closeWin();
  G.map = id; G.W = buildWorld(id);
  G.projs = []; G.fx = []; G.parts = []; G.nums = []; G.drops = []; G.echoes = []; TIMERS.length = 0;
  G.sums = G.sums.filter(s => !s.fixed);
  spawnAll();
  G.boss = MAPS[id].boss ? mkBoss(MAPS[id].boss) : null;
  if (G.boss) setTimeout(() => { if (G.boss && G.map === id) { banner(G.boss.d.name, G.boss.d.title); sfx('roar'); } }, 500);
  let x = G.W.spawnX, y = G.W.gy;
  if (tp) { const po = G.W.portals.find(p => p.id === tp); if (po) { x = po.x; y = po.y; } }
  else if (opts.at) { const ob = G.W.npcs.find(n => n.obj === opts.at); if (ob) x = clamp(ob.x + 90, 40, G.W.w - 40); }
  else if (!opts.spawn && opts.x != null && opts.y != null) { x = clamp(opts.x, 30, G.W.w - 30); y = clamp(opts.y, 0, G.W.gy); }
  placePlayer(x, y);
  P.safeT = 1.5;
  onMapLoad();
  P.climb = null; P.dash = null; P.leap = null; P.atkT = 0;
  updateCam(0, true);
  const fresh = !S.visited[id]; S.visited[id] = 1;
  G.mapTitle = MAPS[id].boss ? null : { name: MAPS[id].name, sub: MAPS[id].type === 'town' ? '마을 · 안전한 곳' : MAPS[id].lvl, t: 0 };
  $('hMap').textContent = MAPS[id].name; $('hArea').textContent = MAPS[id].type === 'town' ? '마을' : MAPS[id].lvl;
  if (fresh && MAPS[id].type === 'town' && id !== 'dohwa') chatSys(MAPS[id].name + '에 처음 왔어요. 장승에 손을 얹으면 여기서 다시 일어나요');
  musicPlay(MAPS[id].music);
  GHOSTS.clear(); netNow(); refreshQuestUI(); save();
}
function usePortal(po) {
  if (G.fade) return;
  sfx('portal');
  goMap(po.to, po.tp);
}
function updateCam(dt, snap) {
  const W = G.W; if (!W) return;
  if (P && (snap || P.on || P.climb || G.camY0 == null || P.y > G.camY0 + 24 || P.y < G.camY0 - 240)) G.camY0 = P.y;
  let tx = P ? P.x - VW / 2 + P.face * 50 : G.camX, ty = P ? G.camY0 - VH * 0.62 : G.camY;
  tx = W.w <= VW ? (W.w - VW) / 2 : clamp(tx, 0, W.w - VW);
  ty = W.h <= VH ? W.h - VH : clamp(ty, 0, W.h - VH);
  if (snap) { G.camX = tx; G.camY = ty; }
  else { G.camX = lerp(G.camX, tx, Math.min(1, dt * 6)); G.camY = lerp(G.camY, ty, Math.min(1, dt * 4)); }
}

/* ================= the player each frame ================= */
function updatePlayer(dt) {
  const W = G.W;
  for (const k of ['inv', 'hitT', 'flash', 'atkT', 'castT', 'sayT', 'lvT', 'climbCd', 'landT', 'safeT']) if (P[k] > 0) P[k] -= dt;
  const buf = P.buf || (P.buf = {});
  for (const k in buf) if (buf[k] > 0) buf[k] -= dt;
  if (P.dead) {
    P.pose = 'dead'; P.deadT += dt;
    if (!P.on) { P.vy = Math.min(P.vy + GRAV * dt, MAXFALL); P.y += P.vy * dt; const s = surfaceBelow(W.plats, P.x, P.y - P.vy * dt - 1); if (P.y >= s.y) { P.y = s.y; P.on = s; } }
    return;
  }
  const busy = G.busy || G.fade;
  const has = k => !busy && IN.held.has(k), hit = k => !busy && IN.pressed.has(k);
  const dir = (has('right') ? 1 : 0) - (has('left') ? 1 : 0);
  /* who or what is near */
  G.nearPortal = null; G.near = null;
  if (P.on && !P.climb) {
    for (const po of W.portals) if (Math.abs(P.x - po.x) < 46 && Math.abs(P.y - po.y) < 8) G.nearPortal = po;
    let bd = 1e9;
    for (const n of W.npcs) { const d = Math.abs(P.x - n.x); if (d < 80 && Math.abs(P.y - n.y) < 60 && d < bd) { bd = d; G.near = n; } }
  }
  if (hit('up') && !P.climb) {
    if (G.nearPortal) { usePortal(G.nearPortal); return; }
    if (G.near) { IN.held.delete('up'); openNpc(G.near); return; }
  }
  if (hit('potH')) quaff('hp');
  if (hit('potM')) quaff('mp');
  /* on a rope */
  if (P.climb) {
    const r = P.climb; P.x = r.x; P.vx = 0; P.vy = 0; P.on = null; P.jumps = 0;
    const up = has('up'), down = has('down');
    P.pose = 'climb'; P.climbing = up || down;
    if (up) P.y -= CLIMB * dt; if (down) P.y += CLIMB * dt;
    if ((up || down) && Math.random() < dt * 5) sfx('rope');
    if (P.y <= r.y1) { P.y = r.y1; P.climb = null; P.on = r.top; P.pose = 'stand'; }
    else if (P.y >= r.y2) { P.y = r.y2; P.climb = null; P.on = r.bot; P.pose = 'stand'; }
    else if (hit('jump') && dir) { P.climb = null; P.vx = dir * WALK * ST.spd * 0.85; P.vy = -JUMP_V * 0.55; P.face = dir; P.climbCd = 0.3; sfx('jump'); }
    if (!P.climb) return;
    return;
  }
  /* grabbing a rope */
  if (P.climbCd <= 0 && P.atkT <= 0 && !P.dash && !P.leap) {
    if (has('up') && !G.nearPortal && !G.near) { const r = ropeAt(P.x, P.y - PH, P.y); if (r && !(P.on && P.on === r.top)) { P.climb = r; P.x = r.x; P.on = null; P.y = Math.min(P.y, r.y2 - 2); return; } }
    if (has('down') && P.on && !has('jump')) { const r = ropeFromTop(); if (r) { P.climb = r; P.x = r.x; P.on = null; P.y = r.y1 + 6; return; } }
  }
  /* fighting: a held key keeps swinging, a quick tap is remembered for a moment */
  const want = k => has(k) || (!busy && buf[k] > 0);
  if (want('atk') && basicAttack()) buf.atk = 0;
  for (let i = 0; i < 5; i++) if (want('sk' + i) && useSkill(i)) buf['sk' + i] = 0;
  /* moving */
  const spd = WALK * ST.spd;
  const acting = P.atkT > 0;
  if (P.on) {
    if (P.dash) { /* the dash moves you */ }
    else if (P.hitT > 0) P.vx *= 0.9;
    else if (acting) P.vx = 0;
    else P.vx = dir * spd;
    if (dir && !acting && !P.dash) P.face = dir;
  } else if (!P.dash) {
    if (dir) {
      const cap = Math.max(spd * 1.05, Math.abs(P.vx));
      P.vx = clamp(P.vx + dir * AIR_ACC * dt, -cap, cap);
      if (Math.abs(P.vx) > spd * 1.05) P.vx *= 1 - dt * 0.6;
      if (!acting) P.face = dir;
    } else P.vx *= 1 - dt * 1.2;
  }
  /* a jump pressed a moment before landing still happens, and so does one pressed just after walking off an edge */
  if (P.on) P.coyote = 0.09; else if (P.coyote > 0) P.coyote -= dt;
  if (want('jump') && !P.dash) {
    if (P.on && has('down') && !P.on.ground) { P.dropP = P.on; P.dropT = 0.3; P.on = null; P.vy = 60; buf.jump = 0; }
    else if ((P.on || P.coyote > 0) && !acting) { P.vy = -JUMP_V; P.on = null; P.jumps = 0; P.coyote = 0; buf.jump = 0; sfx('jump'); }
    else if (!P.on && ST.dj && P.jumps === 0 && hit('jump')) { buf.jump = 0;
      const mpc = 3; if (S.mp >= mpc) { S.mp -= mpc; P.jumps = 1; P.vy = -430; P.vx = P.face * 600; sfx('jump'); puff(P.x - P.face * 20, P.y - 30, '#cfe0ff', 10); }
    }
  }
  if (!P.on && !P.dash) P.vy = Math.min(P.vy + GRAV * dt, MAXFALL);
  const py = P.y;
  if (!P.dash) P.x += P.vx * dt;
  if (!P.on) P.y += P.vy * dt;
  if (P.on) {
    if (!P.on.ground && (P.x < P.on.x - 2 || P.x > P.on.x + P.on.w + 2)) { P.on = null; P.vy = 0; }
    else P.y = P.on.y;
  }
  if (!P.on && P.vy >= 0) {
    let best = null;
    for (const p of W.plats) {
      if (P.dropT > 0 && p === P.dropP) continue;
      if (P.x >= p.x - 2 && P.x <= p.x + p.w + 2 && py <= p.y + 1 && P.y >= p.y && (!best || p.y < best.y)) best = p;
    }
    if (best) { const fall = P.vy; P.y = best.y; P.vy = 0; P.on = best; P.jumps = 0; if (fall > 400) P.landT = 0.16; if (fall > 700) sfx('land'); if (P.leap) leapLand(); }
  }
  if (P.dropT > 0) P.dropT -= dt;
  P.x = clamp(P.x, 16, W.w - 16);
  if (P.y > W.gy) { P.y = W.gy; P.on = W.plats[0]; P.vy = 0; }
  /* pose */
  if (P.hitT > 0) P.pose = 'hit';
  else if (P.atkT > 0) P.pose = P.pose === 'cast' ? 'cast' : 'atk';
  else if (!P.on) P.pose = 'jump';
  else if (Math.abs(P.vx) > 5) P.pose = 'walk';
  else P.pose = 'stand';
  if (P.pose === 'walk') P.walkT += dt * ST.spd; else P.walkT = 0;
}

/* ================= world tick ================= */
function updateWorld(dt) {
  for (const m of G.mobs) updateMob(m, dt);
  if (G.boss) updateBoss(G.boss, dt);
  /* the fallen leave, and come back later */
  for (const m of G.mobs) if (m.dead && m.dieT > 0.7) m.gone = true;
  G.mobs = G.mobs.filter(m => !m.gone);
  for (const s of G.W.spawns) {
    if (s.alive && !s.alive.dead) continue;
    s.t += dt;
    if (s.t > 7) {
      const x = clamp(s.x + rand(-80, 80), s.plat.x + 40, s.plat.x + s.plat.w - 40);
      if (P && Math.abs(P.x - x) < 90 && Math.abs(P.y - s.plat.y) < 40) continue;
      s.alive = mkMob(s.mob, s.plat, x); s.alive.spawn = s; s.alive.appear = 0.6; s.t = 0; G.mobs.push(s.alive);
    }
  }
  if (G.boss && G.boss.dead && G.boss.dieT > 1.2) {
    G.boss = null; G.bossBack = G.t + 45;
    chatSys('우두머리의 기운이 다시 모이고 있어요. 잠시 뒤에 다시 나타나요');
  }
  if (!G.boss && MAPS[G.map].boss && G.bossBack && G.t > G.bossBack) { G.bossBack = 0; G.boss = mkBoss(MAPS[G.map].boss); banner(G.boss.d.name, G.boss.d.title); sfx('roar'); }
}

/* ================= drawing the drops and the minimap ================= */
const ICON_IMG = {};
function iconImg(it) { const u = iconFor(it); if (!ICON_IMG[u]) { const im = new Image(); im.src = u; ICON_IMG[u] = im; } return ICON_IMG[u]; }
function drawDrops() {
  for (const d of G.drops) {
    const x = sx(d.x), y = sy(d.y) - 14 - (d.on ? Math.sin(d.bob * 3) * 3 : 0);
    if (x < -40 || x > VW + 40) continue;
    const fade = d.t > 80 && !d.keep ? (90 - d.t) / 10 : 1;
    ctx.globalAlpha = fade;
    if (d.kind === 'coin') {
      const big = d.n > 100;
      ctx.fillStyle = '#c98a1e'; ctx.beginPath(); ctx.arc(x, y, big ? 13 : 10, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffd36b'; ctx.beginPath(); ctx.arc(x - 1, y - 1, big ? 11 : 8.5, 0, TAU); ctx.fill();
      ctx.fillStyle = '#8a5a10'; ctx.fillRect(x - 3.5, y - 3.5, 7, 7);
      if (big) { ctx.fillStyle = '#c98a1e'; ctx.beginPath(); ctx.arc(x + 9, y + 5, 8, 0, TAU); ctx.fill(); ctx.fillStyle = '#ffd36b'; ctx.beginPath(); ctx.arc(x + 8, y + 4, 6.5, 0, TAU); ctx.fill(); }
    } else {
      const it = d.item;
      if (it.t === 'eq' && it.rar >= 2) { ctx.fillStyle = hexA(RAR[it.rar].col, 0.3 + Math.sin(G.t * 4) * 0.1); ctx.beginPath(); ctx.arc(x, y, 22, 0, TAU); ctx.fill(); }
      if (it.t === 'etc' && ETC[it.id].quest) { ctx.fillStyle = hexA('#ffe08a', 0.35 + Math.sin(G.t * 5) * 0.15); ctx.beginPath(); ctx.arc(x, y, 26, 0, TAU); ctx.fill(); }
      const im = iconImg(it); if (im.complete) ctx.drawImage(im, x - 16, y - 16, 32, 32);
    }
    ctx.globalAlpha = 1;
  }
}
let miniT = 0;
function drawMini(dt) {
  miniT -= dt; if (miniT > 0) return; miniT = 0.1;
  const c = $('mini'), g = c.getContext('2d'), W = G.W;
  const mw = c.width, sxm = mw / W.w, mh = Math.round(clamp(W.h * sxm * 1.9, mw < 200 ? 44 : 60, mw < 200 ? 72 : 110)), sym = mh / W.h;
  if (c.height !== mh) c.height = mh;
  g.clearRect(0, 0, mw, mh); g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, 0, mw, mh);
  g.strokeStyle = 'rgba(244,236,218,0.55)'; g.lineWidth = 2;
  for (const p of W.plats) { g.beginPath(); g.moveTo(p.x * sxm, p.y * sym); g.lineTo((p.x + p.w) * sxm, p.y * sym); g.stroke(); }
  g.strokeStyle = 'rgba(200,160,100,0.6)'; g.lineWidth = 1;
  for (const r of W.ropes) { g.beginPath(); g.moveTo(r.x * sxm, r.y1 * sym); g.lineTo(r.x * sxm, r.y2 * sym); g.stroke(); }
  const dot = (x, y, col, r) => { g.fillStyle = col; g.beginPath(); g.arc(x * sxm, y * sym, r, 0, TAU); g.fill(); };
  for (const po of W.portals) dot(po.x, po.y - 6, '#7fd0ff', 3.5);
  for (const n of W.npcs) dot(n.x, n.y - 6, '#7fe0a0', 3);
  for (const gh of GHOSTS.values()) dot(gh.x, gh.y - 6, '#bfe0ff', 3);
  if (G.boss && !G.boss.dead) dot(G.boss.x, G.boss.y - 10, '#ff6a6a', 5);
  if (P) dot(P.x, P.y - 6, '#ffe08a', 4);
}
function drawMapTitle(dt) {
  const M = G.mapTitle; if (!M || G.banner) return;
  M.t += dt; if (M.t > 2.4) { G.mapTitle = null; return; }
  const a = M.t < 0.3 ? M.t / 0.3 : M.t > 1.8 ? (2.4 - M.t) / 0.6 : 1;
  ctx.globalAlpha = a;
  txt(M.name, VW / 2, VH * 0.15, 44, '#f4ecda', 'center', FONT_BRUSH, true);
  txt(M.sub, VW / 2, VH * 0.15 + 26, 14, '#e6b24a', 'center', FONT_UI, true);
  ctx.globalAlpha = 1;
}

/* ================= starting and leaving ================= */
function startChar(i) {
  S = migrate(SAVE.chars[i]); CUR = i;
  P = mkPlayer(0, 0); P.buffs = {}; P.cds = {};
  recalc();
  if (!(S.hp > 0) || S.hp > ST.mhp) S.hp = ST.mhp; if (!(S.mp >= 0) || S.mp > ST.mmp) S.mp = ST.mmp;
  $('title').hidden = true;
  for (const id of ['status', 'mapbox', 'menu', 'expbar']) $(id).hidden = false;
  $('quick').hidden = isTouch(); $('pad').hidden = !isTouch(); HUD.bar = null;
  G.mode = 'play'; G.sums = [];
  loadMap(S.map, null, { x: S.x, y: S.y, spawn: S.x == null });
  refreshHud(true); refreshQuestUI(); onCharStart();
  if (!S.q.q1) setTimeout(() => { if (G.mode === 'play' && G.map === 'dohwa' && !WIN) { const n = G.W.npcs.find(x => x.id === 'jumo'); if (n) openNpc(n); } }, 1100);
  netNow();
}
function toTitle() {
  save(); netLeave();
  G.mode = 'title'; S = null; P = null; CUR = -1;
  for (const id of ['status', 'mapbox', 'menu', 'expbar', 'quick', 'pad', 'chatbox']) $(id).hidden = true;
  $('tracker').innerHTML = '';
  $('title').hidden = false; renderTitle();
  titleWorld();
}
function titleWorld() {
  G.map = 'dohwa'; G.W = buildWorld('dohwa'); G.mobs = []; G.boss = null; G.drops = []; G.projs = []; G.fx = []; G.sums = [];
  musicPlay('peach');
  G.camX = 0; G.camY = G.W.h - VH;
}

/* ================= the loop ================= */
let last = 0, hudT = 0, FROZEN = false;
function frame(ts) {
  const dt = Math.min(0.033, Math.max(0.001, (ts - last) / 1000 || 0.016)); last = ts;
  if (!FROZEN) {
    try { tick(dt); draw(dt); musicTick(); } catch (e) { console.error(e); }
    IN.pressed.clear();
  }
  requestAnimationFrame(frame);
}
/* key taps are remembered for a moment, so a press made during a hit-stop or a swing still counts */
const BUF_KEYS = ['jump', 'atk', 'sk0', 'sk1', 'sk2', 'sk3', 'sk4'];
function bufferInput() {
  if (!P) return;
  const b = P.buf || (P.buf = {});
  for (const k of BUF_KEYS) { if (IN.pressed.has(k)) b[k] = 0.16; }
}
/* tests step the world by hand: FROZEN stops the clock, stepFrames moves it */
function stepFrames(n, dt, fast) { dt = dt || 1 / 60; for (let i = 0; i < n; i++) { tick(dt); if (!fast || i === n - 1) draw(dt); IN.pressed.clear(); } }
function tick(dt) {
  G.t += dt;
  if (G.mode !== 'play') {
    if (G.W) { G.camX = (Math.sin(G.t * 0.05) * 0.5 + 0.5) * Math.max(0, G.W.w - VW); G.camY = G.W.h - VH; }
    updateParts(dt); return;
  }
  if (G.hsCd > 0) G.hsCd -= dt;
  if (G.hurtT > 0) G.hurtT -= dt;
  bufferInput();
  if (G.hitstop > 0) {
    G.hitstop -= dt;
    if (G.shake > 0) G.shake = Math.max(0, G.shake - dt * 30);
    return;
  }
  updateTimers(dt);
  systemsTick(dt);
  updatePlayer(dt);
  updateMoves(dt);
  updateBuffs(dt);
  updateWorld(dt);
  updateProjs(dt);
  updateSummons(dt);
  updateEchoes(dt);
  updateDrops(dt);
  updateFx(dt); updateParts(dt); updateNums(dt);
  syncGhosts(dt);
  updateCam(dt);
  if (G.shake > 0) G.shake = Math.max(0, G.shake - dt * 30);
  netTick();
  hudT -= dt; if (hudT <= 0) { hudT = 0.05; refreshHud(); }
  S.play += dt;
  save(true);
}
function draw(dt) {
  ctx.setTransform(DPR * SCALE, 0, 0, DPR * SCALE, 0, 0);
  if (!G.W) { ctx.fillStyle = '#0e0c14'; ctx.fillRect(0, 0, VW, VH); return; }
  const shx = G.shake > 0 ? rand(-G.shake, G.shake) : 0, shy = G.shake > 0 ? rand(-G.shake, G.shake) * 0.6 : 0;
  drawBackground();
  ctx.save(); ctx.translate(shx, shy);
  drawProps(true);
  drawPlats();
  drawRopes();
  drawPortals();
  drawProps(false);
  drawNpcs();
  drawDrops();
  if (G.mode === 'play') {
    drawMobs();
    drawGhosts();
    drawSums();
    drawPlayer();
    drawProjs();
    drawFx();
    drawNav();
  }
  drawParts();
  drawNums();
  ctx.restore();
  drawWeather();
  if (G.mode === 'play' && G.hurtT > 0) {
    const a = G.hurtT / 0.35 * 0.42, gr = ctx.createRadialGradient(VW / 2, VH / 2, Math.min(VW, VH) * 0.35, VW / 2, VH / 2, Math.max(VW, VH) * 0.72);
    gr.addColorStop(0, 'rgba(190,20,20,0)'); gr.addColorStop(1, `rgba(190,20,20,${a})`); ctx.fillStyle = gr; ctx.fillRect(0, 0, VW, VH);
  }
  if (G.mode === 'play') { drawBossBar(); drawCombo(); drawBanner(dt); drawMapTitle(dt); drawMini(dt); }
}

/* ================= boot ================= */
function boot() {
  readSave();
  resize();
  window.addEventListener('resize', resize);
  titleWorld();
  renderTitle();
  netInit();
  requestAnimationFrame(t => { last = t; requestAnimationFrame(frame); });
  window.addEventListener('beforeunload', () => save());
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
}
if (location.hash.indexOf('debug') >= 0) window.__dbg = new Proxy({}, { get: (t, k) => typeof k === 'string' ? eval(k) : undefined, set: (t, k, v) => { window.__dbgV = v; eval(k + ' = window.__dbgV'); return true; } });
loadSprites(() => {
  const go = () => boot();
  if (document.fonts && document.fonts.load) Promise.race([Promise.all([document.fonts.load(`20px ${FONT_BRUSH}`), document.fonts.load(`20px ${FONT_UI}`)]), new Promise(r => setTimeout(r, 1500))]).then(go, go);
  else go();
});
})();

