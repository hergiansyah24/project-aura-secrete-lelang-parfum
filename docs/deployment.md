# Dokumen Deployment & CI/CD — Riggisa Parfume Secrète (`v1.0`)

**Proyek:** Riggisa Parfume Secrète (`lelang-parfume`)  
**Versi Rilis:** `v1.0`  
**URL Produksi (HTTPS):** `https://project-aura-secrete-lelang-parfum.vercel.app`  
**Platform Hosting:** Vercel (Next.js 16 App Router, Serverless Functions, TLS/HTTPS otomatis)  
**Basis Data Terkelola:** Neon PostgreSQL (`AWS ap-southeast-1` Singapore, koneksi terenkripsi SSL/TLS `sslmode=require`)  
**Rujukan Terkait:** [docs/kebutuhan.md](./kebutuhan.md) | [docs/keterlacakan.md](./keterlacakan.md) | [docs/keamanan.md](./keamanan.md) | [.env.example](../.env.example)

---

## 1. Arsitektur Deployment Produksi

Aplikasi di-deploy pada lingkungan produksi terkelola dengan pemisahan tegas antara lapisan klien, server aplikasi Next.js 16 di Vercel, layanan basis data Neon PostgreSQL, layanan cuaca eksternal Open-Meteo, serta pipeline verifikasi otomatis GitHub Actions.

```mermaid
flowchart TD
    User["Pengguna / Bidder / Admin / Auditor<br/>Browser HTTPS"]
    Vercel["Vercel Production<br/>Next.js 16 App Router + Proxy + Route Handlers<br/>https://project-aura-secrete-lelang-parfum.vercel.app"]
    VercelEnv[("Vercel Environment Variables<br/>DATABASE_URL, BETTER_AUTH_SECRET, ENCRYPTION_SECRET, JWT_SECRET")]
    Neon[("Neon PostgreSQL<br/>AWS ap-southeast-1 Singapore<br/>TLS sslmode=require")]
    OpenMeteo["Open-Meteo Weather API<br/>Proxy GET /api/v1/cuaca"]
    GitHub["GitHub Repository<br/>Branch main + Tag v1.0"]
    CI["GitHub Actions CI & Security<br/>ci.yml + container-security.yml + Dependabot"]

    User -->|"HTTPS Request"| Vercel
    Vercel -.->|"Inject Runtime Secrets"| VercelEnv
    Vercel -->|"Prisma 7 + @prisma/adapter-pg (SSL)"| Neon
    Vercel -->|"Server-side Fetch (Timeout 3s)"| OpenMeteo
    GitHub -->|"Trigger Push & PR"| CI
    GitHub -->|"Auto Deploy Production"| Vercel
```

### Ringkasan Komponen Infrastruktur
- **Build & Runtime Vercel**: Menggunakan skrip `npm run build` (`prisma generate && next build`) di [package.json](../package.json) sehingga Prisma Client selalu dibangkitkan ulang sesuai `prisma/schema.prisma` sebelum bundel produksi dibuat.
- **Konfigurasi Autentikasi & Domain Produksi**: [lib/auth.ts](../lib/auth.ts) membaca `BETTER_AUTH_URL`, `VERCEL_URL`, dan `VERCEL_PROJECT_PRODUCTION_URL` ke dalam `baseURL` serta `trustedOrigins` Better Auth agar cookie sesi (`HttpOnly`, `SameSite=Lax`, `Secure` di produksi) bekerja aman pada domain HTTPS Vercel.
- **Keamanan HTTP & Aset Gambar**: [next.config.ts](../next.config.ts) menyetel `poweredByHeader: false`, `output: "standalone"`, `images.remotePatterns` untuk Unsplash, serta header keamanan global (`Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`).
- **Database Neon PostgreSQL**: Ditempatkan di region `AWS ap-southeast-1` (Singapore) untuk latensi rendah bagi pengguna Indonesia dan diwajibkan menggunakan koneksi SSL/TLS (`sslmode=require`).

---

## 2. Daftar Variabel Lingkungan Produksi

Seluruh variabel lingkungan mengacu pada templat [.env.example](../.env.example) dan disimpan **hanya** di **Vercel Project Settings -> Environment Variables** (tidak pernah di-commit ke repositori Git).

