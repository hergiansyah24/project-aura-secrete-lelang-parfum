# Matriks Keterlacakan & Kontrak Integrasi Lintas Mata Kuliah (`v1.0`)

**Proyek:** Riggisa Parfume Secrète (`lelang-parfume`)  
**Rujukan Baseline:** [docs/kebutuhan.md](./kebutuhan.md)  
**Rujukan Desain Kriptografi:** [KEPUTUSAN.md](../KEPUTUSAN.md)  
**Rujukan Kebijakan Keamanan:** [docs/keamanan.md](./keamanan.md)

---

## 1. Matriks Keterlacakan Kebutuhan Fungsional (`FR-01` s.d. `FR-14`)

| ID | Fitur | Komponen / Matkul | Berkas Implementasi | Endpoint / UI | Bukti Pengujian Otomatis / Evaluasi |
|---|---|---|---|---|---|
| **FR-01** | Katalog Lelang Publik, Filter & Paginasi | PAW | `lib/services/auctions.ts`, `schema/auction.ts`, `app/api/v1/auctions/route.ts`, `app/katalog/page.tsx` | `GET /api/v1/auctions`, `/katalog` | `schema/auction.test.ts` (26 tes), `schema/validation.test.ts` (21 tes), `tests/api/auctions.test.ts` |
| **FR-02** | Detail Lelang, Piramida Aroma & Countdown | PAW | `app/api/auctions/[id]/route.ts`, `app/auctions/[id]/page.tsx`, `components/CountdownTimer.tsx` | `GET /api/auctions/[id]`, `/auctions/[id]` | `npm run build` (prerender `/auctions/[id]`), `tests/api/auctions-id.test.ts`, uji manual detail |
| **FR-03** | Integrasi Cuaca Open-Meteo & Fallback | PAW | `lib/eksternal/cuaca.ts`, `app/api/v1/cuaca/route.ts`, `components/KartuCuaca.tsx` | `GET /api/v1/cuaca`, `/katalog` | `tests/eksternal/cuaca.test.ts` (4 tes), `tests/api/cuaca.test.ts` (2 tes) |
| **FR-04** | Autentikasi Better Auth & Proteksi Injeksi Peran | PAW, KKS | `lib/auth.ts`, `app/(auth)/actions.ts`, `app/(auth)/masuk/page.tsx`, `app/(auth)/daftar/page.tsx`, `app/api/auth/[...all]/route.ts` | `/masuk`, `/daftar`, `/api/auth/*` | `e2e/auth.setup.ts` (login 3 akun `@uji.local`), `docs/keamanan.md` (SEC-08) |
| **FR-05** | Dasbor Pengguna & Kontrol Kepemilikan (Anti-IDOR) | PAW, KKS | `proxy.ts`, `lib/dal.ts`, `lib/layanan/item.ts`, `app/dasbor/actions.ts`, `app/dasbor/page.tsx`, `app/api/v1/auctions/[id]/route.ts` | `/dasbor`, `POST/PATCH/DELETE /api/v1/auctions*` | `app/dasbor/actions.test.ts` (8 tes + Uji Merah 1), `tests/integrasi/dal-item.test.ts` (4 tes + Uji Merah 2), `e2e/item.spec.ts`, `e2e/akses.spec.ts`, `tests/api/item-idor.test.ts` |
| **FR-06** | Commit Sealed-Bid SHA-256 & Resi Ed25519 | PAW, Kriptografi | `lib/client-crypto.ts`, `lib/public-key-crypto.ts`, `lib/key-manager.ts`, `app/api/bids/commit/route.ts`, `components/CommitBidModal.tsx` | `POST /api/bids/commit`, modal Commit di `/auctions/[id]` | `tests/crypto/public-key-mainflow.test.ts` (skenario 1, 3, 5, 7), `tests/crypto.test.ts` (6 tes) |
| **FR-07** | Reveal Penawaran & Anti-Fraud Flagging | PAW, Kriptografi, KKS | `lib/crypto.ts`, `app/api/bids/reveal/route.ts`, `components/RevealBidModal.tsx`, `lib/audit.ts` | `POST /api/bids/reveal`, modal Reveal di `/auctions/[id]` | `tests/crypto.test.ts` (`verifyCommitmentHash` constant-time), log `BID_REVEAL_FRAUD` & status `TAMPERED_REJECTED` |
| **FR-08** | Finalisasi Manual/Otomatis & Settlement Ed25519 | PAW, Kriptografi | `app/api/auctions/[id]/finalize/route.ts`, `lib/auction-sync.ts`, `lib/key-manager.ts`, `lib/public-key-crypto.ts` | `POST /api/auctions/[id]/finalize`, sinkronisasi otomatis | `tests/crypto/public-key-mainflow.test.ts` (skenario 2, 4, 6), `tests/crypto/key-management-feature.test.ts` (skenario 2, 5) |
| **FR-09** | Sertifikat Digital Pemenang & Verifikasi Publik | PAW, Kriptografi | `app/api/auctions/[id]/certificate/route.ts`, `app/api/crypto/public-keys/route.ts`, `app/api/crypto/verify/route.ts`, `app/verify-certificate/page.tsx`, `components/VerifyProofModal.tsx`, `components/Navbar.tsx` | `GET /api/auctions/[id]/certificate`, `GET /api/crypto/public-keys`, `POST /api/crypto/verify`, `/verify-certificate` | `tests/crypto/key-management-feature.test.ts` (skenario 2, 3, 4, 5), `npm run build` (prerender `/verify-certificate`) |
| **FR-10** | Manajemen Siklus Hidup Kunci Admin | PAW, Kriptografi, KKS | `prisma/schema.prisma` (`CryptoKey`), `lib/key-manager.ts`, `app/api/admin/keys/route.ts`, `app/api/admin/keys/rotate/route.ts`, `app/api/admin/keys/[keyId]/revoke/route.ts`, `app/admin/page.tsx`, `components/AdminSidebar.tsx` | `GET /api/admin/keys`, `POST /api/admin/keys/rotate`, `POST /api/admin/keys/[keyId]/revoke`, `/admin` tab Manajemen Kunci | `tests/crypto/key-management-feature.test.ts` (6/6 PASS: AEAD envelope, ACTIVE, ROTATED, REVOKED fail-closed, tampered envelope) |
| **FR-11** | RESTful API v1, Zod Strict & RFC 9457 | PAW, KKS | `schema/auction.ts`, `schema/common.ts`, `lib/api/problem.ts`, `lib/api/auction.ts`, `app/api/v1/*`, `docs/api/openapi.yaml` | `/api/v1/auctions`, `/api/v1/auctions/[id]`, `/api/v1/auctions/[id]/bids`, `/api/v1/cuaca`, `/api/v1/pengguna` | `schema/auction.test.ts` (26/26 PASS), `schema/validation.test.ts` (21/21 PASS), validasi YAML `docs/api/openapi.yaml` |
| **FR-12** | RBAC Admin, Pengguna & Audit Trail | PAW, KKS | `lib/otorisasi.ts`, `lib/audit.ts`, `app/api/v1/pengguna/route.ts`, `app/api/admin/*`, `app/admin/page.tsx` | `GET /api/v1/pengguna`, `/admin` | `lib/otorisasi.test.ts` (13/13 PASS), `tests/otorisasi/otorisasi.test.ts` (4/4 PASS), `e2e/akses.spec.ts` (`403` untuk `pengguna1`, `200` untuk `admin`) |
| **FR-13** | Enkripsi AEAD AES-256-GCM PII & Envelope | Kriptografi, KKS | `lib/crypto.ts`, `lib/key-manager.ts`, `app/api/auth/me/route.ts`, `app/api/admin/users/route.ts` | Internal enkripsi/dekripsi profil & `CryptoKey.privateKeyEnvelope` | `tests/aead-integrity.test.ts` (6/6 PASS), `tests/crypto.test.ts` (6/6 PASS), `tests/crypto/key-management-feature.test.ts` (skenario 1 & 6) |
| **FR-14** | Security Headers/CSP, Rate Limit & Security Log | PAW, KKS | `next.config.ts`, `lib/rate-limiter.ts`, `lib/log-keamanan.ts`, `lib/auth.ts`, `scripts/cek-header.mjs`, `Dockerfile`, `compose.yaml` | Global header `/(.*)`, login & bid rate limit, JSON log stdout | `scripts/cek-header.mjs`, `tests/container-security.test.ts`, `.github/workflows/container-security.yml`, `docs/bukti_modul_11/*` |

