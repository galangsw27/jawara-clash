import { Bot, BOT_LEVELS, type BotLevel } from '@jawara/bot';
import {
  advance, cloneState, createMatch, FIGHTER_IDS, FIGHTERS, INPUT, isFree, MATCH_TICKS, pickupDistance, selfTestHash, SELF_TEST_HASH,
  START_STOCKS, timerSeconds, type FighterId, type GameState, type SimEvent,
} from '@jawara/sim';
import { sound } from './audio.ts';
import { createRoom, GIVE_UP_SECONDS, HOSTED, Online, roomFromUrl, roomUrl, type EndReason, type RoomView } from './online.ts';
import { bindTouch, inputMode, listenKeyboard, pads } from './input.ts';
import { FACE_URL, loadAssets, PORTRAIT_URL } from './render/assets.ts';
import { Scene } from './render/scene.ts';
import { ROSTER } from './roster.ts';
import { afterMatch, save, store } from './save.ts';
import { Tutorial } from './tutorial.ts';

type Mode = 'demo' | 'bot' | 'train' | 'local' | 'online';
declare global {
  /** Dari vite.config.ts, hanya di versi online: muat ulang halaman paling banyak dua kali. */
  interface Window { bootRetry?: (done?: boolean) => boolean }
}
type Screen = 'loading' | 'menu' | 'select' | 'controls' | 'fight' | 'paused' | 'result' | 'wait' | 'notice';
const TICK = 1 / 60;
const KO_LINES = ['KO!', 'PULANG!', 'KENA MENTAL!', 'PARKIR DI LUAR!'];
const LEVEL_NAME: Record<BotLevel | 'train', string> = { santai: 'Santai', jago: 'Jago', jawara: 'Jawara', train: 'Latihan' };

const $ = <T extends HTMLElement = HTMLElement>(sel: string): T => document.querySelector<T>(sel)!;
const stage = $('#stage');
const scene = new Scene();

interface Match {
  mode: Mode; ids: [FighterId, FighterId]; level: BotLevel; state: GameState; prev: GameState;
  bots: [Bot | null, Bot | null]; tutorial: Tutorial | null; dealt: [number, number]; endTicks: number;
  /** Pemain di perangkat ini: 1 hanya saat main online sebagai tamu. */
  me: 0 | 1;
  /** Online: hasil sudah pasti di klien ini. */
  done: boolean; wo: boolean; claimedAt: number; fixing: boolean;
}
let match: Match;
let screen: Screen = 'loading';
let acc = 0;
let lastCount = 0;
let rotated = false;
const seed = (): number => (crypto.getRandomValues(new Uint32Array(1))[0] >>> 0) || 1;
const other = (id: FighterId): FighterId => {
  const rest = FIGHTER_IDS.filter((f) => f !== id);
  return rest[Math.floor(Math.random() * rest.length)];
};

// ---------- Panggung ----------
function layout(): void {
  const W = innerWidth;
  const H = innerHeight;
  const touch = matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).has('touch');
  // HP tegak: panggung diputar, jadi tetap bisa main walau kunci rotasi aktif
  rotated = touch && H > W;
  let w = rotated ? H : W;
  let h = rotated ? W : H;
  if (!rotated) h = Math.min(h, w / 1.25);
  w = Math.max(w, 320);
  stage.classList.toggle('touch', touch);
  stage.classList.toggle('rot', rotated);
  stage.style.width = `${w}px`;
  stage.style.height = `${h}px`;
  stage.style.transform = rotated ? `translateX(${W}px) rotate(90deg)` : `translateY(${(H - h) / 2}px)`;
  scene.resize(w, h);
}
const toStage = (e: PointerEvent): { x: number; y: number } => {
  if (rotated) return { x: e.clientY, y: innerWidth - e.clientX };
  const r = stage.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
};

function show(next: Screen): void {
  screen = next;
  stage.dataset.screen = next;
  inputMode.active = next === 'fight';
  pads.forEach((p) => p.clear());
  sound.playing = next === 'fight';
}

