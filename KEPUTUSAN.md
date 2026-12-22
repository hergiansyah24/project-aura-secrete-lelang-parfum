# KEPUTUSAN.md — Dokumentasi Desain Kriptografi

**Proyek:** Riggisa Parfume Secrète (Aplikasi Lelang Parfum Berbasis Sealed-Bid)
**Mata Kuliah:** Kriptografi — Tugas 3: Penerapan Kriptografi Kunci Publik dan Manajemen Siklus Hidup Kunci
**Milestone Tag:** `v0.3`

> **Arsip Milestone Sebelumnya (v0.2 — AEAD AES-256-GCM):**
> - Dokumentasi lengkap Tugas 2: [crypto/KEPUTUSAN.md](./crypto/KEPUTUSAN.md)
> - Bukti pengujian Tugas 2: [crypto/bukti_tugas2/](./crypto/bukti_tugas2/)
> - Script pengujian mandiri Tugas 2: `tests/aead-integrity.test.ts`

Dokumen ini merinci pemenuhan **Rubrik R3 (Bagian A & Bagian B — 100 poin)** pada implementasi **Tanda Tangan Digital Ed25519**, **Sertifikat Digital Pemenang Lelang**, dan **Manajemen Siklus Hidup Kunci (Envelope AES-256-GCM + Key Registry PostgreSQL)** pada proyek Riggisa Parfume Secrète.

---

## BAGIAN A — Penerapan Kriptografi Kunci Publik pada Alur Utama (50 Poin)

### A1. Integrasi Tanda Tangan Digital Ed25519 pada Alur Utama

Untuk melengkapi skema *sealed-bid* SHA-256 (v0.1) dan AEAD AES-256-GCM (v0.2), sistem menambahkan **autentisitas, integritas publik, dan non-repudiation** berbasis **Tanda Tangan Digital Ed25519** (`node:crypto` standar tanpa membuat algoritma sendiri):

1. **Serialisasi Kanonik & Domain Separation (`lib/public-key-crypto.ts`):**
   - Setiap objek payload diserialisasi secara deterministik oleh `canonicalizeJson()` (pengurutan key objek secara leksikografis UTF-16 secara rekursif, menolak `NaN`/`Infinity`/referensi sirkular).
   - Pesan yang ditandatangani selalu dibungkus dengan prefix pemisahan domain:
     ```text
     RIGGISA_AUCTION_ED25519_V1\n<DOMAIN>\n<CANONICAL_JSON>
     ```
     sehingga tanda tangan resi commit (`BID_COMMIT_RECEIPT`) tidak pernah dapat diputar ulang (*cross-domain replay*) sebagai tanda tangan penetapan pemenang (`AUCTION_SETTLEMENT`).
   - Fungsi `verifyCanonicalPayload()` bersifat **fail-closed**: memvalidasi format Base64 kanonik, panjang tepat 64 byte, tipe kunci `ed25519`, dan langsung mengembalikan `false` pada setiap anomali tanpa melempar kebocoran detail internal.
2. **Penandatanganan Resi Komitmen Penawaran (`app/api/bids/commit/route.ts` & `components/CommitBidModal.tsx`):**
   - Saat bidder menyerahkan commitment hash SHA-256, server menandatangani payload `{ auctionId, userId, commitmentHash, committedAt }` pada domain `"BID_COMMIT_RECEIPT"` via `signWithActiveKey()`.
   - `commitSignature`, `commitKeyId`, dan `commitSignedPayload` disimpan ke tabel `bids` (kolom nullable agar backward-compatible), dan objek `signedReceipt` dikembalikan ke klien.
   - `components/CommitBidModal.tsx` menampilkan `keyId` serta potongan signature Ed25519 pada layar sukses dan menyertakannya ke file `.json` resi yang diunduh (`lib/client-crypto.ts`).
