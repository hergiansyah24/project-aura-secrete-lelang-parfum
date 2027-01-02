# Kebijakan Keamanan, Matriks Akses (RBAC), dan Evaluasi Risiko (`v1.0`)

Dokumen ini mendefinisikan kontrol keamanan, matriks otorisasi berbasis peran (*Role-Based Access Control* / RBAC), analisis risiko berbasis **OWASP Top 10:2025**, hasil pengujian keamanan otomatis, verifikasi ulang pasca-integrasi rilis **`v1.0`**, serta risiko residual pada aplikasi **Riggisa Parfume Secrète** (`lelang-parfume`).

---

## 1. Konfigurasi Keamanan & Autentikasi

- **Penyedia Autentikasi**: `better-auth@1.7.30` dengan adapter PostgreSQL (`@prisma/adapter-pg` / Prisma 7) dan plugin `nextCookies()`.
- **Manajemen Sesi**: Sesi database berlaku selama 7 hari menggunakan cookie bertanda `HttpOnly`, `SameSite=Lax` (`better-auth.session_token`).
- **Hashing Kata Sandi**: Menggunakan algoritma `scrypt` bawaan Better Auth dengan batas panjang kata sandi 8 hingga 128 karakter.
- **Proteksi Injeksi Peran**: Kolom `role` pada tabel `User` dikonfigurasi dengan `input: false` dan `defaultValue: "PENGGUNA"`, serta divalidasi ulang melalui skema Zod (`SkemaDaftar`) di Server Action sehingga payload manipulasi `"role": "ADMIN"` saat registrasi otomatis ditolak atau diabaikan.
- **Kriptografi & Perlindungan Data**:
  - *Sealed-bid commitment*: SHA-256 (`SHA-256(auctionId + userId + amount + nonce)`).
  - *Authenticated Encryption (AEAD)*: AES-256-GCM dengan *Additional Authenticated Data* (AAD) dan validasi integritas *fail-closed* (`lib/crypto.ts`) untuk melindungi data pribadi pengguna (`fullNameEncrypted`, `phoneEncrypted`, `addressEncrypted`).
- **Pengelolaan Rahasia**: Seluruh kunci sensitif (`DATABASE_URL`, `BETTER_AUTH_SECRET`, `ENCRYPTION_SECRET`, `JWT_SECRET`) disimpan di `.env` (di-ignore oleh Git) dengan templat kosong pada `.env.example`.

---

## 2. Matriks Izin (`resource:aksi`)

Mengacu pada `lib/otorisasi.ts` dengan prinsip **deny-by-default**:

| Izin (`resource:aksi`) | Tamu (Belum Masuk) | `PENGGUNA` | `ADMIN` | Keterangan |
|---|---|---|---|---|
| Katalog publik (`GET /api/v1/auctions`, `GET /api/v1/auctions/[id]`) | Diizinkan | Diizinkan | Diizinkan | Akses baca katalog lelang publik |
| `item:buat` | Ditolak (`401` / `/masuk`) | Diizinkan | Diizinkan | Membuat lelang parfum baru; `userId` selalu diambil dari sesi |
| `item:kelola-semua` | Ditolak (`401`) | Ditolak (`404` untuk milik orang lain) | Diizinkan | Mengubah/menghapus lelang tanpa batasan `userId` |
| `pengguna:lihat` | Ditolak (`401`) | Ditolak (`403`) | Diizinkan | Mengakses `GET /api/v1/pengguna` (DTO minimal tanpa hash/rahasia) |
| `pengguna:ubah-peran` | Ditolak (`401`) | Ditolak (`403`) | Diizinkan | Mengubah peran pengguna (promosi admin via skrip `prisma/jadikan-admin.ts`) |

---

## 3. Aturan Kepemilikan & Kode Penolakan

- **Kepemilikan (`userId`)**: Model `Auction` menyimpan kolom relasi opsional `userId` yang merujuk ke `User.id`. Fungsi `cakupanItem(p)` mengembalikan `{}` bagi `ADMIN` (`item:kelola-semua`) dan `{ userId: p.id }` bagi `PENGGUNA`.
- **`401 Unauthorized`**: Permintaan tanpa sesi valid (`ambilSesi() === null`).
- **`403 Forbidden`**: Pengguna terautentikasi tetapi perannya tidak memiliki izin pada `IZIN` (misalnya `PENGGUNA` mengakses `GET /api/v1/pengguna`).
- **`404 Not Found`**: Objek tidak ada atau dimiliki oleh pengguna lain (dipilih daripada `403` untuk mencegah enumerasi ID / IDOR).