// ---------- Match ----------
function start(mode: Mode, ids: [FighterId, FighterId], level: BotLevel = save.level, s: GameState = createMatch({ p1: ids[0], p2: ids[1], seed: seed() })): void {
  const me = mode === 'online' ? online!.seat : 0;
  const tutorial = mode === 'bot' && !save.tutorialDone ? new Tutorial() : null;
  match = {
    mode, ids, level, state: s, prev: cloneState(s), tutorial, dealt: [0, 0], endTicks: 0, me, done: false, wo: false, claimedAt: 0, fixing: false,
    bots: [mode === 'demo' ? new Bot(0, 'jago', seed()) : null, mode === 'local' || mode === 'train' || mode === 'online' ? null : new Bot(1, mode === 'demo' ? 'jago' : level, seed())],
  };
  acc = 0;
  lastCount = 0;
  inputMode.local2p = mode === 'local';
  slide = [[0, 0], [0, 0]];
  $('#waitmsg').className = '';
  scene.setMatch(ids, mode === 'online' ? (me ? ['TEMAN', 'KAMU'] : ['KAMU', 'TEMAN']) : mode === 'demo' ? ['', ''] : mode === 'local' ? ['P1', 'P2'] : ['KAMU', mode === 'train' ? 'SAMSAK' : 'BOT']);
  buildHud();
  setTutorial();
  $('#banner').className = '';
  if (mode === 'demo') for (let i = 0; i < 400; i++) advance(s, match.bots[0]!.next(s), match.bots[1]!.next(s));
  if (mode === 'demo') match.prev = cloneState(s);
  else show('fight');
}
const demo = (): void => {
  const a = other(save.fighter);
  start('demo', [save.fighter, a]);
};
const playBot = (): void => start('bot', [save.fighter, other(save.fighter)]);

function tick(): void {
  const m = match;
  if (m.mode === 'online' && !m.done) return tickOnline(m);
  const s = m.state;
  m.prev = cloneState(s);
  const ev: SimEvent[] = [];
  const idle = m.tutorial?.botIdle ?? false;
  const p1 = m.bots[0]?.next(s) ?? pads[0].read();
  const p2 = idle ? 0 : (m.bots[1]?.next(s) ?? pads[1].read());
  advance(s, p1, p2, ev);
  if (m.mode === 'train') {
    for (const f of s.fighters) f.stocks = START_STOCKS;
    s.timerTicks = MATCH_TICKS;
  }
  scene.onEvents(ev, s);
  scene.onTick(s);
  if (m.mode === 'demo') {
    if (s.phase === 'MATCH_OVER' && s.phaseTick > 120) demo();
    return;
  }
  if (m.mode === 'online') online?.session?.flush();
  for (const e of ev) if (e.type === 'hit') m.dealt[e.attacker] += e.damage;
  react(m, s, ev);
  if (s.phase === 'MATCH_OVER') {
    if (++m.endTicks === 45) bringHome(s);
    if (m.endTicks === 110) result();
  }
}

/** Suara, tulisan besar, dan tutorial. Efek gambar sudah diurus pemanggil. */
function react(m: Match, s: GameState, ev: SimEvent[]): void {
  sound.events(ev, s);
  for (const e of ev) {
    if (e.type === 'hit') {
      const d = plates[e.target].dmg;
      d.classList.remove('hit');
      void d.offsetWidth;
      d.classList.add('hit');
    } else if (e.type === 'ko' && s.phase !== 'MATCH_OVER') banner(KO_LINES[Math.floor(Math.random() * KO_LINES.length)], 1.5);
    else if (e.type === 'sudden_death') banner('SUDDEN DEATH', 1.8, true);
    else if (e.type === 'over') banner('SELESAI!', 1.6);
  }
  if (s.phase === 'WARMUP') {
    const n = 3 - Math.floor(s.phaseTick / 60);
    if (n !== lastCount && n > 0) {
      lastCount = n;
      banner(String(n), 0.9);
      sound.count(false);
    }
  } else if (lastCount) {
    lastCount = 0;
    banner('LAGA!', 0.9);
    sound.count(true);
  }
  if (m.tutorial) {
    const r = m.tutorial.tick(s, ev);
    if (r === 'done') endTutorial();
    else if (r === 'next') {
      sound.click();
      setTutorial();
    }
  }
}

// ---------- Match online ----------
const CRITICAL = new Set(['ko', 'over', 'sudden_death']);
/** Sisa geser gambar setelah koreksi rollback, supaya petarung meluncur ke posisi benar dan tidak melompat. */
let slide: [[number, number], [number, number]] = [[0, 0], [0, 0]];

