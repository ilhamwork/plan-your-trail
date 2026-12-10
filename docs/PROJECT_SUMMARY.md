# Ringkasan Proyek: PlanYourTrail.run (`plan-your-trail`)

> Disusun berdasarkan knowledge graph `graphify-out/GRAPH_REPORT.md` (commit `4778616d`, 267 file, 1.597 node, 4.468 edge, 85 komunitas) dan inspeksi struktur repositori.

## 1. Gambaran Umum

**PlanYourTrail.run** adalah aplikasi SaaS analisis rute *trail running* berbasis web. Pengguna dapat mengunggah file GPX untuk mendapatkan peta interaktif, profil elevasi, metrik rute, analisis segmen, estimasi waktu finis & *cut-off*, serta prakiraan cuaca.

Aplikasi mendukung tiga tier pengguna (`lib/entitlements/config.ts`, `PRO_LAUNCHED = true`):
- **Anonymous**: Upload GPX hingga **5 MB** (tanpa simpan rute), analisis peta, profil elevasi, metrik, distribusi gradien, dan segmen.
- **Free (Registered)**: Upload hingga **10 MB**, simpan maksimal **3 rute**, **3 custom waypoint**, prakiraan cuaca per sesi (pagi/siang/sore/malam), waypoint GPX di grafik elevasi, dan estimasi pace dasar.
- **Pro (Subscription)**: Upload hingga **20 MB**, simpan rute & custom waypoint tanpa batas (*fair-use*), manajemen waypoint, catatan nutrisi, cuaca per jam, *cut-off estimator*, ekspor PDF, *share link* publik, dan fitur *flyover* video.

Bahasa antarmuka mendukung **i18n** (Bahasa Indonesia & Inggris via `lib/i18n`), sementara kode, komentar, dan identifier menggunakan Bahasa Inggris.

---

## 2. Tech Stack Utama

| Layer | Teknologi |
| --- | --- |
| Framework | **Next.js 16.1.6** (App Router, Turbopack, TypeScript strict, Node runtime) & **React 19** |
| Styling & UI | **Tailwind CSS v4**, **shadcn/ui** (`radix-ui`), **Lucide React**, **Framer Motion** |
| Peta & Grafik | **MapLibre GL** (peta 2D/3D & flyover), **Recharts** (profil elevasi & gradien) |
| Ekspor | **jsPDF** + `jspdf-autotable` (PDF), `html-to-image` (gambar), Canvas/MediaRecorder (`flyover-recorder.ts`) |
| Validasi | **Zod** pada seluruh boundary (env, Server Actions, Route Handlers, webhook) |
| Database & ORM | **PostgreSQL** (`postgres` driver) + **Drizzle ORM** (`drizzle-kit` migrasi SQL di `drizzle/`) |
| Autentikasi | **Better Auth `1.7.13`** (email/password, verifikasi email, reset password, Google OAuth) |
| Email | **Resend** (template transaksi email dari `lib/email/client.ts`) |
| Object Storage | S3-compatible (**Cloudflare R2** / **MinIO** lokal) via `@aws-sdk/client-s3` & presigner |
| Pembayaran | Integrasi **QRIS** melalui **Midtrans** dan **Mayar** (`lib/payment`, `app/api/webhooks/*`) |
| Observability | **Sentry** (`@sentry/nextjs`), **GlitchTip** (Docker), **Umami** (Docker), **Vercel Analytics & Speed Insights**, **Pino** logger |
| Testing | **Vitest** (unit & integrasi) + **Playwright** (E2E) |
| Deployment | **Vercel** / **Docker** (`docker-compose.yml`: `web`, `db`, `minio`, `cron`, `glitchtip`, `umami`) |

---

## 3. Struktur Direktori

