import { Bot, BOT_LEVELS, type BotLevel } from '@jawara/bot';
import {
  advance, cloneState, createMatch, FIGHTER_IDS, FIGHTERS, INPUT, isFree, MATCH_TICKS, pickupDistance, selfTestHash, SELF_TEST_HASH,
  START_STOCKS, timerSeconds, type FighterId, type GameState, type SimEvent,
} from '@jawara/sim';
import { sound } from './audio.ts';
import { bindTouch, inputMode, listenKeyboard, pads } from './input.ts';
import { FACE_URL, loadAssets, PORTRAIT_URL } from './render/assets.ts';
import { Scene } from './render/scene.ts';
import { ROSTER } from './roster.ts';
import { afterMatch, save, store } from './save.ts';
import { Tutorial } from './tutorial.ts';

type Mode = 'demo' | 'bot' | 'train' | 'local';
type Screen = 'loading' | 'menu' | 'select' | 'controls' | 'fight' | 'paused' | 'result';
const TICK = 1 / 60;
const KO_LINES = ['KO!', 'PULANG!', 'KENA MENTAL!', 'PARKIR DI LUAR!'];
const LEVEL_NAME: Record<BotLevel | 'train', string> = { santai: 'Santai', jago: 'Jago', jawara: 'Jawara', train: 'Latihan' };

const $ = <T extends HTMLElement = HTMLElement>(sel: string): T => document.querySelector<T>(sel)!;
const stage = $('#stage');
const scene = new Scene();