function tickOnline(m: Match): void {
  const o = online;
  const session = o?.session;
  if (!o || !session) return;
  const old = m.state;
  const r = session.step(() => (screen === 'fight' ? pads[0].read() : 0));
  m.state = session.state;
  m.prev = r.advanced ? session.prev : cloneState(m.state);
  if (r.rolledBack) {
    old.fighters.forEach((f, i) => {
      const now = m.prev.fighters[i];
      const dx = f.x + slide[i][0] - now.x;
      const dy = f.y + slide[i][1] - now.y;
      slide[i] = Math.hypot(dx, dy) < 160_000 ? [dx, dy] : [0, 0];
    });
  }
  slide = slide.map(([x, y]) => [x * 0.8, y * 0.8]) as typeof slide;

  // KO dan hasil match menunggu input kedua pemain pasti; sisanya langsung supaya terasa responsif
  for (const e of r.confirmed) if (e.type === 'hit') m.dealt[e.attacker] += e.damage;
  const ev = [...r.events.filter((e) => !CRITICAL.has(e.type)), ...r.confirmed.filter((e) => CRITICAL.has(e.type))];
  scene.onEvents(ev, m.state);
  if (r.advanced) scene.onTick(m.state);
  react(m, m.state, ev);

  if (session.desynced && !m.fixing) {
    m.fixing = true;
    o.fixDesync();
  }
  o.silence += TICK;
  const waiting = session.stalled > 30;
  $('#waitmsg').classList.toggle('on', waiting);
  if (waiting) {
    const left = Math.max(0, Math.ceil(GIVE_UP_SECONDS - o.silence));
    const text = o.connected ? `Menunggu temanmu... ${left}` : 'Koneksimu putus, menyambung lagi...';
    if ($('#waitmsg').textContent !== text) $('#waitmsg').textContent = text;
  }
  if (o.silence > GIVE_UP_SECONDS && o.connected && performance.now() - m.claimedAt > 2000) {
    m.claimedAt = performance.now();
    o.claimWalkover();
  }
  if (ev.some((e) => e.type === 'over')) {
    m.done = true;
    m.state = cloneState(m.state);
    o.reportOver(m.state.winner);
  }
}

/** Simulasi sudah berhenti. Taruh pemenang di pelataran supaya bisa berpose. */
function bringHome(s: GameState): void {
  if (s.winner === 2) return;
  const f = s.fighters[s.winner as 0 | 1];
  if (!f.grounded || f.state === 'DEAD_WAIT') {
    f.x = Math.max(-300_000, Math.min(300_000, f.x));
    f.y = 0;
    f.grounded = true;
    f.onPlatform = false;
    scene.onEvents([{ type: 'respawn', fighter: s.winner as 0 | 1 }], s);
  }
  f.vx = f.vy = f.invulnTicks = 0;
  f.moveId = null;
  f.state = 'IDLE';
  match.prev = cloneState(s);
}

function endTutorial(): void {
  match.tutorial = null;
  store({ tutorialDone: true });
  setTutorial();
}
function setTutorial(): void {
  const t = match.tutorial;
  $('#tutorial').classList.toggle('on', !!t);
  if (t) $('#tutorial p').textContent = stage.classList.contains('touch') ? t.text.touch : t.text.keys;
}

function banner(text: string, seconds: number, small = text.length > 9): void {
  const b = $('#banner');
  b.textContent = text;
  b.className = small ? 'small' : '';
  b.style.setProperty('--d', `${seconds}s`);
  void b.offsetWidth;
  b.classList.add('show');
}

