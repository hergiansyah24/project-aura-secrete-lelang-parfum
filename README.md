# Riggisa parfume Secrète — Lelang Parfum Langka (`v0.3`)

## Deskripsi
**Riggisa parfume Secrète** (*Aura Secrète*) adalah aplikasi web full-stack lelang parfum langka berbasis mekanisme **sealed-bid auction** (penawaran tertutup). Pengguna mengirimkan *commitment* penawaran terenkripsi secara tertutup sebelum fase *reveal* dibuka, kemudian sistem memverifikasi keaslian penawaran dan menentukan pemenang secara transparan.

Pada rilis **Milestone 3 (`v0.3`)**, aplikasi ini dilengkapi dengan antarmuka **RESTful API v1** berstandar **RFC 9457 (*Problem Details*)**, integrasi layanan cuaca eksternal (*Open-Meteo*), autentikasi **Better Auth 1.x**, otorisasi berbasis peran (**RBAC**), serta kontrol kepemilikan data di sisi server.

---

## Fitur Utama
- **Mekanisme Sealed-Bid Auction**: Siklus lelang terstruktur (`COMMIT` $\rightarrow$ `REVEAL` $\rightarrow$ `COMPLETED`), *commitment* penawaran menggunakan SHA-256, verifikasi bukti kriptografi, serta finalisasi pemenang.
- **Katalog & Dasbor Terproteksi**: Katalog parfum publik dengan filter & paginasi, halaman detail lelang dengan *countdown timer*, serta halaman `/dasbor` untuk mengelola item lelang milik pengguna.
- **RESTful API v1 & OpenAPI**: Endpoint terstandar (`/api/v1/auctions`, `/api/v1/auctions/[id]`, `/api/v1/auctions/[id]/bids`, `/api/v1/cuaca`, `/api/v1/pengguna`) dengan validasi Zod, format error RFC 9457, dan dokumentasi `docs/api/openapi.yaml`.
- **Integrasi Layanan Eksternal**: Menampilkan informasi suhu dan kondisi cuaca terkini secara *real-time* dari Open-Meteo melalui proxy server-side (`GET /api/v1/cuaca`) lengkap dengan penanganan *timeout* dan *UI error/loading states*.
- **Autentikasi & Otorisasi Berlapis (RBAC & DAL)**:
  - Autentikasi menggunakan **Better Auth (`better-auth@1.7.30`)** dengan peran `PENGGUNA` dan `ADMIN` (serta kompatibilitas sesi JWT legacy).
  - Pengalihan optimistik melalui `proxy.ts`, verifikasi sesi server melalui Data Access Layer (`lib/dal.ts`), dan penegakan kontrol kepemilikan (`userId`) untuk mencegah celah IDOR.
- **Kriptografi Data Sensitif**: Perlindungan atribut profil sensitif menggunakan enkripsi terautentikasi **AES-256-GCM** dengan *Additional Authenticated Data* (AAD) dan validasi *fail-closed*.

---

## Arsitektur & Tech Stack
- **Frontend**: Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS, Lucide React
- **Backend & API**: Next.js Route Handlers, Server Actions, Zod Validation, RFC 9457 Problem Details
- **Database & ORM**: PostgreSQL, Prisma 7 (`@prisma/adapter-pg`)
- **Autentikasi & Keamanan**: Better Auth (`better-auth@1.7.30`), `jose` (JWT legacy), SHA-256, AES-256-GCM
- **Pengujian Otomatis**: Vitest (`vitest@5.1.2`)
- **Dokumentasi**: OpenAPI 3.1 (`docs/api/openapi.yaml`), Kebijakan Keamanan (`docs/keamanan.md`)

---

## Struktur Proyek
```text
├── app/
│   ├── (auth)/              # Halaman & Server Actions masuk/daftar (Better Auth)
│   ├── api/auth/[...all]/   # Route Handler Better Auth
│   ├── api/v1/              # Endpoint RESTful API v1 (auctions, bids, cuaca, pengguna)
│   ├── auctions/[id]/       # Halaman detail lelang & error boundary
│   ├── dasbor/              # Dasbor pengguna terproteksi & mutasi item
│   └── katalog/             # Katalog lelang publik dengan loading & error states
├── components/              # Komponen antarmuka (Navbar, KartuCuaca, Modal Bid, dll.)
├── docs/
│   ├── api/openapi.yaml     # Spesifikasi OpenAPI 3.1
│   ├── keamanan.md          # Matriks RBAC, analisis OWASP Top 10:2025 & laporan uji
│   └── praktikum/           # Laporan teknis modul praktikum
├── lib/
│   ├── api/                 # Helper respons API & RFC 9457 Problem Details
│   ├── eksternal/           # Klien integrasi layanan cuaca Open-Meteo
│   ├── layanan/             # Layanan data item dengan filter kepemilikan
│   ├── auth.ts              # Konfigurasi Better Auth & JWT legacy
│   ├── crypto.ts            # Implementasi SHA-256 & AES-256-GCM
│   ├── dal.ts               # Data Access Layer (ambilSesi & sesiWajib)
│   └── otorisasi.ts         # Matriks izin RBAC & cakupan kepemilikan
├── prisma/
│   ├── schema.prisma        # Skema model database PostgreSQL
│   └── jadikan-admin.ts     # Skrip CLI promosi peran pengguna menjadi ADMIN
├── proxy.ts                 # Middleware/Proxy optimistik proteksi rute
└── tests/                   # Suite pengujian otomatis Vitest (API, Server Actions, RBAC)
