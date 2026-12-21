# AI_LOG.md

## Catatan Pemanfaatan AI

**Proyek:** Aura Secrète - Aplikasi/website Lelang Parfum
**Mata kuliah:** Keamanan Komputasi dan Siber
**Milestone:** sec-0.1

### 1. Alat yang digunakan
ChatGPT digunakan sebagai alat bantu untuk memahami ancaman keamanan, menyusun dokumentasi, meninjau kode, dan membantu proses perbaikan keamanan aplikasi.

### 2. Bagian yang dibantu AI
- Inventaris aset dan data aplikasi.
- Penyusunan arsitektur dan aliran data beserta trust boundary.
- Identifikasi ancaman menggunakan metode STRIDE.
- Penilaian risiko dan pemilihan lima risiko prioritas.
- Penyusunan rencana kontrol keamanan dan checklist pengujian.
- Peninjauan konfigurasi JWT dan enkripsi data pengguna.
- Panduan migrasi kunci enkripsi untuk mempertahankan akses ke data pengguna yang sudah tersimpan.

### 3. Perintah dan bentuk bantuan utama
AI digunakan untuk meminta penjelasan konsep keamanan, contoh dokumentasi, peninjauan potongan kode, dan panduan langkah demi langkah untuk menjalankan serta memeriksa perubahan aplikasi.

### 4. Pemeriksaan dan perubahan oleh pengembang
Pengembang menerapkan perubahan pada proyek, memeriksa konfigurasi environment, membuat backup database, menjalankan migrasi enkripsi, dan menguji login serta tampilan data pengguna pada halaman admin.

Hasil pengujian yang diamati menunjukkan login berhasil dan data pengguna tampil normal setelah migrasi. Pengujian ini tidak berarti seluruh aspek keamanan aplikasi telah terjamin.

### 5. Tanggung jawab dan keterbatasan
AI digunakan sebagai alat bantu, bukan pengganti penilaian pengembang. Isi dokumentasi dan kode tetap perlu ditinjau agar sesuai dengan implementasi proyek, hasil pengujian, dan kebutuhan tugas. Pengembang bertanggung jawab atas keputusan, perubahan, serta hasil akhir yang dikumpulkan.

Tidak ada nilai secret dari `.env.local` yang dicantumkan dalam dokumen ini.

---

## Catatan Pemanfaatan AI — Tugas 1 Kriptografi

**Mata kuliah:** Kriptografi  
**Tugas:** Fondasi dan Komponen Dasar Kriptografi  
**Proyek:** Aura Secrète — Aplikasi Lelang Parfum dengan Mekanisme Sealed Bid

### 1. Bagian yang Dibantu AI

ChatGPT digunakan sebagai alat bantu untuk:
- Meninjau implementasi enkripsi dan dekripsi data menggunakan AES-256-GCM.
- Memahami fungsi SHA-256 dalam pembuatan dan verifikasi commitment hash.
- Meninjau penggunaan nonce acak dan fungsi verifikasi commitment.
- Menyusun serta memperbaiki dokumentasi komponen kriptografi pada `crypto/README.md`.
- Menyusun skenario pengujian otomatis pada `tests/crypto.test.ts`.
- Menafsirkan hasil pengujian dan membedakan kegagalan pengujian dari pesan log atau warning Node.js.

### 2. Bentuk Bantuan yang Digunakan

Bantuan diberikan melalui permintaan penjelasan kode, peninjauan potongan implementasi, penyusunan dokumentasi, dan panduan menjalankan pengujian menggunakan Node.js Test Runner.

Pengujian mencakup enkripsi dan dekripsi, penanganan ciphertext yang dimodifikasi, verifikasi commitment, ketidakcocokan nilai bid, format nonce, serta batas input berupa teks kosong.

### 3. Pemeriksaan oleh Pengembang

Pengembang menjalankan perintah `npm run test:crypto` menggunakan `ENCRYPTION_SECRET` dari environment lokal.

Hasil pengujian terakhir yang diamati menunjukkan **6 tes lolos dan 0 tes gagal**. Hasil tersebut mencakup pengujian negatif terhadap ciphertext yang dimodifikasi dan pengujian batas input kosong.

Hasil ini hanya menunjukkan keberhasilan skenario yang diuji. Hasil tersebut bukan bukti bahwa seluruh komponen dan alur keamanan aplikasi telah terjamin.

### 4. Keterbatasan dan Tanggung Jawab

Saran AI perlu diperiksa kembali terhadap kode, dokumentasi, dan hasil pengujian yang sebenarnya. Pengembang bertanggung jawab memahami fungsi enkripsi, hashing, nonce, commitment, pengelolaan secret, serta dampak perubahan kode sebelum mengumpulkan tugas.

