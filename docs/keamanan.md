# Kebijakan Keamanan, Matriks Akses (RBAC), dan Evaluasi Risiko (`v0.3`)

Dokumen ini mendefinisikan kontrol keamanan, matriks otorisasi berbasis peran (*Role-Based Access Control* / RBAC), analisis risiko berbasis **OWASP Top 10:2025**, laporan hasil pengujian keamanan, serta risiko residual pada aplikasi **Riggisa parfume Secrète** (`lelang-parfume`).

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

| Kategori OWASP Top 10:2025 | Ancaman pada Produk | Kontrol Mitigasi & Alasan Pemilihan | Bukti Implementasi |
|---|---|---|---|
| **A01:2025 — Broken Access Control** | Pengguna tidak terautentikasi mengakses rute `/dasbor`, pengguna biasa mengakses daftar pengguna `/api/v1/pengguna`, atau melakukan IDOR dengan menghapus lelang milik pengguna lain. | Menerapkan otorisasi berlapis: `proxy.ts` sebagai pengalihan optimistik, `lib/dal.ts` (`ambilSesi`/`sesiWajib`) di sisi server, matriks RBAC *deny-by-default* (`lib/otorisasi.ts`), serta filter kepemilikan `{ id, ...cakupanItem(p) }` pada kueri database sehingga akses lintas pengguna menghasilkan `404 Not Found` (mencegah enumerasi ID). | `proxy.ts`, `lib/dal.ts`, `lib/otorisasi.ts`, `lib/layanan/item.ts`, `app/api/v1/auctions/[id]/route.ts`, `app/api/v1/pengguna/route.ts` |
| **A02:2025 — Security Misconfiguration** | Kebocoran kredensial database/secret melalui repositori Git, pesan error stack trace mentah ke klien, atau header cache menyimpan data sensitif. | Mengisolasi rahasia ke `.env` (terdaftar di `.gitignore`), menstandarkan seluruh error API menggunakan format RFC 9457 (`application/problem+json`) tanpa membocorkan detail internal server, dan menonaktifkan cache pada respons sensitif (`Cache-Control: no-store`). | `.gitignore`, `.env.example`, `lib/api/problem.ts`, `app/api/v1/cuaca/route.ts` |
| **A04:2025 — Cryptographic Failures** | Kebocoran nominal penawaran (*bid*) sebelum fase *reveal* selesai, manipulasi nilai bid saat *reveal*, atau kebocoran PII pengguna jika database diakses secara tidak sah. | Menggunakan komitmen hash SHA-256 dengan *nonce* acak saat fase *commit*, serta mengenkripsi atribut PII (`fullNameEncrypted`, `phoneEncrypted`, `addressEncrypted`) menggunakan AES-256-GCM dengan AAD dan dekripsi *fail-closed* agar ciphertext yang dimodifikasi langsung ditolak. | `lib/crypto.ts`, `lib/client-crypto.ts`, `crypto/KEPUTUSAN.md`, `tests/aead-integrity.test.ts` |
| **A05:2025 — Injection** | SQL Injection melalui parameter kueri/filter katalog, atau *Privilege Escalation* melalui injeksi field `role: "ADMIN"` pada payload JSON registrasi. | Menggunakan Prisma ORM dengan *parameterized queries*, memvalidasi seluruh masukan API dan Server Actions secara ketat dengan skema Zod (membuang properti tak dikenal), serta mengunci atribut `role` dengan `input: false` pada skema Better Auth. | `schema/auth.ts`, `schema/auction.ts`, `schema/bid.ts`, `app/(auth)/actions.ts`, `lib/auth.ts` |
| **A07:2025 — Authentication Failures** | Serangan *brute-force* pada endpoint login/registrasi, pencurian token sesi via XSS, atau enumerasi akun melalui pesan kesalahan login yang berbeda. | Menerapkan *rate limiting* pada autentikasi, menyimpan token sesi dalam cookie `HttpOnly`, membatasi panjang kata sandi (8–128 karakter) dengan hashing `scrypt`, serta mengembalikan pesan kesalahan netral (`"Email atau kata sandi salah."`) baik saat email tidak ditemukan maupun kata sandi keliru. | `lib/auth.ts`, `lib/rate-limiter.ts`, `app/(auth)/actions.ts`, `app/api/auth/[...all]/route.ts` |

---

## 5. Laporan Pengujian Keamanan & Otomatisasi (Vitest)

Seluruh pengujian dijalankan pada basis data pengujian terisolasi menggunakan data sintetis (`@contoh.test`) melalui perintah `npx vitest run` (hasil: **7 test files passed, 35 tests passed**).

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

---

## 6. Keterbatasan Implementasi & Risiko Residual

1. **Koeksistensi Sistem Autentikasi Ganda (Better Auth & JWT Legacy)**:
   - *Keterbatasan*: Rute autentikasi lama (`/api/auth/login`, `/api/auth/register`) berbasis JWT (`jose` dengan cookie `sealed_bid_session` dan peran `bidder`/`admin`) masih dipertahankan berdampingan dengan Better Auth (`PENGGUNA`/`ADMIN`) demi kompatibilitas mundur dengan alur lelang Milestone 2.
   - *Rencana Mitigasi (Final Project)*: Melakukan migrasi penuh seluruh endpoint penawaran (`commit`/`reveal`) agar hanya menggunakan satu sumber sesi dari Better Auth dan menonaktifkan endpoint JWT legacy.
2. **Sifat Pemeriksaan Optimistik pada `proxy.ts`**:
   - *Keterbatasan*: `proxy.ts` hanya memvalidasi keberadaan cookie sesi di lapisan edge untuk pengalihan cepat, sehingga cookie palsu tetap lolos dari proxy sebelum akhirnya ditolak oleh `sesiWajib()` di Data Access Layer (`lib/dal.ts`).
   - *Risiko Residual*: Setiap halaman privat baru yang ditambahkan di masa depan wajib memanggil `sesiWajib()` atau `ambilSesi()` di sisi server agar tidak hanya bergantung pada proxy.
3. **Pembatasan Laju (*Rate Limiting*) Berbasis Memori**:
   - *Keterbatasan*: Implementasi `lib/rate-limiter.ts` menyimpan penghitung percobaan di memori proses Node.js lokal, yang akan ter-reset saat server di-restart atau tidak sinkron jika aplikasi dijalankan dalam beberapa replika container.
   - *Rencana Mitigasi (Final Project)*: Menggunakan penyimpanan terdistribusi seperti Redis untuk *rate limiting* dan pencatatan sesi aktif pada lingkungan produksi.