| Variabel | Wajib | Fungsi | Aturan / Catatan Produksi |
|---|:---:|---|---|
| `DATABASE_URL` | Ya | Connection string PostgreSQL untuk Prisma 7 (`@prisma/adapter-pg`) | Connection string Neon PostgreSQL (`ap-southeast-1`) dengan `sslmode=require` |
| `BETTER_AUTH_SECRET` | Ya | Kunci penandatanganan sesi Better Auth 1.x | Minimal 32 karakter acak CSPRNG (berbeda dari lokal/CI) |
| `BETTER_AUTH_URL` | Ya | URL dasar aplikasi untuk callback & origin Better Auth | `https://project-aura-secrete-lelang-parfum.vercel.app` (tanpa `/` akhir) |
| `ENCRYPTION_SECRET` | Ya | Master KEK AES-256-GCM untuk enkripsi PII pengguna & envelope kunci privat Ed25519 | Minimal 32 karakter (disarankan 64 karakter hex 256-bit CSPRNG); harus konsisten antara sesi seeding dan runtime Vercel |
| `JWT_SECRET` | Ya | Kunci HMAC-SHA256 untuk token sesi JWT legacy (`sealed_bid_session`) | Minimal 32 karakter acak CSPRNG |
| `CUACA_API_URL` | Opsional | Endpoint layanan cuaca eksternal Open-Meteo | Default: `https://api.open-meteo.com/v1/forecast` |
| `CUACA_API_KEY` | Opsional | API key layanan cuaca (jika memakai paket berbayar) | Kosongkan untuk paket gratis Open-Meteo |

> **Aturan Keamanan Rahasia:** Tidak ada nilai rahasia, password, token, atau connection string berkredensial yang ditulis di dokumen ini maupun di berkas repositori mana pun.

---

## 3. Prosedur Migrasi Database Produksi & Seeding Idempoten

Build Vercel tidak secara otomatis memodifikasi skema basis data produksi agar perubahan skema tetap terkontrol. Migrasi dan seeding dijalankan secara eksplisit terhadap Neon PostgreSQL menggunakan variabel sesi sementara (tidak disimpan ke file):

### 3.1 Menerapkan Migrasi Skema (`prisma migrate deploy`)
```powershell
# Jalankan dari folder lelang-parfume dengan kredensial sesi sementara
$env:DATABASE_URL="postgresql://<USER>:<PASSWORD>@<NEON_HOST>/<DB>?sslmode=require"
npx prisma migrate deploy
```
Perintah ini menerapkan seluruh migrasi di `prisma/migrations/` (termasuk tabel Better Auth, kolom kepemilikan `Auction.userId`, tabel `crypto_keys`, dan kolom tanda tangan Ed25519 pada `bids`/`auctions`) secara aman tanpa menghapus data produksi.

### 3.2 Menjalankan Seeding Idempoten (`prisma/seed.ts`)
```powershell
# Pastikan ENCRYPTION_SECRET sama dengan yang dikonfigurasi di Vercel Dashboard
$env:ENCRYPTION_SECRET="<ENCRYPTION_SECRET_PRODUKSI_MIN_32_CHAR>"
node --experimental-strip-types prisma/seed.ts

# Bersihkan variabel sesi sementara setelah selesai
Remove-Item Env:DATABASE_URL, Env:ENCRYPTION_SECRET -ErrorAction SilentlyContinue
```
Karakteristik [prisma/seed.ts](../prisma/seed.ts):
- **Idempoten**: Aman dijalankan berulang kali tanpa menduplikasi akun, lelang, bid, maupun tanda tangan Ed25519 yang sudah ada.
- **Data Sintetis Demo Siap Uji**: Menyiapkan akun demo (`admin`, `alexander`, `clara`) dengan PII sintetis terenkripsi AES-256-GCM, 4 koleksi parfum mewah (`COMMIT`, `REVEAL`, `COMPLETED`), serta 1 lelang `COMPLETED` (*Roja Parfums Haute Luxe*) dengan pemenang sah dan tanda tangan Ed25519 (`AUCTION_SETTLEMENT`) sehingga fitur Audit Proof dan `/verify-certificate` dapat langsung diuji pengunjung di produksi.

---

## 4. Konfigurasi CI/CD & DevSecOps

Repositori menjalankan dua workflow GitHub Actions utama beserta pemantauan dependensi otomatis:

| Workflow / Berkas | Pemicu | Tahapan Utama |
|---|---|---|
| [.github/workflows/ci.yml](../.github/workflows/ci.yml) (`Continuous Integration`) | `push` ke `main`, `pull_request`, `workflow_dispatch` | Menyiapkan Node.js 22 & service container PostgreSQL 17 (`riggisa_uji`) -> `npm ci` -> `prisma generate` -> `prisma migrate deploy` -> `scripts/cek-db-uji.ts` -> `npm run lint` -> `npx tsc --noEmit` -> `npm run test:unit` -> `npm run test:integrasi` -> `npm run test:tugas3` -> `tests/crypto.test.ts` -> `tests/aead-integrity.test.ts` -> `npm run build`. Menggunakan variabel lingkungan sintetis khusus CI. |
| [.github/workflows/container-security.yml](../.github/workflows/container-security.yml) (`Container Security`) | `push` (`main`, `pemrograman-web`, `security/hardening`), `pull_request`, `workflow_dispatch` | Menjalankan `npm run test:container` -> uji runtime `docker compose` (tanpa publikasi port host, healthcheck `healthy`, user `1001:1001` & `postgres`, `cap_drop: ["ALL"]`, `no-new-privileges:true`, `read_only: true`) -> build image multi-stage [Dockerfile](../Dockerfile) (dengan penghapusan `npm`/`npx`/`corepack` di stage `runner` untuk menghilangkan `CVE-2026-137199`) -> pemindaian kerentanan Trivy -> pembuatan SBOM Syft. |
| [.github/dependabot.yml](../.github/dependabot.yml) | Jadwal mingguan (`weekly`) | Memantau dependensi `npm` dan membuka maksimal 5 PR pembaruan keamanan/versi per siklus. |
| **Vercel Git Integration** | `push` ke branch `main` | Memicu deployment produksi otomatis ke `https://project-aura-secrete-lelang-parfum.vercel.app` dengan preview URL otomatis untuk setiap Pull Request. |

