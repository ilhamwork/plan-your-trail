# Analisis Produk & Teknis: Trail Race Strategist

- **URL**: https://trail-race-strategist.ai.studio/
- **Tanggal Pengujian**: 25 November 2026
- **File GPX Uji**: `rinjani100-2025-36km-rinjani100.gpx` (*Rinjani100 2025 - 36KM Rinjani100 sur TraceDeTrail.fr*)
- **Metode Uji**: Eksplorasi langsung di browser (upload GPX, uji semua tab/kontrol/skenario/modal, serta inspeksi Chrome DevTools Network)

---

## 1. Ringkasan Eksekutif

**Trail Race Strategist** adalah web app perencanaan strategi hari lomba trail running (*race-day strategist*) berbasis file GPX.

Temuan arsitektur paling penting dari pengujian:
- **~95% engine bekerja 100% deterministik di client-side (browser)** — tanpa panggilan LLM. Semua angka pacing, pembagian segmen, zona HR, cutoff/aid station, nutrisi, simulasi *What-If*, *Course Intelligence*, hingga *Race Card* dihitung instan dengan JavaScript/TypeScript.
- **LLM/AI hanya dipakai di satu titik** (`POST /api/coach` di tab `Coach & Analyst`), dipicu manual oleh user dan diberi seluruh output engine deterministik dalam bentuk payload JSON (`raceContext`, ~6,7 KB). Desain ini menjaga respon cepat, biaya token rendah, dan minim halusinasi angka.
- **Tanpa autentikasi & tanpa database cloud**: seluruh penyimpanan mengandalkan `localStorage` (*auto-save*) plus backup/restore manual JSON & CSV.

---

## 2. Arsitektur & Cara Kerja di Balik Layar

Berdasarkan inspeksi Network DevTools (62 request selama sesi pengujian):

- **Frontend**: SPA React + Vite + Tailwind CSS, disajikan di atas Google Frontend + server **Express** (`x-powered-by: Express`).
- **Pemrosesan 100% Client-Side**:
  - Parsing XML GPX, perhitungan jarak (haversine), smoothing elevasi, total `D+` / `D-`, min/max elevasi, dan deteksi `<wpt>`.
  - Segmentasi karakter medan (*Runnable Climb*, *Steep Climb*, *Power-Hike Territory*, *Technical Descent*, *Rolling*, dll.).
  - Engine distribusi waktu/pacing 4 persamaan + kalkulasi *Likely Range* & *Confidence Level*.
  - Generator 8 kartu *Course Intelligence* dan playbook 4 fase *Your Race Strategy* (heuristik/template berbasis metrik).
  - Kalkulator zona HR, perencanaan *Cutoff & WS*, *Inter-WS Carry*, timeline nutrisi per interval, simulator *What-If*, preview/export *Race Card*, ekspor CSV/JSON, dan `localStorage` auto-save.
- **Backend & API Eksternal**:
  1. **`POST /api/terrain`** — Endpoint Express untuk deteksi jenis permukaan rute (mengirim 48 titik sampel `lat, lon, ele, distKm`). Saat dites merespons `{"ok":false,"fallback":true}`.
  2. **`POST https://overpass-api.de/api/interpreter`** — Fallback Tier-2 langsung dari browser untuk mengambil tag `highway` OSM (`way(around:55,...)`). Saat dites gagal `502 Gateway Timeout`.
  3. **`GET server.arcgisonline.com/.../World_Imagery/MapServer/tile/{z}/{y}/{x}`** — Dipakai untuk 2 hal:
     - Layer peta satelit interaktif (zoom 13), selain opsi OpenStreetMap dan OpenTopoMap.
     - Fallback Tier-3 klasifikasi permukaan terrain berbasis sampling warna piksel satelit zoom 16 di 47 titik (`Satelit Esri (47 titik)`).
  4. **`GET /api/weather?q={lat},{lon}&days=3`** — Proxy Express ber-cache ke **WeatherAPI.com** (menggunakan koordinat tengah rute GPX; ikon dari `cdn.weatherapi.com`).
  5. **`POST /api/coach`** — Endpoint SSE streaming LLM (**satu-satunya panggilan AI**), menerima `raceContext` lengkap (seluruh segmen, profil HR, WS, fueling, simulasi what-if aktif, dan ringkasan cuaca).

