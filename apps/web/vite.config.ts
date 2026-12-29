import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/** Alamat game yang dipasang bersama server room. Ganti di sini dan di wrangler.jsonc. */
const PLAY_URL = 'https://jawhalla.galangsw.ai.id';

/** Berkas program yang gagal diunduh tidak bisa dicoba lagi dari dalam game, jadi halamannya yang dimuat ulang. */
const BOOT_RETRY = `window.bootRetry=function(done){try{var s=sessionStorage,n=+s.bootRetry||0;
if(done){s.removeItem('bootRetry');return false}
if(n>1)return false;
s.bootRetry=n+1;setTimeout(function(){location.reload()},800*(n+1));return true}catch(e){return false}};
addEventListener('error',function(e){var t=e.target;
if(t&&t.tagName==='SCRIPT'&&t.src.indexOf(location.origin)===0&&!bootRetry())document.querySelector('#loadmsg').textContent='Game gagal dimuat. Cek sinyalmu, lalu muat ulang halaman ini.'},true);`;

/** Judul dan gambar yang muncul saat link dikirim ke WhatsApp. */
const linkPreview: Plugin = {
  name: 'link-preview',
  transformIndexHtml: () => [
    { tag: 'script', children: BOOT_RETRY, injectTo: 'head-prepend' },
    ...Object.entries({
      'og:type': 'website', 'og:site_name': 'Jawhalla', 'og:title': 'Ayo duel di Jawhalla!',
      'og:description': 'Klik, pilih jawaramu, lalu lempar temanmu keluar dari Pelataran Monas. Tanpa instal, tanpa daftar.',
      'og:image': `${PLAY_URL}/og.jpg`, 'og:image:width': '1200', 'og:image:height': '630', 'og:locale': 'id_ID',
    }).map(([property, content]) => ({ tag: 'meta', attrs: { property, content }, injectTo: 'head' as const })),
    { tag: 'meta', attrs: { name: 'twitter:card', content: 'summary_large_image' }, injectTo: 'head' },
    { tag: 'link', attrs: { rel: 'icon', href: '/icon.png' }, injectTo: 'head' },
    { tag: 'link', attrs: { rel: 'apple-touch-icon', href: '/icon.png' }, injectTo: 'head' },
  ],
};

// Bawaan: satu berkas HTML yang bisa dibuka dari mana saja, tanpa main online.
// Mode host: berkas terpisah untuk dipasang bersama apps/worker, dengan main online.
export default defineConfig(({ mode }) => {
  const host = mode === 'host';
  return {
    base: host ? '/' : './',
    define: { __PLAY_URL__: JSON.stringify(PLAY_URL) },
    publicDir: host ? 'public' : false,
    plugins: [host ? linkPreview : viteSingleFile()],
    build: host
      ? { target: 'es2022', outDir: 'dist-host', chunkSizeWarningLimit: 1500 }
      : { target: 'es2022', assetsInlineLimit: 100_000_000, chunkSizeWarningLimit: 4000 },
  };
});
