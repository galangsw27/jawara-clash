# Jawhalla — Game Design Document (GDD) MVP v1.1

| Metadata Proyek | Spesifikasi Resmi |
| --- | --- |
| **Judul** | Jawhalla (dipilih 29 Desember 2026; judul kerja sebelumnya Jawara Clash). Merek dan domain belum dicek. |
| **Versi Dokumen** | v1.1, MVP Specification (29 Desember 2026). Menggantikan v1.0. |
| **Genre** | 2D Platform Fighter (Online PvP 1v1 Rollback Netcode) |
| **Platform Target** | Web Browser Desktop & Mobile (Zero-Install Universal Link) |
| **Tech Stack Utama** | TypeScript + PixiJS v8 + WebRTC DataChannel + Cloudflare Workers & Durable Objects + Cloudflare Realtime STUN/TURN |
| **Gaya Visual** | 2D Vector Rigged / Cel-Shaded Cartoon (outline gelap tebal, saturasi terarah, kontras tinggi) |

---

## 0. Apa yang Berubah dari v1.0

Nomor bab 1 sampai 14 tetap sama supaya rujukan lama masih berlaku. Bab 15 sampai 17 baru.

### Perbaikan

| Masalah di v1.0 | Perbaikan di v1.1 | Bab |
| --- | --- | --- |
| KO hampir mustahil: knockback nyaris tidak bertambah dengan damage | Pembagi rumus diganti dari 1000 ke `DMG_SCALE` (10). SAir Golok dengan angka v1.0 (8200/105) sekarang KO dari tengah arena mulai 136%. | 5 |
| Batas jatuh 900 dan 15.000 bentrok | Keduanya angka yang sama dalam satuan berbeda: 900 unit/detik = 15.000 sub-unit/tick. Semua kecepatan sekarang ditulis dalam sub-unit/tick. | 4, 5 |
| Sudut 35° melempar ke bawah | Sudut positif sekarang selalu berarti ke atas; rumus `vy` diberi tanda minus | 5 |
| Tangan kosong tidak punya Signature | Tiga Signature tangan kosong yang dipakai bersama | 9 |
| Light attack dan Signature tidak punya data lengkap | Semua jurus punya hitbox, daya, sudut, dan hitstun | 8, 9 |
| Kecepatan gerak serta efek DEX dan SPD kosong | Tabel gerak dan efek stat | 5, 7 |
| Satu hitbox per jurus tidak bisa memuat NLight 3-hit | `hitboxes[]` dengan jendela aktif dan `hitGroup` | 6 |
| Input buffer, recovery terpakai, dan senjata lempar tidak ada di state | Ditambahkan ke `FighterState` dan `WeaponDropState` | 6 |
| Paket 8 input bisa membuat match macet permanen | Paket mengirim ulang semua input yang belum di-ack | 11 |
| Rekonsiliasi desync tidak didefinisikan | Prosedur snapshot dari host | 11 |
| Aturan waktu habis tidak lengkap | Tabel hasil akhir | 1 |
| Alur orang ketiga, pilih karakter, pemain sendirian, dan tutorial kosong | Alur lengkap dari klik link sampai rematch | 15 |
| Landscape auto-lock tidak bisa di iPhone | Overlay "putar HP" | 4 |

### Keputusan yang Masih Usulan

Bagian bertanda **[U1]** dan seterusnya adalah pilihan desain yang diisi saat menulis v1.1, bukan keputusan final. Semuanya bisa diganti.

| Kode | Usulan | Alternatif |
| --- | --- | --- |
| **U1** | Bot yang bisa langsung dilawan untuk pemain yang datang sendirian | Matchmaking acak; butuh cukup banyak pemain online bersamaan |
| **U2** | Playtest pertama hanya Golok dan 12 Signature-nya, Bambu menyusul | Menunggu 24 Signature selesai |
| **U3** | Signature tangan kosong: 3 jurus bersama untuk semua karakter | 3 jurus unik per karakter (12 animasi baru) |
| **U4** | Jadwal 6 minggu, playtest pertama di akhir minggu 4 | Tetap 4 minggu dengan 2 karakter saja |
| **U5** | Sudden Death habis: damage lebih kecil menang; kalau sama, seri | Blast zone terus menyempit sampai ada KO |
| **U6** | Pilih karakter di lobi, 15 detik, pilihan lawan terlihat | Pilihan buta (blind pick) |
| **U7** | Hitstun berkurang 15% per jurus dalam satu combo | Tanpa pengurangan, dengan risiko combo tanpa akhir |
| **U8** | Tidak ada DI (korban mengubah arah lontaran) di MVP | DI ringan ±10° setelah playtest |
| **U9** | Waktu sambung ulang 10 detik (v1.0: 5 detik) | Tetap 5 detik |

### Keputusan yang Sudah Final

**2 stock per petarung** (v1.0: 3 stock), diputuskan 29 Desember 2026. Di simulasi bot, 2 stock punya median durasi 2,5–3,2 menit dan 3 stock 3,8–5,0 menit, sedangkan targetnya 1,5–2,5 menit. Angkanya satu konstanta, `START_STOCKS = 2`.

---

## 1. Ringkasan Eksekutif & Visi Produk

### Pitch Satu Kalimat

Platform fighter 2D ringan di browser tempat legenda Nusantara (Gatotkaca, Si Pitung) bertarung habis-habisan melawan pahlawan keseharian Indonesia (Bu Matic, Kang Parkir) di Pelataran Monas Senja—langsung bisa duel 1v1 lewat satu link WhatsApp/Discord tanpa install.

### 4 Pilar Desain Inti

- **Zero-Friction Viral Distribution:** Pemain beralih dari menonton klip video pendek (TikTok, Instagram Reels, YouTube Shorts) langsung masuk ke arena pertarungan aktif dalam kurun waktu di bawah 10 detik. Yang punya teman masuk lewat deep link `?room=ABCD`; yang datang sendirian langsung melawan bot **[U1]**. Tanpa registrasi akun, tanpa unduhan app store, dan tanpa splash screen yang menghambat.
- **Game Feel Kompetitif (60 Tick/Detik):** Kontrol instan tanpa kompromi floaty. Mengadopsi input buffer 8-tick yang responsif, hitstop berdampak fisik nyata, perhitungan knockback berbasis akumulasi persentase damage, serta pertarungan off-stage tepi jurang yang memacu adrenalin.
- **Efisiensi Produksi Ala Brawlhalla:** Memanfaatkan satu kerangka tulang (shared 2D bone rig) universal untuk semua karakter. Memadukan dua arketipe senjata bersama (Golok dan Bambu) ditambah satu set pertarungan tangan kosong (Unarmed), sehingga biaya aset tetap ramping dan fokus tim kreatif tertuju pada 6 jurus Signature unik per karakter serta humor lokal.
- **Rollback-Ready dari Baris Pertama:** Inti simulasi dibangun 100% deterministik menggunakan integer fixed-point murni. Seluruh state terisolasi dari Web API grafis maupun audio, sehingga online PvP tetap terasa responsif di jaringan seluler 4G/5G Indonesia.

### Aturan Pertandingan MVP

- **Format Utama:** 1v1 Stock Duel.
- **Kondisi Menang:** Masing-masing petarung memulai dengan 2 Stock (nyawa). Petarung yang pertama kali kehilangan seluruh 2 Stock dinyatakan kalah.
- **Batas Waktu Pertandingan:** 5 menit (setara tepat 18.000 tick pada clock 60 Hz).
- **Sudden Death:** Waktu disetel ke 1 menit (3.600 tick), kedua petarung kembali ke titik spawn dengan 1 stock dan damage 300% (3000 fixed-point), senjata yang dipegang tetap, dan blast zone dipersempit 15% (X ±867000, atas −663000, bawah +544000). Di simulasi, semua Signature dan SAir (untuk Bambu, ujungnya) langsung KO dari tengah arena pada kondisi ini (stat 5 lawan 5). SLight, serta DAir dan Ground Pound di atas lantai, tidak.

| Kondisi akhir | Hasil |
| --- | --- |
| Satu petarung kehabisan stock | Lawannya menang |
| Waktu habis, sisa stock berbeda | Stock lebih banyak menang |
| Waktu habis, sisa stock sama | Sudden Death, walaupun damage berbeda |
| Kedua petarung kehilangan stock terakhir di tick yang sama | Sudden Death |
| Sudden Death habis tanpa KO | Damage lebih kecil menang; kalau sama, seri **[U5]** |
| Double-KO di Sudden Death | Seri **[U5]** |
| Lawan keluar atau tidak kembali dalam batas waktu | Menang WO |

- **Lawan Bot [U1]:** Mode utama untuk pemain yang datang sendirian, juga dimainkan host sambil menunggu teman. Detail di bab 15.
- **Mode Latihan (Training / Local 2P):** Mode offline satu keyboard untuk 2 pemain, atau latihan melawan bot diam / bot pelompat.

### Status Hak Cipta & Kepatuhan IP

- **Gatotkaca & Si Pitung:** Merupakan figur folklor, wiracarita wayang Purwa, dan legenda rakyat Betawi berstatus public domain terbuka. Desain visual wajib berupa interpretasi kartun orisinal tim, dilarang menyalin corak kostum, armor, atau atribut turunan film layar lebar maupun komik komersial modern yang dilindungi hak cipta pihak ketiga.
- **Bu Matic & Kang Parkir:** Parodi budaya pop keseharian masyarakat Indonesia. Dilarang keras menampilkan logo merek sepeda motor, lambang instansi perhubungan/kepolisian resmi, stiker sponsor, atau nama aplikasi komersial nyata. Identitas karakter sepenuhnya dibangun melalui arketipe jenaka publik.

---

## 2. Arsitektur Tech Stack & Ekonomi Operasional