---

## 5. Hasil Verifikasi & Smoke Test Lingkungan Produksi Live

Target URL produksi: `https://project-aura-secrete-lelang-parfum.vercel.app`

| No | Rute / Endpoint | Metode | Tujuan Pemeriksaan | Status HTTP | Hasil Verifikasi Produksi |
|---|---|---|---|:---:|---|
| 1 | `/` | `GET` | Halaman beranda, aset visual, navigasi, dan katalog utama | `200 OK` | Dimuat melalui HTTPS dengan header keamanan aktif (`CSP`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, tanpa `X-Powered-By`) |
| 2 | `/katalog` | `GET` | Halaman katalog publik Next.js Cache Components + integrasi `KartuCuaca` Open-Meteo | `200 OK` | Koleksi lelang parfum dari Neon PostgreSQL tampil lengkap bersama kartu cuaca / fallback yang stabil |
| 3 | `/login` | `GET` | Halaman masuk akun bidder & kurator lelang (termasuk pintasan demo) | `200 OK` | Formulir login aktif; login akun demo admin & bidder berhasil menetapkan sesi dan memuat profil terdekripsi |
| 4 | `/register` | `GET` | Halaman pendaftaran bidder baru dengan enkripsi PII AES-256-GCM | `200 OK` | Formulir registrasi tampil dan validasi sisi klien/server berjalan normal |
| 5 | `/verify-certificate` | `GET` | Halaman verifikasi publik Sertifikat Digital Pemenang Ed25519 | `200 OK` | Antarmuka unggah/tempel JSON sertifikat aktif dan terhubung ke endpoint verifikasi *fail-closed* |
| 6 | `/api/v1/auctions` | `GET` | REST API v1 katalog lelang berpaginasi | `200 OK` | Mengembalikan JSON `{ data, meta }` berisi data lelang dari Neon PostgreSQL sesuai spesifikasi [openapi.yaml](./api/openapi.yaml) |
| 7 | `/api/crypto/public-keys` | `GET` | Registry publik kunci Ed25519 (`ACTIVE`/`ROTATED`/`REVOKED`) | `200 OK` | Mengembalikan metadata kunci publik & fingerprint SHA-256 tanpa pernah membocorkan `privateKeyEnvelope` |

---

## 6. Referensi Bukti Screenshot CI & Live Site

Seluruh bukti visual deployment, pipeline CI/CD hijau, hasil pemindaian keamanan container, dan pengujian lingkungan produksi disimpan terorganisasi pada direktori `docs/evaluasi/bukti/`:

| Artefak Bukti | Path Referensi | Keterangan |
|---|---|---|
| Status Pipeline GitHub Actions (`ci.yml` & `container-security.yml`) | `docs/evaluasi/bukti/ci-github-actions.png` | Bukti seluruh job CI & Container Security berstatus hijau (`PASS`) pada branch `main` |
| Dashboard Deployment Vercel & Neon PostgreSQL | `docs/evaluasi/bukti/vercel-deployment.png` | Bukti deployment aktif HTTPS di Vercel terhubung ke Neon PostgreSQL (`ap-southeast-1`) |
| Tampilan Live Site Produksi (`/`, `/katalog`, `/verify-certificate`) | `docs/evaluasi/bukti/live-site-production.png` | Bukti antarmuka produksi live dan verifikasi sertifikat pemenang Ed25519 berjalan normal |
| Laporan Pengujian Playwright E2E (Modul 12) | [docs/bukti_modul_12/playwright-report-modul-12.png](./bukti_modul_12/playwright-report-modul-12.png) | Bukti 7/7 skenario E2E & kontrol akses `401`/`403`/`404` lulus |
| Laporan Audit Dependensi (`npm audit`) | [docs/bukti_modul_12/audit-modul-12.txt](./bukti_modul_12/audit-modul-12.txt) | Bukti 0 kerentanan `high`/`critical` pada dependensi produksi |
