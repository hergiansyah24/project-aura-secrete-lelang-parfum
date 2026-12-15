# Dokumen Teknis Modul 10 — Autentikasi dan Otorisasi

**Nama / NIM**: Rizqy Hergiansyah (105224010)  
**Repositori**: [https://github.com/hergiansyah24/project-aura-secrete-lelang-parfum](https://github.com/hergiansyah24/project-aura-secrete-lelang-parfum)  
**Versi `better-auth`**: `1.7.30` (`^1.7.30` di `package.json`)

---

## 1. Rancangan Autentikasi

1. **Metode Masuk**: Autentikasi menggunakan *email & kata sandi* melalui Better Auth (`emailAndPassword: { enabled: true, minPasswordLength: 8, maxPasswordLength: 128 }`) pada `lib/auth.ts`, dengan adapter PostgreSQL (`prismaAdapter(prisma, { provider: "postgresql" })`) dan plugin `nextCookies()` sebagai elemen terakhir array `plugins`.
2. **Sesi Database & Cookie**: Sesi disimpan di tabel `session` PostgreSQL (masa berlaku default 7 hari) dan dikirim ke peramban melalui cookie `better-auth.session_token` berstatus `httpOnly`.
3. **Hashing Kata Sandi**: Better Auth menggunakan algoritma `scrypt` secara bawaan untuk kata sandi berpanjang 8–128 karakter.
4. **Pembuatan Akun `ADMIN`**: Akun baru selalu dibuat dengan peran default `PENGGUNA`. Promosi ke `ADMIN` hanya dapat dilakukan secara manual dari sisi server menggunakan skrip `prisma/jadikan-admin.ts`:
   ```bash
   npx tsx prisma/jadikan-admin.ts <email>
   ```
5. **Proteksi Injeksi Peran (`input: false`)**:
   - Pada `lib/auth.ts`, `user.additionalFields.role` dikonfigurasi dengan `type: ["PENGGUNA", "ADMIN"]`, `defaultValue: "PENGGUNA"`, `required: false`, dan `input: false` sehingga payload `role` dari body pendaftaran otomatis ditolak/diabaikan oleh Better Auth.
   - Pada `app/(auth)/actions.ts`, `SkemaDaftar` dan `SkemaMasuk` (Zod) hanya mem-parse `name`, `email`, dan `password`, serta mengembalikan pesan netral `"Email atau kata sandi salah."` saat login gagal.

---

## 2. Matriks Akses

Matriks akses berbasis peran (*RBAC*) dengan prinsip **deny-by-default** didefinisikan pada `lib/otorisasi.ts` dan disalin ke [docs/keamanan.md](../keamanan.md):

| Izin (`resource:aksi`) | Tamu | `PENGGUNA` | `ADMIN` | Keterangan |
|---|---|---|---|---|
| Katalog publik (`GET /api/v1/auctions`, `GET /api/v1/auctions/[id]`) | Diizinkan | Diizinkan | Diizinkan | Akses baca katalog lelang publik |
| `item:buat` | Ditolak (`401` / `/masuk`) | Diizinkan | Diizinkan | Membuat lelang parfum baru; `userId` dari sesi |
| `item:kelola-semua` | Ditolak (`401`) | Ditolak (`404` untuk milik orang lain) | Diizinkan | Mengubah/menghapus seluruh lelang tanpa filter `userId` |
| `pengguna:lihat` | Ditolak (`401`) | Ditolak (`403`) | Diizinkan | Mengakses `GET /api/v1/pengguna` (DTO minimal) |
| `pengguna:ubah-peran` | Ditolak (`401`) | Ditolak (`403`) | Diizinkan | Mengubah peran pengguna via skrip admin |

- **Aturan Kepemilikan (`userId`)**: Pada proyek `lelang-parfume`, kepemilikan lelang dimodelkan dengan kolom `userId Int?` pada model `Auction` (`prisma/schema.prisma`, migrasi `20261215140144_auction_pemilik`). Fungsi `cakupanItem(p)` mengembalikan `{}` bagi `ADMIN` dan `{ userId: p.id }` bagi `PENGGUNA`.
- **Kode Status Penolakan**:
  - `401 Unauthorized` — belum terautentikasi (`ambilSesi() === null`).
  - `403 Forbidden` — terautentikasi tetapi tidak memiliki izin pada matriks `IZIN`.
  - `404 Not Found` — item tidak ada atau bukan milik pengguna tersebut (mencegah enumerasi ID / IDOR).

---

## 3. Penegakan di Server

| Lapisan / Berkas | Tipe | Pemeriksaan Sesi | Pemeriksaan Izin / Kepemilikan |
|---|---|---|---|
| `proxy.ts` | Next.js 16 Proxy | Cek keberadaan cookie (`getSessionCookie`) pada matcher `["/dasbor/:path*"]` | Pengalihan optimistik ke `/masuk`; bukan batas keamanan akhir |
| `lib/dal.ts` | Data Access Layer (`server-only`) | `ambilSesi()` (React `cache`) memverifikasi sesi ke server Better Auth; `sesiWajib()` redirect ke `/masuk` | Memetakan peran selain `"ADMIN"` menjadi `"PENGGUNA"` |
| `app/dasbor/page.tsx` | Server Component | Memanggil `sesiWajib()` | Memanggil `daftarItemMilik(p)` yang memfilter via `cakupanItem(p)` |
| `app/dasbor/actions.ts` (`buatItem`) | Server Action | Memanggil `ambilSesi()` | Cek `boleh(p, "item:buat")`, validasi Zod tanpa `userId`, mengisi `userId` dari sesi |
| `app/dasbor/actions.ts` (`hapusItem`) | Server Action | Memanggil `ambilSesi()` | Validasi Zod `id` positif, memanggil `hapusItemMilik(p, id)` (`deleteMany` + `cakupanItem(p)`) |
| `app/api/v1/auctions/[id]/route.ts` (`PATCH`, `DELETE`) | Route Handler | Memanggil `ambilSesi()` (`401` jika null) | Validasi `id` (`400`), memfilter `where` dengan `cakupanItem(p)` (`404` jika milik orang lain / tidak ada) |
| `app/api/v1/pengguna/route.ts` (`GET`) | Route Handler | Memanggil `ambilSesi()` (`401` jika null) | Cek `boleh(p, "pengguna:lihat")` (`403` jika ditolak), mengembalikan DTO minimal `{ id, name, email, role }` |

**Peran Optimistik `proxy.ts` & Pengujian Cookie Palsu**:
- `proxy.ts` hanya memeriksa keberadaan cookie sesi menggunakan `getSessionCookie(request)` agar tamu tanpa cookie langsung diarahkan ke `/masuk` sebelum merender `/dasbor`.
- Saat diuji dengan cookie palsu (`Cookie: better-auth.session_token=token-palsu-123`) ke `GET /dasbor`, `proxy.ts` meloloskan permintaan ke Server Component, namun `sesiWajib()` di `lib/dal.ts` memverifikasi token ke Better Auth, mendeteksi sesi tidak valid (`null`), dan memicu `NEXT_REDIRECT` ke `/masuk` tanpa pernah merender data dasbor.

---

## 4. Bukti Uji Akses Tidak Sah

### 4.1 Tabel Skenario Uji Otomatis (Modul 10 — 10 Skenario)

| Berkas Uji | Skenario | Hasil yang Diharapkan | Status |
|---|---|---|---|
| `tests/api/akses-item.test.ts` | `DELETE /api/v1/auctions/[id]` tanpa sesi | `401 Unauthorized` | Lulus |
| `tests/api/akses-item.test.ts` | `DELETE /api/v1/auctions/[id]` pengguna lain B (IDOR) | `404 Not Found` | Lulus |
| `tests/api/akses-item.test.ts` | `DELETE /api/v1/auctions/[id]` pemilik A | `204 No Content` | Lulus |
| `tests/api/akses-item.test.ts` | `DELETE /api/v1/auctions/[id]` ADMIN | `204 No Content` | Lulus |
| `tests/api/akses-item.test.ts` | `GET /api/v1/pengguna` tanpa sesi | `401 Unauthorized` | Lulus |
| `tests/api/akses-item.test.ts` | `GET /api/v1/pengguna` PENGGUNA A | `403 Forbidden` | Lulus |
| `tests/api/akses-item.test.ts` | `GET /api/v1/pengguna` ADMIN | `200 OK` | Lulus |
| `tests/aksi/hapus-item.test.ts` | `hapusItem` tanpa sesi | Galat sesi, sisa baris `1` | Lulus |
| `tests/aksi/hapus-item.test.ts` | `hapusItem` pengguna lain B (IDOR) | `"Item tidak ditemukan."`, sisa baris `1` | Lulus |
| `tests/aksi/hapus-item.test.ts` | `hapusItem` pemilik A | Berhasil (`ok: true`), sisa baris `0` | Lulus |

### 4.2 Salinan Keluaran `npx vitest run` (35 Lulus)

```text
 RUN  v5.1.2 C:/Users/lenovo/Documents/SEMESTER 5/PemWeb.project/lelang-parfume

 ✓ tests/aksi/hapus-item.test.ts (3 tests) 2399ms
   ✓ Otorisasi Server Action hapusItem (3)
     ✓ hapusItem untuk tanpa sesi -> sisa baris 1 2305ms
 ✓ tests/api/akses-item.test.ts (7 tests) 932ms
   ✓ Matriks akses API (IDOR & RBAC) (7)
     ✓ DELETE /api/v1/auctions/[id] untuk tanpa sesi mengembalikan 401 646ms
 ✓ tests/api/auctions.test.ts (10 tests) 901ms
   ✓ /api/v1/auctions (10)
     ✓ GET mengembalikan 200 beserta satu data lelang dan metadata paginasi 697ms
 ✓ tests/api/auctions-id.test.ts (5 tests) 773ms
   ✓ /api/v1/auctions/[id] (5)
     ✓ GET mengembalikan 200 untuk ID yang ada 542ms
 ✓ tests/eksternal/cuaca.test.ts (4 tests) 117ms
 ✓ tests/api/cuaca.test.ts (2 tests) 29ms
 ✓ tests/otorisasi/otorisasi.test.ts (4 tests) 11ms

 Test Files  7 passed (7)
      Tests  35 passed (35)
```

### 4.3 Salinan Keluaran Uji Regresi IDOR (Filter `cakupanItem` Dilepas Sementara)

```text
 FAIL  tests/aksi/hapus-item.test.ts > Otorisasi Server Action hapusItem > hapusItem untuk pengguna lain B (IDOR) -> sisa baris 1
AssertionError: expected undefined to be 'Item tidak ditemukan.' // Object.is equality
- Expected: "Item tidak ditemukan."
+ Received: undefined

 FAIL  tests/api/akses-item.test.ts > Matriks akses API (IDOR & RBAC) > DELETE /api/v1/auctions/[id] untuk pengguna lain B (IDOR) mengembalikan 404
AssertionError: expected 204 to be 404 // Object.is equality
- Expected: 404
+ Received: 204
```

### 4.4 Salinan Keluaran `curl` (`401`, `403`, `200`) & Uji Injeksi `role=ADMIN`

**Uji Injeksi `role=ADMIN` pada `POST /api/auth/sign-up/email`**:
```json
{"token":"[REDACTED]","user":{"name":"Penguji Injeksi","email":"injeksi-bee5a0@contoh.test","emailVerified":false,"image":null,"createdAt":"2026-12-15T14:14:56.120Z","updatedAt":"2026-12-15T14:14:56.120Z","role":"PENGGUNA","id":"27"}}
```
*(Kolom `role` tetap tersimpan sebagai `"PENGGUNA"` meskipun payload menyertakan `"role":"ADMIN"`.)*

**`GET /api/v1/pengguna` tanpa cookie (`401`)**:
```http
HTTP/1.1 401 Unauthorized
content-type: application/problem+json

{"type":"about:blank","title":"Unauthorized","status":401,"detail":"Autentikasi diperlukan."}
```

**`GET /api/v1/pengguna` dengan cookie sesi `PENGGUNA` (`403`)**:
```http
HTTP/1.1 403 Forbidden
content-type: application/problem+json

{"type":"about:blank","title":"Forbidden","status":403,"detail":"Anda tidak memiliki izin untuk mengakses daftar pengguna."}
```

**`GET /api/v1/pengguna` dengan cookie sesi `ADMIN` (`200`)**:
```http
HTTP/1.1 200 OK
content-type: application/json

{"data":[{"id":1,"name":"","email":"curator@aurasecrete.luxury","role":"admin"},...]}
```

---

## 5. Keputusan Teknis

1. **Pemilihan Better Auth 1.x dibanding Auth.js v5**: Better Auth 1.x menyediakan dukungan native untuk Next.js App Router (`nextCookies()`), adaptor Prisma 7 (`prismaAdapter`), konfigurasi `additionalFields` dengan `input: false` untuk mencegah *mass-assignment* peran, serta manajemen sesi database yang stabil tanpa bergantung pada rilis beta Auth.js v5.
2. **Pemilihan Status `404` dibanding `403` untuk Akses Objek Milik Pengguna Lain**: Mengembalikan `404 Not Found` ketika pengguna B mencoba mengubah atau menghapus lelang milik pengguna A mencegah kebocoran informasi mengenai keberadaan ID sumber daya (*ID enumeration* / IDOR).

---

## 6. Kendala dan Penyelesaian

1. **Keselarasan Model `Auction` & Tipe `User.id` (`Int` vs `string`)**: Pada proyek `lelang-parfume`, sumber daya utama adalah `Auction` dengan `User.id` bertipe `Int` (`autoincrement()`), sedangkan `lib/otorisasi.ts` dan `lib/dal.ts` memakai `id: string` dan `userId: string`. Penyelesaiannya adalah menambahkan kolom `userId Int?` pada model `Auction` (`prisma/schema.prisma`) serta melakukan konversi `Number(cakupan.userId)` di helper `whereCakupan()` pada `lib/layanan/item.ts` dan `app/api/v1/auctions/[id]/route.ts`.
2. **`vi.mock` Hoisting di Vitest**: Variabel `mockAmbilSesi` yang dideklarasikan di top-level gagal diinisialisasi saat dipanggil dari dalam pabrik `vi.mock("@/lib/dal")`. Diselesaikan dengan membungkusnya memakai `vi.hoisted(() => vi.fn())`.
3. **Top-level `await` pada `prisma/jadikan-admin.ts`**: Eksekusi `npx tsx prisma/jadikan-admin.ts` sempat gagal karena mode output `cjs`. Diselesaikan dengan membungkus logika skrip ke dalam fungsi `async function main()` dan mengimpor `dotenv/config`.

---

## 7. Catatan Pemanfaatan AI & Verifikasi

- **Pemanfaatan AI**: Asisten AI digunakan untuk mengadaptasi layanan kepemilikan item (`lib/layanan/item.ts`), halaman serta Server Action `/dasbor`, proteksi Route Handler `/api/v1/auctions/[id]` dan `/api/v1/pengguna`, rangkaian uji Vitest (`tests/data-uji.ts`, `tests/api/akses-item.test.ts`, `tests/aksi/hapus-item.test.ts`), serta penyusunan dokumen teknis ini.
- **Verifikasi Mandiri**: Seluruh hasil diverifikasi langsung melalui eksekusi perintah:
  - `npx prisma migrate dev` & `npm run db:test` (migrasi dev & uji sinkron),
  - `npx tsc --noEmit` (keluar dengan kode `0`),
  - `npm run lint` (`0` errors),
  - `npx vitest run` (`7` file uji, `35` tes lulus, termasuk uji regresi IDOR yang terbukti gagal saat `cakupanItem` dilepas sementara),
  - Pengujian `curl -i` langsung ke server lokal untuk memastikan respons `401`, `403`, `200`, dan penolakan injeksi `role=ADMIN`.