```text
app/
  page.tsx                  # Halaman utama analyzer GPX (terbuka untuk Anonymous)
  (auth)/                   # Halaman login, register, forgot-password, reset-password
  (app)/
    routes/                 # Daftar rute tersimpan & detail rute (/routes/[id])
    account/                # Pengaturan akun & langganan (/account/subscription)
  (marketing)/
    pricing/                # Halaman harga paket Pro
    r/[token]/              # Halaman share rute publik berbasis token
  actions/                  # Server Actions (routes, route-share, payment, invoice, dll.)
  api/
    auth/[...all]/          # Handler Better Auth
    routes/[id]/gpx/        # Unduh GPX asli via signed URL (khusus pemilik)
    webhooks/mayar|midtrans/# Webhook settlement pembayaran
    cron/                   # Job terjadwal: daily-analytics, keep-alive, quota-monitor, subscriptions
    health/                 # Healthcheck endpoint untuk container/uptime
  invoice/ & og/            # Manajemen invoice internal & generator Open Graph image

components/
  trail/                    # Komponen inti analyzer: MapView, ElevationChart, SegmentList,
                            # FinishTimeEstimator, FlyoverControls, GradientDistribution, dll.
  routes/                   # RouteDetailView & tampilan manajemen rute
  account/                  # AccountClient & UI profil/langganan
  ui/                       # Komponen dasar shadcn/ui

lib/
  auth/                     # Better Auth config (`better-auth.ts`), helper sesi (`getSession`, `requireUser`, `signOut`)
  db/                       # Drizzle client, `schema.ts`, dan query helper ter-scope `userId` (`queries/*`)
  entitlements/             # `config.ts` (batas tier, rate limit, GPX bounds, kuota) & `can.ts`
  gpx/                      # Parser GPX terbounded (`extract.ts`, `extract-fxp.ts`) & kalkulasi metrik (`compute.ts`)
  pace/                     # Strategy engine: `finish-time.ts`, `cutoff.ts`, `segment-tips.ts`
  weather/                  # Fetch prakiraan cuaca, cache TTL, dan rate limiter per akun
  storage/                  # Abstraksi S3 (`putObject`, `getObject`, `deleteObject`, `signedUrl`)
  payment/                  # Checkout QRIS, settlement Midtrans/Mayar
  email/                    # Resend client & template email
  rate-limit/               # Rate limiter atomik berbasis tabel Postgres
  analytics/ & cron/        # Agregasi analitik harian & tugas cron
  i18n/                     # Konteks terjemahan client (`useI18n`) & server (`getServerTranslations`)
  env.ts & env-schema.ts    # Validasi environment variable terpusat dengan Zod
```

---

## 4. Model Data (PostgreSQL & Drizzle)

Didefinisikan di `lib/db/schema.ts` dengan proteksi **RLS aktif tanpa policy** (akses hanya dari backend melalui `DATABASE_URL`):

- **Better Auth**: `user`, `session`, `account`, `verification` (menggunakan ID UUID).
- **Aplikasi Utama**:
  - `profile` — plan pengguna (`free` | `pro`), status tur onboarding, dan preferensi UI.
  - `saved_route` (`route`) — menyimpan `metrics` (JSONB), `track_simplified` (JSONB hasil downsampling), dan `gpx_object_key` (file GPX asli di-gzip ke object storage, tidak pernah disimpan mentah di DB).
  - `route_analysis` — log analisis rute (mendukung anonim dan user terdaftar).
  - `route_share` — token share link publik untuk rute tersimpan.
  - `weather_cache` — cache prakiraan cuaca dengan `expires_at`.
  - `rate_limit` — counter rate limit berbasis window waktu.
  - `daily_analytics` & `audit_log` — metrik harian dan jejak audit aksi penting.
- **Monetisasi & Pendukung**:
  - `subscription` & `payment_transaction` — status langganan Pro dan transaksi QRIS (Midtrans/Mayar).
  - `feedback` & `invoices` — masukan pengguna dan data invoice.

---

## 5. Fitur & Modul Utama

1. **GPX Parsing & Trail Analysis (`lib/gpx/`, `lib/segment-analysis.ts`)**
   - Parsing XML GPX yang dibatasi ukuran (`maxParseBytes: 20 MB`), jumlah titik (`100.000`), dan waypoint (`1.000`) tanpa resolusi entitas eksternal.
   - Menghitung jarak Haversine, *elevation gain/loss*, distribusi gradien, pemecahan segmen otomatis maupun berbasis waypoint, serta tips segmen kontekstual.

2. **Peta Interaktif & 3D Flyover (`components/trail/MapView.tsx`, `FlyoverControls.tsx`, `flyover-recorder.ts`)**
   - Visualisasi rute dengan MapLibre GL.
   - Mode **Flyover**: simulasi kamera menyusuri jalur dengan kontrol kecepatan, rasio aspek, mode lingkungan/pencahayaan (`flyover-environment.ts`), dan perekaman/ekspor video.

3. **Race Strategy & Pace Estimator (`lib/pace/`, `FinishTimeEstimator.tsx`)**
   - Estimasi waktu finis berdasarkan pace, profil pelari, tingkat usaha (*effort*), faktor kelelahan (*fatigue multiplier*), hentian di waypoint, panduan detak jantung, dan jadwal *cut-off* beserta estimasi waktu siang/malam (*sun window*).

4. **Cuaca Rute (`lib/weather/`)**
   - Prakiraan cuaca per sesi (Free) dan per jam (Pro) dengan caching berbasis lokasi/tanggal dan batas 20 permintaan/hari per akun.

5. **Manajemen Rute & Berbagi (`app/actions/routes.ts`, `route-share.ts`)**
   - Simpan rute (dengan alur *pending route* di sessionStorage agar analisis anonim tetap tersimpan setelah mendaftar), unduh GPX asli via *signed URL*, dan buat/cabut tautan publik `/r/[token]`.

6. **Keamanan, Operasional & Pengujian (`AGENTS.md`, `scripts/`, `tests/`, `e2e/`)**
   - Otorisasi terpusat (`requireUser()`, `can()`, dan query ter-scope `userId`).
   - Cron terproteksi `CRON_SECRET` serta skrip backup database (`scripts/backup-db.mjs`) ke storage S3 dan agregasi analitik (`scripts/run-daily-analytics.mjs`).
   - Pengujian unit/integrasi dengan Vitest dan skenario kritikal E2E dengan Playwright.