| Komponen Arsitektur | Pilihan Solusi Teknis | Alasan & Batasan Operasional |
| --- | --- | --- |
| **Renderer & Loop** | TypeScript + PixiJS v8 | Pakai renderer WebGL, yang direkomendasikan PixiJS untuk produksi. WebGPU dan Canvas di PixiJS v8 masih berstatus eksperimental, jadi keduanya bukan jalur utama ([dokumentasi PixiJS](https://pixijs.com/8.x/guides/components/renderers)). Target ukuran payload bundle awal <= 5 MB (gzipped). Simulasi fixed 60 tick/detik. |
| **Pipeline Rigging 2D** | Rig sprite modular di PixiJS | Hierarki sprite berbasis pivot ditulis sendiri di TypeScript. Rive bukan jalur utama: paket gratisnya menampilkan splash screen Rive, dan untuk menghilangkannya perlu paket berbayar ([harga Rive](https://rive.app/docs/account-admin/pricing)). Migrasi ke Spine Pro dilakukan pasca-validasi traksi pasar. |
| **Signaling & Room State** | Cloudflare Workers + Durable Objects | Alokasi room kode 4 huruf unik. Durable Objects mengelola state room 2-pemain dan koneksi WebSocket signaling. Kuota free tier mencakup 100.000 req/hari & 13.000 GB-s/hari ([harga](https://developers.cloudflare.com/durable-objects/platform/pricing)). Pakai WebSocket Hibernation supaya room yang menunggu tidak memakan kuota durasi. |
| **P2P Transport** | WebRTC DataChannel (Unreliable/Unordered) | Input rollback ditransmisikan tanpa head-of-line blocking TCP. Mengeliminasi antrean buffer paket saat terjadi packet loss sesaat pada jaringan seluler. |
| **NAT Traversal** | Cloudflare Realtime STUN/TURN | Jalur cadangan saat koneksi langsung gagal, misalnya karena symmetric NAT di jaringan seluler. Sediakan juga TURN lewat TCP/TLS 443 untuk Wi-Fi yang memblokir UDP. Alokasi free tier 1.000 GB egress/bulan ($0,05/GB berikutnya, [FAQ TURN](https://developers.cloudflare.com/realtime/turn/faq/)). |
| **Estimasi Bandwidth** | Sekitar 7,5 KB/detik per arah | Perkiraan: isi paket 30–40 byte ditambah sekitar 85 byte header (IP, UDP, DTLS, SCTP), 60 paket/detik. Duel 3 menit yang lewat relay memakai sekitar 2,7 MB untuk dua arah. Ukur ulang di Minggu 2. |

### Pemisahan 2 Dunia (Mandatory Architectural Boundary)

Arsitektur kode menerapkan isolasi total antara lapisan komputasi dan lapisan render:

1. **Simulation Core (`packages/sim`):**
   - Berjalan murni sebagai headless engine TypeScript.
   - Dilarang keras mengimpor pustaka browser: `window`, `document`, DOM, PixiJS, Web Audio API, `Date.now()`, `performance.now()`, atau `Math.random()`.
   - Menerima input murni berupa tupel: `stepMatch(currentState, inputP1, inputP2) -> nextState`.
2. **Presentation Layer (`apps/web`):**
   - Mengonsumsi snapshot read-only dari simulation core.
   - Menangani render sprite/rig, partikel hitstop, efek micro-shake layar, kamera dinamis (auto-framing jarak P1-P2), pemutaran audio synthesizer/SFX, dan display HUD.
   - Melakukan interpolasi visual transform antar-tick apabila monitor client berjalan di atas refresh rate 60 Hz (misal 120 Hz / 144 Hz).

---

## 3. Struktur Proyek (Monorepo Workspace)

```text
jawara-clash/
├── packages/
│   ├── sim/                 # Core simulasi deterministik (headless TS)
│   │   ├── constants.ts     # Tickrate 60Hz, POS_SCALE, batas fisika
│   │   ├── fixedMath.ts     # Integer clamp, Trig LUT 360 derajat, divFloor
│   │   ├── rng.ts           # PRNG deterministik (xorshift32)
│   │   ├── types.ts         # Interface state, hitbox, move data, input bitmask
│   │   ├── arena.ts         # Geometri Pelataran Monas Senja
│   │   ├── fighters.ts      # Stat 4 karakter MVP (22 poin)
│   │   ├── weapons.ts       # Unarmed, Golok, Bambu + skin mapping
│   │   ├── moves.ts         # Frame data light attacks, 24 Signature, 3 Signature tangan kosong
│   │   ├── physics.ts       # Gravitasi, gesekan, platform one-way, wall-slide
│   │   ├── combat.ts        # Overlap AABB/Circle, hitstop, rumus knockback
│   │   ├── snapshot.ts      # Serialize/deserialize ring buffer + FNV-1a hash
│   │   └── step.ts          # Fungsi tunggal stepMatch(state, inputs)
│   ├── bot/                 # Bot: baca state, hasilkan bitmask input (tanpa akses tulis ke sim)
│   └── net/                 # Lapisan jaringan WebRTC & Rollback
│       ├── protocol.ts      # Binary encoder/decoder DataView (input + ack)
│       ├── rollback.ts      # Input delay, prediksi, rollback replay loop, time sync
│       ├── webrtc.ts        # PeerConnection, DataChannel, ICE/TURN config
│       └── signaling.ts     # WebSocket client ke Cloudflare Durable Object
├── apps/
│   ├── web/                 # Vite + TypeScript + PixiJS v8 client
│   │   ├── assets/          # Turnaround/part rig, weapon sheets, arena, VFX, SFX
│   │   ├── input/           # Keyboard handler + mobile landscape touch overlay
│   │   ├── renderer/        # Arena parallax, fighter rig, VFX pool, debug hitbox
│   │   ├── audio/           # Web Audio synthesizer/loader (unlock on gesture)
│   │   ├── ui/              # Lobby, Room Code share, HUD damage/stock, KO banner
│   │   └── main.ts          # Loop fixed-timestep akumulator 1/60s
│   └── worker/              # Cloudflare Worker + Durable Objects
│       ├── src/index.ts     # Routing HTTP /api/room, /api/turn-creds, WS upgrade
│       └── src/roomDO.ts    # Room 2-pemain, relay SDP/ICE, timeout cleanup
├── tools/
│   └── balance/             # Skrip KO%, combo, dan duel bot; dijalankan ulang tiap angka jurus berubah
└── package.json
```

---

## 4. Kontrol, Input Bitmask, & Game Feel

### Input Bitmask (`uint16` per petarung per tick)

| Bit | Desimal | Konstanta Nama | Fungsi Perilaku |
| --- | --- | --- | --- |
| 0 | 1 | `INPUT_LEFT` | Gerak ke kiri / hadap kiri di darat & udara |
| 1 | 2 | `INPUT_RIGHT` | Gerak ke kanan / hadap kanan di darat & udara |
| 2 | 4 | `INPUT_UP` | Arah atas untuk air dodge dan lempar senjata; pada serangan sama dengan netral |
| 3 | 8 | `INPUT_DOWN` | Varian serangan bawah / platform drop (ketuk) / fast-fall di udara (tahan) |
| 4 | 16 | `INPUT_JUMP` | Lompat tanah (jump) & lompat udara (air jump) |
| 5 | 32 | `INPUT_LIGHT` | Serangan ringan cepat (tergantung senjata & arah) |
| 6 | 64 | `INPUT_SIG` | Serangan berat / Signature unik karakter |
| 7 | 128 | `INPUT_DODGE` | Spot dodge (tanpa arah) / dash darat (dengan arah) / air dodge |
| 8 | 256 | `INPUT_PICKUP` | Mengambil senjata aktif / Melempar senjata aktif |
| 9 | 512 | `INPUT_TAUNT` | Emote provokasi visual singkat (terbuka diserang) |

Bit 10–15 cadangan dan wajib 0.

### Pemetaan Tombol ke Jurus

| Tombol | Netral / Atas | Samping | Bawah |
| --- | --- | --- | --- |
| Light di darat | NLight | SLight | DLight |
| Light di udara | NAir | SAir | DAir |
| Signature di darat | N-Sig | S-Sig | D-Sig |
| Signature di udara | Recovery | Recovery | Ground Pound |

- LEFT dan RIGHT yang ditekan bersamaan dianggap netral.
- Kalau beberapa tombol aksi ditekan di tick yang sama, prioritasnya Light, Signature, Dodge, lalu Jump.
- Di atas platform, DOWN ditunda 4 tick sebelum menjadi platform drop. Kalau Light atau Signature ditekan dalam 4 tick itu, yang keluar adalah DLight atau D-Sig.
- Signature hanya bisa keluar di darat, dan tidak bisa membuat pemakainya jatuh dari tepi.

### Skema Kontrol Default

- **Desktop P1:** A / D (Kiri / Kanan), W / S (Atas / Turun Platform), Space atau W (Lompat), J (Light Attack), K (Signature Attack), L (Dodge / Dash), H (Pickup / Throw), U (Taunt).
- **Desktop P2 (Local Mode):** Tombol Panah (Navigasi Arah), Numpad 0 (Lompat), Numpad 1 (Light Attack), Numpad 2 (Signature Attack), Numpad 3 (Dodge), Numpad Enter (Pickup / Throw), Numpad Decimal (Taunt). Laptop tanpa numpad: Panah Atas (Lompat), titik (Light), garis miring (Signature), Shift kanan (Dodge), Enter (Pickup / Throw).
- **Keyboard:** Baca `event.code`, bukan `event.key`, dan panggil `preventDefault()` untuk Spasi serta tombol panah supaya halaman tidak ikut bergeser. Menekan W mengirim UP dan JUMP sekaligus.
- **Mobile (Landscape):**
  - Android Chrome: tombol "Main" meminta fullscreen, lalu `screen.orientation.lock('landscape')`. iPhone: Safari iOS tidak mendukung orientation lock di versi mana pun ([caniuse](https://caniuse.com/mdn-api_screenorientation_lock)), jadi tampilkan overlay "Putar HP kamu" selama layar masih portrait. Overlay yang sama dipakai kalau lock di Android gagal.
  - HUD dan tombol memakai `env(safe-area-inset-*)`, dan tinggi layar memakai `100dvh` karena bilah Safari ikut memakan ruang.
  - Sisi Kiri: Dynamic floating virtual joystick berdiameter 120px dengan deadzone 15% dan snapping arah tegas. Mengarahkan joystick ke bawah melewati ambang 70% memicu platform drop atau fast-fall.
  - Sisi Kanan: Tata letak cluster 4 tombol sentuh berdiameter 64px berbentuk belah ketupat ergonomis: Bawah (Jump), Kiri (Light), Atas (Signature), Kanan (Dodge).
  - Tombol Kontekstual: Tombol Pickup / Throw muncul mengambang dan menyala di atas cluster tombol aksi hanya ketika petarung berada dalam radius interaksi senjata (<= 55 unit) atau sedang menggenggam senjata. Tombol Taunt kecil ada di bawah avatar P1.

### State Machine Karakter

Siklus hidup state petarung dimodelkan secara deterministik melalui enum berikut:

- `IDLE`: Karakter berpijak di tanah, siap menerima segala transisi aksi.
- `RUN`: Berlari di atas permukaan panggung dengan akselerasi integer bertahap.
- `JUMP_SQUAT`: Ancang-ancang 3 tick sebelum kaki lepas dari tanah.
- `JUMP`: Melakukan inisiasi lompatan ke udara (tercatat sisa lompatan).
- `FALL`: Terpengaruh gravitasi di udara, dapat mengeksekusi fast-fall.
- `WALL_SLIDE`: Menempel dan meluncur perlahan pada dinding vertikal arena.
- `DODGE`: Tiga varian dengan cooldown bersama 60 tick sejak dimulai:
  - Spot dodge: total 24 tick, kebal 18 tick pertama, diam di tempat.
  - Dash darat: total 14 tick, kebal 8 tick pertama, laju 12000.
  - Air dodge: total 24 tick, kebal 18 tick pertama, laju awal 9000 ke arah input (dikali 930/1000 tiap tick), tanpa gravitasi. Satu kali per lompatan ke udara; kembali tersedia saat mendarat atau terkena pukulan.
- `ATTACK_STARTUP`: Frame persiapan jurus, belum memunculkan hitbox aktif.
- `ATTACK_ACTIVE`: Frame aktif di mana kotak hitbox bertabrakan dengan hurtbox musuh.
- `ATTACK_RECOVERY`: Frame pemulihan karakter, tidak dapat bergerak sebelum animasi tuntas.
- `HITSTUN`: Terkena dampak knockback dan kuncian serangan lawan, kontrol terkunci.
- `DEAD_WAIT`: Terlempar melewati blast zone, menunggu 60 tick sebelum spawn ulang.
- `RESPAWN_INVULN`: Muncul di sisi yang berlawanan dari lawan, di (±200000, −300000), damage 0% (300% di Sudden Death), tanpa senjata, dan kebal 120 tick (2 detik). Petarung bisa bergerak penuh; kebal hilang begitu serangan dimulai.

`invulnTicks` adalah satu-satunya sumber kebenaran untuk status kebal. Tidak ada tabrakan badan antar petarung, jadi keduanya bisa saling menembus.

### Standar Game Feel ("Juice")

- **Multi-jump:** 1 lompatan awal dari tanah + 2 lompatan tambahan di udara. Lompatan udara kembali penuh saat mendarat atau mulai wall-slide. Recovery hanya satu kali di udara, dan kembali tersedia saat mendarat atau terkena pukulan, tidak dari dinding. Tiga lompatan ditambah Recovery Golok mencapai sekitar 594 unit.
- **Input Buffer Ring:** Buffer selebar 8 tick (~133 ms). Buffer menyimpan satu aksi terakhir beserta arahnya saat ditekan. Aksi itu keluar di frame pertama karakter bebas, lalu dihapus. Selama hitstop input tetap direkam, tetapi umur buffer tidak berkurang. Buffer adalah bagian dari state simulasi (bab 6), sehingga ikut ter-rollback.
- **Hitstop (Freeze Frames):** Saat hitbox berhasil mengenai lawan, simulasi posisi kedua karakter dibekukan sesaat:
  - Serangan Ringan (Light Attack): 3–4 tick.
  - Serangan Berat (Signature): 5–9 tick.
  - Pukulan Kencang: 12 tick disertai zoom kamera 8%, dipicu saat `knockbackMag >= 24000`. Simulasi tidak bisa tahu sebuah pukulan pasti KO saat pukulan itu mengenai, jadi pemicunya adalah besar daya.
  - Timer pertandingan, senjata jatuh, dan entitas ikut berhenti selama hitstop.
  - Selama hitstop, sprite target bergetar horizontal (micro-shake) sebesar ±2 pixel dan partikel hit-spark terlempar searah sudut serang.
- **Fast-fall & Platform Drop:** Menahan arah DOWN saat jatuh mempercepat kecepatan terminal jatuh sebesar 1,45x (dari 15000 ke 21750 sub-unit/tick), dengan gravitasi 2x begitu petarung mulai turun. Mengetuk DOWN satu kali di atas platform semi-solid (one-way) membuat karakter menembus lantai ke bawah.
- **Wall-Slide & Wall-Jump:** Menempel pada dinding samping Pelataran Monas menahan kecepatan jatuh (vy maksimal 3333 sub-unit/tick, setara 200 unit/detik), selama pemain menahan arah ke dinding. Wall-jump memberi vx 9000 menjauhi dinding dan vy −17000. Diterapkan batas maksimal 12 sentuhan dinding beruntun tanpa menyentuh lantai utama; sentuhan ke-13 akan kehilangan daya cengkeram dinding dan meluncur bebas ke bawah guna membasmi taktik stall tanpa akhir.

---

## 5. Simulasi Deterministik, Matematika Fixed-Point, & Rumus Knockback

### Konstanta Skala Integer

- `TICK_RATE = 60` (Durasi logis per tick = 16,666... ms, clock discrete bulat).
- `POS_SCALE = 1000` (1 unit ruang koordinat setara 1.000 sub-unit integer. Misal: batas tepi panggung -380 direpresentasikan sebagai -380000).
- `DMG_SCALE = 10` (1,0% damage direpresentasikan sebagai integer 10. Misal: damage 26,5% disimpan sebagai 265. Batas akumulasi damage maksimum adalah 7000 alias 700,0%).
- `GRAVITY = 980` (Akselerasi gravitasi ke bawah = 980 sub-unit/tick^2).
- `KB_GRAVITY = 500` (Gravitasi khusus selama HITSTUN, supaya lontaran datar sempat mencapai blast zone samping).
- `TERMINAL_VELOCITY = 15000` (Batas laju jatuh maksimum = 15.000 sub-unit/tick, setara 900 unit/detik).

**Aturan satuan:** semua kecepatan di dokumen dan kode memakai sub-unit/tick, dengan Y positif ke bawah. Untuk mengubah dari unit/detik, kalikan 1000 lalu bagi 60.

### Konstanta Gerak

| Konstanta | Nilai (sub-unit/tick) | Hasil di simulasi |
| --- | --- | --- |
| `RUN_SPEED` | 7000 + (SPD − 5) × 350 | Menempuh 680 unit dalam 101 tick pada SPD 5 |
| `RUN_ACCEL` / `GROUND_FRICTION` | 900 / 800 | Laju penuh dalam sekitar 8 tick |
| `AIR_SPEED` | 6200 + (SPD − 5) × 250 | |
| `AIR_ACCEL` / `AIR_FRICTION` | 550 / 200 | |
| `JUMP_VELOCITY` | −19300 | Tinggi 180 unit; sampai ke platform sayap (150 unit) dengan satu lompatan |
| `AIR_JUMP_VELOCITY` | −17000 | |
| `FAST_FALL_VELOCITY` | 21750 | |
| `WALL_SLIDE_VELOCITY` | 3333 | |
| Tinggi hurtbox / lebar | 90 / 44 unit | Titik (x, y) petarung ada di telapak kaki |

### Aturan Anti-Desync

- Dilarang keras menggunakan tipe bilangan pecahan/float (number non-integer) dalam komputasi koordinat, vektor kecepatan, akumulasi damage, cooldown, dan durasi state.
- Trigonometri dihitung menggunakan Lookup Table statis `COS_LUT[360]` dan `SIN_LUT[360]` bertipe `Int32Array` dengan resolusi derajat bulat skala 1000 (contoh: `cos(0) = 1000`, `sin(90) = 1000`, `cos(180) = -1000`). Isi tabel ditulis sebagai angka literal di kode, jangan dihitung memakai `Math.sin()` saat runtime karena hasilnya bisa berbeda antar browser.
- Pembagian integer wajib menggunakan `Math.trunc()` guna memastikan pembulatan ke arah nol yang seragam di arsitektur engine V8 (Chrome/Node) maupun JavaScriptCore (Safari iOS). Tambahkan `| 0` pada hasil akhir untuk menghilangkan nilai `-0`.
- Inisialisasi Pseudo-Random Number Generator deterministik memanfaatkan algoritma `xorshift32` dengan state benih `matchSeed` uint32 dari Durable Object. Saat rematch, host membuat seed baru dan mengirimnya lewat channel `control`. Seed 0 tidak boleh dipakai.

### Rumus Knockback & Hitstun

```ts
// Semua variabel integer. Pembagian memakai Math.trunc.

// 1. Daya efektif. damageFixed memakai skala x10, jadi dibagi DMG_SCALE.
//    forceScale = tambahan daya untuk setiap 1% damage target SEBELUM pukulan ini.
const effectivePower = hit.baseForce
  + Math.trunc((target.damageFixed * hit.forceScale) / DMG_SCALE);

// 2. Stat: selisih 1 poin = 3,5% daya
const statMult = 1000 + (attackerStats.str - targetStats.def) * 35;
const knockbackMag = Math.min(60000, Math.trunc((effectivePower * statMult) / 1000));

// 3. Arah. angleDeg 0 = searah hadap, 90 = ke atas, 270 = ke bawah.
//    Y positif ke bawah, karena itu vy diberi tanda minus.
target.vx = (facing * Math.trunc((knockbackMag * COS_LUT[hit.angleDeg]) / 1000)) | 0;
target.vy = (-Math.trunc((knockbackMag * SIN_LUT[hit.angleDeg]) / 1000)) | 0;

// 4. Target di darat yang dipukul ke bawah memantul ke atas dengan 60% daya
if (target.grounded && target.vy > 0) target.vy = -Math.trunc((target.vy * 600) / 1000);

// 5. Hitstun, berkurang 15% per jurus dalam satu combo (minimal 40%) [U7]
const rawHitstun = Math.min(65, hit.baseHitstun + Math.trunc(knockbackMag / 420));
const comboScale = Math.max(400, 1000 - (target.comboCount - 1) * 150);
target.hitstunTicks = Math.trunc((rawHitstun * comboScale) / 1000);

// 6. Damage ditambahkan terakhir
target.damageFixed = Math.min(7000, target.damageFixed + hit.damage * DMG_SCALE);
```

`comboCount` bernilai 1 untuk pukulan pertama, dan bertambah saat jurus **baru** mengenai target yang masih HITSTUN. Hit kedua dan ketiga dari jurus yang sama tidak menambahnya.

**Gerak selama HITSTUN, tiap tick:** `vx` dan `vy` dikali `AIR_DRAG` (985/1000), lalu `vy` ditambah `KB_GRAVITY`. Batas laju jatuh tidak berlaku. Petarung menembus platform sayap (di luar HITSTUN, menahan DOWN saat jatuh juga menembusnya). Di lantai utama, `vy` di atas 6000 memantul 60%, dan di bawah itu petarung meluncur dengan `vx` dikali 900/1000. Menabrak sisi samping pelataran memantulkan `vx` 50%.

**Pukulan serentak:** semua hit di satu tick dikumpulkan dulu, lalu diterapkan bersama. Dua petarung bisa saling mengenai (trade), dan urutan P1/P2 tidak memberi keuntungan.

### Hasil Kalibrasi KO

Hasil simulasi headless: penyerang STR 5, target DEF 5, dan target berusaha pulang dengan lompatan serta Recovery setelah hitstun selesai. "Tengah" berarti X = 0, "tepi" berarti X = 300. Persentase adalah damage target sebelum pukulan.

| Pukulan | KO dari tengah | KO dari tepi | Tepi, STR 8 ke DEF 4 | Tepi, STR 5 ke DEF 8 |
| --- | --- | --- | --- | --- |
| SAir Golok (angka v1.0, 8200/105) | 136% | 79% | 60% | 97% |
| S-Sig Gatotkaca Golok (angka v1.0, 9400/118) | 150% | 58% | 41% | 74% |
| N-Sig Gatotkaca Golok (KO ke atas) | 149% | 149% | 123% | 173% |
| SAir tangan kosong | 186% | 115% | 90% | 139% |

Angka KO per jurus ada di tabel bab 8 dan 9. S-Sig KO cukup awal di tepi arena, terutama dari Gatotkaca; ini yang pertama perlu diperhatikan saat playtest.

---

## 6. Skema Data TypeScript (Siap Pakai AI Coding Agent)

```ts
// ==========================================
// JAWARA CLASH — CORE SIMULATION TYPE SYSTEM
// ==========================================

export type FighterId = 'gatotkaca' | 'si_pitung' | 'bu_matic' | 'kang_parkir';

export type WeaponArchetype = 'unarmed' | 'golok' | 'bambu';

export type MoveId =
  | 'nlight' | 'slight' | 'dlight'
  | 'nair'   | 'sair'   | 'dair'
  | 'recovery' | 'ground_pound'
  | 'nsig'   | 'ssig'   | 'dsig';

export type FighterActionState =
  | 'IDLE' | 'RUN' | 'JUMP_SQUAT' | 'JUMP' | 'FALL' | 'WALL_SLIDE' | 'DODGE'
  | 'ATTACK_STARTUP' | 'ATTACK_ACTIVE' | 'ATTACK_RECOVERY'
  | 'HITSTUN' | 'DEAD_WAIT' | 'RESPAWN_INVULN';

export interface HitboxDef {
  activeFrom: number;        // Tick pertama & terakhir hitbox aktif, dihitung dari awal fase active
  activeTo: number;
  hitGroup: number;          // Satu group hanya bisa kena sekali per eksekusi jurus.
                             // Multi-hit = group berbeda. Sweet spot = group sama, urutan pertama menang.
  offsetX: number;           // Pusat kotak dari telapak kaki, sub-unit; dikali facing
  offsetY: number;           // Sub-unit integer (skala 1000)
  halfW: number;             // Lebar separuh kotak AABB
  halfH: number;             // Tinggi separuh kotak AABB
  damage: number;            // Nilai persen bulat (misal 28 = 28%)
  baseForce: number;         // Daya knockback dasar integer
  forceScale: number;        // Tambahan daya per 1% damage target
  angleDeg: number;          // 0 = depan, 90 = atas, 270 = bawah
  baseHitstun: number;       // Frame kuncian hitstun dasar (tick)
  hitstopTicks: number;      // Freeze frame benturan (tick)
}

export interface MoveFrameData {
  id: MoveId;
  startupTicks: number;
  activeTicks: number;
  recoveryTicks: number;
  selfVxByPhase?: [number, number, number]; // vx ditetapkan tiap tick selama fase; dikali facing
  launchVy?: number;         // vy ditetapkan sekali di tick active pertama (Recovery)
  fallVy?: number;           // Ground Pound: laju jatuh selama active, sampai mendarat atau 70 tick
  onHitSelfVy?: number;      // Pogo Bambu DAir
  hitboxes: HitboxDef[];     // Kosong untuk jurus yang hanya memunculkan entitas
  spawnsEntity?: 'sandal' | 'cone';
}

export interface SignatureEntityState {
  active: boolean;
  kind: 'none' | 'sandal' | 'cone';
  x: number;                 // Posisi sub-unit integer
  y: number;
  vx: number;                // Kecepatan horizontal integer
  vy: number;                // Kecepatan vertikal integer
  ttlTicks: number;          // Sisa durasi hidup entitas (Time To Live)
  armTicks: number;          // Cone baru aktif setelah nilai ini 0
  facing: 1 | -1;
}

export interface HurtboxDef {
  halfW: number;             // Kotak pasif penerima serangan
  halfH: number;
}

export interface FighterStats {
  str: number;               // 1 s/d 10 (Total kombinasi = 22)
  dex: number;
  def: number;
  spd: number;
}

export interface FighterState {
  id: FighterId;
  x: number;                 // Posisi horizontal dalam sub-unit
  y: number;                 // Posisi vertikal dalam sub-unit
  vx: number;                // Kecepatan horizontal sub-unit/tick
  vy: number;                // Kecepatan vertikal sub-unit/tick
  facing: 1 | -1;            // 1 = Kanan, -1 = Kiri
  state: FighterActionState;
  stateTick: number;         // Timer tick dalam state aktif saat ini
  moveId: MoveId | null;     // Jurus aktif yang sedang berjalan
  moveTick: number;          // Frame counter jurus yang sedang dieksekusi
  attackSerial: number;      // Bertambah tiap jurus dimulai; dipakai untuk menghitung combo
  hitGroupMask: number;      // Bit per hitGroup yang sudah mengenai target
  damageFixed: number;       // Akumulasi damage (skala x10: 1000 = 100.0%)
  stocks: number;            // Sisa nyawa (START_STOCKS = 2)
  weapon: WeaponArchetype;   // Senjata yang sedang digenggam
  grounded: boolean;
  onPlatform: boolean;       // true = platform sayap, false = lantai utama
  jumpsLeft: number;         // Sisa jatah lompat udara (maksimal 2)
  recoveryAvailable: boolean;
  airDodgeAvailable: boolean;
  wallSide: -1 | 0 | 1;      // Dinding yang sedang disentuh
  wallTouches: number;       // Akumulasi sentuhan dinding vertikal
  dodgeCooldownTicks: number;
  hitstunTicks: number;
  comboCount: number;        // Jurus beruntun yang diterima selama HITSTUN
  lastHitSerial: number;     // attackSerial penyerang yang terakhir mengenai
  platformDropTicks: number; // Tunda 4 tick sebelum platform drop
  prevInput: number;         // Bitmask tick sebelumnya, untuk deteksi tombol baru ditekan
  bufferedAction: number;    // Bit aksi di buffer, 0 = kosong
  bufferedDir: number;       // Arah saat aksi ditekan
  bufferTicks: number;       // Sisa umur buffer, 8 ke 0
  invulnTicks: number;       // Durasi kebal (misal saat respawn atau dodge)
  hurtbox: HurtboxDef;
  entity: SignatureEntityState; // Alokasi slot entitas proyektil tunggal
}

export interface WeaponDropState {
  mode: 'none' | 'falling' | 'ground' | 'thrown';
  archetype: WeaponArchetype;
  x: number;
  y: number;
  vx: number;
  vy: number;
  owner: -1 | 0 | 1;         // Pelempar; -1 kalau bukan lemparan
  ttlTicks: number;
}

export interface GameStateSnapshot {
  tick: number;
  rngState: number;          // Benih PRNG integer 32-bit xorshift
  timerTicks: number;        // Sisa waktu pertandingan (18.000 tick -> 0)
  hitstopTicks: number;      // Global hitstop freeze counter
  phase: 'WARMUP' | 'FIGHT' | 'SUDDEN_DEATH' | 'MATCH_OVER';
  phaseTick: number;
  winner: -1 | 0 | 1 | 2;    // -1 belum ada, 2 seri
  fighters: [FighterState, FighterState];
  drops: [WeaponDropState, WeaponDropState]; // Maksimal 2 senjata lepas, termasuk yang sedang dilempar
}

// ==========================================
// CONTOH DATA KONKRET: GATOTKACA GOLOK S-SIG
// ==========================================

export const GATOTKACA_GOLOK_SSIG: MoveFrameData = {
  id: 'ssig',
  startupTicks: 16,
  activeTicks: 7,
  recoveryTicks: 24,
  selfVxByPhase: [4500, 18000, 2000], // Melesat cepat saat fase aktif
  hitboxes: [{
    activeFrom: 0,
    activeTo: 6,
    hitGroup: 0,
    offsetX: 65000,          // Di depan badan karakter
    offsetY: -50000,         // Ketinggian dada (tinggi badan 90 unit)
    halfW: 42000,
    halfH: 28000,
    damage: 28,              // 28% Damage
    baseForce: 9400,         // Daya ledak tinggi
    forceScale: 118,         // +118 daya per 1% damage
    angleDeg: 35,            // Ke depan dan ke atas
    baseHitstun: 28,
    hitstopTicks: 9
  }]
};
```

Warmup berlangsung 180 tick ("3, 2, 1, LAGA!"); input diabaikan dan `timerTicks` belum berjalan. Angka tick di aturan spawn senjata dihitung sejak fase FIGHT.

---

## 7. Roster 4 Karakter MVP & Panduan Rigging 2D

### Tabel Atribut Karakter (Total Stat Tepat 22 Poin)

| Karakter | Arketipe & Profil | STR | DEX | DEF | SPD | Palet Visual Khas | Aksesori Rig Terpisah |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Gatotkaca** *(Otot Kawat)* | Legenda Wayang — Heavy Aerial Bruiser | **8** | **4** | **6** | **4** | Emas Antakusuma, Merah Crimson, Marun Tua | Pasang sayap mekanis emas-merah & sanggul konde wayang |
| **Si Pitung** *(Jawara Rawa Belong)* | Legenda Rakyat — Balanced Silat Fighter | **5** | **7** | **5** | **5** | Putih Baju Sadariah, Hitam Beludru Peci, Merah Selendang | Ujung kain selendang merah menggantung dinamis |
| **Bu Matic** *(Ratu Sein Kiri)* | Parodi Komedi Urban — Rushdown Trickster | **4** | **6** | **4** | **8** | Helm Toska-Pink Kaca Pelangi, Daster Teal-Pink, Celemek Kuning | Ujung celemek menjuntai & totebag belanja di pinggul |
| **Kang Parkir** *(Muncullah Tuan)* | Parodi Komedi Urban — Zoner / Trap Controller | **6** | **3** | **8** | **5** | Rompi Neon Oranye-Hijau Terang, Celana Navy, Handuk Putih | Handuk good morning di bahu & peluit tergantung di leher |

### Efek Stat

| Stat | Efek per poin dari nilai tengah 5 |
| --- | --- |
| STR | Daya knockback yang diberikan +3,5%. Tidak mengubah damage. |
| DEF | Daya knockback yang diterima −3,5% |
| DEX | Recovery semua jurus −2,5%, dibulatkan ke bawah. Startup tidak berubah. Ground Pound tidak terpengaruh. |
| SPD | Laju lari +350 dan laju udara +250 sub-unit/tick |

| Karakter | Laju lari | Laju udara | Recovery jurus 20 tick menjadi | Daya pukul ke DEF 5 | Daya diterima dari STR 5 |
| --- | --- | --- | --- | --- | --- |
| Gatotkaca | 6650 | 5950 | 20 tick | 110,5% | 96,5% |
| Si Pitung | 7000 | 6200 | 19 tick | 100% | 100% |
| Bu Matic | 8050 | 6950 | 19 tick | 96,5% | 103,5% |
| Kang Parkir | 7000 | 6200 | 21 tick | 103,5% | 89,5% |

### Hierarki Tulang Standar (Shared 2D Rigging Skeleton)

Seluruh 4 karakter menggunakan struktur hierarki tulang skeletal yang identik secara 1:1. MVP hanya butuh satu arah pandang di arena, yaitu Side-Right; hadap kiri memakai `scale.x = -1`. Turnaround Front dipakai untuk layar pilih karakter, sedangkan Back dan Side-Left tidak perlu dipotong.

```text
root
└── pelvis
    ├── torso
    │   ├── neck
    │   │   └── head
    │   ├── armL_upper
    │   │   └── armL_fore
    │   │       └── handL
    │   ├── armR_upper
    │   │   └── armR_fore
    │   │       └── handR
    │   │           └── weaponSocket  <-- Titik anchor penempelan senjata
    │   ├── aux_wing_or_cape_L        <-- Sayap Gatot / Selendang Pitung
    │   └── aux_wing_or_cape_R
    ├── legL_upper
    │   └── legL_calf
    │       └── footL
    └── legR_upper
        └── legR_calf
            └── footR
```

**Panduan Integrasi Mesin:**

- Seluruh animasi jurus dasar (Light Attacks & Gerak Fisika) hanya dibuat satu kali pada kerangka skeletal universal ini.
- Mengganti karakter di layar dilakukan murni dengan teknik slot swap / texture swap pada part body rig tanpa memodifikasi jalur tulang atau timing keyframe.
- Slot `weaponSocket` pada `handR` menjadi acuan koordinat penempelan sprite senjata yang digenggam atau dilepaskan.

---

## 8. Sistem Senjata Bersama (2 Archetype + Unarmed)

### Aturan Pickup & Spawn Senjata

- **Spawn Perdana:** Senjata pertama jatuh dari langit arena tepat pada tick 180 (detik ke-3 pertandingan) di titik koordinat tengah `(0, -260000)`.
- **Jenis Senjata:** Acak rata antara Golok dan Bambu memakai RNG match. Selama playtest pertama hanya Golok **[U2]**.
- **Umur:** Senjata di arena hilang setelah 600 tick (10 detik) dan berkedip di 120 tick terakhir. Jatuh dengan laju tetap 8000 sampai lantai utama.
- **Siklus Berkala:** Penurunan senjata berikutnya dipicu secara acak berkala tiap 720 tick (12 detik) pada rentang koordinat `X = -280000` s/d `+280000`.
- **Kapasitas Arena:** Maksimal hanya boleh ada 2 item drop senjata aktif yang tergeletak di arena panggung dalam satu waktu. Kalau kedua slot terisi, jadwal spawn itu dilewati.
- **KO:** Senjata yang dipegang ikut hilang. Petarung respawn dengan tangan kosong.
- **Interaksi Ambil/Lempar:** Petarung yang berada dalam radius <= 55 unit (55.000 sub-unit) dapat menekan tombol PICKUP. Kalau dua petarung mengambil senjata yang sama di tick yang sama, yang lebih dekat menang; kalau jaraknya sama, ditentukan satu bit RNG match.
- **Pegang senjata lalu tekan PICKUP:** Tanpa arah dan ada senjata lain dalam radius berarti tukar. Selain itu berarti lempar ke arah yang ditahan (kiri, kanan, atas, atau bawah; tanpa arah berarti ke depan).
- **Senjata Lempar:** Laju 16000, gravitasi 300, umur 90 tick, kotak 20 × 10 unit. Damage 8%, baseForce 5000, forceScale 30, sudut 45°, baseHitstun 14, hitstop 4. Hilang setelah mengenai lawan atau lantai, dan tidak bisa mengenai pelemparnya.

### Pemetaan Visual Skin Senjata (Hitbox & Frame Data Identik 100%)

| Senjata | Gatotkaca | Si Pitung | Bu Matic | Kang Parkir |
| --- | --- | --- | --- | --- |
| **Golok** *(All-Rounder)* | Golok Baja Ukir Emas | Golok Betawi Klasik | Pisau Dapur Daging Kartun | Papan Rambu Segitiga Merah-Kuning |
| **Bambu** *(Zoning/Spacing)* | Tombak Pusaka Bersayap | Bambu Runcing Pita Merah | Gagang Sapu / Kemoceng Panjang | Tongkat Lampu Neon Lalu Lintas |
| **Unarmed** *(Brawling)* | Tinju Brawijaya Emas | Silat Pukulan Beksi | Cakaran Belanja Emak-Emak | Dorongan Aba-Aba Parkir |

### Tabel Frame Data Light Attacks (Tick 60 Hz)

Startup, active, dan recovery tidak berubah dari v1.0. Recovery untuk DEX 5. Untuk Ground Pound, recovery dihitung sejak mendarat.

| Senjata | Jurus (Move ID) | Startup | Active | Recovery | Karakteristik Mekanik |
| --- | --- | --- | --- | --- | --- |
| **Golok** | NLight | 5 | 10 | 13 | Tebasan 3 hit cepat di tempat, mengunci posisi musuh di depan |
| | SLight | 6 | 8 | 14 | Langkah lunge maju dengan ayunan horizontal, pemicu combo |
| | DLight | 7 | 5 | 16 | Tebasan menyapu lantai yang melontarkan musuh ke atas (combo starter ke SAir) |
| | NAir | 6 | 7 | 15 | Putaran bilah 360 derajat di udara melingkupi hurtbox tubuh |
| | SAir | 8 | 6 | 17 | Tebasan horizontal berdaya dorong kuat, kill-confirm andalan di 135%+ |
| | DAir | 9 | 7 | 18 | Hujaman pedang ke arah bawah diagonal dengan efek spike jika mengenai musuh off-stage |
| | Recovery | 7 | 9 | 20 | Lompatan tebasan vertikal menjulang ke atas sebagai penambah ketinggian panggung |
| | Ground Pound | 11 | Aktif jatuh | 22 | Hujaman tegak lurus ke dasar jurang berkecepatan tinggi |
| **Bambu** | NLight | 6 | 11 | 16 | Tiga tusukan jarak jauh beruntun menahan musuh mendekat |
| | SLight | 8 | 7 | 18 | Ayunan horizontal berjangkauan panjang disertai langkah maju |
| | DLight | 7 | 6 | 15 | Tusukan cungkil anti-air miring 45 derajat (combo starter ke Recovery) |
| | NAir | 7 | 8 | 16 | Ayunan bambu melengkung menyapu area di atas kepala |
| | SAir | 9 | 7 | 19 | Dorongan lurus menusuk ke depan dengan sweet-spot di ujung bambu |
| | DAir | 8 | 10 | 17 | Pogo thrust vertikal ke arah bawah, memantul naik saat menyentuh target |
| | Recovery | 8 | 12 | 21 | Putaran baling-baling bambu helikopter mengangkat karakter naik perlahan |
| | Ground Pound | 12 | Aktif jatuh | 23 | Hujaman bor bambu lurus ke bawah dengan knockback tegak |
| **Unarmed** | NLight | 4 | 8 | 11 | Pukulan jab-jab-cross silat jarak rapat |
| | SLight | 5 | 7 | 13 | Tendangan samping meluncur maju setengah langkah |
| | DLight | 6 | 5 | 14 | Sapuan kaki bawah menumbangkan target di tempat |
| | NAir | 5 | 6 | 12 | Tendangan gunting udara ke atas |
| | SAir | 7 | 6 | 15 | Flying kick horizontal berjarak pendek |
| | DAir | 7 | 6 | 16 | Tendangan menukik tajam ke arah bawah |
| | Recovery | 6 | 8 | 18 | Pukulan uppercut lompat mengangkat petarung kembali ke panggung |
| | Ground Pound | 10 | Aktif jatuh | 20 | Terjun kaki menginjak lurus ke bawah |

### Data Hit Light Attacks

Offset dan ukuran dalam unit (kali 1000 di kode), dengan X searah hadap dan Y negatif ke atas dari telapak kaki. Tick aktif dihitung dari awal fase active. KO memakai kondisi di bab 5; "tidak KO" berarti tetap selamat sampai 700% di atas lantai.

**Golok**

| Jurus | Hit (tick aktif) | Offset X, Y | Setengah L × T | Dmg | baseForce | forceScale | Sudut | baseHitstun | Hitstop | KO tengah | KO tepi |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| NLight | 1 (0–1) | 52, −50 | 38 × 26 | 3% | 1500 | 0 | 60° | 12 | 3 | pengunci |  |
|  | 2 (4–5) | 52, −50 | 38 × 26 | 3% | 1500 | 0 | 60° | 12 | 3 | pengunci |  |
|  | 3 (8–9) | 56, −50 | 42 × 28 | 5% | 6500 | 105 | 45° | 12 | 4 | 253% | 160% |
| SLight | 0–7 | 58, −48 | 42 × 24 | 8% | 5500 | 60 | 50° | 9 | 4 | 513% | 344% |
| DLight | 0–4 | 54, −16 | 46 × 16 | 7% | 11800 | 75 | 84° | 14 | 4 | 338% | 338% |
| NAir | 0–6 | 0, −48 | 62 × 58 | 8% | 6500 | 150 | 58° | 12 | 4 | 248% | 168% |
| SAir | 0–5 | 58, −48 | 44 × 24 | 14% | 8200 | 105 | 28° | 18 | 4 | 136% | 79% |
| DAir | 0–6 | 34, −8 | 36 × 38 | 11% | 4200 | 72 | 285° | 10 | 4 | tidak KO | tidak KO |
| Recovery | 0–8 | 24, −78 | 36 × 48 | 9% | 7500 | 140 | 75° | 12 | 4 | 220% | 220% |
| Ground Pound | selama jatuh | 0, −10 | 34 × 30 | 12% | 3600 | 72 | 270° | 6 | 4 | tidak KO | tidak KO |

**Bambu**

SAir punya dua kotak: ujung bambu (baris pertama, sweet spot) dan batang. Keduanya satu `hitGroup`, dan ujung diperiksa lebih dulu.

| Jurus | Hit (tick aktif) | Offset X, Y | Setengah L × T | Dmg | baseForce | forceScale | Sudut | baseHitstun | Hitstop | KO tengah | KO tepi |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| NLight | 1 (0–1) | 72, −50 | 56 × 16 | 3% | 1500 | 0 | 60° | 12 | 3 | pengunci |  |
|  | 2 (4–5) | 72, −50 | 56 × 16 | 3% | 1500 | 0 | 60° | 12 | 3 | pengunci |  |
|  | 3 (9–10) | 76, −50 | 60 × 18 | 4% | 6800 | 95 | 40° | 12 | 4 | 249% | 150% |
| SLight | 0–6 | 78, −46 | 60 × 20 | 8% | 6000 | 62 | 45° | 9 | 4 | 435% | 283% |
| DLight | 0–5 | 56, −66 | 46 × 44 | 8% | 12200 | 75 | 84° | 14 | 4 | 333% | 333% |
| NAir | 0–7 | 8, −104 | 74 × 34 | 8% | 6800 | 135 | 78° | 12 | 4 | 230% | 230% |
| SAir | 1 (0–6) | 116, −50 | 24 × 18 | 14% | 8600 | 100 | 28° | 18 | 4 | 137% | 79% |
|  | 2 (0–6) | 58, −50 | 36 × 18 | 9% | 6000 | 55 | 35° | 12 | 3 | 380% | 237% |
| DAir | 0–9 | 0, 6 | 20 × 48 | 9% | 4000 | 56 | 270° | 8 | 4 | tidak KO | tidak KO |
| Recovery | 1 (0–3) | 0, −104 | 60 × 26 | 4% | 3000 | 0 | 90° | 14 | 3 | pengunci |  |
|  | 2 (8–11) | 0, −104 | 60 × 26 | 5% | 7000 | 140 | 80° | 12 | 4 | 218% | 218% |
| Ground Pound | selama jatuh | 0, −6 | 24 × 44 | 12% | 3600 | 72 | 270° | 6 | 4 | tidak KO | tidak KO |

**Tangan Kosong**

| Jurus | Hit (tick aktif) | Offset X, Y | Setengah L × T | Dmg | baseForce | forceScale | Sudut | baseHitstun | Hitstop | KO tengah | KO tepi |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| NLight | 1 (0–1) | 38, −54 | 28 × 20 | 2% | 1200 | 0 | 60° | 11 | 3 | pengunci |  |
|  | 2 (3–4) | 38, −54 | 28 × 20 | 2% | 1200 | 0 | 60° | 11 | 3 | pengunci |  |
|  | 3 (6–7) | 42, −54 | 32 × 22 | 4% | 6000 | 110 | 45° | 12 | 4 | 246% | 157% |
| SLight | 0–6 | 44, −44 | 34 × 20 | 7% | 5200 | 55 | 50° | 8 | 4 | 565% | 381% |
| DLight | 0–4 | 42, −14 | 38 × 14 | 6% | 11000 | 75 | 84° | 14 | 4 | 349% | 349% |
| NAir | 0–5 | 14, −86 | 42 × 40 | 7% | 6200 | 140 | 72° | 12 | 4 | 234% | 234% |
| SAir | 0–5 | 44, −46 | 36 × 20 | 10% | 7500 | 85 | 30° | 16 | 4 | 186% | 115% |
| DAir | 0–5 | 26, −8 | 30 × 32 | 9% | 3900 | 72 | 285° | 10 | 4 | tidak KO | tidak KO |
| Recovery | 0–7 | 20, −76 | 32 × 44 | 8% | 7200 | 140 | 78° | 12 | 4 | 219% | 219% |
| Ground Pound | selama jatuh | 0, −8 | 30 × 28 | 10% | 3300 | 70 | 270° | 6 | 4 | tidak KO | tidak KO |

**Dorongan khusus:** Recovery memberi vy −17500 (Golok), −15500 (Bambu), dan −17000 (tangan kosong) di tick active pertama. Ground Pound jatuh dengan laju 20000. DAir Bambu yang mengenai lawan memantulkan pemakainya dengan vy −14000.

**Spike di luar panggung:** DAir dan Ground Pound tidak KO di atas lantai, tetapi berbahaya di luar tepi. Pada X = 480 setinggi lantai, keduanya KO mulai 102–110%. Pada 200 unit di bawah lantai, mulai 54–63%.

### Combo yang Terbukti di Simulasi

Pukulan kedua kena saat korban masih HITSTUN, dengan waktu tombol sempurna dan Si Pitung di kedua sisi.

| Senjata | Combo | Berlaku pada damage |
| --- | --- | --- |
| Golok | DLight lalu NAir | 0% ke atas |
| Golok | DLight lalu SAir | 10% ke atas; menjadi kill-confirm sekitar 130% dari tengah |
| Golok | SLight lalu NLight | 40–160% |
| Bambu | DLight lalu Recovery | 0% ke atas |
| Bambu | DLight lalu NAir | 20% ke atas |
| Tangan kosong | DLight lalu NAir atau SAir | 10% ke atas |
| Tangan kosong | SLight lalu NLight | 40–160% |

Pencarian acak 60.000 rangkaian per kondisi (0%, 50%, 100%) menemukan combo terpanjang 4 jurus, dengan damage paling besar 41%. Tidak ditemukan combo tanpa akhir.

---

## 9. Daftar Lengkap 24 Signature Moves

**Scoping Vertical Slice [U2]:** 12 Signature Golok dan 3 Signature tangan kosong selesai lebih dulu untuk playtest pertama (akhir Minggu 4). 12 Signature Bambu menyusul di Minggu 5.

| Karakter | Senjata & Jurus | Frame (St/Ac/Rec) | Dmg | Efek Visual, Posisi & Audio Cue |
| --- | --- | --- | --- | --- |
| **Gatotkaca** | Golok N-Sig *Sambar Langit* | 14 / 8 / 22 | 26% | Melompat miring ke atas membelah kilat emas. SFX gemuruh petir menggelegar. |
| | Golok S-Sig *Tinju Kawat* | 16 / 7 / 24 | 28% | Charge bahu maju kencang meledakkan shockwave merah marun. SFX dentuman logam berat. |
| | Golok D-Sig *Bumi Gonjang* | 17 / 9 / 23 | 25% | Menghempas tanah memicu retakan lava pijar di sisi kiri-kanan. SFX retakan batu terbelah. |
| | Bambu N-Sig *Garuda Menjulang* | 13 / 10 / 23 | 24% | Roket vertikal bertingkat 2-hit menusuk angkasa. SFX sayap besi mengepak tajam. |
| | Bambu S-Sig *Lempar Meteor* | 15 / 8 / 24 | 27% | Menukik menusukkan tombak pusaka ke depan dengan trail api. SFX desingan tombak melesat. |
| | Bambu D-Sig *Hantam Antakusuma* | 18 / 8 / 25 | 29% | Melayang sekejap lalu membanting gelombang kejut cincin lebar. SFX dentuman gong bas. |
| **Si Pitung** | Golok N-Sig *Tebasan Elang* | 11 / 7 / 19 | 22% | Salto belakang gesit disusul tebasan vertikal meninggi. SFX desingan bilah mengiris angin. |
| | Golok S-Sig *Langkah Bayangan* | 13 / 6 / 20 | 23% | Dash rendah silat menembus bayangan menyabet silang. SFX kibasan kain "WUSH!". |
| | Golok D-Sig *Jurus Cingkrik* | 12 / 7 / 21 | 21% | Menghindar mundur setengah langkah lalu menyapu kaki target ke depan. SFX "HIEP!". |
| | Bambu N-Sig *Kibar Merah* | 12 / 8 / 20 | 22% | Lompatan pendek memutar sabetan bambu berkibar selendang merah. SFX kibaran sutra kencang. |
| | Bambu S-Sig *Sapu Rawa Belong* | 14 / 9 / 21 | 24% | Tusukan ganda bertubi-tubi menusuk ulu hati musuh. SFX kayu beradu keras ganda. |
| | Bambu D-Sig *Tangkis Jawara* | 11 / 8 / 20 | 20% | Berdiri kokoh memutar bambu horizontal mementalkan musuh rushdown. SFX kayu berputar. |
| **Bu Matic** | Golok N-Sig *Klakson Tembus* | 12 / 8 / 19 | 21% | Mengeluarkan corong suara memancar gelombang diagonal. SFX klakson nyaring "TIN-TIN!". |
| | Golok S-Sig *Sein Kiri Kanan* | 14 / 7 / 20 | 22% | Lampu sein kuning menyala ke kiri, mendadak melesat ke kanan. SFX sein tik-tok & decit rem. |
| | Golok D-Sig *Sandal Melayang* | 13 / 9 / 22 | 19% | Melempar proyektil entitas sandal menyusur permukaan lantai. SFX tamparan "PLAK!". |
| | Bambu N-Sig *Sapu Bersih* | 11 / 9 / 19 | 20% | Mengayun kemoceng ke atas menghasilkan kepulan debu kartun lebat. SFX kibasan sapu. |
| | Bambu S-Sig *Ngebut Lampu Merah* | 15 / 11 / 23 | 23% | Menunggang gagang sapu meluncur kencang secara horizontal. SFX raungan mesin knalpot bobok. |
| | Bambu D-Sig *U-Turn Maut* | 13 / 8 / 21 | 21% | Berputar tajam di tempat meninggalkan jejak ban terbakar aspal. SFX decitan karet ban melengking. |
| **Kang Parkir** | Golok N-Sig *Priit! Tahan Atas!* | 12 / 9 / 21 | 22% | Meniup peluit sambil mengangkat rambu vertikal menahan musuh jatuh. SFX tiupan "PRIIIT!". |
| | Golok S-Sig *Terus! Kiri Dikit!* | 15 / 7 / 22 | 25% | Mengayun rambu lebar mendorong gelombang angin horizontal ke tepi jurang. SFX "TERUUUS!". |
| | Golok D-Sig *Tarif Dadakan* | 16 / 6 / 23 | 24% | Menghilang dalam kepulan asap tipis lalu muncul menghantam tanah. SFX koin gemerincing. |
| | Bambu N-Sig *Palang Parkir* | 13 / 8 / 22 | 23% | Mengayunkan tongkat neon membentuk busur 120 derajat di atas kepala. SFX ayunan neon mendengung. |
| | Bambu S-Sig *Mundur Terus!* | 14 / 10 / 23 | 25% | Dorongan ganda menusuk lurus ke depan bercahaya merah-hijau. SFX aba-aba peluit ganda. |
| | Bambu D-Sig *Cone Barikade* | 15 / 8 / 24 | 18% | Meletakkan entitas traffic cone oranye di arena bertindak sebagai jebakan. SFX "KLIK!". |

### Signature Tangan Kosong **[U3]**

Semua petarung mulai tanpa senjata, jadi tombol Signature harus berfungsi sejak detik pertama. Tiga jurus ini memakai animasi yang sama untuk semua karakter; yang berbeda hanya warna efek dan suara. Damage-nya sengaja di bawah Signature senjata supaya senjata tetap layak diperebutkan.

| Jurus | Frame (St/Ac/Rec) | Dmg | Efek |
| --- | --- | --- | --- |
| N-Sig *Sundul Langit* | 13 / 7 / 20 | 16% | Uppercut dua tangan ke atas |
| S-Sig *Dorong Bahu* | 14 / 6 / 21 | 17% | Tabrakan bahu ke depan |
| D-Sig *Sapu Halaman* | 14 / 7 / 20 | 15% | Sapuan kaki berputar ke dua sisi |

| Jurus | Hit (tick aktif) | Offset X, Y | Setengah L × T | Dmg | baseForce | forceScale | Sudut | baseHitstun | Hitstop | KO tengah | KO tepi |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| N-Sig *Sundul Langit* | 0–6 | 20, −104 | 46 × 46 | 16% | 10000 | 145 | 80° | 22 | 6 | 190% | 190% |
| S-Sig *Dorong Bahu* | 0–5 | 60, −50 | 42 × 26 | 17% | 8800 | 95 | 32° | 22 | 6 | 163% | 81% |
| D-Sig *Sapu Halaman* | 0–6 | 0, −18 | 80 × 20 | 15% | 8600 | 150 | 50° | 22 | 6 | 185% | 117% |

### Data Hit Signature

Cara baca sama dengan tabel di bab 8.

**Golok**

| Jurus | Hit (tick aktif) | Offset X, Y | Setengah L × T | Dmg | baseForce | forceScale | Sudut | baseHitstun | Hitstop | KO tengah | KO tepi |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Gatotkaca N-Sig *Sambar Langit* | 0–7 | 34, −100 | 50 × 54 | 26% | 11000 | 185 | 74° | 26 | 8 | 149% | 149% |
| Gatotkaca S-Sig *Tinju Kawat* | 0–6 | 65, −50 | 42 × 28 | 28% | 9400 | 118 | 35° | 28 | 9 | 150% | 58% |
| Gatotkaca D-Sig *Bumi Gonjang* | 0–8 | 0, −20 | 112 × 22 | 25% | 9000 | 165 | 48° | 26 | 8 | 157% | 98% |
| Si Pitung N-Sig *Tebasan Elang* | 0–6 | 30, −92 | 44 × 52 | 22% | 10800 | 180 | 76° | 24 | 7 | 152% | 152% |
| Si Pitung S-Sig *Langkah Bayangan* | 0–5 | 52, −40 | 50 × 24 | 23% | 8900 | 110 | 34° | 24 | 7 | 157% | 69% |
| Si Pitung D-Sig *Jurus Cingkrik* | 0–6 | 66, −18 | 52 × 18 | 21% | 8700 | 155 | 46° | 24 | 7 | 161% | 100% |
| Bu Matic N-Sig *Klakson Tembus* | 0–7 | 56, −92 | 52 × 46 | 21% | 10700 | 150 | 48° | 24 | 7 | 161% | 96% |
| Bu Matic S-Sig *Sein Kiri Kanan* | 0–6 | 48, −44 | 42 × 28 | 22% | 8800 | 112 | 35° | 24 | 7 | 163% | 72% |
| Bu Matic D-Sig *Sandal Melayang* (entitas sandal) | selama entitas aktif | ikut entitas | 18 × 10 | 19% | 8400 | 120 | 42° | 22 | 6 | 192% | 95% |
| Kang Parkir N-Sig *Priit! Tahan Atas!* | 0–8 | 12, −108 | 48 × 50 | 22% | 10800 | 175 | 82° | 24 | 7 | 152% | 152% |
| Kang Parkir S-Sig *Terus! Kiri Dikit!* | 0–6 | 72, −52 | 56 × 34 | 25% | 9000 | 108 | 30° | 26 | 8 | 133% | 61% |
| Kang Parkir D-Sig *Tarif Dadakan* | 0–5 | 20, −28 | 60 × 34 | 24% | 8900 | 165 | 48° | 26 | 8 | 158% | 99% |

**Bambu**

| Jurus | Hit (tick aktif) | Offset X, Y | Setengah L × T | Dmg | baseForce | forceScale | Sudut | baseHitstun | Hitstop | KO tengah | KO tepi |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Gatotkaca N-Sig *Garuda Menjulang* | 1 (0–3) | 10, −96 | 36 × 50 | 8% | 4000 | 0 | 88° | 16 | 5 | pengunci |  |
|  | 2 (6–9) | 10, −128 | 38 × 58 | 16% | 11000 | 165 | 85° | 26 | 8 | 159% | 159% |
| Gatotkaca S-Sig *Lempar Meteor* | 0–7 | 92, −46 | 62 × 24 | 27% | 9200 | 112 | 33° | 27 | 8 | 138% | 60% |
| Gatotkaca D-Sig *Hantam Antakusuma* | 0–7 | 0, −22 | 124 × 24 | 29% | 9200 | 165 | 48° | 28 | 9 | 156% | 97% |
| Si Pitung N-Sig *Kibar Merah* | 0–7 | 0, −100 | 84 × 42 | 22% | 10800 | 175 | 78° | 24 | 7 | 155% | 155% |
| Si Pitung S-Sig *Sapu Rawa Belong* | 1 (0–2) | 84, −48 | 60 × 18 | 8% | 2000 | 0 | 50° | 16 | 5 | pengunci |  |
|  | 2 (6–8) | 90, −48 | 66 × 18 | 16% | 8900 | 108 | 32° | 24 | 7 | 142% | 68% |
| Si Pitung D-Sig *Tangkis Jawara* | 0–7 | 0, −48 | 88 × 46 | 20% | 8800 | 140 | 40° | 24 | 7 | 155% | 69% |
| Bu Matic N-Sig *Sapu Bersih* | 0–8 | 24, −108 | 70 × 44 | 20% | 10700 | 175 | 80° | 24 | 7 | 154% | 154% |
| Bu Matic S-Sig *Ngebut Lampu Merah* | 0–10 | 54, −40 | 46 × 26 | 23% | 8800 | 110 | 36° | 24 | 7 | 172% | 74% |
| Bu Matic D-Sig *U-Turn Maut* | 0–7 | 0, −26 | 90 × 26 | 21% | 8700 | 155 | 46° | 24 | 7 | 161% | 100% |
| Kang Parkir N-Sig *Palang Parkir* | 0–7 | 10, −104 | 92 × 44 | 23% | 10800 | 180 | 75° | 25 | 7 | 153% | 153% |
| Kang Parkir S-Sig *Mundur Terus!* | 1 (0–3) | 84, −50 | 60 × 20 | 9% | 2000 | 0 | 50° | 16 | 5 | pengunci |  |
|  | 2 (7–9) | 92, −50 | 66 × 20 | 16% | 9000 | 106 | 32° | 25 | 8 | 144% | 66% |
| Kang Parkir D-Sig *Cone Barikade* (entitas cone) | selama entitas aktif | ikut entitas | 18 × 22 | 18% | 10500 | 150 | 78° | 24 | 6 | 182% | 182% |

### Gerak Diri Selama Jurus

Nilai vx (sub-unit/tick) ditetapkan setiap tick selama fase berjalan. Positif berarti ke arah hadap. Jurus darat yang tidak ada di tabel berhenti dengan gesekan biasa.

| Jurus | vx startup | vx active | vx recovery |
| --- | --- | --- | --- |
| Golok SLight | 2000 | 9000 | 1500 |
| Bambu SLight | 1500 | 7000 | 1000 |
| Unarmed SLight | 2000 | 8000 | 1500 |
| Unarmed S-Sig | 0 | 10000 | 1000 |
| Gatotkaca Golok N-Sig | 0 | 4000 | 0 |
| Gatotkaca Golok S-Sig | 4500 | 18000 | 2000 |
| Gatotkaca Bambu S-Sig | 0 | 12000 | 1500 |
| Si Pitung Golok N-Sig | −3000 | 3000 | 0 |
| Si Pitung Golok S-Sig | 2000 | 20000 | 2000 |
| Si Pitung Golok D-Sig | −5000 | 7000 | 0 |
| Si Pitung Bambu S-Sig | 0 | 4000 | 0 |
| Bu Matic Golok S-Sig | −4000 | 21000 | 2000 |
| Bu Matic Bambu S-Sig | 0 | 16000 | 3000 |
| Kang Parkir Golok D-Sig | 8000 | 0 | 0 |
| Kang Parkir Bambu S-Sig | 0 | 3500 | 0 |

### Entitas Sandal dan Cone

| | Sandal (Bu Matic Golok D-Sig) | Cone (Kang Parkir Bambu D-Sig) |
| --- | --- | --- |
| Muncul | Tick active pertama, 40 unit di depan | Tick active pertama, 52 unit di depan |
| Umur | 90 tick | 480 tick (8 detik) |
| Mulai aktif | Langsung | Setelah 20 tick |
| Gerak | vx 9000 di lantai; jatuh dengan gravitasi 980 setelah lewat tepi | Diam |
| Kotak (setengah L × T) | 18 × 10 unit | 18 × 22 unit |
| Hilang | Setelah mengenai lawan, umur habis, atau lewat blast zone bawah | Setelah mengenai lawan atau umur habis |

Keduanya hanya mengenai lawan, tidak pemiliknya, dan ikut hilang saat pemiliknya KO. Arah lontaran sandal mengikuti arah geraknya; lontaran cone menjauhi pusat cone.

### Aturan Rollback untuk Entitas Dinamis

Masing-masing slot petarung (P1 dan P2) hanya dialokasikan **maksimal 1 entitas Signature aktif** (sandal atau cone) dalam struct simulasi. Apabila pemain mengeksekusi jurus D-Sig kembali selagi entitas sebelumnya masih hidup di panggung, entitas lama secara otomatis langsung dihilangkan (despawn) dan digantikan oleh entitas baru. Aturan ketat ini memastikan struktur payload snapshot state berukuran konstan dan bebas alokasi memori dinamis di tengah proses rollback.

---

## 10. Desain Arena MVP: "Pelataran Monas Senja"

### Geometri Logis Arena (Pusat Koordinat 0,0)

| Elemen Geometri Arena | Koordinat X (Sub-unit) | Koordinat Y (Sub-unit) | Dimensi Lebar x Tinggi | Karakteristik Mekanik |
| --- | --- | --- | --- | --- |
| **Pelataran Cawan (Lantai Utama)** | -380000 s/d +380000 | 0 (Permukaan atas) | 760 x 260 unit | Permukaan solid permanen. Sisi samping vertikal turun hingga Y +260000 mendukung aksi wall-slide & wall-jump. |
| **Platform Sayap Kiri** | -290000 s/d -110000 | -150000 | 180 x 10 unit | Semi-solid (one-way). Dapat ditembus dari bawah, turun ke bawah dengan menekan arah DOWN. |
| **Platform Sayap Kanan** | +110000 s/d +290000 | -150000 | 180 x 10 unit | Semi-solid (one-way). Penempatan simetris dengan platform sayap kiri. |
| **Batas Blast Zone Kiri / Kanan** | -1020000 / +1020000 | Full height | Batas horizontal KO | Petarung yang melintasi koordinat ini langsung tereliminasi (KO). |
| **Batas Blast Zone Atas / Bawah** | Full width | -780000 / +640000 | Batas vertikal KO | Batas atas ring-out langit dan jurang dasar arena Monas. |
| **Titik Awal Spawn Petarung** | P1: -200000 / P2: +200000 | -40000 | Titik koordinat | Berada mengambang sedikit di atas lantai cawan saat ronde dimulai. |
| **Titik Drop Senjata Perdana** | 0 (Tepat di tengah) | -260000 | Titik koordinat | Item terjatuh lurus ke bawah di bawah pengaruh gravitasi. |

Seluruh badan pelataran (X ±380000, Y 0 sampai +260000) padat. Petarung yang masuk ke bawahnya tertahan di sisi bawah pada Y +260000 dan tidak bisa menembus ke atas.

Blast zone Sudden Death: X ±867000, atas −663000, bawah +544000.

### Kamera

- Fokus di titik tengah kedua petarung. Lebar pandang mengikuti jarak mereka: minimal 900 unit, maksimal 1.700 unit, dihaluskan sekitar 10% per frame.
- Petarung di luar layar ditandai gelembung avatar dengan panah di tepi layar.
- Kamera sepenuhnya ada di lapisan presentasi dan tidak pernah memengaruhi simulasi.

### Parallax & Presentasi Visual

- **Gambar acuan:** `pelataran_monas_senja_v1.jpg`. Jangan pakai v2 sebagai latar, karena Gatotkaca dan Kang Parkir sudah tergambar di dalamnya. V2 tetap berguna sebagai key art.
- **Kedalaman Visual 2 Lapis:**
  - Lapisan Belakang (Kecepatan parallax 0.15x): Siluet pencakar langit Jakarta, gradasi langit senja lembayung oranye-ungu, dan awan tipis bergulung pelan.
  - Lapisan Tengah (Kecepatan parallax 0.4x): Siluet Tugu Monumen Nasional lengkap dengan lidah kobaran api emas di puncaknya.
- **Kontras Karakter:** Seluruh sprite petarung wajib memiliki outline gelap tebal (minimal 3px pada resolusi canvas dasar) agar tetap terbaca jelas dan tajam pada layar smartphone berukuran 6 inci.
- **Last Stock Twilight Trigger:** Ketika salah satu petarung tersisa 1 stock atau akumulasi damage menyentuh >= 130%, palet latar arena secara mulus bertransisi menjadi lebih temaram (deep crimson twilight) dan kobaran lidah api emas Monas membesar dramatis. Efek ini 100% murni presentasi visual tanpa mengubah geometri hitbox sedikit pun.
- **Skalabilitas Arena Mendatang:** Peta masa depan seperti "Atap Gerbong KRL Senja" dan "Pasar Malam Gambir" akan menggunakan footprint koordinat geometri 100% sama dengan Pelataran Monas, sehingga tim level designer cukup mengganti skin visual panggung tanpa harus melakukan kalkulasi balance ulang fisika game.

---

## 11. Arsitektur Online PvP, Rollback Netcode & Signaling

### Alur Pembentukan Room (Zero-Login Experience)

1. **Host membuat room:** Host menekan "Ajak Teman". Worker membuat kode 4 karakter (misal: JWR4) dan Durable Object untuk room itu. Karakter yang dipakai `A–Z` tanpa I dan O serta `2–9`, sehingga ada 1.048.576 kombinasi. Batasi percobaan kode salah per IP. Room kosong dihapus setelah 10 menit.
2. **Link dibagikan:** Host mengirim `https://jawara.game/?room=JWR4` lewat tombol share bawaan HP (`navigator.share`) atau salin link. Halaman punya gambar dan judul pratinjau untuk WhatsApp.
3. **Host pindah aplikasi:** Saat host membuka WhatsApp, browser HP bisa menghentikan tab dan memutus WebSocket. Slot host dikunci dengan token acak di `sessionStorage` dan disimpan 10 menit di Durable Object. Begitu tab kembali aktif, klien menyambung ulang dengan token itu.
4. **Tamu masuk:** Tamu mendapat slot kedua. Worker memberi kedua klien kredensial TURN sementara dari `/api/turn-creds`.
5. **Negosiasi P2P:** SDP dan kandidat ICE ditukar lewat WebSocket. Target tersambung di bawah 5 detik. Setelah 15 detik, tampilkan "Gagal nyambung" dengan tombol coba lagi dan main lawan bot.
6. **Dua DataChannel terbuka:**
   - `input`: `ordered: false, maxRetransmits: 0`, untuk input, ping, dan hash.
   - `control`: reliable dan ordered, untuk pilih karakter, mulai, rematch, dan snapshot darurat.
7. **Pilih karakter:** Lihat bab 15.
8. **Mulai bersama:** Durable Object mengirim `matchSeed`. Klien mengukur RTT lewat 5 ping/pong, lalu host mengirim "mulai dalam 1.000 ms", dan tamu mengurangi setengah RTT. Selisih yang tersisa diperbaiki oleh time sync.

### Format Paket Input Binary (`DataView`, 12 Byte + 2 Byte per Input)

```text
Byte Offset:  0      1       2 - 5        6 - 9       10         11       12 ...
            +------+-------+------------+-----------+----------+-------+------------------+
Konten:     | Type | Epoch | Tick Awal  | Ack       | Selisih  | Jumlah| Input            |
            | (u8) | (u8)  | (uint32)   | (int32)   | (i8)     | (u8)  | (Jumlah x uint16)|
            +------+-------+------------+-----------+----------+-------+------------------+
```

- Semua angka multi-byte big-endian.
- **`msgType`:** 1 = Input, 2 = Ping, 3 = Pong, 4 = Hash. Rematch pindah ke channel `control`.
- **`epoch`:** Bertambah tiap rematch. Paket dari match sebelumnya dibuang.
- **`Tick Awal` dan `Jumlah`:** Input dikirim berurutan mulai dari tick pertama yang **belum di-ack lawan**, sampai input terbaru. Maksimal 32.
- **`Ack`:** Tick tertinggi yang inputnya sudah diterima **berurutan tanpa celah**; −1 kalau belum ada.
- **`Selisih`:** Berapa tick simulasi lokal lebih maju dari perkiraan tick lawan, untuk time sync.
- **Saat simulasi berhenti menunggu lawan, paket tetap dikirim 60 kali per detik.**

**Kenapa v1.0 bisa macet:** dengan 8 input tetap, 8 paket yang hilang berturut-turut (sekitar 133 ms) membuat celah yang tidak pernah terisi lagi. Kedua klien lalu berhenti dan terus mengirim 8 input yang sama. Di model jaringan dengan latensi satu arah 4 tick, format lama macet permanen mulai 8 paket hilang. Format baru pulih dari putus 120 tick, dan input yang menunggu ack paling banyak 20, sehingga batas 32 cukup.

### Parameter Rollback Inti

- `INPUT_DELAY_TICKS = 2` (Delay lokal 33 ms). Bersama 8 tick rollback, latensi satu arah sampai sekitar 165 ms masih tertutup tanpa berhenti.
- `MAX_ROLLBACK_TICKS = 8` (Jendela koreksi maksimal 133 ms). Kalau tick lokal sudah 8 di depan input lawan terakhir, simulasi berhenti dan menunggu. Layar menampilkan "Menunggu lawan..." setelah 30 tick.
- **Time Sync:** Klien yang lebih maju 2 tick atau lebih menahan satu tick, paling sering sekali tiap 10 tick, supaya tidak satu pihak saja yang terus kena rollback.
- `SNAPSHOT_RING_SIZE = 64` (Ring buffer alokasi tetap sebanyak 64 slot state; penulisan menggunakan operasi modulo bitwise `tick & 63`).
- **Prediksi Input Lawan:** Apabila paket data lawan untuk tick T belum diterima, sistem menerapkan strategi *Repeat Last Known Input* (mengulang bitmask terakhir yang valid). Ketika paket asli tick T akhirnya tiba dan isinya berbeda dari hasil tebakan:
  1. Engine memulihkan `GameStateSnapshot` pada tick T dari ring buffer.
  2. Menerapkan input asli yang baru diterima.
  3. Menjalankan ulang fungsi `stepMatch()` secara sinkron dari tick T hingga tick saat ini.
- **Deteksi & Verifikasi Desync:** Setiap 60 tick, kedua klien menghitung hash FNV-1a 32-bit dari snapshot yang **semua inputnya sudah terkonfirmasi**, lalu mengirim nomor tick dan hash-nya. Kalau berbeda:
  1. Kedua klien berhenti dan mencatat seed, input, serta tick terakhir yang hash-nya cocok.
  2. Host mengirim snapshot penuh tick terkonfirmasi terbarunya lewat channel `control`.
  3. Tamu memuat snapshot itu, membalas dengan hash-nya, dan keduanya lanjut setelah hitung mundur 1 detik.
  4. Desync kedua dalam satu match menghentikan pertandingan tanpa pemenang.

  Cara ini mempercayai host. Itu cukup selama tidak ada ranking; kalau nanti ada, perlu server yang memeriksa replay.
- **Disconnect Grace Window & Instant Rematch:** Koneksi putus atau tab berpindah ke latar belakang menghentikan match dan memberi waktu 10 detik untuk kembali (ICE restart lewat WebSocket) sebelum kalah WO **[U9]**. Setiap pemain punya jatah 2 kali berhenti per match. Kalau dua-duanya hilang, match dibatalkan. "Main Lagi" butuh persetujuan kedua pemain lewat channel `control`; setelah itu seed baru dibuat, `epoch` naik, dan simulasi mulai dari tick 0 di koneksi yang sama.

---

## 12. Audio, HUD Minimalis, & Kesiapan Klip Viral

### Tata Kelola Audio Lokal

- **Kebijakan Browser:** Menggunakan Web Audio API dengan audio buffer terkompresi. Uji decoding WebM/Opus di iPhone lebih dulu, dan siapkan salinan AAC (`.m4a`) kalau ada versi iOS yang gagal. Audio di-unlock secara bersih pada interaksi sentuhan atau klik pertama di layar lobi.
- **Bank Efek Suara (SFX):**
  - Benturan Pukulan: Slap dan thud kartun berbobot ("PLAK!", "BUK!").
  - Senjata Golok: Kibasan angin tajam (*metallic whoosh*) dan benturan bilah pedang (*clang*).
  - Senjata Bambu: Ayunan bambu melengkung (*whip-crack*) dan benturan tumpul kayu solid.
  - Audio Khas Signature: Suara klakson cempreng "TIN-TIN!" (Bu Matic), sempritan peluit nyaring "PRIIT!" (Kang Parkir), ledakan petir menggelegar (Gatotkaca), dan desingan kain sarung silat (Si Pitung).
  - Eliminasi KO: Ledakan komik bass (*comic boom*) disertai sorakan riuh penonton singkat.

### Tata Letak HUD Responsif

HUD dirancang aman pada rasio desktop 16:9, perangkat mobile layar sentuh landscape, serta pemotongan crop vertikal 9:16 untuk konsumsi media sosial:

- **Pojok Kiri Atas (P1) & Pojok Kanan Atas (P2):**
  - Avatar potret wajah bulat karakter.
  - Indikator 2 ikon kepala kecil penanda sisa Stock nyawa.
  - Angka besar persentase damage dengan pewarnaan dinamis bertingkat:
    - 0% – 49%: Putih Bersih
    - 50% – 99%: Kuning Terang
    - 100% – 139%: Oranye Menyala
    - 140%+: Merah Crimson Gelap berkedip (*danger state*)
- **Bagian Tengah Atas:** Indikator waktu pertandingan mundur (05:00) dan metrik latensi ping jaringan berukuran kecil (ms).
- **Tengah Layar (Pop-up Banner KO):** Saat petarung terhempas melewati blast zone, muncul banner komik bergaris tepi tebal secara acak selama 90 tick: `"KO!"`, `"PULANG!"`, `"KENA MENTAL!"`, atau `"PARKIR DI LUAR!"`.

### Fitur Kesiapan Viral Bawaan

- **Replay Input Logger:** Game merekam seluruh stream input bitmask kedua petarung sepanjang laga ke dalam array biner ringkas. Data mentah 4 byte per tick, yaitu sekitar 72 KB untuk 5 menit. Dengan hanya mencatat perubahan input, duel bot 2 stock rata-rata menjadi sekitar 10 KB. Header replay menyimpan versi simulasi, seed, dan karakter; replay dari versi lain ditolak. File rekaman ini dapat diputar ulang secara deterministik kapan saja di web client tanpa memerlukan rekaman video server yang membebani bandwidth.
- **Action Framing Vertikal (Kamera 9:16 Ready):** Algoritma kamera virtual senantiasa menempatkan titik fokus di antara koordinat tengah P1 dan P2 dengan dynamic padding. Crop 9:16 hanya memuat sekitar 32% lebar layar 16:9, jadi memotong rekaman biasa akan kehilangan salah satu petarung saat mereka berjauhan. Untuk klip, putar replay dengan kamera 9:16 tersendiri yang zoom out mengikuti jarak petarung. Tombol "Simpan Klip" otomatis masuk pasca-MVP; di MVP tim merekam layar replay itu secara manual.

---

## 13. Roadmap Produksi 6 Minggu **[U4]**

Potong dan rig 4 karakter berjalan paralel mulai Minggu 1, karena itu pekerjaan paling lama yang tidak bergantung pada kode.

| Fase & Waktu | Fokus Pengembangan | Output Nyata & Exit Criteria |
| --- | --- | --- |
| **Minggu 1**: Core Simulasi & Graybox | • Monorepo pnpm, fixed-point, LUT literal, fisika, arena graybox.<br>• State machine, input buffer, knockback, data tangan kosong + Golok light.<br>• Debug hitbox dan hurtbox.<br>• Rig satu karakter (Si Pitung) sebagai uji pipeline. | **Exit Criteria:** 10.000 tick input acak menghasilkan hash identik di Node, Chrome, dan Safari iOS. Angka KO cocok dengan tabel bab 5 (±2%). |
| **Minggu 2**: Online PvP Rollback | • Worker, Durable Object, TURN, dua DataChannel.<br>• Rollback, time sync, paket ack, hash, dan snapshot darurat.<br>• Uji latensi dan packet loss buatan. | **Exit Criteria:** Laptop di Wi-Fi dan HP di 4G menuntaskan duel penuh tanpa desync. Putus 2 detik pulih tanpa macet. |
| **Minggu 3**: Bot, Alur Pemain & Kontrol HP | • Bot 3 tingkat, tutorial, lobi, pilih karakter, rematch, room penuh.<br>• Kontrol sentuh dan overlay putar HP.<br>• 3 Signature tangan kosong. | **Exit Criteria:** Orang yang belum pernah lihat game ini masuk lewat link, menyelesaikan tutorial, dan bertarung tanpa dibantu. |
| **Minggu 4**: 12 Signature Golok, Visual & Playtest 1 | • 12 Signature Golok termasuk entitas sandal.<br>• 4 karakter ber-rig, skin Golok, Monas parallax, hitstop, partikel, SFX utama. | **Exit Criteria:** 60 FPS di Android kelas menengah (Snapdragon seri 6 / Helio G99). **Playtest tertutup pertama, Golok saja [U2].** |
| **Minggu 5**: Bambu & Perbaikan Playtest | • Data Bambu, 12 Signature Bambu termasuk cone, 4 skin Bambu.<br>• Perbaikan dan balance dari playtest 1. | **Exit Criteria:** Semua 24 Signature lolos skrip balance dan uji rollback entitas. |
| **Minggu 6**: Polish & Playtest Terbuka | • Banner KO, twilight, SFX lengkap, pemutar replay 9:16.<br>• Deploy produksi dan rekam 5–10 klip. | **Exit Criteria:** Link publik ke komunitas, initial load <= 5 MB, zero-crash pada 100 duel pertama. |

---

## 14. QA Checklist & Kriteria Keberhasilan MVP

### Daftar Uji Teknis Wajib (Pre-Launch Checklist)

- **Determinism Cross-Engine Test:** Pemutaran replay dari deretan input bitmask yang sama menghasilkan hash snapshot akhir yang identik di peramban Google Chrome Desktop (V8 Windows/macOS), Safari Mobile (JavaScriptCore iOS), dan Chrome Android.
- **Network Stress Simulation:** Menguji duel online dengan RTT 120 ms, jitter 30 ms, dan packet loss 5%, ditambah putus total 150 ms, 500 ms, dan 2 detik di satu arah lalu dua arah. Match selalu lanjut lagi.
- **Balance Regression:** Skrip `tools/balance` dijalankan tiap data jurus berubah: KO% per jurus, daftar combo bab 8, dan pencarian combo tanpa akhir.
- **Alur HP:** Host membuat room, pindah ke WhatsApp selama 60 detik, lalu kembali; room masih miliknya. Buka link juga dari browser bawaan WhatsApp, TikTok, dan Instagram, karena perilaku WebRTC dan fullscreen di sana belum diuji.
- **Simultaneous Pickup & Double-KO:** Pengujian frame yang sama di mana P1 dan P2 menekan tombol pickup pada senjata yang sama, atau kedua petarung mencapai blast zone pada tick yang sama (memastikan state Sudden Death terpicu secara bersih).
- **Entity Slot Safety:** Pengetesan spam D-Sig proyektil sandal Bu Matic dan cone Kang Parkir tidak menyebabkan kebocoran memori, snapshot desync, atau kemunculan entitas hantu (ghost hitbox) saat terjadi rollback korektif 8 tick.
- **Mobile Touch Viewport:** Tombol virtual joystick dan action cluster nyaman dioperasikan oleh ibu jari pada layar 6 inci landscape; viewport web browser terkunci paten (tidak ter-zoom atau bergeser saat layar ditekan bertubi-tubi); Web Audio aktif lancar setelah sentuhan pertama di layar.

### Metrik Validasi Playtest Awal

- **Desync Rate:** 0% pada koneksi jaringan stabil; < 1% pada kondisi jaringan seluler buruk (re-sinkronisasi berhasil tanpa crash).
- **Initial Asset Payload:** Bobot transfer bundle awal <= 5 MB; waktu tunggu sejak link diklik hingga petarung siap bergerak < 5 detik pada koneksi 4G standar.
- **Durasi Duel Rata-rata:** 1,5 s/d 2,5 menit per pertandingan. Di simulasi bot, 2 stock punya median 2,5–3,2 menit, jadi ukur ulang di playtest 1.
- **Pemain Sendirian:** >= 50% pengunjung tanpa kode room menyelesaikan satu match lawan bot. Angka awal, sesuaikan setelah playtest 1.
- **Rematch Retention Rate:** >= 40% pasangan pemain yang menyelesaikan pertandingan langsung menekan tombol "Main Lagi".

### Roadmap Pasca-MVP (Setelah Validasi Traksi Pasar)

- **Peningkatan Visual Pipeline:** Migrasi penuh kerangka modular 2D ke format Spine Professional berlisensi menggunakan modul runtime resmi `@esotericsoftware/spine-pixi-v8`, memanfaatkan fitur `addSlotObject` untuk penempelan dan pelepasan skin senjata yang mulus.
- **Ekspansi Roster Gelombang 2:** Menambahkan 3 petarung baru dengan shared rig yang sama: **Hanoman** (Kera Putih Lincah / Aerial Combo), **Timun Mas** (Pahlawan Tradisional / Trapper Biji Mentimun), dan **Buto Ijo** (Raksasa / Super Armor Grappler).
- **Ekspansi Arena:** Implementasi variasi background visual baru: "Atap Gerbong KRL Manggarai Senja" dan "Pasar Malam Gambir Malam Minggu".
- **Fitur Ekosistem Lanjutan:** Sistem matchmaking otomatis berbasis MMR kasual, integrasi akun sosial opsional untuk menyimpan koleksi kosmetik skin/banner KO, serta evaluasi migrasi server simulasi terpusat (authoritative headless instance di Cloudflare Workers/WebSockets) apabila format pertarungan dikembangkan ke mode 2v2 atau 4-Player Free-For-All.

---

## 15. Alur Pemain & Onboarding

### Dari Klik Link sampai Bertarung

| Siapa yang datang | Yang dilihat |
| --- | --- |
| Membuka situs tanpa kode | Tombol besar **"Main Sekarang"** (langsung lawan bot, karakter Si Pitung) dan **"Ajak Teman"**. Karakter bisa diganti, tetapi tidak wajib sebelum match pertama. |
| Host yang menunggu | Link siap dibagikan dan tombol "Lawan bot dulu". Saat teman masuk, muncul "Temanmu datang!" dan match bot berhenti setelah 3 detik. |
| Orang kedua yang klik link | Langsung masuk lobi dan pilih karakter |
| Orang ketiga dan seterusnya | "Room ini lagi dipakai duel" dengan dua tombol: **"Bikin room sendiri"** dan **"Lawan bot"**. Mode menonton masuk pasca-MVP. |
| Link kedaluwarsa atau salah | "Room sudah tutup" dengan dua tombol yang sama |

### Pilih Karakter Online **[U6]**

- Terjadi di lobi setelah kedua pemain tersambung. Waktu 15 detik; pilihan lawan terlihat langsung.
- Match mulai saat keduanya menekan "Siap" atau waktu habis. Kalau waktu habis, karakter yang sedang disorot dipakai.
- Dua pemain boleh memakai karakter yang sama. P2 mendapat outline warna berbeda.
- "Main Lagi" memakai karakter yang sama. "Ganti Jawara" kembali ke layar ini tanpa memutus koneksi.

### Tutorial di Dalam Match

Muncul sekali di match bot pertama, tanpa layar terpisah, sekitar 20 detik. Bot diam sampai langkah terakhir. Setiap langkah selesai begitu dilakukan, dan ada tombol "Lewati".

1. **Gerak dan lompat:** "Lompat ke platform!"
2. **Pukul:** "Pukul lawan pakai Light."
3. **Ambil senjata:** Golok jatuh di dekat pemain. "Ambil, lalu coba Signature!"
4. **Lempar keluar:** Damage bot disetel 140%. "Makin besar persennya, makin jauh terlempar. Lempar dia keluar arena!"

Tamu yang masuk lewat link tidak mendapat tutorial, supaya temannya tidak menunggu. Mereka melihat gambar tombol di layar pilih karakter dan selama warmup.

### Bot **[U1]**

Bot menerima snapshot state dan mengembalikan bitmask input, sama seperti pemain. Bot tidak mengubah simulasi dan hanya berjalan lokal.

| Tingkat | Jeda reaksi | Perilaku |
| --- | --- | --- |
| Santai | 24 tick | Jarang menyerang, sering gagal pulang ke panggung. Dipakai di match pertama. |
| Jago | 14 tick | Mengambil senjata, dodge sebagian serangan, pulang dengan benar |
| Jawara | 10 tick | Agresif, memakai combo bab 8, mengejar ke luar tepi |

Tingkat naik satu setelah pemain menang dan turun satu setelah kalah dua kali beruntun.

## 16. Daftar Kerja Aset

Ke-16 gambar di bundel adalah acuan visual, belum aset siap pakai.

| Aset | Kondisi sekarang | Yang harus dibuat |
| --- | --- | --- |
| 4 karakter | Turnaround utuh, JPEG berlatar abu-abu | Potong pose Side-Right menjadi 15 bagian sesuai tulang bab 7 (kepala, torso, pelvis, dan lengan atas, lengan bawah, tangan, paha, betis serta kaki) ditambah aksesori. Gambar ulang area sendi yang tertutup. PNG transparan. |
| Kang Parkir v1 / v2 | Dua varian hampir sama | Pilih satu sebelum dipotong |
| Arena v1 | Satu gambar utuh 1344×756 | Pisah menjadi langit dan kota, Monas, pelataran, dan 2 platform. Gambar ulang bagian yang tertutup. Lebarkan latar, karena kamera bisa melihat sampai 1.700 unit sedangkan gambar ini memuat sekitar 870 unit. |
| Arena twilight | Satu gambar utuh | Cukup versi langit dan api; pelataran memakai pewarnaan |
| Senjata (8 skin) dan bola senjata | Sheet JPEG | Potong, transparan, tentukan titik pegang |
| Props | Sheet JPEG | Potong sandal, cone, panah sein, retakan lava, peluit dan rambu |
| VFX | JPEG di latar navy | Potong; efek cahaya dipakai dengan blend additive, asap butuh alpha sendiri |
| Belum ada | | Ikon tombol sentuh, ikon stock, banner KO, gambar pratinjau link, semua SFX |
| Animasi rig | | Gerak dasar, 24 light, 3 Signature tangan kosong, lalu 24 Signature. Yang bersama dibuat sekali. |

Anggaran initial load <= 5 MB: muat arena dan dua karakter yang dipakai, sisanya menyusul di latar belakang.

## 17. Hasil Simulasi & Batasnya

Angka di dokumen ini diuji dengan prototipe simulasi integer yang memuat gerak, jurus, senjata jatuh, entitas, hitstun, dan blast zone. Skripnya disertakan di folder `balance/`.

| Uji | Hasil |
| --- | --- |
| Rumus v1.0, 65 tick hitstun tanpa gravitasi | 336 unit pada 0% dan 366 unit pada 700%; blast zone 1.020 unit |
| Rumus v1.1 | SAir Golok KO dari tengah mulai 136% |
| Damage saat KO di 480 duel bot (Golok saja, 2 stock) | Median 144%; 80% KO terjadi antara 81% dan 199% |
| Durasi duel bot (Golok saja), bot biasa / bot agresif | 3 stock: median 5,0 / 3,8 menit. 2 stock: median 3,2 / 2,5 menit. |
| Determinisme | 10.000 tick input acak, dua kali jalan di Node, hash identik |
| Combo terpanjang | 4 jurus, 41% |

**Yang belum diuji:** senjata lempar, rasa bermain oleh manusia, hasil di Safari dan Chrome, serta rollback di jaringan sungguhan. Menang-kalah antar karakter di duel bot terlalu dipengaruhi cara bot bermain, jadi keseimbangan roster harus dinilai dari playtest. Angka di sini adalah titik awal tuning, bukan balance final.
