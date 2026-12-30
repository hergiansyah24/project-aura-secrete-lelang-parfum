# Dokumen Teknis Modul 12 — Pengujian Otomatis

**Nama / NIM**: Rizqy Hergiansyah (105224010)  
**Repositori**: [https://github.com/hergiansyah24/project-aura-secrete-lelang-parfum](https://github.com/hergiansyah24/project-aura-secrete-lelang-parfum)  
**Aplikasi**: Riggisa Parfume Secrète (`lelang-parfume`)

---

## Bab 1. Strategi Pengujian

Piramida pengujian otomatis pada `lelang-parfume` dibagi menjadi tiga lapisan (**Unit**, **Integrasi DAL**, dan **End-to-End Playwright**) agar umpan balik paling cepat diperoleh di lapisan bawah (detik), integritas kueri basis data diverifikasi terhadap PostgreSQL nyata di lapisan tengah, dan alur pengguna serta batas otorisasi HTTP diverifikasi menyeluruh pada build produksi di lapisan atas.

### 1.1 Matriks Pengujian Fitur Inti

| No | Fitur Inti `lelang-parfume` | Unit Test (Vitest `unit`) | Integration Test (Vitest `integrasi` + `riggisa_uji`) | E2E Test (Playwright Chromium) | Skenario Negatif Utama |
|:--:|---|---|---|---|---|
| **1** | **Validasi & Pembuatan Lelang Parfum** (`schema/auction.ts`, `app/dasbor/actions.ts`, `POST /api/v1/auctions`) | `schema/auction.test.ts` (26 tes `it.each`: batas panjang judul, `.trim()` sebelum `.min()`, enum, `z.strictObject`) & `app/dasbor/actions.test.ts` (8 tes mock DAL/sesi/`next/cache`) | Terverifikasi melalui `buatItemUji` & persistensi `Auction` pada `tests/integrasi/dal-item.test.ts` | `e2e/item.spec.ts`: `pengguna1` mengisi formulir nyata `/dasbor` memakai locator role/label dan verifikasi persistensi pasca `reload()` | Judul kosong/spasi, melebihi 150 karakter, enum tahap ilegal, injeksi field `userId`/`pemilikId`, spoofing `userId` lewat `formData`, `POST /api/v1/auctions` tanpa login (`401`). |
| **2** | **Otorisasi RBAC & Isolasi Kepemilikan / Anti-IDOR** (`lib/otorisasi.ts`, `lib/layanan/item.ts`, `PATCH /api/v1/auctions/[id]`) | `lib/otorisasi.test.ts` (13 tes seluruh matriks `PENGGUNA` & `ADMIN` termasuk seluruh baris `false` & izin tak dikenal) + `tests/otorisasi/otorisasi.test.ts` (4 tes) | `tests/integrasi/dal-item.test.ts` (4 tes DAL nyata: `daftarItemMilik`, `ambilItemMilik`, `ubahItemMilik`, `hapusItemMilik`) | `e2e/akses.spec.ts`: `pengguna1` `PATCH /api/v1/auctions/9002` milik `pengguna2` -> `404` tanpa bocor judul | `PENGGUNA` meminta izin admin (`false`), akses baca/ubah/hapus item milik pengguna lain (`null`/`false`/`404`, baris DB tetap utuh). |
| **3** | **Autentikasi, Proteksi Rute & Endpoint Admin** (`proxy.ts`, `app/(auth)/actions.ts`, `GET /api/v1/pengguna`) | `app/dasbor/actions.test.ts` (tanpa sesi -> ditolak sebelum DAL dipanggil) | Akun sintetis `@uji.local` dibuat lewat Better Auth `signUpEmail` & peran diatur di PostgreSQL `riggisa_uji` | `e2e/auth.setup.ts` (login 3 akun via `/masuk`) & `e2e/akses.spec.ts` (`/dasbor` tanpa login -> `/masuk`; `pengguna1` ke `/api/v1/pengguna` -> `403`; `admin` -> `200`) | Pengunjung anonim membuka `/dasbor`, `PENGGUNA` mengakses daftar pengguna admin (`403`, tidak bocor email `@uji.local`). |
| **4** | **Kriptografi Kunci Publik Ed25519 & Layanan Eksternal** (`lib/public-key-crypto.ts`, `lib/key-manager.ts`, `lib/eksternal/cuaca.ts`) | `tests/crypto/public-key-mainflow.test.ts` (7 tes), `tests/crypto/key-management-feature.test.ts` (6 tes), `tests/eksternal/cuaca.test.ts` (4 tes), `tests/api/cuaca.test.ts` (2 tes) | *(Menggunakan in-memory key store & stub `fetch` agar deterministik tanpa jaringan luar)* | Build produksi memverifikasi rute `/verify-certificate` & `/api/crypto/*` | Payload/signature dimodifikasi, kunci `REVOKED` (`KEY_REVOKED`), envelope rusak, API cuaca `503`/timeout. |

### 1.2 Alasan Pemilihan Lapisan
- **Unit Test** dipilih untuk fungsi murni (`schema/auction.ts`, `lib/otorisasi.ts`, `lib/public-key-crypto.ts`) dan kontrol alur Server Action (`app/dasbor/actions.ts`) karena tidak memerlukan I/O basis data sehingga seluruh 70 tes selesai cepat dan mudah memverifikasi nilai batas (*boundary values*).
- **Integration Test** dipilih untuk lapisan DAL (`lib/layanan/item.ts`) karena bug IDOR sering muncul pada klausa `WHERE` kueri Prisma (`updateMany`/`deleteMany`/`findFirst`) yang tidak cukup hanya diuji dengan mock.
- **Playwright E2E** dipilih untuk memverifikasi perilaku nyata pada build produksi Next.js 16 (cookie Better Auth, middleware `proxy.ts`, Server Actions, Route Handlers, dan respons status HTTP `401`/`403`/`404`/`200`).

---

## Bab 2. Konfigurasi dan Data Uji

### 2.1 Dua Project Vitest (`vitest.config.mts`)
Konfigurasi [vitest.config.mts](../../vitest.config.mts) memisahkan eksekusi menjadi dua project independen:
1. **`unit`** (`environment: "jsdom"`): menjalankan `{lib,app,components,schema}/**/*.test.{ts,tsx}` serta unit test non-DB eksisting (`tests/otorisasi/**`, `tests/eksternal/**`, `tests/api/cuaca.test.ts`, `tests/crypto/**`), dan mengecualikan `schema/validation.test.ts` yang memakai `node:test`.
2. **`integrasi`** (`environment: "node"`): menjalankan `tests/integrasi/**/*.test.ts` dengan `env: loadEnv(mode, process.cwd(), "")`, `setupFiles: ["./tests/setup-integrasi.ts"]`, dan **`fileParallelism: false`**.

**Alasan `fileParallelism: false`:** Pengujian integrasi berbagi satu basis data PostgreSQL (`riggisa_uji`) dan memanggil `bersihkanDb()` pada setiap `beforeEach`. Bila berkas uji dijalankan paralel, satu berkas uji dapat menghapus baris yang sedang dipakai berkas lain (*race condition* / *flaky test*). Menjalankan berkas secara serial menjamin isolasi data yang deterministik.

### 2.2 Basis Data Terpisah `riggisa_uji` & Penjaga `DATABASE_URL`
- Basis data pengujian terpisah bernama **`riggisa_uji`** dibuat pada PostgreSQL 18 lokal, terisolasi penuh dari database pengembangan `riggisa_db`.
- Konfigurasi lokal berada pada `.env.test` (diabaikan Git via `.gitignore`) dengan templat contoh aman pada [.env.test.example](../../.env.test.example).
- **Penjaga Berlapis Anti-Salah-Database** (tidak pernah mencetak URL/kredensial):
  1. [scripts/cek-db-uji.ts](../../scripts/cek-db-uji.ts): dipanggil pertama pada skrip `db:uji`, langsung `process.exit(1)` jika `.env.test` tidak ada atau nama database pada `DATABASE_URL` tidak memuat `_uji`.
  2. [tests/setup-integrasi.ts](../../tests/setup-integrasi.ts): memvalidasi `DATABASE_URL` memuat `_uji` sebelum tes integrasi berjalan, me-mock `server-only`, dan memanggil `prisma.$disconnect()` pada `afterAll`.
  3. [tests/fixture.ts](../../tests/fixture.ts): `bersihkanDb()` kembali memverifikasi `_uji` sebelum menghapus tabel sesuai urutan relasi FK (`auditLog` -> `bid` -> `auction` -> `session` -> `account` -> `verification` -> `cryptoKey` -> `user`).

### 2.3 Fixture Sintetis & Seed Uji (`@uji.local`)
- [tests/fixture.ts](../../tests/fixture.ts) menyediakan:
  - `buatAkunUji(nama, peran)`: membuat akun sintetis `<nama>@uji.local` dengan sandi `process.env.SANDI_UJI` via Better Auth `signUpEmail`, lalu mengatur `role` (`PENGGUNA` / `ADMIN`) via `prisma.user.update`.
  - `buatItemUji(userId, title, opsi)`: membuat baris `Auction` dengan dukungan `id` eksplisit dan sinkronisasi otomatis sequence PostgreSQL (`setval`).
- [prisma/seed-uji.ts](../../prisma/seed-uji.ts) menyiapkan 3 akun (`pengguna1@uji.local`, `pengguna2@uji.local`, `admin@uji.local`) serta 2 lelang deterministik: ID **`9001`** milik `pengguna1` dan ID **`9002`** milik `pengguna2`.

### 2.4 Konfigurasi Playwright (`playwright.config.ts`)
[playwright.config.ts](../../playwright.config.ts) memuat `.env.test` dengan `override: true`, menjalankan server produksi pada `http://localhost:3100` (`PORT = 3100`, `BETTER_AUTH_URL = "http://localhost:3100"`), `fullyParallel: false`, `workers: 1`, `forbidOnly: !!process.env.CI`, `retries: process.env.CI ? 2 : 0`, `reporter: [["list"], ["html", { open: "never" }]]`, `trace: "on-first-retry"`, serta dua project berurutan:
- **`setup`** ([e2e/auth.setup.ts](../../e2e/auth.setup.ts)): login nyata melalui `/masuk` untuk `pengguna1`, `pengguna2`, dan `admin`, memverifikasi redirect `/dasbor`, lalu menyimpan cookie sesi ke `playwright/.auth/<akun>.json` (diabaikan Git).
- **`chromium`** (`dependencies: ["setup"]`): menjalankan [e2e/akses.spec.ts](../../e2e/akses.spec.ts) dan [e2e/item.spec.ts](../../e2e/item.spec.ts) dengan `storageState` terpisah per peran.

---

## Bab 3. Hasil Vitest (Unit, Integrasi, & Uji Merah 1–2)

### 3.1 Keluaran Asli `npm run test:unit` (8 File, 70 Tes Lulus)
```text
> lelang-parfume@0.1.0 test:unit
> vitest run --project unit

 RUN  v5.1.2 C:/Users/lenovo/Documents/SEMESTER 5/PemWeb.project/lelang-parfume

 ✓  unit  tests/crypto/key-management-feature.test.ts (6 tests) 163ms
 ✓  unit  schema/auction.test.ts (26 tests) 86ms
 ✓  unit  app/dasbor/actions.test.ts (8 tests) 65ms
 ✓  unit  tests/crypto/public-key-mainflow.test.ts (7 tests) 98ms
 ✓  unit  tests/eksternal/cuaca.test.ts (4 tests) 136ms
 ✓  unit  tests/api/cuaca.test.ts (2 tests) 83ms
 ✓  unit  lib/otorisasi.test.ts (13 tests) 27ms
 ✓  unit  tests/otorisasi/otorisasi.test.ts (4 tests) 19ms

 Test Files  8 passed (8)
      Tests  70 passed (70)
```

### 3.2 Bukti Uji Merah 1 (Unit Test Server Action `buatItem`)
- **Mutasi sementara pada `app/dasbor/actions.ts`**: sumber `id` pemilik diubah sementara agar mengambil `formData.get("userId")` bila dikirim oleh klien.
- **Keluaran gagal `npm run test:unit` (`exit code 1`, 1 failed | 69 passed):**
```text
 FAIL   unit  app/dasbor/actions.test.ts > Server Action app/dasbor/actions.ts (buatItem & hapusItem) > buatItem — tambah lelang > mengambil userId dari sesi (id=42) meskipun form menyisipkan userId/pemilikId lain (999)
AssertionError: expected "vi.fn()" to be called with arguments: [ …(2) ]

@@ -1,8 +1,8 @@
  [
    {
-     "id": "42",
+     "id": "999",
      "peran": "PENGGUNA",
    },

 Test Files  1 failed | 7 passed (8)
      Tests  1 failed | 69 passed (70)
```
- **Pemulihan**: kode `app/dasbor/actions.ts` dikembalikan persis seperti semula (`git diff app/dasbor/actions.ts` kosong), lalu `npm run test:unit` dijalankan ulang -> **8/8 file, 70/70 tes PASS**.

### 3.3 Keluaran Asli `npm run test:integrasi` (1 File, 4 Tes Lulus)
```text
> lelang-parfume@0.1.0 test:integrasi
> vitest run --project integrasi

 RUN  v5.1.2 C:/Users/lenovo/Documents/SEMESTER 5/PemWeb.project/lelang-parfume

 ✓  integrasi  tests/integrasi/dal-item.test.ts (4 tests) 5305ms
   ✓ Integration Test DAL Kepemilikan Lelang (lib/layanan/item.ts) (4)
     ✓ daftarItemMilik hanya mengembalikan lelang milik pemanggil untuk PENGGUNA 2710ms
     ✓ ambilItemMilik mengembalikan null saat PENGGUNA mengambil lelang milik pengguna lain 1032ms
     ✓ ubahItemMilik mengembalikan null dan tidak mengubah baris di DB saat PENGGUNA mengubah lelang milik pengguna lain 763ms
     ✓ hapusItemMilik menolak penghapusan lelang milik pengguna lain dan baris tetap ada di DB 788ms

 Test Files  1 passed (1)
      Tests  4 passed (4)
```

### 3.4 Bukti Uji Merah 2 (Integration Test DAL `lib/layanan/item.ts`)
- **Mutasi sementara pada `lib/layanan/item.ts`**: filter `userId` di `whereCakupan` dihapus sementara (`return {}`).
- **Keluaran gagal `npm run test:integrasi` (`exit code 1`, 4/4 failed):**
```text
 FAIL   integrasi  tests/integrasi/dal-item.test.ts > daftarItemMilik hanya mengembalikan lelang milik pemanggil untuk PENGGUNA
AssertionError: expected [ 9002, 9001 ] to deeply equal [ 9001 ]

 FAIL   integrasi  tests/integrasi/dal-item.test.ts > ambilItemMilik mengembalikan null saat PENGGUNA mengambil lelang milik pengguna lain
AssertionError: expected { id: 9002, …(7) } to be null

 FAIL   integrasi  tests/integrasi/dal-item.test.ts > ubahItemMilik mengembalikan null dan tidak mengubah baris di DB saat PENGGUNA mengubah lelang milik pengguna lain
AssertionError: expected { id: 9002, title: "Judul Dibajak Pengguna 1", … } to be null

 FAIL   integrasi  tests/integrasi/dal-item.test.ts > hapusItemMilik menolak penghapusan lelang milik pengguna lain dan baris tetap ada di DB
AssertionError: expected true to be false

 Test Files  1 failed (1)
      Tests  4 failed (4)
```
- **Pemulihan**: `whereCakupan` dikembalikan menggunakan `cakupanItem(p)`, lalu `npm run test:integrasi` kembali **4/4 tes PASS**.

---

## Bab 4. Hasil Playwright E2E

### 4.1 Keluaran Asli `$env:CI="1"; npx playwright test` (7/7 Lulus)
```text
Running 7 tests using 1 worker

  ok 1 [setup] › e2e\auth.setup.ts:8:1 › siapkan sesi login untuk pengguna1, pengguna2, dan admin (19.2s)
  ok 2 [chromium] › e2e\akses.spec.ts:6:3 › Skenario Negatif Akses, IDOR & Kontrol Positif Admin (E2E) › tanpa login membuka /dasbor diarahkan ke /masuk (1.2s)
  ok 3 [chromium] › e2e\akses.spec.ts:19:3 › Skenario Negatif Akses, IDOR & Kontrol Positif Admin (E2E) › tanpa login POST /api/v1/auctions ditolak 401 dan tidak menambah baris di DB (692ms)
  ok 4 [chromium] › e2e\akses.spec.ts:54:3 › Skenario Negatif Akses, IDOR & Kontrol Positif Admin (E2E) › pengguna1 mengakses endpoint admin GET /api/v1/pengguna ditolak 403 tanpa bocor email @uji.local (97ms)
  ok 5 [chromium] › e2e\akses.spec.ts:72:3 › Skenario Negatif Akses, IDOR & Kontrol Positif Admin (E2E) › pengguna1 melakukan PATCH /api/v1/auctions/9002 milik pengguna2 ditolak 404 tanpa membocorkan judul lelang pengguna2 (75ms)
  ok 6 [chromium] › e2e\akses.spec.ts:94:3 › Skenario Negatif Akses, IDOR & Kontrol Positif Admin (E2E) › admin mengakses endpoint admin GET /api/v1/pengguna mengembalikan 200 (kontrol positif) (39ms)
  ok 7 [chromium] › e2e\item.spec.ts:6:3 › Alur Inti Tambah Lelang Parfum (E2E) › pengguna1 menambah lelang lewat formulir nyata dan melihatnya tampil di /dasbor (2.2s)

  7 passed (3.3m)
```

### 4.2 Tabel Skenario Akses Tidak Sah & Kontrol Positif (`e2e/akses.spec.ts`)

| No | Permintaan / Aksi | Akun | Status Diharapkan | Status Aktual | Asersi Keamanan Tambahan |
|:--:|---|---|:---:|:---:|---|
| **1** | `GET /dasbor` (halaman terproteksi) | Anonim (tanpa login) | Redirect `/masuk` | Redirect `/masuk` | Heading `"Masuk"` terlihat. |
| **2** | `POST /api/v1/auctions` (payload lelang valid) | Anonim (tanpa login) | `401 Unauthorized` | `401` | Total lelang pada `GET /api/v1/auctions` sebelum dan sesudah identik (tidak ada baris baru). |
| **3** | `GET /api/v1/pengguna` (endpoint admin) | `pengguna1@uji.local` (`PENGGUNA`) | `403 Forbidden` | `403` | Body respons tidak mengandung substring `@uji.local`. |
| **4** | `PATCH /api/v1/auctions/9002` (lelang milik `pengguna2`) | `pengguna1@uji.local` (`PENGGUNA`) | `404 Not Found` | `404` | Body respons tidak membocorkan judul `"Guerlain Rahasia Milik Pengguna 2"`; log keamanan `akses_ditolak` tercatat. |
| **5** | `GET /api/v1/pengguna` (kontrol positif) | `admin@uji.local` (`ADMIN`) | `200 OK` | `200` | Daftar JSON memuat `pengguna1@uji.local`, `pengguna2@uji.local`, dan `admin@uji.local`. |

### 4.3 Bukti Laporan HTML Playwright
Tangkapan layar laporan HTML Playwright (`npx playwright show-report`) yang menunjukkan seluruh 7/7 tes (`setup` + `chromium`) lulus:

![Laporan HTML Playwright Modul 12](../bukti_modul_12/playwright-report-modul-12.png)

---

## Bab 5. Cakupan Kode dan Audit Dependensi

### 5.1 Ringkasan Cakupan Kode (`npm run test:cakupan` — Provider `v8`)

Ambang yang dikonfigurasi di `vitest.config.mts`: **`lines >= 70%`** dan **`branches >= 60%`**. Hasil aktual: **`lines = 74.75%`** dan **`branches = 63.55%`** (**LULUS**).

| Berkas | % Stmts | % Branch | % Funcs | % Lines | Baris Belum Tercakup |
|---|---:|---:|---:|---:|---|
| **All files (Target Inti)** | **74.91** | **63.55** | **72.30** | **74.75** | — |
| `app/dasbor/actions.ts` | 96.55 | 91.66 | 100.00 | 96.55 | `48` |
| `lib/otorisasi.ts` | 100.00 | 100.00 | 100.00 | 100.00 | *(0 — tercakup penuh)* |
| `lib/public-key-crypto.ts` | 76.25 | 61.53 | 91.66 | 76.25 | cabang defensif non-finite/sirkular & PEM/key-type non-Ed25519 |
| `lib/key-manager.ts` | 70.76 | 62.71 | 61.53 | 70.58 | adaptor `createPrismaKeyStore()` (diuji terpisah pada jalur DB) |
| `schema/auction.ts` | 68.18 | 46.66 | 75.00 | 66.66 | `8-15, 187` (`isSafeImageReference`, yang telah diuji pula di `schema/validation.test.ts`) |

**Analisis Baris Belum Tercakup:**
- `app/dasbor/actions.ts:48` adalah cabang defensif `if (!boleh(pengguna, "item:buat"))` — seluruh peran valid saat ini (`PENGGUNA` dan `ADMIN`) memiliki izin `item:buat`, sehingga cabang tersebut menjadi *defense-in-depth* bila di masa depan ada peran baca-saja (*read-only*).
- `schema/auction.ts:8-15,187` adalah validator URL/path `isSafeImageReference` untuk field opsional `imageUrl` (sudah memiliki 6 kasus uji di `schema/validation.test.ts` berbasis `node:test`).
- `lib/key-manager.ts` pada baris `createPrismaKeyStore()` tidak dijalankan di unit test murni karena project `unit` memang tidak menyentuh PostgreSQL; jalur penyimpanan in-memory dan seluruh logika rotasi/pencabutan/AEAD sudah tercakup.

### 5.2 Hasil Audit Dependensi Produksi (`docs/bukti_modul_12/audit-modul-12.txt`)
Perintah: `npm audit --omit=dev --audit-level=high` -> **`exit code 0`** (0 kerentanan `high`, 0 `critical`, 2 `moderate`).
Berkas bukti UTF-8 tanpa BOM: [docs/bukti_modul_12/audit-modul-12.txt](../bukti_modul_12/audit-modul-12.txt).

```text
# npm audit report

next  16.0.0 - 16.4.4
Severity: moderate
- GHSA-mfr8-8qww-v76h, GHSA-vc7v-qv4w-wrv8, GHSA-7qx7-33qx-rqx2,
  GHSA-f3mh-rxg3-f5g2, GHSA-pc58-hwjq-p385, GHSA-rhh4-g77r-r9qj,
  GHSA-vvgp-ww4w-46vf
fix available via `npm audit fix` (node_modules/next)

semver  7.0.0 - 7.8.5
Severity: moderate
- GHSA-rfgr-cjwv-66j6 (ReDoS in range parsing)
fix available via `npm audit fix` (node_modules/sharp/node_modules/semver)

2 moderate severity vulnerabilities
```

**Triase & Tindak Lanjut (tanpa `npm audit fix --force`):**
- Tidak terdapat kerentanan tingkat `high` maupun `critical` pada dependensi runtime produksi (`exit code 0`).
- Dua temuan `moderate` pada `next` (`16.4.3`) dan dependensi transitif `semver` (di dalam `sharp`) dicatat untuk ditangani melalui pembaruan minor terjadwal (`next@>=16.4.5` & pembaruan transitif) yang dipantau otomatis oleh Dependabot, tanpa menjalankan `npm audit fix --force` agar tidak memicu *breaking changes* tak teruji menjelang pengumpulan.

### 5.3 Konfigurasi Dependabot (`.github/dependabot.yml`)
Berkas [.github/dependabot.yml](../../.github/dependabot.yml):
```yaml
version: 2
updates:
  - package-ecosystem: "npm"
    directory: "/"
    schedule:
      interval: "weekly"
    open-pull-requests-limit: 5
```

---

## Bab 6. Kendala dan Penyelesaian

| No | Kendala Nyata yang Terjadi | Akar Masalah | Penyelesaian Bedah |
|:--:|---|---|---|
| **1** | `dotenv -e .env.test -- ...` pada skrip `db:uji` gagal menampilkan pesan bantuan `Usage: dotenv run ...`. | Paket `dotenv@18.0.9` di `dependencies` dan `dotenv-cli@11.1.0` di `devDependencies` sama-sama menyediakan binary `dotenv`; binary `dotenv@18` tidak mendukung flag `-e`. | Menggunakan binary eksplisit `dotenv-cli -e .env.test -- ...` pada skrip `db:uji` di `package.json`. |
| **2** | `tsx prisma/seed-uji.ts` gagal dengan error `server-only`, lalu saat diberi `--conditions=react-server` gagal dengan `TypeError: React.createContext is not a function`. | `tests/fixture.ts` mengimpor `lib/auth.ts` yang menarik `lib/log-keamanan.ts` (`server-only`) dan `next/navigation` (membutuhkan `React.createContext`, yang tidak ada pada build `react-server`). | Membuat instance `betterAuth({ database: prismaAdapter(prisma, { provider: "postgresql" }), ... })` mandiri di `tests/fixture.ts` (skema dan algoritma hash identik) tanpa menghapus `import "server-only"` dari kode produk mana pun, dan mempertahankan `tsx --conditions=react-server prisma/seed-uji.ts` di `db:uji`. |
| **3** | `next build` pada Windows gagal di tahap prerender `/_global-error` dengan `Invalid hook call` / `Cannot read properties of null (reading 'useContext')`. | Nama folder asli di sistem berkas NTFS adalah `PemWeb.project` (huruf `p` kecil); menjalankan build dari path `PemWeb.Project` membuat Node.js/Turbopack memuat dua salinan `react` di memori. | Menjalankan seluruh perintah build dan Playwright dari path kanonik `C:\Users\lenovo\Documents\SEMESTER 5\PemWeb.project\lelang-parfume` sehingga 36/36 halaman ter-prerender mulus. |
| **4** | Playwright `auth.setup.ts` gagal login di `/masuk` pada build produksi dengan log server `Error: A "use server" file can only export async functions, found object`. | `app/(auth)/actions.ts` memiliki directive `"use server"` tetapi mengekspor dua objek Zod (`export const SkemaDaftar` dan `export const SkemaMasuk`) yang sebenarnya tidak diimpor berkas lain. | Menghapus keyword `export` dari `SkemaDaftar` dan `SkemaMasuk` pada `app/(auth)/actions.ts` sehingga Server Action login bekerja normal di build produksi. |
| **5** | Pada `e2e/item.spec.ts`, `/katalog` masih menampilkan data cache lama segera sesudah `buatItem`, dan `page.getByText(judulBaru)` memicu *strict mode violation* (2 elemen) setelah `page.reload()` di `/dasbor`. | `lib/services/auctions.ts` memakai `cacheLife("hours")` + `revalidateTag("auctions", "max")` (*stale-while-revalidate*), sedangkan `/dasbor` memakai Next.js 16 Partial Prerendering (`◐ /dasbor`) yang merender elemen shell & daftar secara bersamaan. | Memverifikasi persistensi lelang baru langsung pada `/dasbor` sebelum dan sesudah `page.reload()` dengan locator semantik `page.getByRole("list").getByText(judulBaru)`. |

---

## Bab 7. Catatan Pemanfaatan AI

- **Alat yang digunakan**: Antigravity CLI (dengan model Gemini).
- **Perintah utama yang diberikan**:
  1. Tahap 1 (Langkah 0, Bagian 1, Bagian 2): audit struktur repo & pemetaan modul aktual, pembuatan database `riggisa_uji`, `.env.test.example`, `scripts/cek-db-uji.ts`, konfigurasi 2 project `vitest.config.mts` + `v8` coverage, pengetatan `z.strictObject` pada `schema/auction.ts`, penulisan unit test (`schema/auction.test.ts`, `lib/otorisasi.test.ts`, `app/dasbor/actions.test.ts`), serta pelaksanaan **Uji Merah 1**.
  2. Tahap 2 (Bagian 3 & Bagian 4): pembuatan `tests/setup-integrasi.ts`, `tests/fixture.ts`, `tests/integrasi/dal-item.test.ts`, pelaksanaan **Uji Merah 2**, pembuatan `prisma/seed-uji.ts`, konfigurasi `playwright.config.ts`, serta penulisan `e2e/auth.setup.ts`, `e2e/item.spec.ts`, dan `e2e/akses.spec.ts`.
  3. Tahap 3 (Bagian 5): eksekusi `npm run test:cakupan`, `npm audit --omit=dev --audit-level=high`, pembuatan `.github/dependabot.yml`, verifikasi menyeluruh ala CI (`lint`, `tsc`, `test:cakupan`, `test:integrasi`, `CI=1 npx playwright test`), pembaruan `docs/keamanan.md`, dan penyusunan dokumen teknis `docs/praktikum/modul-12.md`.
- **Bagian yang dibantu AI**: kerangka konfigurasi Vitest & Playwright, berkas fixture/seed pengujian, skenario uji unit/integrasi/E2E, analisis akar masalah 5 kendala teknis, serta draf dokumentasi teknis.
- **Verifikasi mandiri oleh mahasiswa**:
  - Menjalankan sendiri perintah `npm run db:uji` (termasuk `prisma migrate reset --force` yang sengaja diblokir oleh *safety guard* Prisma bagi agen AI) pada database lokal `riggisa_uji`.
  - Memverifikasi langsung bahwa **Uji Merah 1** (spoofing `userId` dari `formData`) dan **Uji Merah 2** (penghapusan filter `userId` di DAL) benar-benar memicu kegagalan sebelum kode dikembalikan ke hijau.
  - Memeriksa keluaran `npm run test:cakupan`, `npm run test:integrasi`, `CI=1 npx playwright test`, laporan HTML Playwright (`npx playwright show-report`), hasil `docs/bukti_modul_12/audit-modul-12.txt`, serta `git status` dan `git diff` sebelum melakukan staging dan commit manual.