---

## 2. Matriks Keterlacakan Kebutuhan Non-Fungsional (`NFR-01` s.d. `NFR-04`)

| ID | Kategori | Target Terukur | Komponen Terkait | Bukti Verifikasi / Rencana Evaluasi v1.0 |
|---|---|---|---|---|
| **NFR-01** | Performa | LCP <= 2,5 s, INP <= 200 ms, CLS <= 0,1 | `next.config.ts` (`cacheComponents`, `partialPrefetching`), `lib/services/auctions.ts`, `app/layout.tsx` (`next/font`) | Pengukuran Lighthouse pada URL produksi Vercel (didokumentasikan di evaluasi akhir v1.0) |
| **NFR-02** | Usability | Skor SUS versi Indonesia >= 70 | `components/Navbar.tsx`, `app/dasbor/page.tsx`, `app/auctions/[id]/page.tsx`, `app/verify-certificate/page.tsx` | Kuesioner SUS versi Indonesia >= 5 responden (didokumentasikan di evaluasi akhir v1.0) |
| **NFR-03** | Keamanan | OWASP Top 10:2025, 0 high/critical audit, 0 secret/PII | `docs/keamanan.md`, `.github/dependabot.yml`, `.gitignore`, `tests/container-security.test.ts` | `docs/bukti_modul_12/audit-modul-12.txt` (`exit 0`), `e2e/akses.spec.ts` (`401`/`403`/`404`), audit regex secret/PII |
| **NFR-04** | Ketersediaan & CI/CD | HTTPS Vercel + Neon PostgreSQL, CI hijau 100% | `.github/workflows/ci.yml`, `.github/workflows/container-security.yml`, `package.json`, `prisma/migrations/*` | `.github/workflows/ci.yml` (`lint`, `tsc`, `test:unit`, `test:integrasi`, `test:tugas3`, `crypto`, `aead`, `build`), `docs/bukti_modul_12/playwright-report-modul-12.png` |