// ---------- HUD ----------
const plates = ['.p1', '.p2'].map((c) => ({
  dmg: $(`${c} .dmg`), name: $(`${c} .name`), face: $<HTMLImageElement>(`${c} .face img`), stocks: $(`${c} .stocks`), shown: -1, left: -1,
}));
function buildHud(): void {
  plates.forEach((p, i) => {
    const id = match.ids[i];
    p.face.src = FACE_URL[id];
    p.name.textContent = ROSTER[id].name;
    p.stocks.replaceChildren(...Array.from({ length: START_STOCKS }, () => Object.assign(new Image(), { src: FACE_URL[id], alt: '' })));
    p.shown = p.left = -1;
  });
}
let clock = '-';
function updateHud(): void {
  const s = match.state;
  plates.forEach((p, i) => {
    const f = s.fighters[i];
    if (f.damageFixed !== p.shown) {
      p.shown = f.damageFixed;
      const pct = Math.floor(f.damageFixed / 10);
      p.dmg.textContent = `${pct}%`;
      for (const [k, on] of [['l1', pct >= 50 && pct < 100], ['l2', pct >= 100 && pct < 140], ['l3', pct >= 140]] as const) p.dmg.classList.toggle(k, on);
    }
    if (f.stocks !== p.left) {
      p.left = f.stocks;
      [...p.stocks.children].forEach((c, k) => c.classList.toggle('gone', (i ? START_STOCKS - 1 - k : k) >= f.stocks));
    }
  });
  const sec = timerSeconds(s);
  const text = match.mode === 'train' || match.tutorial ? '' : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  if (text !== clock) $('#time').textContent = clock = text;
  $('#phase').textContent = s.phase === 'SUDDEN_DEATH' ? 'Sudden Death' : match.tutorial ? 'Belajar dulu' : match.mode === 'local' ? '' : match.mode === 'online' ? (online?.rtt ? `${Math.round(online.rtt)} ms` : '') : match.mode === 'train' ? 'Latihan' : `Bot ${LEVEL_NAME[match.level]}`;
  const me = s.fighters[match.me];
  const pick = $('.pick');
  const near = isFree(me) && ([0, 1] as const).some((k) => pickupDistance(s, match.me, k) >= 0 && me.weapon === 'unarmed');
  pick.classList.toggle('near', near);
  pick.classList.toggle('held', me.weapon !== 'unarmed');
  const label = me.weapon === 'unarmed' ? 'Ambil' : 'Lempar';
  const span = pick.querySelector('span')!;
  if (span.textContent !== label) span.textContent = label;
}

function result(): void {
  const { state: s, mode, ids, level, me } = match;
  const w = s.winner;
  const title = w === -1 ? 'Match dihentikan' : w === 2 ? 'Seri!' : mode === 'local' ? `P${w + 1} menang!` : w === me ? 'Kamu menang!' : 'Kamu kalah';
  $('#wintext').textContent = title;
  let sub = w === -1 ? 'Permainan di dua HP tidak lagi sama. Coba main lagi.' : match.wo ? (w === me ? 'Temanmu terputus terlalu lama.' : 'Kamu terputus terlalu lama.') : w === 2 ? 'Sama kuat. Coba sekali lagi.' : `${ROSTER[ids[w as 0 | 1]].name} bertahan di pelataran.`;
  if (mode === 'bot') {
    const next = afterMatch(w === 0, level);
    if (w !== 2) store(next);
    if (w !== 2 && next.level !== level) sub = `Lawan berikutnya: bot ${LEVEL_NAME[next.level!]}.`;
  }
  $('#winsub').textContent = sub;
  const sec = Math.round(s.tick / 60);
  const rows = [['Damage kamu', `${match.dealt[me]}%`], ['Damage lawan', `${match.dealt[1 - me]}%`], ['Waktu', `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`]];
  if (mode === 'local') { rows[0][0] = 'Damage P1'; rows[1][0] = 'Damage P2'; }
  $('#stats').replaceChildren(...rows.map(([k, v]) => {
    const d = document.createElement('div');
    d.append(Object.assign(document.createElement('dt'), { textContent: k }), Object.assign(document.createElement('dd'), { textContent: v }));
    return d;
  }));
  $('#waitmsg').className = '';
  show('result');
  drawAgain();
}

