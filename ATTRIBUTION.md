# Atribusi Pihak Ketiga — Riggisa Parfume Secrète (`lelang-parfume`)

Dokumen ini mencatat seluruh pustaka perangkat lunak, runtime, layanan eksternal, font, dan aset media pihak ketiga yang digunakan pada proyek **Riggisa Parfume Secrète** (`v1.0`) beserta sumber dan lisensinya.

---

## 1. Dependensi Produksi (`dependencies` pada `package.json`)

| Komponen / Paket | Peran dalam Aplikasi | Sumber / Pemelihara | Lisensi |
|---|---|---|---|
| **Next.js** (`next`) | Framework full-stack React (App Router, Route Handlers, Server Actions, Cache Components) | Vercel — https://nextjs.org | MIT |
| **React & React DOM** (`react`, `react-dom`) | Pustaka antarmuka komponen dan rendering | Meta Platforms, Inc. — https://react.dev | MIT |
| **Prisma Client & PostgreSQL Adapter** (`@prisma/client`, `@prisma/adapter-pg`) | ORM type-safe dan adapter koneksi PostgreSQL (lokal & Neon) | Prisma Data, Inc. — https://www.prisma.io | Apache-2.0 |
| **node-postgres** (`pg`) | Driver PostgreSQL untuk Node.js | Brian Carlson — https://node-postgres.com | MIT |
| **Better Auth** (`better-auth`) | Framework autentikasi sesi, hashing `scrypt`, rate limiting, & adapter Prisma | Better Auth — https://www.better-auth.com | MIT |
| **Zod** (`zod`) | Validasi skema payload API, form, dan query secara type-safe (`z.strictObject`) | Colin McDonnell — https://zod.dev | MIT |
| **jose** (`jose`) | Implementasi JWT/JWS (HS256) untuk kompatibilitas sesi legacy | Filip Skokan — https://github.com/panva/jose | MIT |
| **bcryptjs** (`bcryptjs`) | Hashing kata sandi bcrypt untuk kompatibilitas akun seed/legacy | Daniel Wirtz — https://github.com/dcodeIO/bcrypt.js | MIT |
| **Lucide React** (`lucide-react`) | Paket ikon SVG antarmuka pengguna | Lucide Contributors — https://lucide.dev | ISC |
| **dotenv** (`dotenv`) | Pemuatan variabel lingkungan dari berkas `.env*` | Scott Motte — https://github.com/motdotla/dotenv | BSD-2-Clause |
| **server-only** (`server-only`) | Penjaga impor agar modul server (DAL, log keamanan, layanan) tidak bocor ke bundle klien | Meta Platforms, Inc. — https://www.npmjs.com/package/server-only | MIT |

---

## 2. Dependensi Pengembangan, Build & Pengujian (`devDependencies` pada `package.json`)

| Komponen / Paket | Peran dalam Proyek | Sumber / Pemelihara | Lisensi |
|---|---|---|---|
| **TypeScript** (`typescript`) & `@types/*` (`@types/node`, `@types/react`, `@types/react-dom`, `@types/pg`, `@types/bcryptjs`) | Pengecekan tipe statis dan definisi tipe DefinitelyTyped | Microsoft & DefinitelyTyped — https://www.typescriptlang.org | Apache-2.0 / MIT |
| **Tailwind CSS** (`tailwindcss`, `@tailwindcss/turbopack`) | Framework CSS utility-first untuk tata letak dan tema kraft-luxury | Tailwind Labs — https://tailwindcss.com | MIT |
| **Prisma CLI** (`prisma`) | Validasi skema, migrasi database, dan generasi Prisma Client | Prisma Data, Inc. — https://www.prisma.io | Apache-2.0 |
| **ESLint & eslint-config-next** (`eslint`, `eslint-config-next`) | Analisis statis kode JavaScript/TypeScript dan aturan praktik terbaik Next.js | OpenJS Foundation / Vercel — https://eslint.org | MIT |
| **Vitest & V8 Coverage** (`vitest`, `@vitest/coverage-v8`, `vite`, `@vitejs/plugin-react`, `vite-tsconfig-paths`) | Test runner unit & integrasi serta pelaporan cakupan kode v8 | Vitest & Vite Team — https://vitest.dev | MIT |
| **jsdom** (`jsdom`) | Simulasi lingkungan DOM untuk unit test di Node.js | jsdom Contributors — https://github.com/jsdom/jsdom | MIT |
| **Testing Library** (`@testing-library/react`, `@testing-library/dom`) | Utilitas pengujian komponen berbasis perilaku pengguna | Testing Library — https://testing-library.com | MIT |
| **Playwright** (`@playwright/test`) | Pengujian End-to-End (E2E) lintas browser Chromium nyata | Microsoft — https://playwright.dev | Apache-2.0 |
| **tsx** (`tsx`) | Eksekutor skrip TypeScript (`scripts/cek-db-uji.ts`, `prisma/seed-uji.ts`) | Hiroki Osame — https://tsx.is | MIT |
| **dotenv-cli** (`dotenv-cli`) | Pemanggil CLI dengan injeksi berkas `.env.test` terisolasi | Entropitor — https://github.com/entropitor/dotenv-cli | MIT |

---

## 3. Runtime & Infrastruktur

| Komponen / Layanan | Peran | Sumber | Lisensi / Ketentuan |
|---|---|---|---|
| **Node.js & modul bawaan `node:crypto`** | Runtime server dan implementasi standar kriptografi (SHA-256, AES-256-GCM, Ed25519, CSPRNG) berbasis OpenSSL | OpenJS Foundation — https://nodejs.org | MIT (Node.js) / Apache-2.0 (OpenSSL) |
| **PostgreSQL & Neon PostgreSQL** | Sistem manajemen basis data relasional (lokal & cloud serverless) | PostgreSQL Global Development Group — https://www.postgresql.org & https://neon.tech | PostgreSQL License |
| **Vercel** | Platform hosting & deployment HTTPS untuk aplikasi Next.js | Vercel Inc. — https://vercel.com | Layanan Cloud (Hobby/Free Tier) |

---

## 4. Layanan Eksternal, Tipografi (Font), dan Aset Media

| Aset / Layanan | Penggunaan dalam Aplikasi | Sumber | Lisensi |
|---|---|---|---|
| **Open-Meteo Weather API** | Sumber data suhu terkini pada fitur cuaca (`lib/eksternal/cuaca.ts` & `GET /api/v1/cuaca`) | Open-Meteo — https://open-meteo.com | CC BY 4.0 (penggunaan non-komersial / pendidikan) |
| **Google Fonts (`Inter`, `Barlow Condensed`, `Geist Mono`)** | Tipografi isi, judul bergaya serif/kondensed, dan teks monospace kriptografi via `next/font/google` (`app/layout.tsx`) | Google Fonts & Vercel — https://fonts.google.com | SIL Open Font License (OFL) 1.1 |
| **Foto Produk Parfum (Unsplash)** | Gambar sampel katalog botol parfum pada data awal (*seed*) dan default tampilan (`images.unsplash.com`) | Unsplash Contributors — https://unsplash.com | Unsplash License (bebas pakai untuk demo/pendidikan) |
| **Aset Lokal (`public/logo/`, `public/landing/`, `public/Product/`, `app/hero_section_project.jpg`)** | Logo brand, ilustrasi *landing page*, dan gambar contoh katalog lokal | Aset proyek internal Riggisa Parfume Secrète | Hak cipta proyek (MIT sesuai `LICENSE`) |
