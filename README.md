# Jawara Clash

Platform fighter 1 lawan 1 di Pelataran Monas, jalan di browser HP dan desktop. Spesifikasi lengkap ada di [docs/GDD.md](docs/GDD.md) (v1.1).

Versi ini baru offline: lawan bot, latihan, dan 2 pemain satu keyboard. Main online belum dibuat.

## Menjalankan

```sh
pnpm install
pnpm dev        # buka alamat yang muncul, bisa dari HP di Wi-Fi yang sama
pnpm build      # hasilnya satu file: apps/web/dist/index.html
pnpm test
pnpm typecheck
```

Tambahkan `?touch` di alamat untuk memunculkan tombol sentuh di desktop, atau `?hash` untuk mencocokkan hasil simulasi antar browser.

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
| `apps/web` | Gambar (PixiJS), suara, kontrol, menu, tutorial. |
| `tools/art` | Memotong gambar di `art/source` jadi bagian badan dan lapisan arena. |
| `tools/balance` | Tabel persen KO dan duel bot lawan bot. |

Gambar hasil potongan sudah ikut di repo. Untuk membuatnya ulang:

```sh
pip install numpy scipy opencv-python-headless
python3 tools/art/build_atlas.py
```

Angka jurus ada di `packages/sim/src/moves.ts`. Setelah mengubahnya, jalankan `pnpm balance:ko` dan `pnpm balance:duel`, lalu perbarui `SELF_TEST_HASH` di `packages/sim/src/selftest.ts`.

## Yang berbeda dari GDD v1.1

- Mengambil senjata saat sudah memegang jenis yang sama dihitung sebagai lemparan.
- Kalau sudah ada dua senjata lepas di arena, yang ketiga menggantikan yang sisa waktunya paling pendek.
- Ada state `TAUNT` (50 tick).
- HP yang dipegang tegak tidak diblokir. Panggungnya diputar 90 derajat, jadi tetap bisa main walau kunci rotasi aktif.
- Ada mode Latihan dengan lawan diam.
- Hanya Golok yang jatuh (usulan U2), walau data Bambu sudah ada.