---

## 3. Kontrak Integrasi Lintas Mata Kuliah

### 3.1 Kontrak PAW <-> Kriptografi
- **Antarmuka Penandatanganan (`lib/key-manager.ts` & `lib/public-key-crypto.ts`)**:
  - Route Handler `POST /api/bids/commit` memanggil `signWithActiveKey("BID_COMMIT_RECEIPT", commitReceiptPayload, { actor })` untuk menyimpan `commitSignature`, `commitKeyId`, `commitSignedPayload` pada tabel `bids` dan mengembalikan `signedReceipt` ke `CommitBidModal`.
  - `POST /api/auctions/[id]/finalize` dan `lib/auction-sync.ts` memanggil `signWithActiveKey("AUCTION_SETTLEMENT", settlementPayload)` untuk menyimpan bukti penetapan pemenang pada tabel `auctions`.
- **Antarmuka Pembungkusan Kunci Privat (`lib/key-manager.ts` -> `lib/crypto.ts`)**:
  - Setiap pembuatan/rotasi kunci Ed25519 membungkus PKCS#8 private key memakai `encryptAEAD(privateKeyPem, "keyId:<keyId>|purpose:<purpose>")` (AES-256-GCM) sebelum disimpan ke `crypto_keys.private_key_envelope`, dan hanya dibuka sementara di memori via `decryptAEAD` saat operasi signing berlangsung.
- **Antarmuka Verifikasi Publik (`/verify-certificate` & `VerifyProofModal` -> `/api/crypto/*`)**:
  - `GET /api/auctions/[id]/certificate` menyusun sertifikat JSON dari data `Auction` + `Bid` + `CryptoKey` (hanya kolom publik).
  - `POST /api/crypto/verify` memanggil `verifyWithKeyRegistry()` secara *fail-closed* (`ACTIVE`/`ROTATED` diizinkan; `REVOKED` -> `KEY_REVOKED`; asing -> `KEY_NOT_FOUND`; payload/signature rusak -> `TAMPERED`/`INVALID_SIGNATURE`) dan mencatat event `AUCTION_CERTIFICATE_VERIFIED`.

### 3.2 Kontrak PAW <-> Keamanan Komputasi dan Siber (KKS)
- **Otorisasi Berlapis (Defense-in-Depth)**:
  - `proxy.ts` melakukan pengalihan optimistik `/dasbor` -> `/masuk` bila cookie sesi Better Auth tidak ada.
  - `lib/dal.ts` (`ambilSesi`, `sesiWajib`, `sesiAdminWajib`) memvalidasi sesi nyata pada setiap Server Component, Server Action (`app/dasbor/actions.ts`), dan Route Handler (`/api/v1/*`).
  - `lib/otorisasi.ts` menegakkan matriks RBAC *deny-by-default* (`boleh`) serta filter kepemilikan (`cakupanItem`) yang dikonsumsi `lib/layanan/item.ts` dan `app/api/v1/auctions/[id]/route.ts`.
