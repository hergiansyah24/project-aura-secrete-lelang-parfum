# Kebijakan Keamanan & Matriks Akses (RBAC)

Dokumen ini mendefinisikan matriks kontrol akses berbasis peran (*Role-Based Access Control* / RBAC) dan batas otorisasi pada aplikasi **Riggisa parfume Secrète** (`lelang-parfume`).

## 1. Matriks Izin (`resource:aksi`)

Mengacu pada `lib/otorisasi.ts` dengan prinsip **deny-by-default**:

| Izin (`resource:aksi`) | Tamu (Belum Masuk) | `PENGGUNA` | `ADMIN` | Keterangan |
|---|---|---|---|---|
| Katalog publik (`GET /api/v1/auctions`, `GET /api/v1/auctions/[id]`) | Diizinkan | Diizinkan | Diizinkan | Akses baca katalog lelang publik |
| `item:buat` | Ditolak (`401` / `/masuk`) | Diizinkan | Diizinkan | Membuat lelang parfum baru; `userId` selalu diambil dari sesi |
| `item:kelola-semua` | Ditolak (`401`) | Ditolak (`404` untuk milik orang lain) | Diizinkan | Mengubah/menghapus lelang tanpa batasan `userId` |
| `pengguna:lihat` | Ditolak (`401`) | Ditolak (`403`) | Diizinkan | Mengakses `GET /api/v1/pengguna` (DTO minimal tanpa hash/rahasia) |
| `pengguna:ubah-peran` | Ditolak (`401`) | Ditolak (`403`) | Diizinkan | Mengubah peran pengguna (promosi admin via skrip `prisma/jadikan-admin.ts`) |

## 2. Aturan Kepemilikan & Kode Penolakan

- **Kepemilikan (`userId`)**: Model `Auction` menyimpan kolom relasi opsional `userId` yang merujuk ke `User.id`. Fungsi `cakupanItem(p)` mengembalikan `{}` bagi `ADMIN` (`item:kelola-semua`) dan `{ userId: p.id }` bagi `PENGGUNA`.
- **`401 Unauthorized`**: Permintaan tanpa sesi valid (`ambilSesi() === null`).
- **`403 Forbidden`**: Pengguna terautentikasi tetapi perannya tidak memiliki izin pada `IZIN` (misalnya `PENGGUNA` mengakses `GET /api/v1/pengguna`).
- **`404 Not Found`**: Objek tidak ada atau dimiliki oleh pengguna lain (dipilih daripada `403` untuk mencegah enumerasi ID / IDOR).