3. **Penandatanganan Penetapan Pemenang Lelang (`app/api/auctions/[id]/finalize/route.ts` & `lib/auction-sync.ts`):**
   - Baik saat finalisasi manual oleh kurator maupun finalisasi otomatis ketika timer fase `REVEAL` habis, server menandatangani payload penetapan pemenang `{ auctionId, title, winnerId, winnerUsername, winningBidAmount, winningBidHash, settledAt }` pada domain `"AUCTION_SETTLEMENT"`.
   - `settlementSignature`, `settlementKeyId`, `settlementSignedPayload`, dan `settledAt` disimpan pada model `Auction`, lalu diekspos melalui `app/api/auctions/[id]/route.ts`.
4. **Endpoint & UI Verifikasi Publik (`app/api/crypto/public-keys/route.ts`, `app/api/crypto/verify/route.ts`, `components/VerifyProofModal.tsx`):**
   - `GET /api/crypto/public-keys` mempublikasikan metadata kunci publik (tanpa pernah membocorkan `privateKeyEnvelope`).
   - `POST /api/crypto/verify` melakukan verifikasi tanda tangan *fail-closed* terhadap registry kunci via `verifyWithKeyRegistry()`.
   - `components/VerifyProofModal.tsx` menggabungkan audit ulang hash SHA-256 di browser dengan verifikasi tanda tangan Ed25519 ke server, menampilkan `keyId` dan status kunci (`ACTIVE`/`ROTATED`/`REVOKED`), serta menyediakan tombol unduh Sertifikat Pemenang.

**Penunjuk Berkas Bagian A:**
- `lib/public-key-crypto.ts`
- `app/api/bids/commit/route.ts`
- `app/api/auctions/[id]/finalize/route.ts`
- `lib/auction-sync.ts`
- `app/api/auctions/[id]/route.ts`
- `app/api/crypto/public-keys/route.ts`
- `app/api/crypto/verify/route.ts`
- `lib/client-crypto.ts`, `components/CommitBidModal.tsx`, `components/VerifyProofModal.tsx`, `app/auctions/[id]/page.tsx`

---

### A2. Tabel Peran Kunci & Alur Data

#### Tabel Peran Kunci