// ---------- Pilih jawara ----------
let pick2p = false;
let pickSlot = 0;
let picks: [FighterId, FighterId] = [save.fighter, 'gatotkaca'];
let chosen: BotLevel | 'train' = save.level;
/** Layar pilih dipakai sebagai lobi online. */
let lobby = false;
function openSelect(two: boolean): void {
  lobby = false;
  $('#select').classList.remove('online');
  $<HTMLButtonElement>('#go').disabled = false;
  $('#go').textContent = 'Tarung!';
  pick2p = two;
  pickSlot = 0;
  picks = [save.fighter, picks[1]];
  chosen = save.level;
  $('#levels').style.visibility = two ? 'hidden' : '';
  drawSelect();
  show('select');
}
function drawSelect(): void {
  if (lobby) return drawLobby();
  $('#selecttitle').textContent = pick2p ? `Pemain ${pickSlot + 1}, pilih jawaramu` : 'Pilih jawaramu';
  document.querySelectorAll<HTMLElement>('.card').forEach((c) => {
    const id = c.dataset.id as FighterId;
    c.classList.toggle('sel', picks[0] === id);
    c.classList.toggle('sel2', pick2p && picks[1] === id);
    c.setAttribute('aria-pressed', String(picks[pick2p ? pickSlot : 0] === id));
  });
  document.querySelectorAll<HTMLElement>('#levels button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.level === chosen)));
}
// ---------- Main sama teman ----------
let online: Online | null = null;
/** Batas waktu pilih jawara, hanya sekali setelah dua pemain bertemu. */
let pickUntil = 0;
const PICK_MS = 15_000;
const peerOn = (): boolean => !!online?.peer?.on;

function setUrl(code: string | null): void {
  try { history.replaceState(null, '', code ? `/?room=${code}` : '/'); } catch { /* tidak penting */ }
}
function enterRoom(code: string): void {
  online?.leave();
  online = new Online(code, { room: onRoom, start: onStart, over: onOver, end: onEnd });
  setUrl(code);
}
function leaveRoom(): void {
  if (!online) return;
  online.leave();
  online = null;
  setUrl(null);
}
async function invite(): Promise<void> {
  if (online) return peerOn() ? openLobby(false) : openWait();
  const b = $<HTMLButtonElement>('#invite');
  b.disabled = true;
  try {
    enterRoom(await createRoom());
    openWait();
  } catch (e) {
    notice((e as Error).message === 'limit' ? 'limit' : 'offline');
  } finally {
    b.disabled = false;
  }
}
function openWait(): void {
  if (match.mode !== 'demo') demo();
  show('wait');
  drawWait();
}
function drawWait(): void {
  const o = online;
  if (!o) return;
  const host = !o.view || o.seat === 0;
  $('#code').textContent = o.code;
  $('#waittitle').textContent = host && o.view ? 'Ajak teman' : `Masuk room ${o.code}`;
  $('#waitlead').textContent = host ? 'Kirim link ini. Begitu temanmu buka, kalian langsung ketemu.' : 'Temanmu lagi keluar sebentar. Tunggu di sini ya.';
  $('#sharerow').style.display = $('#waitlead').style.display = $('#code').style.display = o.view ? '' : 'none';
  if (!host) $('#sharerow').style.display = 'none';
  $('#waitstate').textContent = !o.view ? 'Menyambung...' : host ? 'Menunggu temanmu masuk...' : '';
}
function openLobby(timed: boolean): void {
  lobby = true;
  pick2p = false;
  if (match.mode !== 'demo') demo();
  pickUntil = timed ? performance.now() + PICK_MS : 0;
  if (online?.me?.fighter !== save.fighter) online?.pick(save.fighter);
  picks[0] = save.fighter;
  $('#select').classList.add('online');
  drawLobby();
  show('select');
}
function drawLobby(): void {
  const o = online;
  const me = o?.me;
  const peer = o?.peer;
  if (!o || !me) return;
  const left = pickUntil ? Math.max(0, Math.ceil((pickUntil - performance.now()) / 1000)) : 0;
  $('#selecttitle').textContent = `Pilih jawaramu${pickUntil && !me.ready ? ` (${left})` : ''}`;
  document.querySelectorAll<HTMLElement>('.card').forEach((c) => {
    c.classList.toggle('sel', picks[0] === c.dataset.id);
    c.classList.toggle('sel2', !!peer?.on && peer.fighter === c.dataset.id);
    c.setAttribute('aria-pressed', String(picks[0] === c.dataset.id));
  });
  const name = peer ? ROSTER[peer.fighter].name : '';
  $('#lobbyinfo').textContent = !peer?.on ? 'Temanmu lagi keluar sebentar...' : peer.ready ? `Temanmu siap pakai ${name}!` : `Temanmu melirik ${name}`;
  const go = $<HTMLButtonElement>('#go');
  go.disabled = !peer?.on;
  go.textContent = me.ready ? 'Batal' : 'Siap!';
}
/** Tombol "Main Lagi" di layar hasil: online butuh persetujuan dua pemain. */
function drawAgain(): void {
  const b = $<HTMLButtonElement>('#again');
  const o = match.mode === 'online' ? online : null;
  b.disabled = match.mode === 'online' && !peerOn();
  b.textContent = o?.me?.ready ? 'Menunggu temanmu...' : 'Main Lagi';
  if (match.mode !== 'online') return;
  if (!o?.peer) $('#winsub').textContent = 'Temanmu sudah keluar.';
  else if (o.peer.ready) $('#winsub').textContent = 'Temanmu mau main lagi!';
}

function onRoom(r: RoomView, before: RoomView | null): void {
  const here = peerOn();
  const wasHere = !!before?.seats[1 - before.you]?.on;
  if (screen === 'wait') {
    if (here && r.phase === 'lobby') openLobby(true);
    else drawWait();
  } else if (screen === 'select' && lobby) {
    if (!online?.peer) openWait();
    else drawLobby();
  } else if (screen === 'result') drawAgain();
  else if (here && !wasHere && r.phase === 'lobby' && match.mode === 'bot') {
    banner('TEMANMU DATANG!', 2.6, true);
    sound.count(true);
    setTimeout(() => { if (peerOn() && match.mode === 'bot') openLobby(true); }, 3000);
  }
}
function onStart(session: { state: GameState }, ids: [FighterId, FighterId], resumed: boolean): void {
  const dealt = resumed && match.mode === 'online' ? match.dealt : null;
  start('online', ids, save.level, session.state);
  if (dealt) match.dealt = dealt;
}
function onOver(winner: -1 | 0 | 1 | 2, wo: boolean): void {
  const m = match;
  if (m.mode !== 'online' || screen === 'result') return;
  const end = (): void => {
    if (match !== m || m.done) return;
    m.done = true;
    m.wo = wo;
    m.state = cloneState(m.state);
    m.state.winner = winner;
    m.state.phase = 'MATCH_OVER';
    m.state.phaseTick = 0;
  };
  // Hasil biasa: beri waktu simulasi sendiri sampai ke tick terakhir
  if (wo || winner === -1) end();
  else setTimeout(end, 3000);
}
const NOTICE: Record<EndReason, [string, string]> = {
  gone: ['Room sudah tutup', 'Link ini sudah kedaluwarsa atau temanmu menutup room-nya.'],
  full: ['Room lagi dipakai', 'Sudah ada dua orang yang duel di room ini.'],
  replaced: ['Dibuka di tempat lain', 'Room ini sekarang dimainkan dari tab yang lain.'],
  bad: ['Gagal masuk room', 'Coba buka lagi link dari temanmu.'],
  limit: ['Terlalu sering mencoba', 'Tunggu semenit, lalu coba lagi.'],
  offline: ['Gagal nyambung', 'Cek internetmu, lalu coba lagi.'],
};
function notice(why: EndReason): void {
  [$('#noticetitle').textContent, $('#noticetext').textContent] = NOTICE[why];
  if (match.mode !== 'demo') demo();
  show('notice');
}
function onEnd(why: EndReason): void {
  online = null;
  setUrl(null);
  if (match.mode === 'bot' && screen === 'fight') return;
  // Match baru saja berakhir karena temannya keluar: hasilnya tetap ditampilkan
  if (match.mode === 'online' && match.done && screen !== 'result') return;
  if (screen === 'result') return drawAgain();
  notice(why);
}
async function copyLink(): Promise<void> {
  const url = roomUrl(online!.code);
  try {
    await navigator.clipboard.writeText(url);
    $('#waitstate').textContent = 'Link tersalin. Tempel di WhatsApp temanmu.';
  } catch {
    $('#waitstate').textContent = url;
  }
}

function menuInfo(): void {
  $<HTMLImageElement>('#menuface').src = FACE_URL[save.fighter];
  $('#menuwho').textContent = `Kamu main sebagai ${ROSTER[save.fighter].name}`;
}

function buildUi(): void {
  $('#cards').append(...FIGHTER_IDS.map((id) => {
    const r = ROSTER[id];
    const st = FIGHTERS[id];
    const b = document.createElement('button');
    b.className = 'card';
    b.dataset.id = id;
    b.style.setProperty('--c', r.css);
    b.innerHTML = `<img src="${PORTRAIT_URL[id]}" alt=""><div class="txt"><b>${r.name}</b><small>${r.blurb}</small><div class="stat">${
      ([['Tenaga', st.str], ['Lincah', st.dex], ['Tahan', st.def], ['Lari', st.spd]] as const).map(([k, v]) => `<span>${k}</span><i style="--v:${v * 11}%"></i>`).join('')
    }</div></div>`;
    b.onclick = () => {
      if (lobby && online?.me?.ready) return;
      if (lobby) online?.pick(id);
      picks[pick2p ? pickSlot : 0] = id;
      if (pick2p) pickSlot = 1 - pickSlot;
      sound.click();
      drawSelect();
    };
    return b;
  }));
  $('#levels').append(...[...BOT_LEVELS, 'train' as const].map((l) => {
    const b = document.createElement('button');
    b.dataset.level = l;
    b.textContent = LEVEL_NAME[l];
    b.onclick = () => { chosen = l; sound.click(); drawSelect(); };
    return b;
  }));
  const on = (sel: string, fn: () => void): void => {
    $(sel).addEventListener('click', () => { sound.unlock(); sound.click(); fn(); });
  };
  const toMenu = (): void => { leaveRoom(); lobby = false; demo(); menuInfo(); show('menu'); };
  on('#play', () => { goFull(); playBot(); });
  on('#pick', () => openSelect(false));
  on('#local', () => openSelect(true));
  on('#keys', () => show('controls'));
  on('#invite', () => { if (HOSTED) void invite(); else window.open(__PLAY_URL__, '_blank', 'noopener'); });
  on('#share', () => {
    const url = roomUrl(online!.code);
    if (!navigator.share) return void copyLink();
    navigator.share({ title: 'Jawhalla', text: 'Ayo duel di Jawhalla!', url }).catch((e: Error) => { if (e.name !== 'AbortError') void copyLink(); });
  });
  on('#copy', () => void copyLink());
  on('#botfirst', playBot);
  on('#newroom', () => void invite());
  on('#noticebot', playBot);
  on('#go', () => {
    goFull();
    store({ fighter: picks[0] });
    if (lobby) return online?.ready(!online.me?.ready);
    if (pick2p) start('local', [...picks]);
    else if (chosen === 'train') start('train', [picks[0], other(picks[0])]);
    else start('bot', [picks[0], other(picks[0])], chosen);
  });
  on('#again', () => match.mode === 'online' ? online?.ready(!online.me?.ready) : start(match.mode, match.mode === 'bot' ? [match.ids[0], other(match.ids[0])] : match.ids));
  on('#change', () => { if (match.mode === 'online') return online?.peer ? openLobby(false) : openWaitOrMenu(); const two = match.mode === 'local'; demo(); openSelect(two); });
  on('#resume', () => show('fight'));
  on('#pause', pause);
  on('#skip', endTutorial);
  const openWaitOrMenu = (): void => { if (online) openWait(); else toMenu(); };
  const muteText = (): void => { $('#mute').textContent = `Suara: ${save.muted ? 'mati' : 'nyala'}`; };
  on('#mute', () => { store({ muted: !save.muted }); sound.setMuted(save.muted); muteText(); });
  on('#hitbox', () => { scene.showHitboxes = !scene.showHitboxes; $('#hitbox').textContent = `Hitbox: ${scene.showHitboxes ? 'nyala' : 'mati'}`; });
  sound.muted = save.muted;
  muteText();
  document.querySelectorAll<HTMLElement>('[data-go=menu]').forEach((b) => b.addEventListener('click', () => { sound.click(); toMenu(); }));
  document.querySelectorAll('[data-taunt]').forEach((b, i) => b.addEventListener('pointerdown', () => {
    if (i !== match.me) return;
    pads[0].press('taunt', INPUT.TAUNT);
    pads[0].release('taunt');
  }));
  listenKeyboard(() => { if (screen === 'fight') pause(); });
  addEventListener('keydown', (e) => { if (screen === 'paused' && e.code === 'Escape' && !e.repeat) setTimeout(() => show('fight')); });
  bindTouch($('#zone'), $('#stick'), $('#stick i'), document.querySelectorAll<HTMLElement>('.act'), toStage);
  $('#zone').addEventListener('pointerdown', () => $('#touch').classList.add('used'));
  document.addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('pointerdown', () => sound.unlock(), { capture: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden && screen === 'fight' && match.mode !== 'online') pause(); });
}