---

## 4. Identifikasi Risiko & Mitigasi (OWASP Top 10:2025)

| Kategori OWASP Top 10:2025 | Ancaman pada Produk (`lelang-parfume`) | Kontrol Mitigasi & Alasan Pemilihan | Bukti Implementasi & Uji (Sebelum / Sesudah) |
|---|---|---|---|
| **A01:2025 — Broken Access Control** | Pengguna tidak terautentikasi mengakses `/dasbor`, `PENGGUNA` mengakses `/api/v1/pengguna`, atau serangan IDOR ketika `PENGGUNA` lain (Budi) mengubah (`PATCH`) atau menghapus (`DELETE`) lelang milik Ani (ID `35`). | Penegakan otorisasi berlapis di server: `proxy.ts` (optimistik), `lib/dal.ts` (`ambilSesi`/`sesiWajib`), RBAC *deny-by-default* (`lib/otorisasi.ts`), serta `prisma.auction.updateMany` / `deleteMany` dengan filter kepemilikan `whereCakupan(pengguna)` (`ADMIN` $\rightarrow$ `{}`, `PENGGUNA` $\rightarrow$ `{ userId }`). Akses lintas pemilik mengembalikan `404 Not Found` (mencegah enumerasi ID) dan mencatat kejadian `akses_ditolak`. | `app/api/v1/auctions/[id]/route.ts`, `lib/dal.ts`, `lib/otorisasi.ts`, [a01-sebelum.txt](./bukti_modul_11/a01-sebelum.txt) (`200`), [a01-sesudah.txt](./bukti_modul_11/a01-sesudah.txt) (`404`), [item-idor.test.ts](../tests/api/item-idor.test.ts) |
| **A02:2025 — Security Misconfiguration** | Kebocoran fingerprint server melalui header `X-Powered-By: Next.js`, ketiadaan header keamanan HTTP (CSP, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`), atau kebocoran berkas `.env` / rahasia berawalan `NEXT_PUBLIC_` ke repositori Git. | Memasang `poweredByHeader: false` dan `async headers()` global (`/(.*)`) pada `next.config.ts` berisi CSP statis, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, dan `Permissions-Policy`. Mengisolasi rahasia ke `.env` / `.env.local` (di-ignore Git, hanya `.env.example` yang terlacak) serta menstandarkan error RFC 9457 (`application/problem+json`). | `next.config.ts`, `scripts/cek-header.mjs`, `.gitignore`, [a02-sebelum.txt](./bukti_modul_11/a02-sebelum.txt) (`HILANG`/`BOCOR`), [a02-sesudah.txt](./bukti_modul_11/a02-sesudah.txt) (`OK`, exit `0`) |
| **A03:2025 — Software Supply Chain Failures** | Kerentanan pada dependensi pihak ketiga (`node_modules`) atau paket yang dimanipulasi saat instalasi tidak deterministik. | Menjalankan audit dependensi produksi berkala (`npm audit --omit=dev --audit-level=high`), instalasi deterministik melalui `npm ci` berbasis `package-lock.json`, verifikasi tanda tangan & atestasi registri (`npm audit signatures`), serta triase terukur tanpa `--force` saat ada konflik peer dependency. | `package.json`, `package-lock.json`, [a03-sebelum.txt](./bukti_modul_11/a03-sebelum.txt), [a03-sesudah.txt](./bukti_modul_11/a03-sesudah.txt) (`0` high/critical, `555` paket terverifikasi signature) |
| **A04:2025 — Cryptographic Failures** | Kebocoran nominal penawaran (*bid*) sebelum fase *reveal* selesai, manipulasi nilai bid saat *reveal*, atau kebocoran PII pengguna jika database diakses secara tidak sah. | Menggunakan komitmen hash SHA-256 dengan *nonce* acak saat fase *commit*, serta mengenkripsi atribut PII (`fullNameEncrypted`, `phoneEncrypted`, `addressEncrypted`) menggunakan AES-256-GCM dengan AAD dan dekripsi *fail-closed* agar ciphertext yang dimodifikasi langsung ditolak. | `lib/crypto.ts`, `lib/client-crypto.ts`, `crypto/KEPUTUSAN.md`, `tests/aead-integrity.test.ts` |
| **A05:2025 — Injection (SQL Injection)** | Injeksi SQL melalui parameter pencarian `search` pada `GET /api/v1/auctions` (mis. payload `%' OR 1=1 -- `) yang membocorkan lelang berstatus `COMPLETED` (ID `36`). | Menggunakan Prisma Query Builder berparameter (`prisma.auction.findMany` dengan `contains: search, mode: "insensitive"` dan batas `take` maks `50`), validasi Zod ketat (`search.trim().max(50)`), serta melarang total `$queryRawUnsafe` / `$executeRawUnsafe` pada kode aplikasi. | `app/api/v1/auctions/route.ts`, `schema/auction.ts`, [a05-sql-sebelum.txt](./bukti_modul_11/a05-sql-sebelum.txt) (bocor ID `36`), [a05-sql-sesudah.txt](./bukti_modul_11/a05-sql-sesudah.txt) (`data: []`) |
| **A05:2025 — Injection (Stored XSS)** | Eksekusi skrip berbahaya di browser pengunjung halaman detail lelang (`/auctions/[id]`) ketika kolom `description` memuat HTML/JS (mis. `<img src=x onerror="alert('XSS ' + document.domain)">`). | Menghapus total `dangerouslySetInnerHTML`, merender `auction.description` sebagai teks aman React (`<p className="... whitespace-pre-line">{auction.description}</p>`) dengan auto-escaping bawaan React, ditambah lapis pertahanan CSP pada `next.config.ts`. | `app/auctions/[id]/page.tsx`, [a05-xss-sebelum.png](./bukti_modul_11/a05-xss-sebelum.png), [a05-xss-sesudah.png](./bukti_modul_11/a05-xss-sesudah.png) |
| **A07:2025 — Authentication Failures** | Serangan *brute-force* kata sandi pada `POST /api/auth/sign-in/email`, pencurian sesi via XSS, atau enumerasi akun terdaftar melalui perbedaan pesan galat. | Mengaktifkan Better Auth `rateLimit` (`window: 60`, `max: 100` global dan `customRules["/sign-in/email"]: { window: 60, max: 5 }`) yang mengembalikan `429 Too Many Requests` + header `X-Retry-After`, cookie sesi `HttpOnly`, hashing `scrypt` (8–128 karakter), serta pesan galat seragam (`INVALID_EMAIL_OR_PASSWORD`). | `lib/auth.ts`, `app/(auth)/actions.ts`, [a07-sebelum.txt](./bukti_modul_11/a07-sebelum.txt) (8x `401`), [a07-sesudah.txt](./bukti_modul_11/a07-sesudah.txt) (5x `401`, 3x `429`) |
| **A09:2025 — Security Logging & Alerting Failures** | Percobaan login gagal berulang maupun upaya akses tidak sah (IDOR) tidak tercatat untuk audit, atau log justru membocorkan kredensial/PII maupun rentan *log injection*. | Membangun modul `lib/log-keamanan.ts` (`server-only`) yang mencatat 1 baris JSON terstruktur (`JSON.stringify`) untuk kejadian `login_gagal` (via `hooks.after` Better Auth dengan `samarkanEmail`) dan `akses_ditolak` (pada `PATCH /api/v1/auctions/[id]`), tanpa pernah mencatat kata sandi, token, cookie, atau email utuh. | `lib/log-keamanan.ts`, `lib/auth.ts`, `app/api/v1/auctions/[id]/route.ts`, [a09-sesudah.txt](./bukti_modul_11/a09-sesudah.txt) |

---

## 5. Laporan Pengujian Keamanan & Otomatisasi (Vitest)

Seluruh pengujian dijalankan pada basis data pengujian terisolasi menggunakan data sintetis (`@contoh.test`) melalui perintah `npx vitest run` (hasil: **8 test files passed, 38 tests passed**, termasuk 3 uji regresi IDOR `PATCH` di [tests/api/item-idor.test.ts](../tests/api/item-idor.test.ts)).

| Kode & Kategori Uji | Skenario Pengujian | Hasil yang Diharapkan | Hasil Aktual | Status |
|---|---|---|---|---|
| **SEC-01 (Tanpa Sesi - API)** | `DELETE /api/v1/auctions/[id]` tanpa cookie sesi | Ditolak dengan status `401 Unauthorized` (RFC 9457) | Mengembalikan `401 Unauthorized` (`tests/api/akses-item.test.ts`) | **Lulus** |
| **SEC-02 (IDOR - API)** | Pengguna `B` mencoba `DELETE /api/v1/auctions/[id]` milik pengguna `A` | Ditolak dengan status `404 Not Found` (mencegah enumerasi) dan data tetap ada | Mengembalikan `404 Not Found`, baris tetap utuh di DB | **Lulus** |
| **SEC-03 (Pemilik Sah - API)** | Pemilik `A` menghapus lelang miliknya via `DELETE /api/v1/auctions/[id]` | Diizinkan dengan status `204 No Content` | Mengembalikan `204 No Content` dan data terhapus | **Lulus** |
| **SEC-04 (Hak Istimewa Admin)** | `ADMIN` menghapus lelang milik pengguna `A` via `DELETE /api/v1/auctions/[id]` | Diizinkan (`204 No Content`) sesuai izin `item:kelola-semua` | Mengembalikan `204 No Content` | **Lulus** |
| **SEC-05 (RBAC Pengguna - API)** | `GET /api/v1/pengguna` tanpa sesi dan dengan sesi `PENGGUNA` | Tanpa sesi $\rightarrow$ `401`; `PENGGUNA` $\rightarrow$ `403 Forbidden` | Tanpa sesi `401`, `PENGGUNA` `403` | **Lulus** |
| **SEC-06 (RBAC Admin - API)** | `GET /api/v1/pengguna` menggunakan sesi `ADMIN` | Mengembalikan `200 OK` dengan daftar DTO minimal (`id`, `name`, `email`, `role`) | Mengembalikan `200 OK` tanpa hash kata sandi | **Lulus** |
| **SEC-07 (IDOR - Server Action)** | Pengguna `B` memanggil Server Action `hapusItem` dengan ID lelang milik `A` | Gagal dengan pesan `"Item tidak ditemukan."` dan jumlah baris DB tidak berkurang | Pesan `"Item tidak ditemukan."`, sisa baris tetap `1` (`tests/aksi/hapus-item.test.ts`) | **Lulus** |
| **SEC-08 (Injeksi Peran)** | `POST /api/auth/sign-up/email` menyisipkan `"role": "ADMIN"` pada payload JSON | Field `role` diabaikan; akun tersimpan dengan peran default `"PENGGUNA"` | Akun terdaftar sebagai `"PENGGUNA"` | **Lulus** |
| **SEC-09 (Integritas Layanan Eksternal)** | Pengujian `ambilCuaca` saat layanan Open-Meteo mengembalikan `503`, *timeout*, atau JSON invalid | Sistem menangani error secara anggun (*graceful fallback*) dan mengembalikan status `503` terstruktur | Seluruh 6 tes unit & API cuaca lulus (`tests/eksternal/cuaca.test.ts`, `tests/api/cuaca.test.ts`) | **Lulus** |

### 5.1 Bukti Pengujian Otomatis Berlapis & Audit Dependensi (Modul 12)

Pada Modul 12, jaminan keamanan diperluas menjadi tiga lapisan pengujian otomatis (Unit, Integrasi DAL pada basis data uji terpisah `riggisa_uji`, dan E2E Playwright dengan browser Chromium nyata) serta pemantauan rantai pasok otomatis:

| Lapisan Pengujian | Berkas Uji & Perintah | Ringkasan Cakupan Keamanan & Hasil | Status |
|---|---|---|---|
| **Unit Test (`vitest --project unit`)** | [schema/auction.test.ts](../schema/auction.test.ts), [lib/otorisasi.test.ts](../lib/otorisasi.test.ts), [app/dasbor/actions.test.ts](../app/dasbor/actions.test.ts), + unit Modul 10/11 & Tugas 3 (`npm run test:cakupan`) | **70/70 tes lulus** (cakupan `v8`: **74,75% lines**, **63,55% branches**). Membuktikan `z.strictObject` menolak field injeksi `userId`/`pemilikId`, matriks RBAC `PENGGUNA`/`ADMIN` *fail-closed*, serta `buatItem` mengabaikan spoofing `userId` dari `formData` (terbukti lewat **Uji Merah 1**). | **Lulus** |
| **Integration Test DAL (`vitest --project integrasi`)** | [tests/integrasi/dal-item.test.ts](../tests/integrasi/dal-item.test.ts) (`npm run test:integrasi`) | **4/4 tes lulus** pada PostgreSQL `riggisa_uji` (dilindungi penjaga `_uji`). Membuktikan `daftarItemMilik`, `ambilItemMilik`, `ubahItemMilik`, dan `hapusItemMilik` mengisolasi kepemilikan `userId` (terbukti lewat **Uji Merah 2**). | **Lulus** |
| **Playwright E2E (`CI=1 npx playwright test`)** | [e2e/auth.setup.ts](../e2e/auth.setup.ts), [e2e/item.spec.ts](../e2e/item.spec.ts), [e2e/akses.spec.ts](../e2e/akses.spec.ts) | **7/7 tes lulus** (1 setup + 6 chromium): tanpa login `/dasbor` $\rightarrow$ redirect `/masuk`, tanpa login `POST /api/v1/auctions` $\rightarrow$ **`401`** (tanpa baris baru), `pengguna1` `GET /api/v1/pengguna` $\rightarrow$ **`403`** (tanpa bocor email `@uji.local`), `pengguna1` `PATCH /api/v1/auctions/9002` $\rightarrow$ **`404`** (tanpa bocor judul lelang `pengguna2`), dan `admin` `GET /api/v1/pengguna` $\rightarrow$ **`200`** (kontrol positif). | **Lulus** |
| **Audit Dependensi & Dependabot** | [docs/bukti_modul_12/audit-modul-12.txt](./bukti_modul_12/audit-modul-12.txt) & [.github/dependabot.yml](../.github/dependabot.yml) | `npm audit --omit=dev --audit-level=high` mengembalikan **`exit code 0`** (**0 high/critical**, 2 moderate pada `next` dan `semver` yang dipantau rutin mingguan oleh Dependabot). | **Lulus** |

Dokumen teknis lengkap pengujian otomatis tersedia pada [docs/praktikum/modul-12.md](./praktikum/modul-12.md).

---

## 6. Verifikasi Ulang Keamanan Pasca-Integrasi (`v1.0`)

Menjelang rilis final **`v1.0`** yang mengintegrasikan fitur Pengembangan Aplikasi Web (PAW), Kriptografi Kunci Publik Ed25519 (Tugas 3 / `v0.3`), dan Keamanan Komputasi dan Siber (KKS / Container Hardening), dilakukan verifikasi ulang menyeluruh terhadap lima area kritis:

### 6.1 Kontrol RBAC Manajemen Kunci Ed25519 & Perlindungan Envelope (*Fail-Closed*)
- **Proteksi Endpoint Administrasi Kunci**: Seluruh endpoint manajemen siklus hidup kunci (`GET /api/admin/keys`, `POST /api/admin/keys/rotate`, dan `POST /api/admin/keys/[keyId]/revoke`) memeriksa sesi aktif melalui `getCurrentUser()` dan menegakkan otorisasi peran admin (`role === "admin" || role === "ADMIN"`); permintaan tanpa sesi maupun dari non-admin ditolak `403 Forbidden`.
- **Validasi Input & Jejak Audit**: Endpoint pencabutan kunci memvalidasi parameter `reason` secara ketat menggunakan Zod (5–500 karakter) dan mencatat setiap peristiwa siklus hidup kunci (`CRYPTO_KEY_GENERATED`, `CRYPTO_KEY_ROTATED`, `CRYPTO_KEY_REVOKED`) serta verifikasi sertifikat (`AUCTION_CERTIFICATE_VERIFIED`) ke tabel `audit_logs`.
- **Kerahasiaan Kunci Privat (*Envelope Encryption*)**: Kunci privat Ed25519 tidak pernah disimpan sebagai teks polos di database maupun diekspos pada API publik (`GET /api/crypto/public-keys`, `GET /api/auctions/[id]/certificate`, `GET /api/admin/keys`). Kunci privat dibungkus menggunakan AEAD AES-256-GCM (`lib/crypto.ts`) dengan AAD terikat `keyId:<keyId>|purpose:<purpose>`.
- **Verifikasi *Fail-Closed***: `verifyWithKeyRegistry()` pada `lib/key-manager.ts` hanya menerima tanda tangan dari kunci berstatus `ACTIVE` atau `ROTATED` (untuk verifikasi sertifikat historis pasca-rotasi). Kunci berstatus `REVOKED` ditolak *fail-closed* dengan kode `KEY_REVOKED`, kunci tak dikenal ditolak dengan `KEY_NOT_FOUND`, dan modifikasi pada payload, signature, maupun envelope ditolak *fail-closed* (terverifikasi 13/13 skenario melalui `npm run test:tugas3`).

### 6.2 Verifikasi Kontrol Akses Lintas Peran (`v1.0`)
| Peran / Kondisi | Target Permintaan | Status Diharapkan & Aktual | Verifikasi Tambahan |
|---|---|:---:|---|
| **Anonim (Tanpa Sesi)** | `GET /dasbor` | Redirect `/masuk` | Proteksi ganda `proxy.ts` + `sesiWajib()` di `lib/dal.ts` |
| **Anonim (Tanpa Sesi)** | `POST /api/v1/auctions` & `GET /api/v1/pengguna` | **`401 Unauthorized`** | Format RFC 9457; tidak ada baris baru yang ditulis ke basis data |
| **`PENGGUNA` (`pengguna1`)** | `GET /api/v1/pengguna` | **`403 Forbidden`** | Respons ditolak dan tidak membocorkan alamat email akun mana pun |
| **`PENGGUNA` (`pengguna1`)** | `PATCH /api/v1/auctions/9002` (milik `pengguna2`) | **`404 Not Found`** | Pencegahan IDOR & enumerasi ID; baris milik `pengguna2` tetap utuh dan kejadian dicatat `akses_ditolak` |
| **`ADMIN`** | `GET /api/v1/pengguna` | **`200 OK`** | Kontrol positif; respons hanya berisi DTO minimal tanpa `passwordHash` atau ciphertext PII |

Seluruh kontrol akses di atas terverifikasi secara otomatis melalui `lib/otorisasi.test.ts` (13/13), `app/dasbor/actions.test.ts` (8/8 + Uji Merah 1), `tests/integrasi/dal-item.test.ts` (4/4 + Uji Merah 2), dan `e2e/akses.spec.ts` (7/7 Playwright).

### 6.3 Audit Zero-Secrets & Konfigurasi Produksi (`v1.0`)
- **Transport & Hosting Produksi**: Aplikasi berjalan pada domain produksi HTTPS **Vercel** (`https://project-aura-secrete-lelang-parfum.vercel.app`) dan terhubung ke **Neon PostgreSQL** (`AWS ap-southeast-1`) melalui koneksi terenkripsi SSL/TLS (`sslmode=require`). Detail lengkap terdokumentasi di [docs/deployment.md](./deployment.md).
- **Header Keamanan HTTP**: Konfigurasi `next.config.ts` aktif secara global di produksi (`Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, dan `poweredByHeader: false`).
- **Audit Zero-Secrets**: Pemeriksaan repositori memastikan tidak ada blok kunci privat PEM, nilai asli `ENCRYPTION_SECRET`/`JWT_SECRET`/`BETTER_AUTH_SECRET`, connection string berkredensial, maupun PII nyata yang tersimpan di berkas terlacak Git. Berkas `.env`, `.env.local`, dan `.env.test` diabaikan oleh `.gitignore`; hanya templat kosong `.env.example` dan `.env.test.example` yang berada di repositori.

### 6.4 Perbaikan Container Hardening (`Dockerfile` & Scan Trivy)
- **Prinsip *Least Privilege***: [Dockerfile](../Dockerfile) menggunakan *multi-stage build* `node:22-alpine` dan menjalankan aplikasi sebagai pengguna non-root `nextjs` (`UID 1001` / `GID 1001`) dengan `HEALTHCHECK` internal, sementara [compose.yaml](../compose.yaml) menegakkan `cap_drop: ALL`, `no-new-privileges:true`, `read_only: true`, `tmpfs: /tmp`, jaringan `internal: true`, dan tanpa publikasi port host (teruji 4/4 melalui `npm run test:container` dan runtime check di [.github/workflows/container-security.yml](../.github/workflows/container-security.yml)).
- **Mitigasi CVE CRITICAL `cross-spawn@7.0.6` (`CVE-2026-137199`)**: Pada tahap `runner` di [Dockerfile](../Dockerfile) sebelum beralih ke `USER nextjs`, ditambahkan penghapusan paket manajer bawaan image (`/usr/local/lib/node_modules/npm`, `/usr/local/bin/npm`, `/usr/local/bin/npx`, `/usr/local/lib/node_modules/corepack`, `/usr/local/bin/corepack`) karena runtime produksi hanya mengeksekusi `node server.js`. Langkah ini memperkecil *attack surface* container dan menghilangkan temuan `CVE-2026-137199` pada pemindaian Trivy.

---

## 7. Keterbatasan Implementasi & Risiko Residual (`v1.0`)

1. **Koeksistensi Sistem Autentikasi Ganda (Better Auth & JWT Legacy)**:
   - *Keterbatasan*: Rute autentikasi lama (`/login`, `/api/auth/login`, `/api/auth/register`) berbasis JWT (`jose` dengan cookie `sealed_bid_session` dan peran `bidder`/`admin`) masih berjalan berdampingan dengan Better Auth (`/masuk`, `/dasbor`, `/api/v1/*`, peran `PENGGUNA`/`ADMIN`) demi menjaga kompatibilitas penuh alur lelang sealed-bid dan tombol pintasan demo.
   - *Risiko Residual & Rencana Pasca-`v1.0`*: Dua mekanisme sesi menambah kompleksitas pemeliharaan; pada rilis `v1.1+` direncanakan penyatuan penuh seluruh rute `/api/bids/*` dan `/api/admin/*` agar memakai satu sumber sesi Better Auth.
2. **Sifat Pemeriksaan Optimistik pada `proxy.ts`**:
   - *Keterbatasan*: `proxy.ts` hanya memvalidasi keberadaan cookie sesi di lapisan tepi untuk pengalihan cepat, sehingga validasi kriptografis/database tetap sepenuhnya bergantung pada `sesiWajib()` dan `ambilSesi()` di Data Access Layer (`lib/dal.ts`).
   - *Risiko Residual*: Setiap halaman atau endpoint privat baru di masa depan wajib memanggil guard DAL di sisi server dan diuji lewat tes otorisasi negatif.
3. **Pembatasan Laju (*Rate Limiting*) Berbasis Memori pada Lingkungan Serverless**:
   - *Keterbatasan*: `lib/rate-limiter.ts` menyimpan penghitung jendela geser di memori proses Node.js, yang tidak dibagikan antar-instance serverless Vercel dan ter-reset saat *cold start*.
   - *Risiko Residual & Rencana Pasca-`v1.0`*: Cukup untuk beban demo/evaluasi akademik, namun untuk lalu lintas produksi berskala besar perlu ditingkatkan menggunakan Redis terdistribusi (mis. Upstash Redis) atau Vercel Firewall Rate Limiting.
4. **Master Key Encryption Key (`ENCRYPTION_SECRET`) Tunggal di Environment Variable**:
   - *Keterbatasan*: Pembungkusan kunci privat Ed25519 dan PII bergantung pada satu variabel `ENCRYPTION_SECRET` yang dikelola di Vercel Environment Variables tanpa rotasi KEK otomatis.
   - *Risiko Residual & Rencana Pasca-`v1.0`*: Untuk standar finansial/enterprise, pengelolaan KEK dapat dipindahkan ke Cloud KMS/HSM dengan fitur *envelope re-wrapping* berkala.
5. **Direktif `'unsafe-inline'` pada Content-Security-Policy**:
   - *Keterbatasan*: `next.config.ts` masih menyertakan `'unsafe-inline'` pada `script-src` dan `style-src` demi kompatibilitas hidrasi skrip bawaan Next.js dan utilitas gaya.
   - *Risiko Residual & Rencana Pasca-`v1.0`*: Tetap dikompensasi dengan larangan total `dangerouslySetInnerHTML` dan auto-escaping React, namun idealnya ditingkatkan ke CSP dinamis berbasis *nonce* per permintaan pada rilis lanjutan.