AI tidak menggantikan pengujian mandiri maupun evaluasi keamanan menyeluruh. Secret produksi, token autentikasi, private key, dan data pribadi tidak boleh dicantumkan dalam dokumentasi atau catatan pemanfaatan AI.

---

## Catatan Pemanfaatan AI — Tugas 2 Kriptografi (Tag v0.2)

**Mata kuliah:** Kriptografi
**Tugas:** Tugas 2 — Enkripsi Terautentikasi dan Integritas Data
**Milestone Tag:** `v0.2`
**Proyek:** Riggisa Parfume Secrète — Aplikasi Lelang Parfum Berbasis Sealed-Bid

### 1. Alat AI yang Digunakan
Gemini & Antigravity (VS Code Terminal Agent).

### 2. Tujuan Penggunaan
- Perancangan spesifikasi parameter AEAD AES-256-GCM dengan dukungan Additional Authenticated Data (AAD) dan format IV/Tag berstandar industri.
- Implementasi prinsip *fail-closed* pada fungsi `encryptAEAD` dan `decryptAEAD` di `lib/crypto.ts` untuk mencegah kebocoran data terdekripsi saat terjadi anomali integritas.
- Pembuatan skenario uji negatif dan positif pada file `tests/aead-integrity.test.ts`.
- Penyusunan struktur dokumentasi teknis keputusan desain kriptografi pada `KEPUTUSAN.md` sesuai Rubrik R2 (K1, K2, K3, K4).

### 3. Ringkasan Perintah / Prompt yang Diberikan
- Permintaan perancangan skema AEAD AES-256-GCM tanpa menghapus fungsi enkripsi data sensitif dan commitment hash yang sudah ada di `lib/crypto.ts`.
- Permintaan pembuatan script uji mandiri yang memverifikasi kegagalan tertutup saat ciphertext, tag autentikasi, AAD, atau kunci diubah, serta validasi masukan cacat.
- Permintaan penyusunan file `KEPUTUSAN.md` yang merinci pemetaan kebutuhan, parameter kriptografi, manajemen kunci, dan skenario uji.

### 4. Bagian yang Dipakai dan Diubah oleh Mahasiswa
- Penyesuaian skema AAD dengan domain lelang parfum Riggisa Parfume Secrète (`auctionId:<ID>|bidderId:<ID>|phase:<PHASE>`).
- Verifikasi kompatibilitas backward terhadap fungsi eksis (`encryptSensitiveData`, `decryptSensitiveData`, `computeCommitmentHash`, `verifyCommitmentHash`, `generateSecureNonce`) dari Tugas 1 agar alur lelang tertutup tidak terganggu.
- Penyesuaian penanganan exception tertutup agar tidak membocorkan detail teknis kriptografi ke pengguna akhir.

### 5. Cara Memeriksa Kebenaran Hasil
- Menjalankan pengujian otomatis mandiri:
  ```bash
  npx tsx tests/aead-integrity.test.ts
  ```
  Hasil pengujian menunjukkan seluruh **6 skenario uji lulus verifikasi (PASS)** dengan exit code 0.
- Memeriksa penolakan *fail-closed* pada modifikasi bit ciphertext (*bit-flipping*), tag autentikasi, ketidakcocokan AAD lelang, kunci yang tidak sah, dan masukan cacat.
- Memeriksa pengujian regresi Tugas 1 (`npm run test:crypto`) tetap lulus 6/6 tes.
- Memeriksa `git status` dan `git diff` untuk memastikan tidak ada secret produksi asli yang tercantum dalam kode maupun dokumentasi.

---

## Catatan Pemanfaatan AI — Tugas 3 Kriptografi (Tag v0.3)

**Mata kuliah:** Kriptografi
**Tugas:** Tugas 3 — Penerapan Kriptografi Kunci Publik dan Manajemen Siklus Hidup Kunci
**Milestone Tag:** `v0.3`
**Proyek:** Riggisa Parfume Secrète — Aplikasi Lelang Parfum Berbasis Sealed-Bid

### 1. Alat AI yang Digunakan
Antigravity CLI & Gemini.