- **Hardening HTTP, Rate Limiting & Observabilitas**:
  - `next.config.ts` menerapkan `poweredByHeader: false`, CSP, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, dan `Permissions-Policy`.
  - `lib/auth.ts` (Better Auth rate limit `/sign-in/email`: 5/menit) dan `lib/rate-limiter.ts` (`/api/bids/commit` & `/reveal`: 10/menit) mencegah brute-force dan spam.
  - `lib/log-keamanan.ts` (`server-only`) mencatat kejadian `login_gagal` (dengan `samarkanEmail`) dan `akses_ditolak` dalam format JSON satu baris aman dari log injection.
- **Container & Supply Chain Hardening**:
  - `Dockerfile` (multi-stage Node 22 Alpine, non-root `nextjs` UID 1001, `HEALTHCHECK`), `compose.yaml` (`cap_drop: ALL`, `no-new-privileges:true`, `read_only: true`, internal network), `.github/workflows/container-security.yml` (Trivy + Syft SBOM), dan `.github/dependabot.yml`.

---

## 4. Diagram Arsitektur Integrasi Lintas Mata Kuliah

```mermaid
flowchart TD
    subgraph ClientZone["Zona Klien (Browser)"]
        UI["Halaman & Komponen Next.js<br/>/katalog, /auctions, /dasbor, /admin, /verify-certificate"]
        ClientCrypto["Web Crypto API<br/>lib/client-crypto.ts (SHA-256 + Nonce 256-bit)"]
    end

    subgraph SecurityLayer["Lapisan Keamanan KKS (Next.js Server)"]
        Headers["next.config.ts<br/>CSP, Security Headers, Standalone"]
        Proxy["proxy.ts<br/>Proteksi Rute Optimistik /dasbor"]
        DAL["lib/dal.ts & lib/otorisasi.ts<br/>Better Auth Session, RBAC, cakupanItem"]
        SecLog["lib/log-keamanan.ts & lib/rate-limiter.ts<br/>Rate Limit + JSON Security Log"]
    end

    subgraph AppLayer["Lapisan Aplikasi PAW (Route Handlers & Actions)"]
        ApiV1["REST API v1 & Server Actions<br/>/api/v1/auctions, /api/v1/pengguna, app/dasbor/actions.ts"]
        BidFlow["Alur Sealed-Bid & Finalisasi<br/>/api/bids/commit, /reveal, /finalize, lib/auction-sync.ts"]
        CertApi["API Sertifikat & Kunci<br/>/api/auctions/id/certificate, /api/crypto/*, /api/admin/keys/*"]
        Weather["Integrasi Eksternal<br/>lib/eksternal/cuaca.ts -> Open-Meteo"]
    end

    subgraph CryptoLayer["Lapisan Kriptografi (node:crypto)"]
        PubKey["lib/public-key-crypto.ts<br/>Ed25519 + Canonical JSON + Domain Prefix"]
        KeyMgr["lib/key-manager.ts<br/>ACTIVE / ROTATED / REVOKED + Fail-Closed Verify"]
        Aead["lib/crypto.ts<br/>AES-256-GCM AEAD (PII & Private Key Envelope)"]
    end

    subgraph DataInfra["Persistensi & DevSecOps"]
        DB[("PostgreSQL / Neon<br/>users, auctions, bids, crypto_keys, audit_logs")]
        CI["CI & Hardening<br/>ci.yml, container-security.yml, dependabot.yml"]
    end

    UI -->|"Hitung Hash Lokal"| ClientCrypto
    UI -->|"HTTPS Request"| Headers
    Headers --> Proxy
    Proxy --> DAL
    DAL --> ApiV1
    DAL --> BidFlow
    DAL --> CertApi
    ApiV1 --> SecLog
    BidFlow --> SecLog
    ApiV1 --> Weather
    BidFlow -->|"Sign Commit & Settlement"| KeyMgr
    CertApi -->|"Verify / Rotate / Revoke"| KeyMgr
    KeyMgr -->|"Ed25519 Sign & Verify"| PubKey
    KeyMgr -->|"Wrap & Unwrap Envelope AAD"| Aead
    ApiV1 -->|"Prisma Parameterized Queries"| DB
    BidFlow -->|"Simpan Bid & Settlement"| DB
    KeyMgr <-->|"Registry CryptoKey"| DB
    SecLog -.->|"Audit & Security Events"| DB
    CI -.->|"Lint, Test, Build, Trivy, SBOM"| AppLayer
```