| Nama Kunci | Algoritma | Pemegang | Penyimpanan | Peran / Fungsi | Siklus Hidup |
|---|---|---|---|---|---|
| **Master Envelope Key (`ENCRYPTION_SECRET`)** | AES-256-GCM (Key Derivation SHA-256 / 256-bit hex) | Server Aplikasi | Variabel lingkungan `.env` / `.env.local` (di luar Git & Docker build context) | Kunci pembungkus (*Key Encryption Key / KEK*) untuk mengenkripsi kunci privat Ed25519 (`privateKeyEnvelope`) dengan AAD terikat, serta enkripsi PII pengguna. | Statis per environment, dikelola operator di luar repository, dapat dirotasi terencana dengan migrasi envelope. |
| **Auction Signing Private Key (`CryptoKey.privateKeyEnvelope`)** | Ed25519 (PKCS#8 PEM di dalam AEAD AES-256-GCM) | Server Aplikasi (hanya dibuka sementara di memori saat signing) | Tabel PostgreSQL `crypto_keys` kolom `private_key_envelope` dalam bentuk ciphertext + IV + Tag + AAD (tidak pernah plaintext) | Menandatangani payload kanonik resi commit (`BID_COMMIT_RECEIPT`) dan penetapan pemenang (`AUCTION_SETTLEMENT`). | `ACTIVE` (dipakai untuk signing) -> `ROTATED` (berhenti signing, tetap verifikasi historis) -> `REVOKED` (dicabut permanen, *fail-closed*). |
| **Auction Signing Public Key (`CryptoKey.publicKeyPem`)** | Ed25519 (SPKI PEM) + SHA-256 Fingerprint | Publik / Siapa saja (Bidder, Auditor, Pihak Ketiga) | Tabel `crypto_keys` kolom `public_key_pem`, diekspos lewat `GET /api/crypto/public-keys` dan dibundel di file Sertifikat Pemenang | Memverifikasi keaslian resi komitmen dan Sertifikat Digital Pemenang tanpa membocorkan kunci privat. | Mengikuti status pasangan kuncinya: `ACTIVE` & `ROTATED` valid untuk verifikasi; `REVOKED` ditolak (`KEY_REVOKED`). |
| **JWT Session Key (`JWT_SECRET`)** | HMAC-SHA256 (HS256) | Server Aplikasi | Variabel lingkungan `.env` / `.env.local` | Menandatangani & memverifikasi token sesi autentikasi (`sealed_bid_session`) untuk memproteksi aksi bidder dan manajemen kunci admin. | Berlaku per sesi (kedaluwarsa 7 hari), dikelola di luar repository. |
| **Client Bid Secret Nonce** | CSPRNG 256-bit (32 byte / 64 hex Web Crypto) | Peramban Bidder | `localStorage` perangkat bidder & file backup resi `.json` lokal | Mengacak masukan `SHA-256(auctionId:bidAmount:nonce)` agar nominal tawaran tidak dapat ditebak (*dictionary attack*) selama fase COMMIT. | Ephemeral per penawaran; dibuka ke server hanya pada fase REVEAL. |

#### Diagram Alur Data & Trust Boundary

```mermaid
flowchart TD
    subgraph TB1["TB-1 - Client / Untrusted Zone"]
        Bidder["Browser Bidder<br/>Web Crypto SHA-256 + Nonce Lokal"]
        Verifier["Publik / Auditor<br/>Halaman /verify-certificate"]
        Admin["Browser Admin<br/>Tab Manajemen Kunci /admin"]
    end
    subgraph TB2["TB-2 - Server Aplikasi (Trusted Zone)"]
        CommitAPI["POST /api/bids/commit<br/>Sesi, Rate Limit, Hex 64"]
        FinalizeAPI["Finalize & Auction Sync<br/>Penetapan Pemenang Lelang"]
        VerifyAPI["GET certificate & POST /api/crypto/verify<br/>Validasi Zod + Fail-Closed"]
        AdminKeyAPI["Admin Keys API<br/>Rotate & Revoke + Zod"]
        KeyMgr["Key Manager & Ed25519 Engine<br/>Unwrap AES-256-GCM + Sign/Verify"]
    end
    subgraph TB4["TB-4 - Secret Environment"]
        EnvKey[("ENCRYPTION_SECRET<br/>Master KEK di luar Git")]
    end
    subgraph TB3["TB-3 - PostgreSQL (Data Persistence Zone)"]
        BidsDB[("Tabel bids<br/>commitmentHash, commitSignature, commitKeyId")]
        AuctionsDB[("Tabel auctions<br/>winner, settlementSignature, settlementKeyId")]
        KeysDB[("Tabel crypto_keys<br/>publicKeyPem, privateKeyEnvelope AEAD, status")]
        AuditDB[("Tabel audit_logs<br/>CRYPTO_KEY_*, AUCTION_CERTIFICATE_VERIFIED")]
    end
    Bidder -->|"1. auctionId, commitmentHash"| CommitAPI
    CommitAPI -->|"Sign BID_COMMIT_RECEIPT"| KeyMgr
    CommitAPI -->|"Simpan Bid + Signature"| BidsDB
    CommitAPI -.->|"Resi JSON signedReceipt"| Bidder
    FinalizeAPI -->|"Sign AUCTION_SETTLEMENT"| KeyMgr
    FinalizeAPI -->|"Simpan Winner + Signature"| AuctionsDB
    Verifier -->|"2. Unduh & Verifikasi Sertifikat"| VerifyAPI
    VerifyAPI -->|"Baca Winner + Public Key"| AuctionsDB
    VerifyAPI -->|"verifyWithKeyRegistry"| KeyMgr
    VerifyAPI -.->|"Verdict VALID atau DITOLAK"| Verifier
    Admin -->|"3. Rotate atau Revoke Key"| AdminKeyAPI
    AdminKeyAPI -->|"Transaksi Status Kunci"| KeyMgr
    AdminKeyAPI -->|"Catat Event Audit"| AuditDB
    EnvKey -.->|"Wrap / Unwrap AAD"| KeyMgr
    KeyMgr <-->|"Baca/Tulis Envelope & Status"| KeysDB
```

#### Tabel Alur Data & Batas Kepercayaan (*Trust Boundary*)

| Alur | Sumber -> Tujuan | Data yang Melintas | Batas Kepercayaan & Kontrol Keamanan |
|---|---|---|---|
| **1. Commit Penawaran** | Browser Bidder -> `POST /api/bids/commit` | `auctionId`, `commitmentHash` (nominal & nonce TIDAK dikirim) | Autentikasi sesi, rate-limiter per IP, validasi hex 64-karakter, tanda tangan Ed25519 domain `BID_COMMIT_RECEIPT`. |
| **2. Penyimpanan Kunci Privat** | `lib/key-manager.ts` -> PostgreSQL `crypto_keys` | `privateKeyEnvelope` (JSON `{iv, ciphertext, tag, aad}`) | Enkripsi AEAD AES-256-GCM memakai `ENCRYPTION_SECRET` dari env dengan AAD `keyId:<keyId>\|purpose:<purpose>`; plaintext PEM tidak pernah masuk DB/log. |
| **3. Finalisasi & Penerbitan Sertifikat** | `finalize` / `auction-sync` -> `GET /api/auctions/[id]/certificate` | Data lelang, pemenang, hash komitmen, `canonicalPayload`, `signature`, `keyId`, `publicKeyPem` | Hanya lelang `COMPLETED` yang sudah ditandatangani Ed25519 yang menerbitkan sertifikat; field privat di-whitelist ketat agar tidak pernah ikut terekspos. |
| **4. Verifikasi Publik** | `/verify-certificate` -> `POST /api/crypto/verify` | `domain`, `keyId`, `signature`, `payload`, `canonicalPayload` | Validasi input Zod, deteksi ketidaksesuaian `payload` vs `canonicalPayload` (`TAMPERED`), verifikasi Ed25519 *fail-closed* terhadap status kunci registry, pencatatan `AUCTION_CERTIFICATE_VERIFIED`. |
| **5. Rotasi & Pencabutan Kunci** | Admin UI -> `POST /api/admin/keys/rotate` & `/revoke` | Permintaan rotasi atau `{ reason }` | Wajib sesi admin (`role === "admin" \|\| "ADMIN"`), validasi alasan pencabutan dengan Zod, transaksi atomik Prisma saat rotasi, pencatatan `AuditLog`. |

---

### A3. Ringkasan 7 Skenario Uji Bagian A

Script pengujian: `tests/crypto/public-key-mainflow.test.ts` (menggunakan data sintetis & kunci ephemeral di memori).

**Perintah menjalankan:**
```bash
npm run test:tugas3
# atau khusus Bagian A:
npx vitest run tests/crypto/public-key-mainflow.test.ts
```

| No | Skenario Uji | Kategori | Kondisi Masukan Uji | Ekspektasi & Perilaku Sistem | Status |
|:--:|---|:---:|---|---|:---:|
| **1** | Generate keypair Ed25519 + sign & verify `BID_COMMIT_RECEIPT` | **POSITIF** | Keypair Ed25519 ephemeral + payload resi commit sintetis | Menghasilkan SPKI/PKCS#8 PEM + fingerprint SHA-256 64 hex; signature valid diverifikasi (`true`). | **PASS** |
| **2** | Sign & verify `AUCTION_SETTLEMENT` (penetapan pemenang) | **POSITIF** | Payload penetapan pemenang sintetis domain `AUCTION_SETTLEMENT` | Signature Base64 64-byte terbentuk dan verifikasi mengembalikan `true`. | **PASS** |
| **3** | Canonical JSON tahan perbedaan urutan properti objek | **POSITIF** | Dua objek identik (termasuk nested object) dengan urutan key berbeda | `canonicalizeJson` menghasilkan string identik; signature dari objek A valid diverifikasi terhadap objek B (`true`). | **PASS** |
| **4** | Nominal bid / nama pemenang diubah setelah ditandatangani | **NEGATIF** | `winningBidAmount` ditambah 1 rupiah atau `winnerUsername` diganti | Verifikasi menolak secara *fail-closed* (`false`). | **PASS** |
| **5** | 1 karakter signature diubah | **NEGATIF** | Karakter pertama signature Ed25519 di-flip | Verifikasi menolak secara *fail-closed* (`false`). | **PASS** |
| **6** | Verifikasi dengan kunci publik berbeda | **NEGATIF** | Signature dari keypair #1 diverifikasi memakai public key keypair #2 | Verifikasi menolak secara *fail-closed* (`false`). | **PASS** |
| **7** | Signature kosong/malformed atau domain tidak cocok | **NEGATIF** | Domain diubah (`AUCTION_SETTLEMENT` vs `BID_COMMIT_RECEIPT`), signature kosong, bukan Base64, panjang salah, atau PEM cacat | Seluruh kasus ditolak *fail-closed* (`false`) tanpa exception tak tertangani. | **PASS** |

---

## BAGIAN B — Fitur Sertifikat Digital Pemenang & Manajemen Siklus Hidup Kunci (50 Poin)

### B1. Rancangan Fitur Berdasarkan Kebutuhan Nyata Pengguna

Pada ekosistem lelang parfum langka bernilai puluhan hingga ratusan juta rupiah (*Riggisa Parfume Secrète*), pengguna menghadapi dua kebutuhan nyata pasca-lelang:

1. **Bukti Keaslian Kepemilikan & Pemenang yang Dapat Diverifikasi Pihak Ketiga (Sertifikat Digital Pemenang):**
   - Pemenang lelang sering perlu membuktikan kepada kolektor lain, pihak asuransi, atau rumah kurasi bahwa botol parfum langka tersebut memang dimenangkan secara sah pada lelang resmi tanpa manipulasi nominal maupun rekayasa pemenang, *tanpa* membuka data rahasia penawar lain.
   - **Solusi:** Endpoint `GET /api/auctions/[id]/certificate` menerbitkan file JSON Sertifikat Keaslian Pemenang yang ditandatangani Ed25519 oleh server. Siapa pun dapat memverifikasi file tersebut secara mandiri melalui halaman publik `/verify-certificate` (unggah `.json`, tempel JSON, atau muat dari ID lelang) untuk mendapatkan status `VALID` (`ACTIVE`/`ROTATED`) atau `DITOLAK` (`TAMPERED`/`KEY_REVOKED`/`INVALID_SIGNATURE`/`KEY_NOT_FOUND`).
2. **Kontrol Operasional Keamanan Kunci Jangka Panjang (Manajemen Siklus Hidup Kunci):**
   - Kunci kriptografi tidak boleh bersifat abadi tanpa mekanisme rotasi berkala maupun pencabutan darurat bila terjadi indikasi kebocoran server.
   - **Solusi:** Dashboard Kurator (`/admin` tab **Manajemen Kunci**) menyediakan tampilan registry kunci (`keyId`, `status`, `fingerprintSha256`, riwayat waktu), tombol **Rotasi Kunci** (mengaktifkan kunci Ed25519 baru sambil mempertahankan kunci lama berstatus `ROTATED` agar sertifikat historis tetap dapat diverifikasi), serta tombol **Cabut Kunci** dengan alasan wajib (status `REVOKED` yang langsung memblokir verifikasi secara *fail-closed*).

---

### B2. Perbandingan Alternatif Desain

#### 1. Perbandingan 3 Alternatif Algoritma Kunci Publik

| Aspek | **Ed25519 (Dipilih)** | **ECDSA P-256 (secp256r1)** | **RSA-PSS 2048** |
|---|---|---|---|
| **Ukuran Kunci & Signature** | Public key 32 byte, signature 64 byte (sangat ringkas untuk JSON & DB). | Public key 64 byte, signature ~64–72 byte (ASN.1 DER). | Public key 256 byte, signature 256 byte (lebih besar 4x untuk JSON sertifikat). |
| **Keamanan Nonce Signing** | **Deterministik** (RFC 8032): kebal terhadap kebocoran kunci privat akibat nonce RNG lemah/berulang. | Nonce acak per tanda tangan; kebocoran/pengulangan nonce (`k`) langsung membocorkan kunci privat (kecuali memakai RFC 6979). | Memakai salt acak PSS, aman terhadap serangan padding PKCS#1 v1.5 namun kompleksitas parameter lebih tinggi. |
| **Performa & Dukungan Native** | Sangat cepat untuk keygen, sign, dan verify; tersedia native di `node:crypto` (OpenSSL) tanpa dependensi pihak ketiga. | Cepat dan didukung luas (WebCrypto, HSM, TLS). | Verifikasi cepat, tetapi pembangkitan kunci & penandatanganan jauh lebih lambat. |
| **Kelebihan Utama** | Aman *by default*, bebas parameter kurva ambigu, resisten *side-channel*, ukuran ringkas. | Standar FIPS/NIST yang kompatibel dengan sistem enterprise lama. | Sangat dikenal luas dan kompatibel dengan PKI X.509 klasik. |
| **Kekurangan / Risiko** | Belum didukung pada beberapa HSM legacy lama; tidak dipakai untuk enkripsi langsung (khusus signing). | Rawan bug implementasi RNG/malleability signature jika tidak ditangani ekstra hati-hati. | Kunci dan tanda tangan besar; overhead CPU tinggi saat rotasi/signing intensif. |

- **Alasan Pemilihan Ed25519:** Ed25519 memberikan tingkat keamanan modern ~128-bit dengan penandatanganan deterministik (menghilangkan risiko katastrofik *nonce reuse* pada ECDSA), ukuran tanda tangan ringkas untuk resi bid & sertifikat JSON, serta dukungan native langsung di `node:crypto` tanpa pustaka eksternal.
- **Batasan:** Ed25519 dirancang khusus untuk tanda tangan digital (bukan enkripsi kunci publik) dan belum tahan terhadap komputer kuantum skala besar (*post-quantum*), sehingga arsitektur `CryptoKey` menyimpan kolom `algorithm` agar migrasi algoritma di masa depan tetap dimungkinkan.

#### 2. Perbandingan 3 Alternatif Manajemen & Penyimpanan Kunci

| Aspek | **Envelope Encryption AES-256-GCM + PostgreSQL Registry (Dipilih)** | **File PEM Statis di Filesystem Server** | **External Cloud KMS / HSM (AWS KMS, GCP KMS, Vault)** |
|---|---|---|---|
| **Kelebihan** | Kunci privat tidak pernah disimpan plaintext; mendukung multi-key (`ACTIVE`/`ROTATED`/`REVOKED`), rotasi atomik via transaksi DB, audit trail terintegrasi, dan dapat diuji lokal/offline tanpa vendor cloud. | Paling sederhana untuk prototipe awal; tidak memerlukan tabel DB tambahan. | Isolasi hardware (HSM/FIPS 140-3): kunci privat tidak pernah meninggalkan modul KMS bahkan saat proses signing. |
| **Kekurangan** | Kunci privat sementara berada di memori proses Node.js saat operasi signing; keamanan envelope bergantung pada kerahasiaan `ENCRYPTION_SECRET`. | Sangat sulit melakukan rotasi/pencabutan terdistribusi; rawan terbaca jika direktori server/backup bocor dalam bentuk plaintext; tidak punya status historis. | Memerlukan biaya layanan cloud, kredensial/jaringan eksternal, serta latensi network pada setiap operasi sign/verify; tidak praktis untuk lingkungan praktikum lokal mandiri. |

- **Alasan Pemilihan Envelope AES-256-GCM + DB Registry:** Memanfaatkan kembali fondasi AEAD AES-256-GCM yang telah teruji pada Tugas 2 (`lib/crypto.ts`) dengan pengikatan konteks AAD `keyId:<keyId>|purpose:<purpose>`, menyediakan siklus hidup kunci lengkap (`ACTIVE`/`ROTATED`/`REVOKED`) yang konsisten secara transaksional di PostgreSQL, sekaligus tetap 100% mandiri untuk pengembangan lokal dan pengujian otomatis (dengan opsi in-memory store).
- **Batasan:** Karena KEK (`ENCRYPTION_SECRET`) berada di environment aplikasi yang sama, kompromi total pada host aplikasi + database secara bersamaan tetap berisiko. Untuk skala produksi finansial, antarmuka `KeyStore` / `lib/key-manager.ts` dapat diganti backend-nya ke Cloud KMS/HSM tanpa mengubah alur aplikasi.

---

### B3. Implementasi Fitur & Pengelolaan Siklus Hidup Kunci

1. **Pembangkitan Kunci (`generateAndStoreKey` & `ensureActiveSigningKey` di `lib/key-manager.ts`):**
   - Menghasilkan pasangan kunci Ed25519 via `generateEd25519KeyPair()` dengan `keyId` unik berformat `riggisa-ed25519-YYYYMMDD-<12hex>` dan `fingerprintSha256` dari SPKI DER.
2. **Penyimpanan Terenkripsi (Envelope Encryption):**
   - Private key PKCS#8 PEM **tidak pernah disimpan plaintext**. Ia dibungkus memakai `encryptAEAD(privateKeyPem, "keyId:<keyId>|purpose:<purpose>")` dari `lib/crypto.ts` (AES-256-GCM, IV 96-bit acak, Tag 128-bit) lalu disimpan sebagai JSON string di `CryptoKey.privateKeyEnvelope`.
   - Seluruh API publik maupun admin (`GET /api/crypto/public-keys`, `GET /api/admin/keys`, `GET /api/auctions/[id]/certificate`) memetakan field publik secara eksplisit dan tidak pernah menyertakan `privateKeyEnvelope`.
3. **Rotasi Kunci (`rotateSigningKey` & `POST /api/admin/keys/rotate`):**
   - Berjalan atomik di dalam `prisma.$transaction()`: seluruh kunci `ACTIVE` pada `purpose` terkait diubah menjadi `ROTATED` (mencatat `rotatedAt`), lalu kunci Ed25519 baru disimpan dengan status `ACTIVE`, dan event `CRYPTO_KEY_ROTATED` dicatat di `AuditLog`.
   - Kunci `ROTATED` tidak dipakai lagi untuk penandatanganan baru, tetapi tetap diizinkan memverifikasi sertifikat historis.
4. **Pencabutan Kunci (`revokeSigningKey` & `POST /api/admin/keys/[keyId]/revoke`):**
   - Hanya dapat dipanggil admin (`role === "admin" || role === "ADMIN"`) dengan validasi Zod pada `reason` (minimal 5 karakter, maksimal 500 karakter).
   - Mengubah status kunci menjadi `REVOKED` (mencatat `revokedAt` & `revocationReason`) dan menulis log `CRYPTO_KEY_REVOKED` (severity `WARN`).
   - Pada `verifyWithKeyRegistry()`, kunci berstatus `REVOKED` langsung ditolak *fail-closed* dengan kode `KEY_REVOKED`, dan kunci tak dikenal ditolak dengan `KEY_NOT_FOUND`.

**Penunjuk Berkas Bagian B:**
- Skema & Migrasi: `prisma/schema.prisma`, `prisma/migrations/20261221230655_add_public_key_and_key_management/migration.sql`
- Manajemen Kunci & Audit: `lib/key-manager.ts`, `lib/audit.ts`
- API Sertifikat & Admin Kunci: `app/api/auctions/[id]/certificate/route.ts`, `app/api/admin/keys/route.ts`, `app/api/admin/keys/rotate/route.ts`, `app/api/admin/keys/[keyId]/revoke/route.ts`
- Halaman & Komponen UI: `app/verify-certificate/page.tsx`, `components/Navbar.tsx`, `components/AdminSidebar.tsx`, `app/admin/page.tsx`

---

### B4. Ringkasan 6 Skenario Uji Bagian B

Script pengujian: `tests/crypto/key-management-feature.test.ts` (menggunakan `createInMemoryKeyStore()`, data sintetis, dan master secret CSPRNG ephemeral).

**Perintah menjalankan:**
```bash
npm run test:tugas3
# atau khusus Bagian B:
npx vitest run tests/crypto/key-management-feature.test.ts
```

| No | Skenario Uji | Kategori | Kondisi Masukan Uji | Ekspektasi & Perilaku Sistem | Status |
|:--:|---|:---:|---|---|:---:|
| **1** | Pembungkusan private key dengan AEAD AES-256-GCM | **POSITIF** | `generateAndStoreKey` dengan store in-memory & ephemeral secret | Return publik tidak mengandung `privateKeyEnvelope`; nilai di store bukan plaintext PEM, memiliki IV 24 hex, Tag 32 hex, AAD `keyId:<id>\|purpose:AUCTION_SIGNING`, dan berhasil didekripsi kembali dengan AAD yang tepat. | **PASS** |
| **2** | Penerbitan & verifikasi Sertifikat Pemenang dengan kunci `ACTIVE` | **POSITIF** | Payload sertifikat pemenang sintetis ditandatangani via `signWithActiveKey` lalu diverifikasi via `verifyWithKeyRegistry` | Verifikasi mengembalikan `{ valid: true, keyStatus: "ACTIVE", algorithm: "Ed25519" }`. | **PASS** |
| **3** | Rotasi kunci (`ACTIVE` -> `ROTATED`) | **POSITIF** | Sertifikat #1 ditandatangani sebelum rotasi -> panggil `rotateSigningKey()` -> tanda tangani sertifikat #2 | Sertifikat #1 tetap `valid: true` dengan `keyStatus: "ROTATED"`; sertifikat #2 memakai `keyId` baru dengan `keyStatus: "ACTIVE"`. | **PASS** |
| **4** | Pencabutan kunci (`REVOKED`) & key tidak ditemukan | **NEGATIF** | Panggil `revokeSigningKey()` dengan alasan lalu verifikasi ulang sertifikat + uji `keyId` tidak dikenal | Verifikasi kunci tercabut ditolak *fail-closed* (`valid: false`, `reason: "KEY_REVOKED"`); `keyId` asing ditolak (`reason: "KEY_NOT_FOUND"`). | **PASS** |
| **5** | Isi sertifikat dimanipulasi (*tampering*) | **NEGATIF** | `winningBidAmount` atau `winnerUsername` diubah pasca penandatanganan | Verifikasi ditolak *fail-closed* (`valid: false`, `reason: "INVALID_SIGNATURE"`). | **PASS** |
| **6** | Envelope private key / AAD dimodifikasi | **NEGATIF** | Dekripsi envelope dengan AAD keyId lain, serta bit-flip pada `ciphertext` di `privateKeyEnvelope` saat `signWithActiveKey` | Keduanya melempar exception *fail-closed* (`/Fail-Closed/`). | **PASS** |