---

## 3. Rumus Inti Strategy Engine (Modal `Metode`)

Filosofi desain yang didokumentasikan di modal **Metodologi Race Strategy Engine**:

```text
TERRAIN + GRADIENT + FATIGUE + TARGET → EFFORT → PACE
```

Engine tidak menghitung pace secara linear, melainkan **membagi total budget waktu gerak** (`Moving Budget = Target Elapsed Time − Total Aid Station Stop Time`) ke seluruh segmen berdasarkan bobot relatif:

```text
baseWeight      = distKm + (gainM / 100) + (lossM / 1000) * 0.3
downhillPenalty = 1 + max(0, -netGrade - 14) * 0.015 + techBonus
fatigueFactor   = 1 + scenarioFatigue * relativePosition ^ 1.6
segmentWeight   = baseWeight * downhillPenalty * fatigueFactor
```

Prinsip utama yang dijaga:
- **Konservasi Waktu (*Time Conservation*)**: Jumlah *moving time* seluruh segmen selalu sama persis dengan `Moving Budget`.
- **Transparansi Ketidakpastian**: Selalu menampilkan `Expected Finish`, `Likely Range`, dan `Confidence Level` (diturunkan dari standar deviasi gradien `Grade σ` dan beban `km-effort`). Input yang belum diisi (seperti HR atau Cutoff CP) ditampilkan eksplisit sebagai `"Not available"`.

---

## 4. Hasil Parsing GPX Uji (`rinjani100-2025-36km-rinjani100.gpx`)

- **Nama Event (auto-fill dari `<trk><name>`)**: `Rinjani100 2025 - 36KM Rinjani100 sur TraceDeTrail.fr`
- **Total Jarak**: `35.9 km` (ujung grafik `35.92k`)
- **Elevation Gain (`D+`)**: `+3456 m`
- **Elevation Loss (`D-`)**: `-3458 m`
- **Elevasi Min / Maks**: `1150 m` / `3700 m`
- **Waypoint Terdeteksi**: `0 Waypoint` (file GPX tidak memiliki tag `<wpt>`; langsung berubah menjadi `1 Waypoint` setelah WS manual ditambahkan)

---

## 5. Breakdown Fitur Utama (Atas ke Bawah)

### 5.1 Header, Navigasi & Footer
- **Navigasi**: `Rute & Elevasi`, `Skenario`, `Strategy Engine`, `About Us`, tombol modal **`Metode`**.
- **Kontrol Global**: Toggle Dark/Light Mode (default Dark), **`Cetak Brief`**, **`Ekspor 14-Part PDF Brief`**, dan status **`Tersimpan otomatis`** (`localStorage`).
- **Tidak tersedia**: Login/akun, penyimpanan cloud, share link, switcher bahasa (UI Bahasa Indonesia dengan terminologi trail running Inggris), maupun tombol sample GPX.
- **Footer**: Kontak developer (Instagram `@dennydeams`, WhatsApp) dan bagian *Donasi Sukarela* (BCA & GoPay dengan tombol salin).

### 5.2 Parameter Lomba & Profil Runner
- **Field utama**:
  - `Nama Event / Race` (auto-fill dari GPX)
  - `Tanggal Lomba` (default tanggal hari ini)
  - `Jam Start (WIB)` (default `05:00`)
  - `Cutoff Time (COT)` (default `14` Jam)
- **Panel lipat `HR & Preferensi`**:
  - `Max HR` (`110–225 bpm`, placeholder `185`)
  - `Resting HR` (`30–100 bpm`, placeholder `52`)
  - `Threshold HR (LTHR)` (`100–210 bpm`, placeholder `168`)
  - `Pembagian Segmen`: **`Karakter Medan (Strategis)`** *(default)* | `Interval Jarak (5 km)`
  - `Preferensi Nutrisi`: **`Gel + Real Food (Seimbang)`** *(default)* | `Dominan Energy Gel / Chews` | `Fokus Real Food + Gel` | `High-Carb Drink Mix`
- **Uji reaktivitas**: Mengisi `Max HR = 185`, `Resting HR = 52`, `LTHR = 168` langsung mengaktifkan badge **`HR Zones Aktif`** dan mengisi kolom `TARGET HR` di tabel Effort Pacing (dari `"Not available"` menjadi `140–153 bpm` untuk tanjakan, `131–144 bpm` untuk turunan teknikal, dan `131–153 bpm` di fase akhir).

