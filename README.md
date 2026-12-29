# Jawhalla

Platform fighter 1 lawan 1 di Pelataran Monas, jalan di browser HP dan desktop. Spesifikasi lengkap ada di [docs/GDD.md](docs/GDD.md) (v1.1).

Bisa lawan teman lewat link, lawan bot, latihan, atau berdua di satu keyboard.

Main di: https://jawhalla.galangsw.ai.id

## Menjalankan

```sh
pnpm install
pnpm dev        # buka alamat yang muncul, bisa dari HP di Wi-Fi yang sama
pnpm build      # hasilnya satu file: apps/web/dist/index.html, tanpa main online
pnpm online     # game dan server room di http://localhost:8787
pnpm run deploy  # pasang ke Cloudflare (perlu `wrangler login`)
pnpm test
pnpm typecheck
```

Tambahkan `?touch` di alamat untuk memunculkan tombol sentuh di desktop, atau `?hash` untuk mencocokkan hasil simulasi antar browser.

## Memasang dari Cloudflare tanpa terminal

Di dashboard Cloudflare: Workers & Pages, Create, lalu impor repo ini dengan isian berikut. Setelah itu setiap push ke branch yang dipilih langsung terpasang.

| Isian | Nilai |
| --- | --- |
| Nama Worker | `jawara-clash` |
| Build command | `pnpm -w run build:host` |
| Branch | `main` |
| Deploy command | `npx wrangler deploy` (bawaan) |
| Root directory | `/` |

Subdomain diatur di `wrangler.jsonc` dan dibuat otomatis saat pertama kali dipasang.

## Kontrol

| Aksi | HP | Pemain 1 | Pemain 2 |
| --- | --- | --- | --- |
| Gerak, turun platform | Geser jempol kiri | A S D | Panah |
| Lompat (3x) | Lompat | Spasi atau W | Panah atas |
| Pukulan ringan | Pukul | J | Titik atau Num 1 |
| Jurus berat | Jurus | K | / atau Num 2 |
| Hindar, dash | Hindar | L | Shift kanan atau Num 3 |
| Ambil, lempar senjata | Ambil / Lempar | H | Enter |
| Ejek | Ketuk wajahmu | U | Num . |
| Jeda | Tombol jeda | Esc atau P | |

## Isi repo

| Folder | Isi |
| --- | --- |
| `packages/sim` | Simulasi 60 tick, bilangan bulat, deterministik. Tidak menyentuh DOM. |
| `packages/bot` | Bot Santai, Jago, dan Jawara. Memakai input yang sama dengan pemain. |
| `packages/net` | Paket input, rollback, dan pesan room. Tidak menyentuh DOM atau jaringan. |
| `apps/worker` | Server room di Cloudflare: membuat kode, mempertemukan dua pemain, meneruskan paket. |
| `apps/web` | Gambar (PixiJS), suara, kontrol, menu, tutorial. |
| `tools/art` | Memotong gambar di `art/source` jadi bagian badan dan lapisan arena. |
| `tools/e2e` | Uji main online dengan dua browser: jalankan `pnpm online`, lalu `node tools/e2e/online.cjs` (butuh Playwright). |
| `tools/balance` | Tabel persen KO dan duel bot lawan bot. |

Gambar hasil potongan sudah ikut di repo. Untuk membuatnya ulang:

```sh
pip install numpy scipy opencv-python-headless
python3 tools/art/build_atlas.py
```

Angka jurus ada di `packages/sim/src/moves.ts`. Setelah mengubahnya, jalankan `pnpm balance:ko` dan `pnpm balance:duel`, lalu perbarui `SELF_TEST_HASH` di `packages/sim/src/selftest.ts`.

## Cara kerja main online

Tiap HP menjalankan simulasi yang sama dan hanya bertukar input. Input lawan yang belum datang ditebak, lalu dihitung ulang kalau tebakannya salah. Input dikirim langsung antar HP lewat WebRTC. Kalau jalur langsung tidak tersambung, input lewat server room, jadi match tetap jalan dengan jeda sedikit lebih besar.

## Yang berbeda dari GDD v1.1

- Jalur cadangan online memakai WebSocket lewat server room, bukan TURN. Tidak perlu kunci tambahan dan bisa menembus Wi-Fi yang memblokir UDP.
- Pesan kendali (siap, mulai, hasil) lewat WebSocket, bukan DataChannel `control`. Server room yang membuat seed dan memulai match.
- Jatah berhenti 2 kali per match belum ada. Batas 10 detik sebelum kalah WO sudah ada.
- Pemain yang halamannya dimuat ulang di tengah match menerima state dari lawannya dan lanjut.

- Mengambil senjata saat sudah memegang jenis yang sama dihitung sebagai lemparan.
- Kalau sudah ada dua senjata lepas di arena, yang ketiga menggantikan yang sisa waktunya paling pendek.
- Ada state `TAUNT` (50 tick).
- HP yang dipegang tegak tidak diblokir. Panggungnya diputar 90 derajat, jadi tetap bisa main walau kunci rotasi aktif.
- Ada mode Latihan dengan lawan diam.
- Hanya Golok yang jatuh (usulan U2), walau data Bambu sudah ada.