### 2. Tujuan Penggunaan
- Merancang dan mengimplementasikan modul tanda tangan digital standar **Ed25519** berbasis `node:crypto` lengkap dengan serialisasi JSON kanonik dan *domain separation* (`RIGGISA_AUCTION_ED25519_V1`).
- Merancang skema Prisma (`CryptoKey`, `CryptoKeyStatus`, dan kolom signature nullable pada `Bid` & `Auction`) serta modul manajemen siklus hidup kunci dengan pembungkusan private key memakai AEAD AES-256-GCM (`lib/crypto.ts`).
- Mengintegrasikan penandatanganan Ed25519 pada alur utama lelang (commit bid, finalisasi pemenang manual/otomatis, verifikasi publik) serta membangun fitur Sertifikat Digital Pemenang (`/verify-certificate`) dan Manajemen Kunci Admin (`/admin`).
- Menyusun rangkaian pengujian otomatis berbasis data sintetis & kunci ephemeral (`tests/crypto/public-key-mainflow.test.ts` dan `tests/crypto/key-management-feature.test.ts`) serta melengkapi dokumentasi teknis sesuai Rubrik R3 (`KEPUTUSAN.md`).

### 3. Ringkasan Perintah / Prompt per Tahap
- **Tahap 1 (Fondasi Kriptografi & Registry Kunci):** Meminta pembuatan `lib/public-key-crypto.ts` (Ed25519, canonical JSON, domain separation, aman di-import tanpa env), pembaruan `prisma/schema.prisma` & `lib/audit.ts`, serta pembuatan `lib/key-manager.ts` dengan envelope encryption AEAD AES-256-GCM (AAD `keyId:<keyId>|purpose:<purpose>`), dukungan in-memory store, dan validasi `prisma validate` + `prisma generate`.
- **Tahap 2 (Integrasi Alur Utama & Fitur Sertifikat/Manajemen Kunci):** Meminta audit seluruh file lokal terlebih dahulu agar tidak menimpa pekerjaan mata kuliah lain, pembuatan migrasi Prisma, integrasi signing pada `commit`, `finalize`, `auction-sync`, endpoint `/api/crypto/*`, `/api/auctions/[id]/certificate`, `/api/admin/keys/*`, halaman `/verify-certificate`, serta pembaruan `CommitBidModal`, `VerifyProofModal`, `Navbar`, `AdminSidebar`, dan tab Manajemen Kunci pada `app/admin/page.tsx`.
- **Tahap 3 (Pengujian Otomatis, Dokumentasi R3, & Audit Akhir):** Meminta pembuatan 7 skenario uji Bagian A dan 6 skenario uji Bagian B (data sintetis, kunci ephemeral), penambahan script `test:tugas3`, pembaruan lengkap `KEPUTUSAN.md` sesuai Rubrik R3 (termasuk diagram alur data Mermaid & tabel perbandingan 3 alternatif algoritma serta 3 alternatif penyimpanan kunci), pembaruan `AI_LOG.md`, serta verifikasi akhir (`test:tugas3`, `test:crypto`, `aead-integrity`, `lint`, `build`, dan audit secret/PII).

### 4. Bagian yang Dipakai, Diubah, dan Diverifikasi oleh Mahasiswa
- Seluruh perubahan ditinjau sebelum di-commit (aturan eksplisit melarang AI menjalankan `git add`, `git commit`, `git push`, atau `git tag`).
- Menyesuaikan pengecekan role admin (`"admin"` dan `"ADMIN"`), tema warna terang kraft-luxury (`app/globals.css`), serta struktur `components/AdminSidebar.tsx` dengan kondisi repository lokal.
- Menjaga backward-compatibility seluruh fitur dan tes v0.1 (`test:crypto`) serta v0.2 (`tests/aead-integrity.test.ts`), dan memastikan file lokal praktikum/mata kuliah lain tetap utuh.
- Meninjau sendiri tabel keputusan desain, perbandingan alternatif, dan keamanan endpoint agar sesuai dengan implementasi aktual sebelum melakukan staging selektif dan tagging `v0.3`.

### 5. Cara Memeriksa Kebenaran Hasil
- Menjalankan seluruh pengujian otomatis Tugas 3 (13 skenario: 7 Bagian A + 6 Bagian B):
  ```bash
  npm run test:tugas3
  ```
- Menjalankan uji regresi Tugas 1 & Tugas 2 untuk memastikan tidak ada fitur yang rusak:
  ```bash
  npm run test:crypto
  node --experimental-strip-types tests/aead-integrity.test.ts
  ```
- Menjalankan pemeriksaan statis dan produksi Next.js 16:
  ```bash
  npx tsc --noEmit
  npm run lint
  npm run build
  ```
- Melakukan audit keamanan pada file baru dan termodifikasi untuk memastikan tidak ada private key plaintext (header PEM PKCS#8), token, password, nilai secret environment, atau PII asli yang tersimpan di repository.
- Melakukan uji manual alur commit bid -> finalisasi -> unduh sertifikat -> verifikasi di `/verify-certificate` -> rotasi kunci -> pencabutan kunci di `/admin` dan memastikan verifikasi sertifikat kunci tercabut ditolak (`KEY_REVOKED`).