### 5.3 Rute & Profil Elevasi
- **Mode tampilan**: `Peta + Elevasi` *(default)* | `Peta` | `Elevasi`.
- **Peta Rute**: 3 layer (`Satellite Map` Esri, `OpenStreetMap`, `Topografi / Kontur` OpenTopoMap), tombol `Pusatkan Rute`, zoom in/out, fullscreen, serta pin `START`, `FINISH`, dan WS/CP yang update real-time.
- **Profil Elevasi & Checkpoint**: Grafik jarak vs elevasi (`1150m–3700m`) lengkap dengan penanda checkpoint.

### 5.4 Profil Terrain (Komposisi Permukaan)
Menggunakan pipeline 3-tier (`/api/terrain` → OSM Overpass → Esri zoom-16). Hasil pada Rinjani 36km via `Satelit Esri (47 titik)`:
- **Tanah**: `65%` (`23.3 km`)
- **Bebatuan**: `22%` (`7.9 km`)
- **Makadam**: `11%` (`4.0 km`)
- **Aspal & Cor**: `2%` (`0.7 km`)

### 5.5 Prakiraan Cuaca
- **Summary bar**: `Patchy rain nearby • Pengkereman, West Nusa Tenggara • 25–29°C • Hujan 56% • Angin 14 km/j`.
- **Panel detail**:
  - Tab prakiraan 3 hari + tombol `Perbarui`.
  - **4 KPI khusus jendela race (`Start → Finish ETA`)**:
    - `Suhu Jendela Race`: `25–29°C` (*Feels-like* puncak `34°C`)
    - `Peluang & Curah Hujan`: `56%` (`Akumulasi 5.5 mm · RH 87%`)
    - `Angin & Hembusan`: `14 km/j` (gust puncak `24 km/j`)
    - `Cahaya & UV Maks`: `05:44 AM / 06:17 PM` (`UV Max 10.2 · 1 jam gelap`)
  - **Timeline per jam (`04:00–20:00`)** dengan highlight hijau pada jam lomba.
  - **`REKOMENDASI CUACA & PERLENGKAPAN`** dinamis (menggabungkan cuaca + terrain + jam start): outsole lug agresif & jaket waterproof seam-sealed (hujan 56% + tanah/batu), tambahan cairan & sodium (feels-like 34°C, RH 87%), serta headlamp + baterai cadangan (1 jam gelap sebelum sunrise `05:44 AM`).

### 5.6 Skenario Strategi & Target Finish / Alokasi
Empat skenario bawaan berbasis persentase COT (hasil Rinjani 36km, COT `14h`, baseline `0` stop WS):

| Skenario | Tagline | % COT | Expected Finish | Likely Range | Avg Speed / Pace | Buffer COT | Risk | Fatigue |
|---|---|---:|---|---|---|---|---|---|
| **Podium Chaser** | Finish Fast & Competitive | `55%` | `7h 42m` | `7h 12m – 8h 32m` | `4.7 km/h` (`12:52 /km`) | `+6h 18m` (Healthy) | High | Moderate |
| **Ideal Finisher** | Finish Strong & Controlled | `75%` | `10h 30m` | `9h 50m – 11h 45m` | `3.4 km/h` (`17:32 /km`) | `+3h 30m` (Healthy) | Moderate | Moderate |
| **Joyful Cruiser** *(default)* | Conservative & Sustainable | `87%` | `12h 11m` | `11h 21m – 13h 41m` | `2.9 km/h` (`20:21 /km`) | `+1h 49m` (Healthy) | Low | Moderate |
| **Gritty Survivor** | Cutoff Discipline Focus | `96%` | `13h 26m` | `12h 31m – 15h 06m` | `2.7 km/h` (`22:27 /km`) | `+0h 34m` (Tight) | High | High |