function pause(): void {
  // Online tidak bisa dijeda: match tetap jalan di belakang menu ini
  $('#pausetitle').textContent = match.mode === 'online' ? 'Match tetap jalan!' : 'Jeda';
  show('paused');
}

/** Android: layar penuh dan kunci landscape. Gagal tidak apa-apa, panggung tetap diputar sendiri. */
function goFull(): void {
  if (!stage.classList.contains('touch') || document.fullscreenElement) return;
  document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })
    .then(() => (screen_().orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape'))
    .catch(() => undefined);
}
const screen_ = (): globalThis.Screen => window.screen;

const slid = (s: GameState): GameState => {
  if (match.mode !== 'online' || !slide.some(([x, y]) => Math.abs(x) + Math.abs(y) > 500)) return s;
  const c = cloneState(s);
  c.fighters.forEach((f, i) => { f.x += slide[i][0]; f.y += slide[i][1]; });
  return c;
};

// ---------- Loop ----------
let last = 0;
function frame(now: number): void {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const running = screen === 'fight' || match.mode === 'demo' || (match.mode === 'online' && screen === 'paused');
  if (running) {
    acc += dt;
    // Ketinggalan jauh: lepaskan sisanya, jangan mengejar tanpa akhir
    for (let n = 0; acc >= TICK && n < 6; n++) { tick(); acc -= TICK; if (screen === 'result') break; }
    if (acc > TICK) acc = 0;
  }
  // Lawan mungkin masih butuh input terakhir kita setelah layar hasil muncul
  else online?.session?.flush();
  if (screen === 'select' && lobby && pickUntil && online?.me && !online.me.ready) {
    drawLobby();
    if (now > pickUntil && peerOn()) {
      pickUntil = 0;
      store({ fighter: picks[0] });
      online.ready(true);
    }
  }
  if (match.mode !== 'demo') updateHud();
  const s = match.state;
  const over = s.phase === 'MATCH_OVER' && match.mode !== 'demo' && s.phaseTick > 45;
  scene.render(slid(match.prev), slid(s), running ? acc / TICK : 1, screen === 'paused' ? 0 : dt, over ? { winner: s.winner, aside: screen === 'result' } : {});
  sound.tick(s.phase === 'SUDDEN_DEATH' || s.fighters.some((f) => f.stocks <= 1));
}

async function boot(): Promise<void> {
  if (new URLSearchParams(location.search).has('hash')) {
    const h = selfTestHash();
    $('#loadmsg').textContent = `Hash simulasi ${h}: ${h === SELF_TEST_HASH ? 'COCOK' : `BEDA, seharusnya ${SELF_TEST_HASH}`}`;
    return;
  }
  await Promise.all([
    scene.init($('#canvas')), loadAssets(),
    // Tanpa huruf khusus game tetap bisa dimainkan
    ...['40px "Lilita One"', '700 17px "Barlow Condensed"'].map((f) => document.fonts.load(f).catch(() => [])),
  ]);
  window.bootRetry?.(true);
  scene.build();
  buildUi();
  layout();
  addEventListener('resize', layout);
  menuInfo();
  demo();
  show('menu');
  const code = HOSTED ? roomFromUrl() : null;
  if (code) {
    enterRoom(code);
    openWait();
  }
  last = performance.now();
  requestAnimationFrame(frame);
}
boot().catch((e: unknown) => {
  console.error(e);
  if (window.bootRetry?.()) return;
  $('#loadmsg').textContent = 'Game gagal dimuat. Coba muat ulang, atau buka di Chrome atau Safari versi terbaru.';
});
// Untuk uji otomatis dan pemeriksaan di konsol
Object.assign(window, { jawara: { get match() { return match; }, get screen() { return screen; }, get online() { return online; }, scene, pads, start } });
