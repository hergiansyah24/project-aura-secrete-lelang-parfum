# Dokumen Teknis Modul 9 — Konsumsi Layanan dan Pengujian API

**Nama / NIM**: Rizqy Hergiansyah (105224010)  
**Repositori**: [https://github.com/hergiansyah24/project-aura-secrete-lelang-parfum](https://github.com/hergiansyah24/project-aura-secrete-lelang-parfum)

---

## 1. Layanan Eksternal

### 1.1 Ringkasan Layanan

| Atribut | Detail |
|---|---|
| **Nama Layanan** | Open-Meteo Weather Forecast API |
| **URL Dokumentasi** | [https://open-meteo.com/en/docs](https://open-meteo.com/en/docs) |
| **Endpoint yang Digunakan** | `https://api.open-meteo.com/v1/forecast` (dapat ditimpa melalui `CUACA_API_URL`) |
| **Parameter Kueri** | `latitude=-6.23`, `longitude=106.78`, `current=temperature_2m`, `timezone=Asia/Jakarta` |
| **Data yang Diambil** | `current.temperature_2m` (angka, dipetakan ke `suhuC`) dan `current.time` (string, dipetakan ke `waktu`) |
| **Ketentuan Penggunaan** | API cuaca akses terbuka untuk penggunaan non-komersial tanpa memerlukan API key; tunduk pada kebijakan pemakaian wajar (*fair-use*) dan batas laju (*rate-limit*) Open-Meteo. |

### 1.2 Nama Variabel Lingkungan & Isi `.env.example`

Nama variabel lingkungan yang digunakan aplikasi (tanpa menyertakan nilai rahasia):
- `DATABASE_URL` — String koneksi PostgreSQL untuk Prisma ORM.
- `CUACA_API_URL` — URL opsional untuk menimpa endpoint Open-Meteo (digunakan saat menguji skenario fallback `503`).
- `CUACA_API_KEY` — Placeholder opsional kunci API layanan cuaca eksternal.

Isi berkas `.env.example`:

```dotenv
DATABASE_URL=
CUACA_API_URL=
CUACA_API_KEY=
```

### 1.3 Timeout, Validasi, dan Fallback (`lib/eksternal/cuaca.ts` & `app/api/v1/cuaca/route.ts`)

- **Timeout**: `fetch(url, { signal: AbortSignal.timeout(3000) })` menerapkan batas waktu 3 detik agar layanan eksternal yang lambat tidak menggantung proses render server maupun respons API.
- **Validasi**: Respons JSON divalidasi menggunakan Zod (`cuacaResponseSchema`) yang mewajibkan `current.time` (`z.string()`) dan `current.temperature_2m` (`z.number()`).
- **Fallback**:
  - Di `ambilCuaca()` (`lib/eksternal/cuaca.ts`), setiap status HTTP non-OK, kegagalan validasi Zod, atau galat lain (termasuk `TimeoutError`) dicatat ke log dan mengembalikan `null`.
  - Di `GET /api/v1/cuaca` (`app/api/v1/cuaca/route.ts`), nilai `null` menghasilkan respons `503 Service Unavailable` dengan `Content-Type: application/problem+json` (RFC 7807 Problem Details); jika berhasil, mengembalikan `200 OK` dengan header `Cache-Control: no-store`.
  - Di `<KartuCuaca />` (`components/KartuCuaca.tsx`), nilai `null` menampilkan spanduk status non-blokir (`role="status"`): `"Data suhu kampus belum tersedia. Katalog tetap dapat digunakan."`

### 1.4 Output `curl` / HTTP (`200` dan `503`)

Berdasarkan `notes/modul-09-bukti.md`:

**`GET /api/v1/cuaca` — `200 OK`**:

```http
HTTP/1.1 200 OK
vary: rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch
cache-control: no-store
content-type: application/json
Date: Thu, 10 Dec 2026 01:20:10 GMT
Connection: keep-alive
Keep-Alive: timeout=5
Transfer-Encoding: chunked

{"suhuC":29.2,"waktu":"2026-12-10T08:15"}
```

**`GET /api/v1/cuaca` — `503 Service Unavailable`** (`CUACA_API_URL=https://api.open-meteo.invalid/v1/forecast`):

```http
HTTP/1.1 503 Service Unavailable
vary: rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch
content-type: application/problem+json
Date: Thu, 10 Dec 2026 01:20:57 GMT
Connection: keep-alive
Keep-Alive: timeout=5
Transfer-Encoding: chunked

{"type":"about:blank","title":"Service Unavailable","status":503,"detail":"The weather service is currently unreachable. Please try again later."}
```

---

## 2. Strategi Cache

### 2.1 Isi `next.config.ts`

```ts
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
```

### 2.2 Tabel Data Bersama vs. Data Per-Pengguna

| Data / Rute | Cakupan | Direktif / Header Cache | Profil `cacheLife` | Tag Cache | Fungsi Invalidasi |
|---|---|---|---|---|---|
| Katalog lelang publik (`getPublicAuctions` di `lib/services/auctions.ts`, dipakai oleh `app/katalog/page.tsx`) | Bersama (publik) | `"use cache"` | `"hours"` | `"auctions"` | `revalidateTag("auctions", "max")` pada `POST /api/v1/auctions`, `PATCH /api/v1/auctions/[id]`, dan `DELETE /api/v1/auctions/[id]` |
| Widget cuaca kampus (`<KartuCuaca />` di `components/KartuCuaca.tsx`) | Bersama, waktu nyata | Tidak di-cache (terisolasi di dalam `<Suspense>`) | Tidak ada | Tidak ada | Selalu diambil langsung setiap permintaan |
| API cuaca (`GET /api/v1/cuaca`) | Bersama, waktu nyata | `Cache-Control: no-store` | Tidak ada | Tidak ada | Selalu diambil langsung setiap permintaan |
| Halaman per-pengguna / dinamis (`app/my-bids/page.tsx`, `app/admin/page.tsx`, `app/auctions/[id]/page.tsx`) | Per-pengguna / status lelang langsung | Dinamis (tanpa `"use cache"`) | Tidak ada | Tidak ada | Diambil segar per permintaan / fetch klien |

### 2.3 Observasi Empat Timestamp `"Data fetched at"`

- **Observasi 1 (Muat awal `/katalog`)**: `[FILL IN: Timestamp 1 — contoh: Data fetched at HH.MM.SS WIB]`
- **Observasi 2 (Muat ulang sebelum mutasi — cache hit)**: `[FILL IN: Timestamp 2 — timestamp sama dengan Observasi 1]`
- **Observasi 3 (Muat ulang ke-1 setelah mutasi `PATCH`/`POST` — stale-while-revalidate)**: `[FILL IN: Timestamp 3 — masih menampilkan timestamp lama saat revalidasi latar belakang berjalan]`
- **Observasi 4 (Muat ulang ke-2 setelah mutasi — cache segar)**: `[FILL IN: Timestamp 4 — timestamp baru sesuai data hasil revalidasi]`

---

## 3. State Antarmuka

Berikut tiga kondisi antarmuka pada halaman `/katalog` beserta penempatan tangkapan layarnya:

### 3.1 Kondisi Loading (`app/katalog/loading.tsx` & `<Suspense>`)
`app/katalog/loading.tsx` menampilkan kerangka *skeleton* dengan `aria-busy="true"` dan grid `sm:grid-cols-2 lg:grid-cols-3` (`animate-pulse`), sementara `<Suspense>` membungkus `<KartuCuaca />` dengan teks fallback `"Memuat suhu kampus"`.  
`[FILL IN: Tangkapan layar kondisi loading (jika ada)]`

### 3.2 Kondisi Partial-Failure (`components/KartuCuaca.tsx`)
Saat `ambilCuaca()` mengembalikan `null` (misalnya `CUACA_API_URL` tidak dapat dijangkau), daftar katalog lelang yang sudah di-cache tetap tampil normal dan hanya kartu cuaca yang menampilkan pesan status berbingkai amber (`role="status"`).  
![Kondisi (a) — Partial-Failure State](../../notes/bukti_ss_modul_9/Kondisi%20(a)%20%E2%80%94%20Partial-Failure%20State.png)

### 3.3 Kondisi Error & Pemulihan (`app/katalog/error.tsx`)
Menampilkan `<main role="alert">` dengan pesan `"Katalog gagal dimuat"` serta tombol `"Coba lagi"` yang memanggil `retry`/`reset` untuk memulihkan tampilan katalog tanpa muat ulang penuh.  
- **Kondisi Error**:  
  ![Kondisi (b) — Error State](../../notes/bukti_ss_modul_9/Kondisi%20(b)%20%E2%80%94%20Error%20State.png)
- **Kondisi Pemulihan (Recovery)**:  
  ![Kondisi (c) — Recovery](../../notes/bukti_ss_modul_9/Kondisi%20(c)%20%E2%80%94%20Recovery.png)

---

## 4. Pengujian API

### 4.1 Tabel Endpoint × Skenario × Status `openapi.yaml` × Hasil Aktual

| Endpoint | Skenario | Status Harapan (`openapi.yaml`) | Hasil Aktual |
|---|---|---|---|
| `GET /api/v1/auctions` | Kueri paginasi valid mengembalikan daftar lelang dan metadata paginasi | `200` | `200` (Lulus) |
| `POST /api/v1/auctions` | Payload valid membuat lelang baru, mengembalikan header `Location`, dan memanggil `revalidateTag("auctions", "max")` | `201` | `201` (Lulus) |
| `POST /api/v1/auctions` | Body JSON tidak valid | `400` (`application/problem+json`) | `400` (Lulus) |
| `POST /api/v1/auctions` | Field wajib kosong / `title` < 3 karakter / `startingPrice` = 0 (dan kasus validasi lainnya) | `422` (`application/problem+json`) | `422` (Lulus; `revalidateTag` tidak dipanggil) |
| `GET /api/v1/auctions/{id}` | ID lelang tersedia | `200` | `200` (Lulus) |
| `GET /api/v1/auctions/{id}` | ID lelang tidak ditemukan | `404` (`application/problem+json`) | `404` (Lulus) |
| `PATCH /api/v1/auctions/{id}` | Pembaruan parsial berhasil dan memanggil `revalidateTag("auctions", "max")` | `200` | `200` (Lulus) |
| `PATCH /api/v1/auctions/{id}` | Payload kosong gagal validasi | `422` (`application/problem+json`) | `422` (Lulus) |
| `DELETE /api/v1/auctions/{id}` | Menghapus lelang tanpa bid, memanggil `revalidateTag("auctions", "max")`, lalu GET berikutnya mengembalikan `404` | `204` | `204` (Lulus) |
| `GET /api/v1/cuaca` | `ambilCuaca()` mengembalikan data cuaca dengan header `Cache-Control: no-store` | `200` | `200` (Lulus) |
| `GET /api/v1/cuaca` | `ambilCuaca()` mengembalikan `null` (layanan eksternal tidak tersedia) | `503` (`application/problem+json`) | `503` (Lulus) |
| `ambilCuaca()` (unit) | Respons valid mengembalikan `{ suhuC: 31.2, waktu: "2026-10-16T15:30" }` dan URL memuat `current=temperature_2m`; status 503 / skema salah / `TimeoutError` mengembalikan `null` | N/A (unit) | 4/4 Lulus |

### 4.2 Output Terbaru `npm run test:run`, `npx @redocly/cli lint`, dan `npm run lint`

**`npm run test:run`** (dijalankan ulang 10-12-2026 19:15 WIB):

```text
> lelang-parfume@0.1.0 test:run
> vitest run

 RUN  v5.1.2 C:/Users/lenovo/Documents/SEMESTER 5/PemWeb.project/lelang-parfume

 ✓ tests/api/auctions.test.ts (10 tests) 1626ms
 ✓ tests/api/auctions-id.test.ts (5 tests) 540ms
 ✓ tests/eksternal/cuaca.test.ts (4 tests) 87ms
 ✓ tests/api/cuaca.test.ts (2 tests) 31ms

 Test Files  4 passed (4)
      Tests  21 passed (21)
   Start at  19:15:50
   Duration  17.61s
```

**`npx @redocly/cli lint docs/api/openapi.yaml`** (dijalankan ulang 10-12-2026):

```text
validating docs\api\openapi.yaml...
[1] docs\api\openapi.yaml:251:7 at #/paths/~1cuaca/get/responses

Operation must have at least one `4XX` response.

docs\api\openapi.yaml: validated in 348ms

Woohoo! Your API description is valid.
You have 1 warning.
```

**`npm run lint`**:

```text
> lelang-parfume@0.1.0 lint
> eslint

✖ 35 problems (0 errors, 35 warnings)
```

### 4.3 Tautan Koleksi Postman

- **Tautan Koleksi Postman**: [docs/api/postman-collection.json](../api/postman-collection.json) (koleksi Postman v2.1 yang mencakup endpoint `Auctions`, `Bids`, dan `Cuaca` sesuai `docs/api/openapi.yaml`).

### 4.4 Bukti Mutation Testing (Sebelum dan Sesudah)

Berdasarkan `notes/modul-09-bukti.md`, perubahan sementara kode status validasi POST dari `422` menjadi `400` di `app/api/v1/auctions/route.ts` menyebabkan 3 pengujian di `tests/api/auctions.test.ts` langsung gagal:

```text
 ❯ tests/api/auctions.test.ts (10 tests | 3 failed) 995ms
   ❯ /api/v1/auctions (10)
     × POST mengembalikan 422 Problem Details (field wajib tidak lengkap) tanpa memanggil revalidateTag 24ms
     × POST mengembalikan 422 Problem Details (title kurang dari 3 karakter) tanpa memanggil revalidateTag 14ms
     × POST mengembalikan 422 Problem Details (startingPrice bernilai 0) tanpa memanggil revalidateTag 14ms

AssertionError: expected 400 to be 422 // Object.is equality

- Expected
+ Received

- 422
+ 400

 ❯ tests/api/auctions.test.ts:158:26
```

Setelah mutasi dikembalikan ke `422` dan dipastikan tidak ada sisa perubahan melalui `git diff`, `npm run test:run` kembali meluluskan seluruh `21/21` pengujian.

---

## 5. Keputusan Teknis

1. **Alasan pemilihan profil `cacheLife("hours")`**:  
   Katalog lelang publik (`getPublicAuctions`) bersifat bersama untuk seluruh pengunjung dan hanya berubah saat ada pembuatan, pembaruan, atau penghapusan lelang. Profil `"hours"` mengurangi kueri berulang ke PostgreSQL, sementara invalidasi berbasis tag tetap menjaga pembaruan data secara tepat waktu.
2. **Alasan penggunaan `revalidateTag("auctions", "max")` dibandingkan `{ expire: 0 }`**:  
   Pada Next.js 16.4+, `revalidateTag(tag, "max")` menerapkan semantik *stale-while-revalidate*: permintaan pertama setelah mutasi tetap menerima respons cache yang ada dengan cepat sembari memperbarui cache di latar belakang, sehingga menghindari pemblokiran sinkron maupun *cache stampede*.
3. **Teknik mocking yang digunakan**:
   - `vi.mock("server-only", () => ({}))` di `tests/eksternal/cuaca.test.ts` melewati penjaga runtime `server-only` Next.js saat dijalankan di lingkungan Node Vitest.
   - `vi.stubGlobal("fetch", vi.fn(impl))` (bersama `unstubGlobals: true` di `vitest.config.mts`) mencegat `fetch` global untuk menguji skenario `200`, `503`, format JSON rusak, dan `DOMException("TimeoutError")` secara deterministik tanpa memanggil Open-Meteo sungguhan.
   - `vi.mock("@/lib/eksternal/cuaca")` di `tests/api/cuaca.test.ts` dan `vi.mock("next/cache")` pada pengujian API lelang mengisolasi route handler dan memverifikasi pemanggilan `revalidateTag` tanpa runtime server Next.js penuh.

---

## 6. Tantangan dan Solusi

- **Penjaga `server-only` Next.js di Vitest**: Mengimpor `lib/eksternal/cuaca.ts` langsung di Vitest memicu galat `server-only`; diatasi dengan menambahkan `vi.mock("server-only", () => ({}))` sebelum impor modul pada `tests/eksternal/cuaca.test.ts`.
- **Serialisasi `BigInt` dan `Date` di dalam `"use cache"`**: Model `Auction` Prisma memiliki kolom `BigInt` (`startingPrice`, `winningBidAmount`) dan `Date` yang tidak dapat diserialisasi langsung oleh batas RSC/cache; diatasi dengan menggunakan kembali helper `serializeAuction()` di `lib/services/auctions.ts`.
- **Modul `@/lib/skema` belum tersedia saat pengecekan TypeScript**: `app/katalog/actions.ts` mengimpor `skemaItem` dari `@/lib/skema` sehingga `npx tsc --noEmit` sempat gagal; diatasi dengan membuat `lib/skema.ts` berisi skema Zod `skemaItem`.
- **Tantangan pribadi selama pengerjaan**: Sempat mengalami kebingungan dalam menentukan penempatan tangkapan layar untuk setiap kondisi antarmuka (loading, partial-failure, error, dan recovery) ke dalam bagian yang tepat pada dokumen teknis; diatasi dengan memetakan setiap tangkapan layar secara terpisah ke sub-bagian **3.1 Kondisi Loading**, **3.2 Kondisi Partial-Failure**, dan **3.3 Kondisi Error & Pemulihan**.

---

## 7. Catatan Penggunaan AI

- **Agen AI**: **Antigravity** (model: **Gemini 4 Hydrogen (Medium)**)
- **Ringkasan Prompt yang Digunakan per Bagian**:
  - **Bagian 1**: Meminta pembacaan repositori `lelang-parfume` dan implementasi integrasi cuaca Open-Meteo (`lib/eksternal/cuaca.ts`, `app/api/v1/cuaca/route.ts`, `.env.example`, dan `docs/api/openapi.yaml`) dengan timeout 3 detik, validasi Zod, dan fallback Problem Details `503`.
  - **Bagian 2**: Meminta konfigurasi `next.config.ts` (`cacheComponents`, `partialPrefetching`), pembuatan layanan cache `getPublicAuctions()` (`"use cache"`, `cacheLife("hours")`, `cacheTag("auctions")`), halaman `app/katalog/page.tsx`, serta penambahan `revalidateTag("auctions", "max")` pada rute `POST`/`PATCH`/`DELETE`.
  - **Bagian 3**: Meminta pembuatan `<KartuCuaca />` di dalam `<Suspense>`, kerangka loading `app/katalog/loading.tsx`, dan error boundary `app/katalog/error.tsx` beserta pemulihannya.
  - **Bagian 4 & 5**: Meminta pembuatan suite uji Vitest (`tests/eksternal/cuaca.test.ts`, `tests/api/cuaca.test.ts`), mutation testing (`422` → `400` → revert), verifikasi akhir (`test:run`, `tsc --noEmit`, `lint`, Redocly lint), dan pengecekan `.env*` di `git status`.
  - **Dokumentasi**: Meminta penyusunan `docs/praktikum/modul-09.md` dalam bahasa Indonesia berdasarkan bukti repositori, menjalankan ulang `test:run` dan Redocly lint, serta menandai data observasi manual yang belum tercatat dengan placeholder.
- **Bagian yang Dibantu AI**: Wrapper layanan eksternal dan route handler, layanan cache dan komponen state antarmuka katalog, unit/API test Vitest, perbaikan TypeScript (`lib/skema.ts`), serta penyusunan draf `docs/praktikum/modul-09.md`.
- **Metode Verifikasi**: Menjalankan `npm run test:run` (`21/21` lulus), `npx tsc --noEmit` (`0` galat), `npm run lint` (`0` galat), `npx @redocly/cli lint docs/api/openapi.yaml` (valid), pengecekan `git diff` pasca-mutasi, serta uji `curl` dan observasi browser yang dicatat di `notes/modul-09-bukti.md` dan `notes/bukti_ss_modul_9/`.