- **Kontrol Target Finish**: Slider `1% (Agresif)` sampai `100% (COT)` dengan tombol `-1%` / `+1%` dan `Reset Preset`.
- **4 Kartu Alokasi**: `Target Elapsed`, `Waktu Gerak` (terpisah dari `Stop WS`), `Finish ETA (WIB)`, `Buffer ke COT`.
- **Banner Confidence**: Pada Rinjani 36km menunjukkan `Prediction Confidence: Low` karena `Terrain Variability: High` (`Grade σ 15.7% · 90% medan curam/teknikal`) dan `Accumulated Fatigue: Moderate` (`70 km-effort`).
- **Uji ganti skenario** (`Joyful Cruiser 87%` → `Ideal Finisher 75%` dengan stop WS `10m`):
  - `Target Elapsed`: `12h 11m` → `10h 30m`
  - `Waktu Gerak`: `12h 01m` → `10h 20m`
  - `Finish ETA`: `17:11` → `15:30 WIB`
  - `Buffer COT`: `+1h 49m` → `+3h 30m`
  - `Total Carbs`: `853g` → `735g` | `Total Fluid`: `6.1L` → `5.3L`

---

## 6. Breakdown Lengkap 7 Tab Strategy Engine

### Tab 1: `Course Intelligence`
1. **Finish Projection & Confidence**: Menampilkan *Expected Finish*, *Likely Range*, *Confidence*, *Finish Clock*, *COT Buffer*, *Terrain Variability*, dan *Accumulated Fatigue* (termasuk pengali kelelahan akhir lomba `×1.14` di Joyful / `×1.08` di Ideal).
2. **8 Kartu Course Intelligence** (hasil Joyful Cruiser):
   - `START & EARLY POSITIONING`: `KM 0–5` — Runnable Climb (`+101m`), start mid-back RPE 3–4/10.
   - `BIGGEST THREAT`: `KM 8–17` — Power-Hike Territory (`+2196m`), risiko kram tinggi jika dipaksa lari.
   - `MOST TECHNICAL SECTION`: `KM 19–28` — Technical Descent (`-2111m`, puncak grade `31%`).
   - `BEST TIME-GAIN SECTION`: `KM 35–36` — Rolling (`1.4 km`).
   - `CRITICAL EFFORT SECTION`: `KM 8–17` — Power-Hike Territory (`+2196m`, rata-rata `+22.1%`).
   - `KEY FUELING WINDOW`: `KM 0–14` — Jendela serapan GI terbaik sebelum fatigue/panas menumpuk.
   - `CUTOFF CRITICAL POINT`: `"Not available"` saat belum ada WS → otomatis berubah menjadi `WS 1 Plawangan Sembalun (KM 13.5 · Buffer +2h 04m)` setelah WS ditambahkan.
   - `EXPECTED LOW POINT`: `KM 23–29` — Titik penurunan mental & akumulasi fatigue.
3. **YOUR RACE STRATEGY (Playbook 4 Fase)**:
   - `START → EARLY RACE` (`KM 0–9`, RPE 3–4/10): *"Settle into comfort."*
   - `MID RACE` (`KM 9–21`, RPE 4–6/10): *"Protect your legs."*
   - `LATE RACE` (`KM 21–31`, RPE 5–7/10): *"Manage fatigue."*
   - `FINAL SECTION` (`KM 31–36`, RPE 6–8/10): *"Spend what you have left."*

### Tab 2: `Effort Pacing`
Tabel pembagian segmen strategis otomatis. Baseline Rinjani 36km (`Joyful Cruiser`, 0 WS) menghasilkan **9 segmen**:

| # | Segmen | Jarak | Karakter Medan | Gain / Loss | Avg Grade | RPE | Target Pace Range (Avg) | Moving | ETA Keluar |
|---:|---|---:|---|---|---:|---|---|---:|---:|
| 1 | KM 0.0–2.3 | 2.3 km | Runnable Climb | +101m / -41m | +2.6% | 5–6 | 12:07–14:14 (`13:10`) | 30m | 05:30 |
| 2 | KM 2.3–5.3 | 3.0 km | Steep Climb | +253m / -118m | +4.5% | 5–6 | 15:08–18:52 (`17:00`) | 51m | 06:21 |
| 3 | KM 5.3–7.5 | 2.2 km | Steep Climb | +191m / -100m | +4.1% | 5–6 | 15:28–19:18 (`17:23`) | 38m | 07:00 |
| 4 | KM 7.5–16.5 | 9.0 km | Power-Hike Territory | +2196m / -207m | +22.1% | 5–6 | 29:02–36:13 (`32:37`) | 294m | 11:53 |
| 5 | KM 16.5–18.8 | 2.3 km | Power-Hike Territory | +305m / -318m | -0.6% | 5–6 | 20:34–25:39 (`23:06`) | 53m | 12:46 |
| 6 | KM 18.8–27.8 | 9.0 km | Technical Descent | +171m / -2111m | -21.6% | 4–5 | 13:33–16:53 (`15:13`) | 137m | 15:03 |
| 7 | KM 27.8–31.5 | 3.7 km | Technical Descent | +186m / -319m | -3.6% | 4–5 | 15:34–19:25 (`17:29`) | 65m | 16:08 |
| 8 | KM 31.5–34.5 | 3.0 km | Technical Descent | +81m / -251m | -5.7% | 4–5 | 13:32–16:52 (`15:12`) | 46m | 16:54 |
| 9 | KM 34.5–35.9 | 1.4 km | Rolling | +16m / -32m | -1.1% | 4–5 | 11:46–13:00 (`12:23`) | 18m | 17:11 |