interface Match {
  mode: Mode; ids: [FighterId, FighterId]; level: BotLevel; state: GameState; prev: GameState;
  bots: [Bot | null, Bot | null]; tutorial: Tutorial | null; dealt: [number, number]; endTicks: number; settled: boolean;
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
function start(mode: Mode, ids: [FighterId, FighterId], level: BotLevel = save.level): void {
  const s = createMatch({ p1: ids[0], p2: ids[1], seed: seed() });
  const tutorial = mode === 'bot' && !save.tutorialDone ? new Tutorial() : null;
  match = {
    mode, ids, level, state: s, prev: cloneState(s), tutorial, dealt: [0, 0], endTicks: 0, settled: false,
    bots: [mode === 'demo' ? new Bot(0, 'jago', seed()) : null, mode === 'local' || mode === 'train' ? null : new Bot(1, mode === 'demo' ? 'jago' : level, seed())],
  };
  acc = 0;
  lastCount = 0;
  inputMode.local2p = mode === 'local';
  scene.setMatch(ids, mode === 'demo' ? ['', ''] : mode === 'local' ? ['P1', 'P2'] : ['KAMU', mode === 'train' ? 'SAMSAK' : 'BOT']);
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
  sound.events(ev, s);
  for (const e of ev) {
    if (e.type === 'hit') {
      m.dealt[e.attacker] += e.damage;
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
  if (s.phase === 'MATCH_OVER') {
    if (++m.endTicks === 45) bringHome(s);
    if (m.endTicks === 110) result();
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
  $('#phase').textContent = s.phase === 'SUDDEN_DEATH' ? 'Sudden Death' : match.tutorial ? 'Belajar dulu' : match.mode === 'local' ? '' : match.mode === 'train' ? 'Latihan' : `Bot ${LEVEL_NAME[match.level]}`;
  const me = s.fighters[0];
  const pick = $('.pick');
  const near = isFree(me) && ([0, 1] as const).some((k) => pickupDistance(s, 0, k) >= 0 && me.weapon === 'unarmed');
  pick.classList.toggle('near', near);
  pick.classList.toggle('held', me.weapon !== 'unarmed');
  const label = me.weapon === 'unarmed' ? 'Ambil' : 'Lempar';
  const span = pick.querySelector('span')!;
  if (span.textContent !== label) span.textContent = label;
}

function result(): void {
  const { state: s, mode, ids, level } = match;
  const w = s.winner;
  const title = w === 2 ? 'Seri!' : mode === 'local' ? `P${w + 1} menang!` : w === 0 ? 'Kamu menang!' : 'Kamu kalah';
  $('#wintext').textContent = title;
  let sub = w === 2 ? 'Sama kuat. Coba sekali lagi.' : `${ROSTER[ids[w as 0 | 1]].name} bertahan di pelataran.`;
  if (mode === 'bot') {
    const next = afterMatch(w === 0, level);
    if (w !== 2) store(next);
    if (w !== 2 && next.level !== level) sub = `Lawan berikutnya: bot ${LEVEL_NAME[next.level!]}.`;
  }
  $('#winsub').textContent = sub;
  const sec = Math.round(s.tick / 60);
  const rows = [['Damage kamu', `${match.dealt[0]}%`], ['Damage lawan', `${match.dealt[1]}%`], ['Waktu', `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`]];
  if (mode === 'local') { rows[0][0] = 'Damage P1'; rows[1][0] = 'Damage P2'; }
  $('#stats').replaceChildren(...rows.map(([k, v]) => {
    const d = document.createElement('div');
    d.append(Object.assign(document.createElement('dt'), { textContent: k }), Object.assign(document.createElement('dd'), { textContent: v }));
    return d;
  }));
  show('result');
}

// ---------- Pilih jawara ----------
let pick2p = false;
let pickSlot = 0;
let picks: [FighterId, FighterId] = [save.fighter, 'gatotkaca'];
let chosen: BotLevel | 'train' = save.level;
function openSelect(two: boolean): void {
  pick2p = two;
  pickSlot = 0;
  picks = [save.fighter, picks[1]];
  chosen = save.level;
  $('#levels').style.visibility = two ? 'hidden' : '';
  drawSelect();
  show('select');
}
function drawSelect(): void {
  $('#selecttitle').textContent = pick2p ? `Pemain ${pickSlot + 1}, pilih jawaramu` : 'Pilih jawaramu';
  document.querySelectorAll<HTMLElement>('.card').forEach((c) => {
    const id = c.dataset.id as FighterId;
    c.classList.toggle('sel', picks[0] === id);
    c.classList.toggle('sel2', pick2p && picks[1] === id);
    c.setAttribute('aria-pressed', String(picks[pick2p ? pickSlot : 0] === id));
  });
  document.querySelectorAll<HTMLElement>('#levels button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.level === chosen)));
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
  const toMenu = (): void => { demo(); menuInfo(); show('menu'); };
  on('#play', () => { goFull(); playBot(); });
  on('#pick', () => openSelect(false));
  on('#local', () => openSelect(true));
  on('#keys', () => show('controls'));
  on('#go', () => {
    goFull();
    store({ fighter: picks[0] });
    if (pick2p) start('local', [...picks]);
    else if (chosen === 'train') start('train', [picks[0], other(picks[0])]);
    else start('bot', [picks[0], other(picks[0])], chosen);
  });
  on('#again', () => start(match.mode, match.mode === 'bot' ? [match.ids[0], other(match.ids[0])] : match.ids));
  on('#change', () => { const two = match.mode === 'local'; demo(); openSelect(two); });
  on('#resume', () => show('fight'));
  on('#pause', () => show('paused'));
  on('#skip', endTutorial);
  const muteText = (): void => { $('#mute').textContent = `Suara: ${save.muted ? 'mati' : 'nyala'}`; };
  on('#mute', () => { store({ muted: !save.muted }); sound.setMuted(save.muted); muteText(); });
  on('#hitbox', () => { scene.showHitboxes = !scene.showHitboxes; $('#hitbox').textContent = `Hitbox: ${scene.showHitboxes ? 'nyala' : 'mati'}`; });
  sound.muted = save.muted;
  muteText();
  document.querySelectorAll<HTMLElement>('[data-go=menu]').forEach((b) => b.addEventListener('click', () => { sound.click(); toMenu(); }));
  $('[data-taunt]').addEventListener('pointerdown', () => {
    pads[0].press('taunt', INPUT.TAUNT);
    pads[0].release('taunt');
  });
  listenKeyboard(() => { if (screen === 'fight') show('paused'); });
  addEventListener('keydown', (e) => { if (screen === 'paused' && e.code === 'Escape' && !e.repeat) setTimeout(() => show('fight')); });
  bindTouch($('#zone'), $('#stick'), $('#stick i'), document.querySelectorAll<HTMLElement>('.act'), toStage);
  $('#zone').addEventListener('pointerdown', () => $('#touch').classList.add('used'));
  document.addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('pointerdown', () => sound.unlock(), { capture: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden && screen === 'fight') show('paused'); });
}

/** Android: layar penuh dan kunci landscape. Gagal tidak apa-apa, panggung tetap diputar sendiri. */
function goFull(): void {
  if (!stage.classList.contains('touch') || document.fullscreenElement) return;
  document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })
    .then(() => (screen_().orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape'))
    .catch(() => undefined);
}
const screen_ = (): globalThis.Screen => window.screen;

// ---------- Loop ----------
let last = 0;
function frame(now: number): void {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const running = screen === 'fight' || match.mode === 'demo';
  if (running) {
    acc += dt;
    // Ketinggalan jauh: lepaskan sisanya, jangan mengejar tanpa akhir
    for (let n = 0; acc >= TICK && n < 6; n++) { tick(); acc -= TICK; if (screen === 'result') break; }
    if (acc > TICK) acc = 0;
  }
  if (match.mode !== 'demo') updateHud();
  const s = match.state;
  const over = s.phase === 'MATCH_OVER' && match.mode !== 'demo' && s.phaseTick > 45;
  scene.render(match.prev, s, running ? acc / TICK : 1, screen === 'paused' ? 0 : dt, over ? { winner: s.winner, aside: screen === 'result' } : {});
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
    document.fonts.load('40px "Lilita One"'), document.fonts.load('700 17px "Barlow Condensed"'),
  ]);
  scene.build();
  buildUi();
  layout();
  addEventListener('resize', layout);
  menuInfo();
  demo();
  show('menu');
  last = performance.now();
  requestAnimationFrame(frame);
}
boot().catch((e: unknown) => {
  console.error(e);
  $('#loadmsg').textContent = 'Game gagal dimuat. Coba muat ulang, atau buka di Chrome atau Safari versi terbaru.';
});
// Untuk uji otomatis dan pemeriksaan di konsol
Object.assign(window, { jawara: { get match() { return match; }, get screen() { return screen; }, scene, pads, start } });
