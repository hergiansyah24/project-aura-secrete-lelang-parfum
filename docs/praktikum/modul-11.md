# Dokumen Teknis Modul 11 — Pengujian dan Mitigasi Keamanan Aplikasi Web (OWASP Top 10:2025)

**Nama / NIM**: Rizqy Hergiansyah (105224010)  
**Repositori**: [https://github.com/hergiansyah24/project-aura-secrete-lelang-parfum](https://github.com/hergiansyah24/project-aura-secrete-lelang-parfum)  
**Aplikasi**: Riggisa Parfume Secrète (`lelang-parfume`)

---

## Bab 1. Pernyataan Batas Etis & Lingkungan Uji

### 1.1 Pernyataan Batas Etis
Seluruh simulasi kerentanan (IDOR, SQL Injection, Stored XSS, dan percobaan *brute-force* login) pada praktikum Modul 11 ini dilakukan **secara eksklusif pada instans aplikasi lokal milik sendiri** (`http://localhost:3000`) menggunakan basis data PostgreSQL lokal dan data sintetis (`@contoh.test`). Tidak ada pengujian yang diarahkan ke layanan eksternal, server publik, ataupun data pribadi pengguna nyata. Seluruh kode simulasi rentan (bertanda `// LAB, RENTAN`) telah dihapus sepenuhnya dan diverifikasi kembali dengan `git grep` serta uji regresi otomatis sebelum proses komit.

### 1.2 Spesifikasi Lingkungan Uji
- **Target Lokal**: `http://localhost:3000` (Windows 10 PowerShell, `curl.exe`)
- **Runtime & Framework**:
  - Node.js: `v24.21.0`
  - Next.js: `16.4.3` (App Router, Turbopack, `output: "standalone"`, `cacheComponents: true`)
  - Better Auth: `1.7.30` (`prismaAdapter` + `nextCookies()`)
  - Prisma Client: `7.10.1` (`@prisma/adapter-pg`, PostgreSQL lokal)
- **Akun Uji Sintetis** (cookie disimpan di `.lab/` yang diabaikan Git):
  - **Ani**: `ani@contoh.test` (ID `30`, peran `PENGGUNA`) — pemilik 2 lelang uji:
    - ID **`35`**: `Ani Atelier Oud Royale (Aktif)` (`currentStage: COMMIT`)
    - ID **`36`**: `Ani Vault Nocturne Archive (Selesai)` (`currentStage: COMPLETED`)
  - **Budi**: `budi@contoh.test` (ID `31`, peran `PENGGUNA`)
  - **Admin**: `admin@contoh.test` (ID `32`, peran `ADMIN`, dipromosikan via `npx tsx prisma/jadikan-admin.ts admin@contoh.test`)

---

## Bab 2. A01 — Broken Access Control (IDOR)

### 2.1 Matriks Akses (2 Peran)
Mengacu pada `lib/otorisasi.ts` (`IZIN` & `cakupanItem`) dengan prinsip **deny-by-default**:

| Operasi / Endpoint | Tamu (Tanpa Sesi) | `PENGGUNA` (Budi) | `PENGGUNA` (Ani — Pemilik) | `ADMIN` |
|---|---|---|---|---|
| `GET /api/v1/auctions` & `GET /api/v1/auctions/[id]` | `200 OK` | `200 OK` | `200 OK` | `200 OK` |
| `PATCH /api/v1/auctions/35` (milik Ani) | `401 Unauthorized` | `404 Not Found` (+ log `akses_ditolak`) | `200 OK` | `200 OK` |
| `DELETE /api/v1/auctions/35` (milik Ani) | `401 Unauthorized` | `404 Not Found` | `204 No Content` | `204 No Content` |
| `GET /api/v1/pengguna` | `401 Unauthorized` | `403 Forbidden` | `403 Forbidden` | `200 OK` |

### 2.2 Perbandingan `PATCH /api/v1/auctions/35` oleh Budi (Sebelum vs Sesudah)
- **Sebelum Mitigasi** ([a01-sebelum.txt](../bukti_modul_11/a01-sebelum.txt)):
  Ketika handler `PATCH` hanya memeriksa `ambilSesi()` tanpa memfilter `userId`, Budi (`.lab/budi.txt`) berhasil mengubah judul lelang milik Ani (ID `35`) menjadi `"Diubah oleh Budi"`:
  ```http
  HTTP/1.1 200 OK
  content-type: application/json

  {"data":{"id":35,"title":"Diubah oleh Budi",...}}
  ```
- **Sesudah Mitigasi** ([a01-sesudah.txt](../bukti_modul_11/a01-sesudah.txt)):
  Handler `PATCH` di `app/api/v1/auctions/[id]/route.ts` menerapkan `prisma.auction.updateMany({ where: { id: parsedId.id, ...whereCakupan(pengguna) }, data })`. Karena `hasil.count === 0`, sistem mencatat `catatKejadian("akses_ditolak", ...)` dan menolak Budi dengan `404 Not Found` (RFC 9457):
  ```http
  HTTP/1.1 404 Not Found
  content-type: application/problem+json

  {"type":"about:blank","title":"Not Found","status":404,"detail":"Lelang dengan ID 35 tidak ditemukan."}
  ```
  Sementara verifikasi ulang `PATCH /api/v1/auctions/35` oleh Ani (`.lab/ani.txt`) dan Admin (`.lab/admin.txt`) masing-masing mengembalikan **`200 OK`**.

### 2.3 Uji Regresi Otomatis (`npx vitest run tests/api/item-idor.test.ts`)
Berkas uji [tests/api/item-idor.test.ts](../../tests/api/item-idor.test.ts) menguji 3 skenario (tanpa sesi $\rightarrow$ `401`, Budi $\rightarrow$ `404` + filter `userId: 31` + `catatKejadian`, Admin $\rightarrow$ `200` + tanpa filter `userId`):
```text
 RUN  v5.1.2 C:/Users/lenovo/Documents/SEMESTER 5/PemWeb.project/lelang-parfume

 ✓ tests/api/item-idor.test.ts (3 tests) 113ms

 Test Files  1 passed (1)
      Tests  3 passed (3)
```
Pada uji regresi penuh (`npx vitest run`), seluruh **8 file uji (38 tes)** lulus (`exit code 0`).

---

## Bab 3. A05 — Injection (SQL Injection & Stored XSS)

### 3.1 SQL Injection pada `GET /api/v1/auctions`
- **Kode Rentan (Simulasi Sementara)**:
  ```ts
  // LAB, RENTAN: concatenasi string langsung ke $queryRawUnsafe
  const rawRows = await prisma.$queryRawUnsafe(
    `SELECT id, title, perfume_house, current_stage FROM "auctions" WHERE current_stage != 'COMPLETED' AND title ILIKE '%${search}%'`
  );
  ```
- **Payload Uji**:
  ```powershell
  curl.exe -sS -G --data-urlencode "search=%' OR 1=1 -- " http://localhost:3000/api/v1/auctions
  ```
- **Bukti Sebelum** ([a05-sql-sebelum.txt](../bukti_modul_11/a05-sql-sebelum.txt)):
  Payload memutus klausa `WHERE current_stage != 'COMPLETED'` dan membocorkan **9 baris**, termasuk lelang Ani ID **`36`** yang berstatus `COMPLETED` (`"Ani Vault Nocturne Archive (Selesai)"`).
- **Kode Aman (Mitigasi)**:
  - Menghapus `$queryRawUnsafe` di `app/api/v1/auctions/route.ts` dan menggunakan Prisma Query Builder berparameter (`prisma.auction.findMany` dengan `contains: search, mode: "insensitive"`, `take: limit` maks `50`).
  - Memperketat validasi Zod pada `schema/auction.ts`: `search` menggunakan `.trim().max(50)`.
- **Bukti Sesudah** ([a05-sql-sesudah.txt](../bukti_modul_11/a05-sql-sesudah.txt)):
  ```json
  {"data":[],"meta":{"page":1,"limit":10,"total":0,"totalPages":0}}
  ```

### 3.2 Stored XSS pada `app/auctions/[id]/page.tsx`
- **Kode Rentan (Simulasi Sementara)**:
  ```tsx
  {/* LAB, RENTAN: merender HTML mentah dari description tanpa sanitasi */}
  <p
    className="text-xs sm:text-sm text-zinc-300 mt-3 leading-relaxed"
    dangerouslySetInnerHTML={{
      __html: auction.description.replaceAll("\n", "<br>"),
    }}
  />
  ```
- **Payload Uji** (disimpan pada `description` lelang Ani ID `35`):
  ```html
  <img src=x onerror="alert('XSS ' + document.domain)">
  ```
- **Bukti Tangkapan Layar**:
  - **Sebelum Mitigasi** (dialog `alert('XSS localhost')` tereksekusi & tag `<img>` muncul di DOM): [a05-xss-sebelum.png](../bukti_modul_11/a05-xss-sebelum.png)
  - **Sesudah Mitigasi** (payload tampil sebagai teks literal tanpa eksekusi skrip): [a05-xss-sesudah.png](../bukti_modul_11/a05-xss-sesudah.png)
- **Kode Aman (Mitigasi)**:
  ```tsx
  <p className="text-xs sm:text-sm text-zinc-300 mt-3 leading-relaxed whitespace-pre-line">
    {auction.description}
  </p>
  ```
- **Verifikasi `git grep` Pasca-Mitigasi**:
  - `git grep -n "LAB, RENTAN"` $\rightarrow$ **kosong** (`exit code 1`).
  - `git grep -n "dangerouslySetInnerHTML\|queryRawUnsafe\|executeRawUnsafe" -- ":!generated"` $\rightarrow$ **kosong** (`exit code 1`; satu-satunya kemunculan jika menyertakan `generated/` hanyalah definisi tipe bawaan klien Prisma di `generated/prisma/internal/`).

---

## Bab 4. A02 & A03 — Konfigurasi Keamanan & Rantai Pasok

### 4.1 A02 — Security Headers & CSP
Pengujian dilakukan dengan `node scripts/cek-header.mjs` ke `http://localhost:3000/`:

- **Sebelum** ([a02-sebelum.txt](../bukti_modul_11/a02-sebelum.txt), `exit code 1`):
  ```text
  Target: http://localhost:3000/
  Status: 200 OK
  HILANG content-security-policy
  HILANG x-content-type-options
  HILANG referrer-policy
  HILANG permissions-policy
  BOCOR  x-powered-by: Next.js
  ```
- **Sesudah** ([a02-sesudah.txt](../bukti_modul_11/a02-sesudah.txt), `exit code 0`):
  ```text
  Target: http://localhost:3000/
  Status: 200 OK
  OK     content-security-policy: default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'
  OK     x-content-type-options: nosniff
  OK     referrer-policy: strict-origin-when-cross-origin
  OK     permissions-policy: camera=(), microphone=(), geolocation=()
  OK     x-powered-by: (tidak muncul)
  ```
- **Konfigurasi CSP Statis & Alasan Pemilihan**:
  Pada `next.config.ts`, dipasang `poweredByHeader: false` serta CSP statis (`default-src 'self'`, `script-src 'self' 'unsafe-inline'` ditambah `'unsafe-eval'` khusus `development`, `style-src 'self' 'unsafe-inline'`, `img-src 'self' blob: data:`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`). CSP statis via `next.config.ts` dipilih dibanding *per-request nonce* karena proyek ini mengaktifkan `cacheComponents: true` dan `partialPrefetching: true`; penggunaan *nonce* dinamis memaksa rendering dinamis penuh pada setiap halaman sehingga menonaktifkan manfaat caching komponen statis.

### 4.2 A02 — Audit Secrets
- `git ls-files ".env*"` $\rightarrow$ hanya `.env.example` yang terlacak Git.
- `git log --all --oneline -- .env .env.local` $\rightarrow$ **kosong** (tidak pernah masuk riwayat komit).
- Pengecekan `.env.local` $\rightarrow$ **tidak ada** variabel rahasia berawalan `NEXT_PUBLIC_`.

### 4.3 A03 — Audit Dependensi & Rantai Pasok
- **`npm audit --omit=dev --audit-level=high`** ([a03-sebelum.txt](../bukti_modul_11/a03-sebelum.txt) & [a03-sesudah.txt](../bukti_modul_11/a03-sesudah.txt)):
  - Keluar dengan kode **`0`** (**0 kerentanan `high` atau `critical`** pada dependensi runtime produksi).
  - Teridentifikasi **2 kerentanan `moderate`**:
    1. `next` (`16.0.0 - 16.4.4`, terpasang `next@16.4.3`) — beberapa advisory cache/Edge runtime; sebagian besar jalur yang terdampak (seperti `unstable_cache()` dengan root params atau Edge runtime routes) tidak dipakai pada arsitektur Node.js saat ini, namun upgrade minor Next.js tetap direncanakan pada fase rilis berikutnya.
    2. `semver` (`7.0.0 - 7.8.5` di bawah `sharp`) — ReDoS pada parsing rentang versi, bukan jalur input langsung dari pengguna.
- **Alasan Tidak Menggunakan `npm audit fix --force`**:
  Eksekusi `npm audit fix` (tanpa `--force`) mengembalikan `ERESOLVE` karena konflik `peerOptional` `@types/node` antara `vitest@5.1.2` (`^22 || >=24`) dengan `@types/node@^20` di `devDependencies`. Opsi `--force` sengaja **tidak** dijalankan agar tidak menaikkan versi mayor secara paksa yang dapat memutus kompatibilitas Next.js 16 / Prisma 7 / Better Auth.
- **Instalasi Deterministik & Verifikasi Tanda Tangan**:
  - `npm ci` $\rightarrow$ `exit code 0` (**555 paket** terpasang konsisten dari `package-lock.json`).
  - `npm audit signatures` $\rightarrow$ `exit code 0` (**555 packages have verified registry signatures**, **164 packages have verified attestations**).
  - `npm ls next` $\rightarrow$ `next@16.4.3` (deduped dengan `better-auth@1.7.30`).

---

## Bab 5. A07 & A09 — Autentikasi, Rate Limiting & Log Keamanan

### 5.1 A07 — Rate Limiting Login & Anti-Enumerasi
Pengujian 8 percobaan login gagal beruntun (`budi@contoh.test`, kata sandi `salah-1` s.d. `salah-8`) ke `POST /api/auth/sign-in/email`:
- **Sebelum** ([a07-sebelum.txt](../bukti_modul_11/a07-sebelum.txt)): seluruh 8 percobaan menghasilkan **`401`** tanpa pembatasan.
- **Sesudah** ([a07-sesudah.txt](../bukti_modul_11/a07-sesudah.txt)) dengan `rateLimit` (`window: 60`, `max: 100` global; `/sign-in/email`: `window: 60`, `max: 5`) di `lib/auth.ts`:
  - Percobaan 1–5: **`401 Unauthorized`**
  - Percobaan 6–8: **`429 Too Many Requests`**
  - Header respons `429` terverifikasi memuat **`x-retry-after: 49`** dan body `{"message":"Too many requests. Please try again later."}`.
- **Uji Anti-Enumerasi Akun**:
  Baik email terdaftar (`budi@contoh.test`) maupun tidak terdaftar (`tidakada@contoh.test`) mengembalikan status dan pesan identik: `401` $\rightarrow$ `{"message":"Invalid email or password","code":"INVALID_EMAIL_OR_PASSWORD"}`.

### 5.2 A09 — Log Keamanan Terstruktur ([a09-sesudah.txt](../bukti_modul_11/a09-sesudah.txt))
Kejadian `login_gagal` (via `hooks.after` Better Auth di `lib/auth.ts`) dan `akses_ditolak` (pada `PATCH /api/v1/auctions/[id]`) dicatat sebagai 1 baris JSON melalui `lib/log-keamanan.ts`:
```json
{"waktu":"2026-12-20T22:56:54.890Z","jenis":"login_gagal","email":"b***@contoh.test","rute":"/sign-in/email"}
{"waktu":"2026-12-20T22:57:26.391Z","jenis":"akses_ditolak","userId":"31","itemId":35,"rute":"PATCH /api/v1/auctions/[id]"}
```
- **Data Sensitif yang Sengaja Tidak Dicatat**: kata sandi mentah maupun hash, token sesi / JWT, nilai header `Cookie` / `Authorization`, alamat email utuh (disamarkan oleh `samarkanEmail` menjadi `b***@contoh.test`), serta data PII terenkripsi pengguna.

---

## Bab 6. Ringkasan Risiko & Keputusan Teknis

Matriks lengkap risiko OWASP Top 10:2025 beserta tautan bukti sebelum & sesudah telah diperbarui pada [docs/keamanan.md](../keamanan.md).

### 6.1 Keputusan Teknis Utama
1. **`prisma.auction.updateMany` + Filter `userId` (`whereCakupan`)**: Menggabungkan pengecekan eksistensi dan kepemilikan ke dalam satu kueri atomik database sehingga menghilangkan kondisi balap (*TOCTOU*) dan memastikan `PENGGUNA` hanya dapat mengubah baris miliknya sementara `ADMIN` memakai cakupan `{}`.
2. **Respons `404 Not Found` dibanding `403 Forbidden` pada IDOR**: Mengembalikan `404` ketika pengguna lain mencoba mengakses/mengubah ID lelang yang bukan miliknya mencegah penyerang membedakan apakah suatu ID benar-benar ada di database (*ID enumeration*).
3. **CSP Statis dibanding Nonce Dinamis**: Dipilih agar kompatibel dengan `cacheComponents: true` di Next.js 16 tanpa memaksa seluruh halaman menjadi dinamis per-permintaan.
4. **Batas Rate Limit `5` Percobaan per `60` Detik pada `/sign-in/email`**: Cukup longgar untuk pengguna sah yang salah ketik beberapa kali, namun cukup ketat untuk menghambat *credential stuffing* dan *brute-force* otomatis.
5. **Format Log 1 Baris JSON (`JSON.stringify`)**: Mencegah serangan *log injection* (pemalsuan baris log melalui karakter `\r`/`\n` dari input pengguna) dan memudahkan ingestion oleh sistem SIEM/monitoring.

### 6.2 Risiko Residual
- **HSTS (`Strict-Transport-Security`)**: Belum dipasang di `next.config.ts` karena lingkungan pengembangan berjalan di HTTP lokal (`localhost:3000`); wajib diaktifkan di reverse proxy / TLS termination saat deployment HTTPS produksi.
- **CSP `'unsafe-inline'` tanpa Nonce**: Masih diperlukan untuk skrip inline Next.js pada mode CSP statis; mitigasi jangka panjang dapat bermigrasi ke CSP berbasis *nonce* pada rute sensitif.
- **Rate Limiting In-Memory**: Penyimpanan counter bawaan Better Auth bersifat *in-memory* pada proses tunggal (ter-reset saat restart dan tidak berbagi state antar replika); untuk produksi multi-instans perlu dipindahkan ke penyimpanan terdistribusi seperti Redis.
- **Kerentanan `moderate` `next@16.4.3` & `semver`**: Perlu penjadwalan pembaruan teruji pada `@types/node` & `next` pada iterasi pemeliharaan berikutnya.

---

## Bab 7. Catatan Pemanfaatan AI & Verifikasi Mandiri

- **Alat yang Dipakai**: Asisten AI *coding agent* (Antigravity / Gemini) pada lingkungan kerja Windows 10 PowerShell.
- **Tahap & Bagian yang Dibantu AI**:
  1. Inspeksi struktur proyek, persiapan akun sintetis `@contoh.test`, dan seeding 2 lelang uji milik Ani (ID `35` & `36`).
  2. Pembuatan modul `lib/log-keamanan.ts`, refaktorisasi `PATCH /api/v1/auctions/[id]` dengan `updateMany` + `catatKejadian`, dan penulisan unit test `tests/api/item-idor.test.ts`.
  3. Reproduksi sementara dan mitigasi SQL Injection (`GET /api/v1/auctions`, `schema/auction.ts`) serta Stored XSS (`app/auctions/[id]/page.tsx`).
  4. Pembuatan `scripts/cek-header.mjs`, penambahan security headers & CSP di `next.config.ts`, serta konfigurasi `rateLimit` dan `hooks.after` di `lib/auth.ts`.
  5. Penyusunan pembaruan tabel risiko pada `docs/keamanan.md` dan dokumen teknis `docs/praktikum/modul-11.md`.
- **Verifikasi Mandiri di Lokal**:
  - `npx tsc --noEmit` $\rightarrow$ `exit code 0`.
  - `npm run lint` $\rightarrow$ `0 errors` (`exit code 0`).
  - `npx vitest run` $\rightarrow$ **8 file uji, 38 tes lulus** (`exit code 0`).
  - `node scripts/cek-header.mjs` $\rightarrow$ seluruh 4 header wajib `OK` & `x-powered-by` tidak muncul (`exit code 0`).
  - `npm audit --omit=dev --audit-level=high` $\rightarrow$ `exit code 0` (`0` high/critical), `npm ci` & `npm audit signatures` (`555` paket terverifikasi).
  - `git grep -n "LAB, RENTAN"` & `git grep` sink berbahaya di luar `generated/` $\rightarrow$ kosong (`exit code 1`).
  - Verifikasi visual langsung di browser untuk bukti tangkapan layar XSS sebelum dan sesudah (`docs/bukti_modul_11/a05-xss-sebelum.png` & `a05-xss-sesudah.png`).
