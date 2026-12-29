/**
 * Uji main online dengan dua browser sungguhan terhadap `pnpm online`.
 * Butuh Playwright: node tools/e2e/online.cjs [skenario,skenario] [folder screenshot]
 */
const { chromium } = require('playwright');
const URL_ = process.env.GAME_URL || 'http://localhost:8787/';
const shots = process.argv[3];

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const open = async (url, { phone = true, noRtc = false } = {}) => {
    const ctx = await browser.newContext(phone ? { viewport: { width: 667, height: 375 }, hasTouch: true, isMobile: true } : { viewport: { width: 800, height: 450 } });
    if (noRtc) await ctx.addInitScript(() => { delete window.RTCPeerConnection; });
    // Jaringan mesin uji bisa putus sesekali: ambil ulang berkasnya, supaya yang diuji gamenya.
    if (process.env.GAME_URL) await ctx.route(/^https?:/, async (r) => {
      if (new URL(r.request().url()).origin !== new URL(URL_).origin) return r.abort();
      for (let i = 0; ; i++) {
        try { return await r.fulfill({ response: await r.fetch() }); } catch (e) { if (i === 5) return r.abort().catch(() => undefined); }
      }
    });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => { console.log('  ERROR HALAMAN', e.message); process.exitCode = 1; });
    await p.goto(url);
    await p.waitForFunction(() => window.jawara && jawara.screen !== 'loading');
    return p;
  };
  const at = (p, s, timeout = 15000) => p.waitForFunction((x) => jawara.screen === x, s, { timeout });
  const info = (p) => p.evaluate(() => {
    const m = jawara.match, o = jawara.online, s = o?.session;
    return { screen: jawara.screen, mode: m.mode, me: m.me, tick: m.state.tick, stocks: m.state.fighters.map((f) => f.stocks), winner: m.state.winner, direct: o?.direct, rtt: Math.round(o?.rtt ?? -1), desync: s?.desynced, title: document.querySelector('#wintext').textContent, sub: document.querySelector('#winsub').textContent };
  });
  const snap = (p, name) => shots && p.screenshot({ path: `${shots}/on_${name}.png` });
  /** Bot asli mengendalikan pemain; 'lompat' = lari keluar arena supaya match cepat selesai. */
  const drive = (p, how) => p.evaluate((h) => {
    const Bot = window.Bot_ ?? jawara.match.bots.find(Boolean).constructor;
    window.Bot_ = Bot;
    let b, m;
    jawara.pads[0].read = () => {
      if (m !== jawara.match) { m = jawara.match; b = new Bot(m.me, 'jago', 5); }
      return h === 'bot' ? b.next(m.state) : m.me ? 2 : 1;
    };
  }, how);
  const meet = async (oa, ob) => {
    const a = await open(URL_, oa);
    await a.click('#invite');
    await at(a, 'wait');
    await a.waitForFunction(() => jawara.online?.view);
    const link = await a.evaluate(() => location.href);
    const b = await open(link, ob);
    await Promise.all([at(a, 'select'), at(b, 'select')]);
    return { a, b, link };
  };
  const fight = async (a, b, ha, hb) => {
    await drive(a, ha);
    await drive(b, hb);
    await a.click('#go');
    await b.click('#go');
    await Promise.all([at(a, 'fight'), at(b, 'fight')]);
  };
  const ok = (name, cond, extra) => { console.log(cond ? 'LOLOS' : 'GAGAL', name, extra ? JSON.stringify(extra) : ''); if (!cond) process.exitCode = 1; };

  const scenarios = {
    async penuh() {
      const { a, b, link } = await meet({}, { phone: false });
      await b.click('.card[data-id=gatotkaca]');
      await a.waitForFunction(() => document.querySelector('#lobbyinfo').textContent.includes('Gatotkaca'));
      await snap(a, 'lobi');
      const c = await open(link);
      await at(c, 'notice');
      ok('orang ketiga ditolak', (await c.textContent('#noticetitle')) === 'Room lagi dipakai');
      await snap(c, 'penuh');
      await c.context().close();
      await fight(a, b, 'bot', 'lompat');
      await a.waitForTimeout(5000);
      await snap(a, 'laga');
      ok('jalur langsung WebRTC', (await info(a)).direct && (await info(b)).direct, { rtt: (await info(a)).rtt });
      await Promise.all([at(a, 'result', 60000), at(b, 'result', 60000)]);
      const [x, y] = [await info(a), await info(b)];
      ok('hasil sama di dua sisi', x.winner === 0 && y.winner === 0 && x.title === 'Kamu menang!' && y.title === 'Kamu kalah' && !x.desync && !y.desync, x);
      await snap(b, 'hasil');
      await a.click('#again');
      await b.waitForFunction(() => document.querySelector('#winsub').textContent.includes('mau main lagi'));
      await b.click('#again');
      await Promise.all([at(a, 'fight'), at(b, 'fight')]);
      ok('main lagi', (await info(a)).tick < 200);
      await b.click('#pause');
      await b.click('#paused [data-go=menu]');
      await at(a, 'result');
      ok('teman keluar di tengah match', (await info(a)).title === 'Kamu menang!', await info(a));
    },
    async server() {
      const { a, b } = await meet({}, { noRtc: true });
      await fight(a, b, 'bot', 'bot');
      await a.waitForTimeout(14000);
      const [x, y] = [await info(a), await info(b)];
      ok('main lewat server tanpa WebRTC', !x.direct && !x.desync && !y.desync && x.tick > 600 && Math.abs(x.tick - y.tick) < 40, { a: x.tick, b: y.tick, rtt: x.rtt });
      // Halaman tamu dimuat ulang di tengah match
      const before = (await info(a)).stocks;
      await b.reload();
      await at(b, 'fight', 10000);
      await drive(b, 'bot').catch(() => undefined);
      await b.waitForTimeout(2500);
      const [p, q] = [await info(a), await info(b)];
      ok('muat ulang lalu lanjut match yang sama', p.mode === 'online' && q.mode === 'online' && q.tick > x.tick && Math.abs(p.tick - q.tick) < 60 && !p.desync && !q.desync, { a: p.tick, b: q.tick, before, now: q.stocks });
    },
    async putus() {
      const { a, b } = await meet({}, {});
      await fight(a, b, 'bot', 'bot');
      await a.waitForTimeout(4000);
      await b.context().close();
      await a.waitForFunction(() => document.querySelector('#waitmsg').classList.contains('on'));
      await a.waitForTimeout(500);
      await snap(a, 'tunggu');
      await at(a, 'result', 20000);
      const x = await info(a);
      ok('lawan hilang 10 detik jadi menang WO', x.title === 'Kamu menang!', x);
    },
    async lain() {
      const bad = await open(`${URL_}?room=ZZZZ`);
      await at(bad, 'notice');
      ok('link kedaluwarsa', (await bad.textContent('#noticetitle')) === 'Room sudah tutup');
      await bad.context().close();
      const a = await open(URL_);
      await snap(a, 'menu');
      await a.click('#invite');
      await a.waitForFunction(() => jawara.online?.view);
      await snap(a, 'ajak');
      const link = await a.evaluate(() => location.href);
      await a.click('#botfirst');
      await at(a, 'fight');
      // Tulisannya hanya tampil sebentar, jadi ditunggu sejak sebelum teman membuka link
      const seen = a.waitForFunction(() => document.querySelector('#banner').textContent === 'TEMANMU DATANG!');
      const b = await open(link);
      await seen;
      await at(a, 'select');
      ok('teman datang saat lawan bot', true);
      await Promise.all([at(a, 'fight', 25000), at(b, 'fight', 25000)]);
      ok('mulai sendiri setelah 15 detik', true);
      await a.reload();
      await at(a, 'fight', 10000);
      ok('tuan rumah muat ulang tetap punya room', (await info(a)).me === 0);
    },
  };
  // Berkas yang gagal diunduh sekali tidak boleh menghentikan game
  scenarios.sinyal = async () => {
    for (const [name, glob] of [['gambar', '**/atlas-*.webp'], ['huruf', '**/*.woff2'], ['program utama', '**/index-*.js'], ['program tambahan', '**/browserAll-*.js']]) {
      const ctx = await browser.newContext({ viewport: { width: 667, height: 375 } });
      const p = await ctx.newPage();
      let cut = 0;
      await p.route(glob, (r) => (cut++ ? r.continue() : r.abort()));
      await p.goto(`${URL_}?room=ZZZZ`);
      const up = await p.waitForFunction(() => window.jawara?.screen === 'notice', null, { timeout: 15000 }).then(() => true, () => false);
      ok(`sinyal putus saat memuat ${name}`, up && cut > 0, { cut });
      await ctx.close();
    }
    const ctx = await browser.newContext();
    const p = await ctx.newPage();
    let loads = 0;
    p.on('domcontentloaded', () => loads++);
    await p.route('**/index-*.js', (r) => r.abort());
    await p.goto(URL_);
    const told = await p.waitForFunction(() => document.querySelector('#loadmsg').textContent.includes('gagal'), null, { timeout: 15000 }).then(() => true, () => false);
    await p.waitForTimeout(2500);
    ok('gagal terus berhenti dengan pesan', told && loads === 3, { loads });
    await ctx.close();
  };
  const pick = (process.argv[2] || Object.keys(scenarios).join(',')).split(',');
  await Promise.all(pick.map((k) => scenarios[k]().catch((e) => { console.log('GAGAL', k, e.message.slice(0, 400)); process.exitCode = 1; })));
  await browser.close();
})();