*(Saat `WS 1 Plawangan Sembalun` ditambahkan di KM 13.5, segmen #4 otomatis terpecah menjadi `KM 7.5–13.5 (+1399m, +20.6%) → WS 1 (+10m)` dan `KM 13.5–16.5 (+807m, +25.5%)`, sehingga total menjadi **10 segmen**.)*

### Tab 3: `Cutoffs & WS`
Terdiri dari 4 sub-modul terintegrasi:
1. **`CUTOFF STRATEGY`**: Ringkasan buffer finish + tabel per WS (`TARGET ETA`, `CUTOFF`, `BUFFER`, `STATUS`, `TACTICAL RECOMMENDATION`).
2. **`AID STATION PLAN (BEFORE · AT · AFTER WS)`**: Kartu aksi sebelum masuk WS, aksi refill di WS (volume air/makanan/elektrolit), dan preview medan + estimasi bekal keluar WS.
3. **`Verifikasi Checkpoint & Water Station`**: Form **`Tambah WS Manual`** (`Nama WS`, `Kilometer`, `Rencana Stop (m)`, `Cutoff CP (Elapsed Jam)`, checkbox `Ada Refill Air`, checkbox `Ada Makanan`) serta edit/hapus inline.
4. **`Logistik Bekal Antar-WS (Inter-WS Carry)`**: Pemecahan kebutuhan karbo, cairan, dan sodium antar titik refill.

**Hasil uji tambah WS manual** (`WS 1 Plawangan Sembalun`, KM `13.5`, Stop `10m`, Cutoff `6.5h`, Air + Makanan, pada Joyful Cruiser):
- **Cutoff Strategy**: ETA `10:03 (5h 03m)` vs Cutoff `6h 30m` → Buffer `+1h 27m` (**`GREEN · Safe`**).
- **Aid Station Plan**: `AT WS` menyarankan refill `3.7 L`; `AFTER WS` memberi peringatan `Steep Power-Hike Climb (KM 13.5–16.5, +807m/-42m)` dengan bawaan `3.1–4.2 L · 430–545 g (13–15 porsi)`.
- **Inter-WS Carry** otomatis terpecah dari 1 leg (`35.9 km / 853g / 6092ml / 5483mg`) menjadi 2 leg:
  - Leg 1 (`Start → WS 1`): `13.5 km`, `5h 13m`, `365g carb`, `2608ml`, `2348mg Na`
  - Leg 2 (`WS 1 → Finish`): `22.4 km`, `6h 58m`, `488g carb`, `3483ml`, `3135mg Na`

### Tab 4: `Fueling & Carry`
- **Input yang dapat diatur**: `Karbohidrat` (`70 g/j`), `Cairan` (`500 ml/j`), `Sodium` (`450 mg/j`), `Interval` (`30 menit`), `Karbo / Porsi Gel` (`35 g/gel`).
- **Banner rekomendasi awal**: `60–77g carbs/jam · 425–600ml fluid/jam · 383–518mg sodium/jam` (disertai disclaimer non-medis).
- **Total KPI (Joyful Cruiser, `12h 11m`)**: `853 g` karbo, `6.1 L` cairan, `5483 mg` sodium, `~24.4` porsi gel/chews.
- **`WHAT TO CARRY (PER-SECTION CARRY PLAN)`**: Rincian rentang bawaan per leg refill (contoh pack: `17 gel + 1 solid food / bar + elektrolit`).
- **`Timeline Asupan: When · What · Where (25 Sesi)`**: Jadwal setiap 30 menit yang dipetakan ke jam WIB, elapsed time, interpolasi KM, nama segmen medan, item asupan (`1 gel/chews (~35g) + 250ml air (225mg Na)`), dan akumulasi karbo hingga `853 g`.

### Tab 5: `What-If & Scenarios`
1. **`WHAT IF? — RACE CONTINGENCY SIMULATOR`** (3 mode, diuji pada `Ideal Finisher 10h 30m` + WS 1):
   - **`Lose Time at WS`**: Pilih WS + slider delay `5–45m` (quick buttons `+5m/+10m/+15m/+20m/+30m`). Uji `+10m di WS 1` → Revised Finish `10h 42m (+12m)`, Buffer baru `+3h 18m`, plus saran recovery (`percepat 0:32 min/km di bagian runnable berikutnya`).
   - **`Late Pace Drop`**: Slider penurunan pace `5–35%` + slider mulai KM (`KM 5–34`). Uji `-10% setelah KM 22` → Revised Finish `10h 52m (+22m)`, Buffer `+3h 08m`.
   - **`Start Too Fast`**: Slider overpace awal `5–20%` di `28%` awal rute. Uji `+10% terlalu cepat` → `Time Gained Early: -27m`, `Fatigue Penalty: +39m`, `Late Slowdown: ~17%`, hasil bersih `10h 42m (+12m)`.
2. **`SCENARIO ENGINE — SIMULATION COMPARISON`**: Kartu perbandingan penuh 4 skenario berdampingan dengan tombol 1-klik `Gunakan [Skenario]`.

### Tab 6: `Coach & Analyst`
- **Live AI Chat (SSE)** melalui `POST /api/coach`.
- **Context pill bar**: Menampilkan nama rute, jarak/D+, skenario aktif + finish time, confidence, jumlah WS, dan target karbo.
- **6 Quick Prompts**: `Analisa Strategi Lengkap`, `Audit Risiko & Segmen Terberat`, `Cek Realisme Skenario & COT`, `Strategi Power Hike vs Lari`, `Audit Nutrisi & Carry Antar-WS`, `Rencana Darurat Jika Terlambat`, plus input chat bebas, `Hentikan`, dan `Reset Chat`.
- **Hasil uji live**: Klik `Audit Risiko & Segmen Terberat` mengirim payload JSON `raceContext` (~6,7 KB) dan menghasilkan analisis taktis sangat spesifik yang merujuk angka eksak dari engine (KM `7.5–16.5`, batas `153 bpm`, bawaan air Leg 2 `2.7–3.5 L`, sunrise `05:44 AM`, peluang hujan `56%`).

### Tab 7: `Race-Day Brief`
- Ringkasan eksekutif 1 halaman: `EXPECTED FINISH`, `LIKELY RANGE`, `CONFIDENCE LEVEL`, `TOP 3 EXECUTION RULES` (01–03), `CRITICAL SECTIONS`, `CUTOFF WARNING`, `FUELING RULE`, `GOLDEN RULE` (*"Don't race the first half. Race the whole course."*).
- Tombol cepat **`Generate Race Card`**, **`Print Brief`**, **`14-Part PDF Brief`**.
- Kotak teks **`CATATAN PRIBADI`** yang ikut tercetak di Print & PDF.

---

## 7. Backup, Ekspor & Race Card Modal

- **Backup & Ekspor Data**: `Tersimpan otomatis` (`localStorage`), **`Ekspor CSV`**, **`Backup JSON`**, **`Impor JSON`**, **`Reset Rencana`**, **`Cetak Brief`** (`window.print()`), dan **`Ekspor 14-Part PDF Brief`**.
- **Modal `Generate Race Card` (`RACE CARD PREVIEW`)**:
  - Pilihan ukuran cetak: **`PRINT A6`** | **`A5`**.
  - Format ekspor: **`Save as Image`** (PNG) dan **`Download Race Card PDF`**.
  - Isi cheat sheet ringkas: info event (Jarak, Gain, Target, COT, Confidence), `RACE PLAN`, tabel padat 5 segmen utama (`Start → KM 5`, `KM 5 → KM 17`, `KM 17 → KM 28`, `KM 28 → KM 35`, `KM 35 → Finish` + ETA & tag `CONTROL`/`EASY`), ringkasan `FUEL`, daftar bahaya `WASPADA` (`KM 8–17`, `KM 19–28`), dan 3 poin pengingat `INGAT`.

---

## 8. Kekuatan, Keterbatasan & Peluang Adaptasi untuk PlanYourTrail.run

### Kekuatan Utama
1. **Hemat & cepat secara arsitektur**: Mayoritas fitur deterministik di browser; AI hanya dipakai sebagai *grounded advisor* di atas output terstruktur.
2. **Sangat actionable untuk hari lomba**: Tidak berhenti di grafik elevasi — langsung diterjemahkan ke target RPE/HR per segmen, rencana *Before/At/After WS*, jadwal makan berbasis KM, simulasi kontingensi *What-If*, dan *Race Card* A6/A5 siap cetak.
3. **Transparansi metodologi**: Menampilkan rumus bobot, *Likely Range*, dan *Confidence Level* sehingga terasa kredibel bagi pelari trail.

### Keterbatasan
1. **Tanpa akun & cloud persistence**: Data hilang jika ganti perangkat/browser kecuali pengguna rajin backup JSON manual; tidak ada galeri rute tersimpan atau share link.
2. **Deteksi permukaan terrain tidak konsisten**: `/api/terrain` dan Overpass mudah gagal/timeout sehingga bergantung pada heuristik warna piksel satelit.
3. **Single-session utility**: Belum mendukung profil pelari permanen, penyimpanan multi-rute, atau komparasi antar rute.

### Ide Adaptasi Singkat (Ringkasan)
- **Pacing Engine (`pace_basic` / `cutoff_estimator`)**: Formula 4-bobot (`baseWeight × downhillPenalty × fatigueFactor`) dengan prinsip *time conservation* sangat bersih untuk diimplementasikan secara deterministik di TypeScript (`lib/`), jauh lebih realistis daripada pace flat/linear.
- **Integrasi Waypoint + Segmen (`waypoint_management`)**: Fitur auto-split segmen ketika user menambah WS/Aid Station plus perhitungan *Inter-WS Carry* dan *Cutoff Buffer* menjadi nilai jual kuat untuk tier **Pro**.
- **Race Card / Export PDF (`export_pdf`)**: Format cheat sheet A6/A5 (PNG/PDF) sangat praktis dan langsung relevan dengan fitur Pro di roadmap PlanYourTrail.run.
- **Keunggulan diferensiasi PlanYourTrail.run**: Akun tersimpan lintas perangkat, Peta 3D, manajemen banyak rute + download GPX original, share link, dan komparasi rute adalah celah nyata yang belum dimiliki Trail Race Strategist.

---

## 9. Strategi ATM (Amati, Tiru, Modifikasi) untuk PlanYourTrail.run

Prinsip utama agar **tidak terlihat jiplak**: ambil *otak kalkulasi & utility hari-H*-nya, lalu bungkus ke dalam identitas **PlanYourTrail.run** yang *clean, visual, dan map-first* (Peta 2D/3D, akun lintas device, share link, compare routes).

### 9.1 Matriks 6 Fitur ATM Prioritas

| # | Fitur ATM | Amati (di Kompetitor) | Modifikasi Khas PlanYourTrail.run | Komponen Terkait | Tier |
|---|---|---|---|---|---|
| 1 | **Upgrade Otak Pace & Rentang Waktu** | Bobot tanjakan + penalti turunan curam + kurva fatigue + *Likely Range* + modal `Metode` | Jangan tiru 4 kartu skenario (*Podium Chaser*, dll.) atau slider `% COT`. Tambah toggle profil kelelahan (*Stabil / Realistis Ultra*), output rentang waktu (`10j 15m – 11j 05m`), dan popover singkat *"Cara hitung"* | `PaceEstimator.tsx`, `CutoffEstimator.tsx` | Free (dasar) / Pro (per CP) |
| 2 | **Chip "Titik Kritis Rute" di Peta 3D & Chart** | 8 kartu teks *Course Intelligence* (*Biggest Threat*, *Most Technical*, *Best Time-Gain*) | Ubah jadi 3–4 chip ringkas di atas grafik elevasi (`Tanjakan Terberat`, `Turunan Paling Curam`, `Area Kejar Waktu`). Klik chip → **Peta 3D otomatis *fly-to* & highlight segmen + grafik elevasi tersorot** | `ElevationChart.tsx`, `MapView.tsx` | Anonymous / Free |
| 3 | **Logistik Antar-Waypoint (*Inter-WS Carry*)** | Tab *Fueling & Carry* + tabel *Inter-WS Carry* | Jangan bikin tab baru dengan 25 baris tabel. Sisipkan strip estimasi bawaan otomatis di antara kartu waypoint (`Start → WS 1: ~2.2–2.7 L air · 270g karbo`), dengan 3 preset iklim (*Sejuk / Normal / Panas-Lembap*) yang otomatis tersambung ke suhu cuaca | `WaypointPanel.tsx`, `WeatherForecast.tsx` | Pro |
| 4 | **Cuaca Jendela Lomba + "Zona Gelap / Headlamp"** | Cuaca dipotong ke `Start → Finish`, hitung jam gelap *sunrise/sunset*, rekomendasi gear | Tambah input Jam Start opsional → banner peringatan ringkas + **arsiran area gelap (malam/subuh) langsung di atas Elevation Chart** sesuai *sunrise/sunset* & estimasi pace agar pelari tahu persis di KM berapa pakai/lepas headlamp | `WeatherForecast.tsx`, `ElevationChart.tsx` | Free (sesi) / Pro (hourly + zona gelap) |
| 5 | **Race Card Lockscreen HP (9:16) + Crew View** | Modal *Race Card* A6/A5 (PNG/PDF) | Selain cetak A6/PDF, buat format **Wallpaper Lockscreen HP (9:16 PNG)** dengan watermark halus `planyourtrail.run` (lebih sesuai kebiasaan pelari trail Indonesia + media *word-of-mouth*), plus mode **"Bagikan ke Crew / Pacer"** via share link | `ShareCard.tsx`, `ShareModal.tsx` | Free/Pro (PNG) · Pro (PDF + Crew Link) |
| 6 | **Simulasi "Telat / Buffer Check" 1-Klik** | Tab *What-If Simulator* dengan banyak slider | Padatkan jadi 1 baris tombol cepat di dalam `CutoffEstimator` (`Normal` \| `Telat +15m` \| `Telat +30m` \| `Drop Pace 15%`) yang langsung mengubah warna status tiap checkpoint (`Aman → Mepet → Lewat COT`) | `CutoffEstimator.tsx` | Pro |

### 9.2 Tiga Hal yang Sebaiknya TIDAK Ditiru

1. **Struktur 7 tab padat + 4 nama skenario kloningan** (*Podium Chaser / Ideal Finisher / Joyful Cruiser / Gritty Survivor*) — membuat pengalaman terasa berat untuk pelari kasual dan langsung terlihat seperti salinan.
2. **Deteksi jenis permukaan terrain via piksel satelit / Overpass** — rawan gagal/timeout (terbukti `502` saat uji) dan tebakan warna piksel di jalur hutan tropis tertutup kanopi tidak akurat. Lebih baik berfokus pada data elevasi, gradien, dan visualisasi 3D yang pasti presisi.
3. **AI Coach Chat (`POST /api/coach`) untuk fase saat ini** — menambah biaya token berulang yang menekan margin harga Pro (`Rp 29.900/bulan`) serta membuka risiko halusinasi. Utamakan fitur deterministik + nilai cloud/sharing terlebih dulu.

### 9.3 Urutan Quick Wins (Impact vs Effort Tertinggi)

1. **Upgrade rumus `PaceEstimator`** (penalti turunan curam + kurva fatigue + rentang waktu) — 100% logika TypeScript client-side, nol biaya infrastruktur.
2. **Chip "Titik Kritis Rute"** terhubung ke *highlight* Elevation Chart & *fly-to* Peta 3D — pembeda visual terkuat yang langsung terasa sejak kunjungan pertama.
3. **Export Race Card Lockscreen HP (9:16 PNG)** — utilitas nyata saat hari-H sekaligus kanal promosi organik di komunitas/Instagram Story pelari trail.
