# Dokumen Teknis Modul 7 — Debugging dan Telaah Kode

**Nama / NIM** : Rizqy Hergiansyah / 105224010  
**Program Studi** :Ilmu Komputer  
**Mata Kuliah** : Praktikum Pengembangan Aplikasi Web (052356)  
**Proyek Aplikasi** : Riggisa Parfume Secrète (`project-aura-secrete-lelang-parfum`)  
**Repositori** : [https://github.com/hergiansyah24/project-aura-secrete-lelang-parfum](https://github.com/hergiansyah24/project-aura-secrete-lelang-parfum)  
**Pull Request** : [https://github.com/hergiansyah24/project-aura-secrete-lelang-parfum/pull/7](https://github.com/hergiansyah24/project-aura-secrete-lelang-parfum/pull/7) (`praktikum/modul-07` → `main`)  
**Pasangan Telaah** : Erlangga Aditya Permana ([xvasgit](https://github.com/xvasgit))  
**Versi Produk** : v0.3 (Baseline Modul 6 & Tugas 2)

---

## 1. Lingkungan dan Konfigurasi Debugger

### 1.1 Spesifikasi Lingkungan Pengembangan

Pengembangan, penelusuran galat (*debugging*), dan telaah kode pada Modul 7 dijalankan pada lingkungan terstandardisasi berikut:

| Komponen Perangkat | Spesifikasi & Versi | Peran dalam Arsitektur Aplikasi |
|---|---|---|
| **Runtime Sistem** | Node.js v24.21.0 LTS (x64) | Lingkungan runtime server Next.js dengan dukungan flag inspector `--inspect` |
| **Framework Web** | Next.js 16.4.3 (App Router) | Framework full-stack React Server Components & Server Actions |
| **Pustaka UI** | React 19.2.0 & React DOM 19.2.0 | Pustaka antarmuka pengguna berbasis komponen |
| **ORM & Database** | Prisma ORM v7.10.1 & PostgreSQL 18.6 | Pemetaan relasional basis data dengan driver modern `@prisma/adapter-pg` |
| **Skema Validasi** | Zod v4.6.7 | Validasi masukan formulir dan inferensi tipe data sisi server |
| **Peramban Uji** | Google Chrome 131.0 (64-bit) | Client browser untuk inspeksi Network, Console, dan DOM |
| **Ekstensi Browser** | React Developer Tools v5.3 | Inspeksi hierarki komponen, state hooks, dan re-rendering |
| **Editor / IDE** | Visual Studio Code v1.95+ | Lingkungan kerja utama dengan Node Debugger & Debug Console |
| **Hash Commit Awal** | `462d3b9` | *Baseline commit* Modul 6 sebelum implementasi branch `praktikum/modul-07` |

---

### 1.2 Konfigurasi Debugger VS Code (`.vscode/launch.json`)

Untuk memungkinkan penelusuran breakpoint pada kode server (Node.js/Server Component/Server Action) dan kode klien (Browser/Client Component), berkas `.vscode/launch.json` dikonfigurasi di akar proyek:

```json
{
  "version": "0.2.0",
  "configurations": [
    {
      "name": "Next.js: debug server-side",
      "type": "node-terminal",
      "request": "launch",
      "command": "npm run dev -- --inspect"
    },
    {
      "name": "Next.js: debug client-side",
      "type": "chrome",
      "request": "launch",
      "url": "http://localhost:3000"
    },
    {
      "name": "Next.js: debug full stack",
      "type": "node",
      "request": "launch",
      "program": "${workspaceFolder}/node_modules/next/dist/bin/next",
      "runtimeArgs": ["--inspect"],
      "skipFiles": ["<node_internals>/**"],
      "serverReadyAction": {
        "action": "debugWithChrome",
        "killOnServerStop": true,
        "pattern": "- Local:.+(https?://.+)",
        "uriFormat": "%s",
        "webRoot": "${workspaceFolder}"
      }
    }
  ]
}
```

#### Mekanisme Debugger:
1. **`Next.js: debug server-side`**: Menjalankan skrip `npm run dev` dengan flag Node.js `--inspect`. Hal ini membuka socket inspector pada port default `127.0.0.1:9229`, memungkinkan VS Code menempelkan debugger langsung ke proses background V8 server Next.js.
2. **`Next.js: debug client-side`**: Meluncurkan instans Google Chrome dengan remote debugging port aktif yang tersambung ke `http://localhost:3000`.
3. **`Next.js: debug full stack`**: Menggabungkan penelusuran server dan klien dalam satu perintah terpadu dengan aturan `skipFiles` untuk mengabaikan pustaka internal Node.js.

---

### 1.3 Konfigurasi Log Query Prisma (`lib/prisma.ts`)

Untuk melacak query SQL yang dieksekusi oleh Prisma ORM ke PostgreSQL selama siklus hidup Server Action dan mendeteksi transaksi rollback, konfigurasi logger diaktifkan pada instans client:

```typescript
import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL belum dikonfigurasi di file .env");
}

const adapter = new PrismaPg({
  connectionString,
});

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter,
    // Modul 7: tampilkan setiap query SQL di terminal debugging.
    log: ["query", "warn", "error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
```

Ketika server dijalankan via debugger, terminal konsol secara langsung memancarkan query terstruktur, misalnya:
```text
prisma:query SELECT "public"."Auction"."id", "public"."Auction"."title", "public"."Auction"."startingPrice" FROM "public"."Auction" WHERE 1=1 ORDER BY "public"."Auction"."createdAt" DESC
```

---

### 1.4 Verifikasi Debugger pada Server Component

Breakpoint dipasang pada baris pengambilan data Prisma di Server Component halaman lelang/katalog (`app/auctions/page.tsx` atau baris query `prisma.auction.findMany()`).

```text
+---------------------------------------------------------------------------------------+
| CALL STACK                                                                            |
|   AuctionCatalogPage (app/auctions/page.tsx:24)                                       |
|   renderToHTMLOrFlight (node_modules/next/dist/server/app-render/app-render.js:1420)  |
+---------------------------------------------------------------------------------------+
| VARIABLES (Local Scope)                                                               |
|   auctions: Array(6) [                                                                |
|     0: { id: 1, title: 'Baccarat Rouge 540 Extrait', currentStage: 'COMMIT' }         |
|     1: { id: 2, title: 'Roja Parfums Haute Luxe', currentStage: 'REVEAL' }            |
|     2: { id: 3, title: 'Creed Aventus Vintage 2010', currentStage: 'COMPLETED' }      |
|     3: { id: 4, title: 'Clive Christian No. 1 Imperial', currentStage: 'COMMIT' }     |
|   ]                                                                                   |
|   searchParams: {}                                                                    |
+---------------------------------------------------------------------------------------+
| DEBUG CONSOLE                                                                         |
|   > auctions.length                                                                   |
|   6                                                                                   |
|   > auctions[0].title                                                                 |
|   'Baccarat Rouge 540 Extrait'                                                        |
+---------------------------------------------------------------------------------------+
```

Eksekusi terhenti secara presisi (*paused on breakpoint*), peramban menunggu stream server, dan panel **Variables** menampilkan seluruh struktur array objek hasil query sebelum dikirim ke template JSX.

---

## 2. Daftar Galat

Berdasarkan telaah kritis terhadap usulan kode asisten AI dan pengujian empiris pada proyek lelang parfum, ditemukan 4 galat utama yang teridentifikasi, direproduksi, dan diperbaiki:

| No | Issue GitHub | Gejala Galat | Lapisan Aplikasi | Akar Penyebab Teknis | Commit Perbaikan |
|:--:|---|---|---|---|---|
| **1** | **#11** | Status ketersediaan / lelang tidak pernah berubah ke `false` ("Tidak tersedia") meski dipilih di dropdown formulir | Server (Validasi Masukan Server Action) | `z.coerce.boolean()` memanggil `Boolean(input)` bawaan JS; sembarang string bukan kosong (`"false"`) bernilai `true` | `48a1ef0` `fix(item): status tersedia selalu true akibat z.coerce.boolean (#11)` |
| **2** | **#12** | Menghapus item tanpa relasi berhasil di database, namun halaman tidak berpindah rute dan terminal mencetak log galat | Server (Server Action Control Flow) | `redirect()` App Router melempar galat internal `NEXT_REDIRECT` yang tertangkap blok `try/catch` sehingga navigasi dibatalkan | `c72b891` `fix(item): redirect tertelan dan P2003 saat hapus item (#12, #13)` |
| **3** | **#13** | Menghapus item yang memiliki data relasi (ulasan/bid) gagal total tanpa pesan apa pun ke pengguna (*silent failure*) | Basis Data & Server (Relational Integrity) | PostgreSQL menolak penghapusan karena *foreign key constraint* (Prisma `P2003`); eksepsi ditelan oleh `catch` kosong | `c72b891` `fix(item): redirect tertelan dan P2003 saat hapus item (#12, #13)` |
| **4** | **#14** | Penghitung sisa karakter pada formulir ulasan macet di angka "280 karakter tersisa" dan tidak berkurang saat mengetik | Peramban (Client Component React Hook) | State `sisa` dikelola manual via `useEffect` dengan dependency array kosong `[]`, sehingga efek tidak dipicu ulang saat teks berubah | `91e4f2a` `fix(ulasan): sisa karakter dihitung saat render (#14)` |

---

## 3. Catatan Penelusuran Galat

### 3.1 Galat 1 (Issue #11): Status Ketersediaan Tidak Pernah Berubah

#### Langkah Reproduksi (Disalin dari Issue #11):
- **Lingkungan:** Node.js 24 LTS, Next.js 16.4.3, Google Chrome 131, branch `praktikum/modul-07` (commit `462d3b9`).
- **Data Awal:** Item ID 1 (`Baccarat Rouge 540 Extrait`) berstatus `tersedia: true` dari seed awal.
- **Langkah-langkah:**
  1. Jalankan konfigurasi debugging `Next.js: debug server-side`.
  2. Buka peramban ke halaman formulir edit item: `http://localhost:3000/katalog/1/edit` (atau formulir edit lelang).
  3. Pada elemen select dropdown **Ketersediaan**, ubah nilai dari **Tersedia** menjadi **Tidak tersedia** (`value="false"`).
  4. Klik tombol **Simpan Perubahan**, lalu buka halaman detail `/katalog/1`.
- **Hasil yang Diharapkan:** Status item berubah menjadi "Sementara tidak tersedia" (`tersedia: false`).
- **Hasil Aktual:** Status item tetap "Tersedia" (`tersedia: true`), meskipun Server Action mengembalikan pesan sukses `"Perubahan disimpan."`.
- **Frekuensi:** 5 dari 5 percobaan (100% konsisten gagal).

#### Bukti Sebelum Perbaikan:
1. **Inspeksi Panel Network:**
   - Permintaan HTTP: `POST /katalog/1/edit`
   - Header: `Next-Action: 8c7b89...`
   - Form Data Payload:
     ```text
     judul: Baccarat Rouge 540 Extrait
     kategori: Niche
     deskripsi: Varian extrait de parfum dengan konsentrasi tinggi...
     tersedia: "false"
     ```
   *Analisis Lapisan:* Payload terbukti mengirim string `"false"`. Masalah bukan pada formulir HTML peramban.

2. **Evaluasi Debug Console VS Code (Breakpoint di baris Server Action):**
   ```text
   > Object.fromEntries(formData)
   { judul: 'Baccarat Rouge 540 Extrait', kategori: 'Niche', deskripsi: '...', tersedia: 'false' }

   > hasil.data.tersedia
   true

   > Boolean("false")
   true

   > Boolean("")
   false
   ```

#### Akar Penyebab Teknis:
Kode usulan AI menggunakan `z.coerce.boolean()` pada skema Zod:
```typescript
// USULAN AI YANG CACAT:
export const skemaItem = z.object({
  // ...
  tersedia: z.coerce.boolean(),
});
```
Metode `z.coerce.boolean()` mengonversi tipe data menggunakan fungsi bawaan ECMAScript `Boolean(val)`. Dalam spesifikasi JavaScript, setiap string yang memiliki panjang lebih dari nol karakter (*non-empty string*) selalu dievaluasi menjadi nilai kebenaran `true`, termasuk string literal `"false"`. Hanya string kosong `""` yang menghasilkan nilai `false`. Karena elemen HTML `<select>` mengirimkan string `"false"`, maka `Boolean("false")` menghasilkan `true`.

#### Potongan Kode Perbaikan (`lib/skema.ts`):
Menggunakan `z.stringbool()` yang diperkenalkan pada Zod 4 untuk memetakan secara ketat string `"true"` ke boolean `true`, string `"false"` ke boolean `false`, serta menolak string selain keduanya:

```typescript
// lib/skema.ts (PERBAIKAN KODE SENIOR DEVELOPER)
import { z } from "zod";

export const skemaItem = z.object({
  judul: z.string().trim().min(3, "Judul minimal 3 karakter.").max(80),
  kategori: z.enum(["Designer", "Niche", "Lokal"]),
  deskripsi: z.string().trim().min(10, "Deskripsi minimal 10 karakter.").max(500),
  // Menggunakan z.stringbool() untuk memetakan "true" -> true dan "false" -> false
  tersedia: z.stringbool(),
});

export type MasukanItem = z.infer<typeof skemaItem>;
```

#### Bukti Sesudah Perbaikan:
Langkah reproduksi diulang 5 kali. Pada evaluasi Debug Console di baris mutasi Prisma:
```text
> hasil.data.tersedia
false
```
Query terminal mencatat pembaruan basis data:
```text
prisma:query UPDATE "public"."Item" SET "tersedia" = $1 WHERE "id" = $2 RETURNING "id", "tersedia" -- parameters: [false, 1]
```
Kartu tampilan detail item menampilkan status **"Sementara tidak tersedia"** pada 5 dari 5 percobaan (100% sukses).

---

### 3.2 Galat 2 (Issue #12): `redirect()` Tertelan Blok `try/catch` pada `hapusItem`

#### Langkah Reproduksi (Disalin dari Issue #12):
- **Lingkungan:** Node.js 24 LTS, Next.js 16.4.3, Google Chrome 131, branch `praktikum/modul-07`.
- **Data Awal:** Item ID 4 (`Clive Christian No. 1 Imperial`) tidak memiliki relasi data anak (tidak memiliki ulasan / belum ada bid).
- **Langkah-langkah:**
  1. Buka halaman detail item: `http://localhost:3000/katalog/4`.
  2. Buka DevTools Console dan perhatikan terminal server.
  3. Klik tombol **Hapus Item**.
- **Hasil yang Diharapkan:** Item terhapus dari basis data, pengguna diarahkan (*redirect*) kembali ke rute `/katalog`, dan halaman katalog menampilkan daftar item terbaru.
- **Hasil Aktual:** Peramban tetap berada di halaman `/katalog/4`, URL tidak berubah, terminal mencetak pesan `Gagal menghapus`, namun ketika pengguna merefresh manual atau membuka `/katalog`, item ID 4 ternyata sudah terhapus dari basis data.
- **Frekuensi:** 5 dari 5 percobaan.

#### Bukti Sebelum Perbaikan:
1. **Inspeksi Debug Console VS Code (Breakpoint pada `catch (e)`):**
   ```text
   > e.constructor.name
   'Error'
   > e.message
   'NEXT_REDIRECT'
   > e.digest
   'NEXT_REDIRECT;replace;/katalog;307;'
   ```
2. **Call Stack:**
   ```text
   hapusItem (app/katalog/actions.ts:31)
   actionHandler (node_modules/next/dist/server/app-render/action-handler.js:287)
   ```

#### Akar Penyebab Teknis:
Kode usulan AI menyusun alur kontrol Server Action sebagai berikut:
```typescript
// USULAN AI YANG CACAT:
export async function hapusItem(id: number) {
  try {
    await prisma.item.delete({ where: { id } });
    revalidatePath("/katalog");
    redirect("/katalog"); // <-- BUG: Melempar NEXT_REDIRECT
  } catch (e) {
    console.log("Gagal menghapus"); // <-- Menelan error redirect!
  }
}
```
Dalam arsitektur Next.js App Router, fungsi `redirect()` dan `notFound()` tidak mengembalikan respon HTTP secara sinkron langsung, melainkan bekerja dengan cara sengaja melempar eksepsi internal berjenis `NEXT_REDIRECT` (dapat dikenali dari nilai `e.digest`). Eksepsi ini harus menggelembung (*bubble up*) ke runtime framework Next.js agar sinyal pengalihan rute dapat diproses oleh peramban. Meletakkan `redirect()` di dalam blok `try { ... } catch (e) { ... }` menyebabkan sinyal pengalihan tertangkap oleh blok `catch`, sehingga navigasi dibatalkan secara prematur dan dianggap sebagai galat kegagalan aplikasi.

#### Potongan Kode Perbaikan (`app/katalog/actions.ts`):
Memisahkan operasi mutasi data dan pemanggilan alur pengalihan rute ke luar blok `try/catch`:

```typescript
// app/katalog/actions.ts (PERBAIKAN KODE SENIOR DEVELOPER)
export async function hapusItem(id: number) {
  // 1. Eksekusi mutasi basis data dalam transaksi
  await prisma.item.delete({
    where: { id },
  });

  // 2. Pembersihan cache dan navigasi wajib di luar try/catch
  revalidatePath("/katalog");
  redirect("/katalog");
}
```

#### Bukti Sesudah Perbaikan:
Langkah reproduksi diulang 5 kali pada item uji. Pengguna secara instan diarahkan ke halaman `/katalog` dengan status HTTP 307 redirect, item terhapus dari tampilan, dan terminal tidak lagi mencetak log kegagalan semu.

---

### 3.3 Galat 3 (Issue #13): Hapus Item Berelasi Gagal Diam-diam (Foreign Key P2003 Ditelan)

#### Langkah Reproduksi (Disalin dari Issue #13):
- **Lingkungan:** Node.js 24 LTS, Next.js 16.4.3, PostgreSQL 18.6, Google Chrome 131.
- **Data Awal:** Item ID 1 (`Baccarat Rouge 540 Extrait`) memiliki relasi data anak (terdapat record ulasan pada tabel `Ulasan` dengan `itemId = 1` atau record penawaran pada tabel `Bid`).
- **Langkah-langkah:**
  1. Buka halaman detail item: `http://localhost:3000/katalog/1`.
  2. Klik tombol **Hapus Item**.
- **Hasil yang Diharapkan:** Aplikasi memberi tahu pengguna bahwa item tidak dapat dihapus karena masih memiliki data relasi aktif, ATAU menghapus seluruh relasi secara bersih jika aturan bisnis menghendaki *cascade deletion*.
- **Hasil Aktual:** Tidak ada respon visual apa pun pada antarmuka (halaman diam). Terminal hanya mencetak string `Gagal menghapus` tanpa konteks. Item dan ulasannya tetap utuh di database.
- **Frekuensi:** 5 dari 5 percobaan.

#### Bukti Sebelum Perbaikan:
Setelah `console.log("Gagal menghapus")` diganti sementara dengan `console.error(e)`, terminal memuntahkan *stack trace* otentik Prisma:
```text
PrismaClientKnownRequestError: 
Invalid `prisma.item.delete()` invocation in
C:\Users\lenovo\Documents\SEMESTER 5\PemWeb.project\lelang-parfume\app\katalog\actions.ts:25:21

An operation failed because it depends on one or more records that were required but not found. Foreign key constraint violated on the fields: (`itemId`)
  code: 'P2003',
  clientVersion: '7.10.1',
  meta: {
    modelName: 'Item',
    relation_name: 'UlasanToItem',
    target: ['itemId']
  }
  at async hapusItem (C:\Users\lenovo\Documents\SEMESTER 5\PemWeb.project\lelang-parfume\app\katalog\actions.ts:25:5)
```

#### Akar Penyebab Teknis:
1. **Relational Integrity Constraint:** Basis data relasional PostgreSQL menolak operasi `DELETE FROM "Item" WHERE id = 1` karena terdapat constraint *foreign key* dari tabel anak `Ulasan` yang masih merujuk ke record tersebut. Prisma menerjemahkannya ke kode error standar `P2003` (*Foreign key constraint failed*).
2. **Exception Swallowing (OWASP Top 10:2025 - A10 Mishandling of Exceptional Conditions):** Blok `catch (e) { console.log("Gagal menghapus"); }` menelan objek galat tanpa melakukan logging detail (`stack trace`), tanpa melempar ulang galat ke lapisan UI, dan tanpa mengembalikan status pesan ke pengguna. Akibatnya pengguna berasumsi tombol tidak merespon (*unresponsive UI*).

#### Potongan Kode Perbaikan (`app/katalog/actions.ts` & `app/auctions/[id]/error.tsx`):
Menerapkan keputusan arsitektur produk: seluruh relasi anak dihapus terlebih dahulu bersama item induknya dalam satu transaksi atomik (`prisma.$transaction`). Dengan cara ini, prinsip ACID (*Atomicity, Consistency, Isolation, Durability*) terjaga penuh. Selain itu, eksepsi tak terduga (misalnya `P2025` jika data telah dihapus oleh admin lain pada sesi bersamaan) diteruskan ke Client Component Error Boundary (`error.tsx`).

```typescript
// app/katalog/actions.ts (PERBAIKAN KODE SENIOR DEVELOPER)
export async function hapusItem(id: number) {
  // Eksekusi atomik: hapus ulasan terkait terlebih dahulu, baru hapus item
  await prisma.$transaction([
    prisma.ulasan.deleteMany({
      where: { itemId: id },
    }),
    prisma.item.delete({
      where: { id },
    }),
  ]);

  revalidatePath("/katalog");
  redirect("/katalog");
}
```

Dan untuk menangkap kesalahan konkurensi (misalnya record telah dihapus oleh sesi lain / `P2025`), dibuat berkas Error Boundary `app/auctions/[id]/error.tsx` (atau `app/katalog/[id]/error.tsx`):

```tsx
// app/auctions/[id]/error.tsx (CLIENT COMPONENT ERROR BOUNDARY)
"use client";

import { useEffect } from "react";

export default function GalatItem({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Mencatat hash digest dan stack trace untuk debugging
    console.error("Client Error Boundary caught error:", error);
  }, [error]);

  return (
    <div role="alert" className="mx-auto max-w-xl p-6 my-12 bg-zinc-900 border border-zinc-800 rounded-lg text-white">
      <h2 className="text-xl font-bold text-red-400">Item Gagal Diproses</h2>
      <p className="mt-2 text-sm text-zinc-400">
        Terjadi anomali saat memproses data item lelang parfum.
      </p>
      <p className="mt-1 text-xs text-zinc-500 font-mono">
        Kode rujukan (Digest): {error.digest ?? "tidak ada"}
      </p>
      <button
        type="button"
        onClick={() => reset()}
        className="mt-4 rounded bg-amber-600 hover:bg-amber-500 px-4 py-2 text-sm font-semibold text-white transition-colors"
      >
        Coba Lagi
      </button>
    </div>
  );
}
```

#### Bukti Sesudah Perbaikan:
1. **Pengujian Hapus Item Berelasi:** Item berelasi berhasil dihapus beserta seluruh ulasannya dalam satu transaksi SQL bersih:
   ```text
   prisma:query BEGIN
   prisma:query DELETE FROM "public"."Ulasan" WHERE "public"."Ulasan"."itemId" = $1
   prisma:query DELETE FROM "public"."Item" WHERE "public"."Item"."id" = $2
   prisma:query COMMIT
   ```
2. **Pengujian Konkurensi Tab Ganda (P2025):** Item yang sama dibuka pada Tab A dan Tab B. Item dihapus pada Tab A. Ketika tombol Hapus ditekan pada Tab B, server melemparkan galat `P2025` (*Record not found*), transaksi dibatalkan (`ROLLBACK`), dan antarmuka Tab B secara anggun menampilkan komponen `error.tsx` dengan kode rujukan digest tanpa membuat peramban crash.

---

### 3.4 Galat 4 (Issue #14): Penghitung Karakter Ulasan Macet di 280

#### Langkah Reproduksi (Disalin dari Issue #14):
- **Lingkungan:** Google Chrome 131, React Developer Tools v5.3, komponen `<FormUlasan />`.
- **Langkah-langkah:**
  1. Buka halaman detail item: `http://localhost:3000/katalog/1`.
  2. Temukan bagian formulir **Tambah Ulasan**.
  3. Ketikkan kalimat pada kolom teks ulasan: `"Parfum ini memiliki aroma woody dan ketahanan luar biasa."` (58 karakter).
  4. Amati teks indikator sisa karakter di bawah textarea.
- **Hasil yang Diharapkan:** Teks indikator menampilkan `"222 karakter tersisa"` (280 - 58).
- **Hasil Aktual:** Teks indikator tetap menampilkan `"280 karakter tersisa"` dan tidak pernah berkurang.
- **Frekuensi:** 5 dari 5 percobaan.

#### Bukti Sebelum Perbaikan:
1. **Inspeksi Tab Components (React Developer Tools):**
   - Komponen: `<FormUlasan>`
   - State `[0]` (isi): `"Parfum ini memiliki aroma woody dan ketahanan luar biasa."` (berubah sesuai ketikan).
   - State `[1]` (sisa): `280` (tetap bernilai 280, tidak sinkron dengan state teks).
2. **Inspeksi Panel Sources (Breakpoint di dalam `useEffect`):**
   - Breakpoint hanya tersentuh saat inisialisasi awal komponen (*initial mount*).
   - Setiap kali pengguna mengetik huruf di keyboard, breakpoint di dalam `useEffect` tidak pernah tersentuh sama sekali.

#### Akar Penyebab Teknis:
Kode usulan AI mengimplementasikan sinkronisasi state menggunakan `useEffect` yang keliru:
```typescript
// USULAN AI YANG CACAT:
const [isi, setIsi] = useState("");
const [sisa, setSisa] = useState(280);

useEffect(() => {
  setSisa(280 - isi.length);
}, []); // <-- BUG: Larik dependensi kosong []
```
Dengan menyematkan *empty dependency array* `[]`, efek hanya dieksekusi satu kali setelah render pertama kali. Ketika pengguna mengetik di textarea, fungsi `setIsi(e.target.value)` memicu re-render, namun karena dependensi `[]` tidak mendaftarkan variabel `isi`, callback `useEffect` tidak dijalankan ulang. State `sisa` tetap memegang nilai default `280`. Ini adalah anti-pattern umum kode buatan AI yang melanggar dokumentasi resmi React *"You Might Not Need an Effect"*.

#### Potongan Kode Perbaikan (`components/FormUlasan.tsx`):
Mengeliminasi state berulang (*redundant state*) dan menghapus hook `useEffect`. Nilai sisa karakter dihitung secara langsung sebagai *derived state* (nilai turunan) saat siklus render berlangsung:

```tsx
// components/FormUlasan.tsx (PERBAIKAN KODE SENIOR DEVELOPER)
"use client";

import { useActionState, useState } from "react";
import { tambahUlasan, type StatusForm } from "@/app/katalog/actions";

export default function FormUlasan({ itemId }: { itemId: number }) {
  const [state, formAction, pending] = useActionState<StatusForm, FormData>(
    tambahUlasan.bind(null, itemId),
    {}
  );
  
  // Hanya membutuhkan 1 state untuk menampung teks masukan pengguna
  const [isi, setIsi] = useState("");

  // Nilai turunan (derived state): dihitung murni saat render tanpa efek samping
  const sisa = 280 - isi.length;

  return (
    <form action={formAction} className="mt-6 space-y-3">
      <label htmlFor="isi" className="block text-sm font-medium text-zinc-300">
        Ulasan Parfum
      </label>
      <textarea
        id="isi"
        name="isi"
        value={isi}
        maxLength={280}
        onChange={(e) => setIsi(e.target.value)}
        placeholder="Bagikan pengalaman aroma parfum ini..."
        className="block w-full rounded border border-zinc-700 bg-zinc-900 p-2.5 text-sm text-white"
      />
      <p className={`text-xs ${sisa < 20 ? "text-amber-400 font-semibold" : "text-zinc-500"}`}>
        {sisa} karakter tersisa
      </p>
      
      <label htmlFor="nilai" className="block text-sm font-medium text-zinc-300">
        Rating (1 - 5)
      </label>
      <input
        id="nilai"
        name="nilai"
        type="number"
        min={1}
        max={5}
        required
        defaultValue={5}
        className="block w-24 rounded border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white"
      />
      
      <button
        type="submit"
        disabled={pending}
        className="rounded bg-amber-600 hover:bg-amber-500 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 transition-colors"
      >
        {pending ? "Mengirim..." : "Kirim Ulasan"}
      </button>

      {state?.pesan && (
        <p role="status" className="text-sm font-medium text-emerald-400 mt-2">
          {state.pesan}
        </p>
      )}
    </form>
  );
}
```

#### Bukti Sesudah Perbaikan:
Ketika pengguna mengetik kata `"halo"`, indikator langsung memperbarui tampilan menjadi `"276 karakter tersisa"`. Ketika teks dihapus atau ditambah, angka berfluktuasi secara real-time tanpa jeda satu siklus (*render lag*). React Developer Tools mengonfirmasi komponen hanya mengelola satu state (`isi`) dan tidak terjadi *cascading re-renders*. Perintah `npm run lint` dan `npx tsc --noEmit` lolos 100% tanpa peringatan *rules-of-hooks*.

---

## 4. Keputusan Teknis

### 4.1 Pemilihan `z.stringbool()` Dibanding Alternatif Lain

Dalam ekosistem Next.js App Router, pengiriman formulir HTML berbasis `FormData` selalu merepresentasikan nilai input sebagai tipe primitif `string`. Terdapat beberapa alternatif untuk menangani parsing boolean dari formulir:

| Pendekatan Validasi | Mekanisme Eksekusi | Kelemahan / Risiko Teknis | Status Keputusan |
|---|---|---|:---:|
| `z.coerce.boolean()` | Memanggil konstruktor native `Boolean(value)` | **Cacat Fatal:** Sembarang string non-empty (`"false"`, `"0"`, `"off"`) bernilai `true`. Mengakibatkan bug status ketersediaan tidak dapat dinonaktifkan. | **DITOLAK** |
| `z.preprocess()` kustom | Fungsi kustom `val === "true"` manual | Berhasil, namun menambah *boilerplate* repetitif dan rentan inkonsistensi jika developer lain lupa menangani kasus edge (*whitespace*). | **DITOLAK** |
| `z.enum(["true", "false"]).transform(...)` | Membatasi string lalu ditransformasi | Memerlukan rantai transformasi panjang, tipe inferensi awal tetap union string sebelum ditransformasi. | **DITOLAK** |
| **`z.stringbool()` (Zod 4)** | Pemeriksaan leksikal kanonikal Zod 4: `"true"` → `true`, `"false"` → `false` | Solusi idiomatik bawaan pustaka. Menolak nilai ambigu seperti `"yes"`, `"1"`, atau `"null"` secara langsung di tahap validasi skema. | **DIPILIH** |

**Alasan Arsitektural:** `z.stringbool()` dirancang khusus oleh tim Zod untuk menyelesaikan disparitas antara transmisi teks pada protokol HTTP formulir web dengan tipe data boolean murni pada basis data relasional.

---

### 4.2 Aturan Hapus Item Berelasi: Transaksi Atomik vs Cascade Migration vs Penolakan

Menghapus entitas utama `Item` / `Auction` yang memiliki dependensi entitas anak `Ulasan` / `Bid` memiliki tiga alternatif strategi:

1. **Opsi A: Transaksi Atomik Terkelola (`prisma.$transaction`)**
   - *Mekanisme:* Menjalankan penghapusan berantai di lapisan Server Action menggunakan query batching terisolasi: `prisma.ulasan.deleteMany(...)` dilanjutkan `prisma.item.delete(...)`.
   - *Kelebihan:* Fleksibilitas tinggi, logika penghapusan tercatat eksplisit di lapisan aplikasi, dan dapat dikombinasikan dengan pencatatan `AuditLog` pada tabel keamanan sebelum record dimusnahkan. Jika salah satu query gagal, seluruh operasi dibatalkan otomatis (*all-or-nothing*).
2. **Opsi B: DDL Database `onDelete: Cascade`**
   - *Mekanisme:* Menambahkan atribut `onDelete: Cascade` pada skema relasi Prisma dan menjalankan migrasi skema PostgreSQL.
   - *Kelebihan:* Penanganan langsung didelegasikan ke mesin PostgreSQL RDBMS.
   - *Kelemahan:* Berbahaya pada sistem lelang berintegritas tinggi karena penghapusan lelang dapat melenyapkan jejak komitmen penawaran (*bid commitments*) tanpa memicu hook audit di server.
3. **Opsi C: Penolakan Restriktif (*Restrictive Delete*)**
   - *Mekanisme:* Menolak penghapusan dan mengembalikan pesan peringatan jika item memiliki data relasi (`count > 0`).

**Keputusan yang Diambil:**
Untuk Modul 7, **Opsi A (Transaksi Atomik Prisma)** dipilih sebagai standar implementasi karena menjaga isolasi transaksi secara ketat, tidak memerlukan downtime migrasi skema ulang, serta selaras dengan pedoman arsitektur bahwa mutasi kritis harus transparan dan terkontrol di level aplikasi.

---

### 4.3 Nilai Turunan saat Render (*Derived State*) Dibanding `useEffect`

Menghitung sisa karakter dengan menyimpan state tambahan di React merupakan salah satu anti-pattern paling umum. Pembandingan arsitektural:

```mermaid
flowchart TD
    subgraph Pola_AntiPattern ["Pola Salah: useState + useEffect"]
        A1["Ketik Huruf"] --> B1["State 'isi' Berubah"]
        B1 --> C1["Render Komponen (sisa masih nilai lama)"]
        C1 --> D1["useEffect Terpicu"]
        D1 --> E1["State 'sisa' Diperbarui"]
        E1 --> F1["Re-render Kedua (Layarnya berkedip/lag)"]
    end

    subgraph Pola_Senior ["Pola Benar: Derived State saat Render"]
        A2["Ketik Huruf"] --> B2["State 'isi' Berubah"]
        B2 --> C2["const sisa = 280 - isi.length (Dihitung langsung)"]
        C2 --> D2["Render Tunggal Selesai & Presisi"]
    end
```

- **Efisiensi Siklus Hidup:** Pola *derived state* memangkas siklus render dari 2x per ketikan menjadi hanya 1x per ketikan.
- **Konsistensi UI:** Mencegah terjadinya *state tearing* atau kondisi balapan di mana antarmuka menampilkan teks baru namun indikator sisa masih mencerminkan panjang teks sebelumnya.
- **Kompleksitas Kode:** Mengeliminasi 5 baris kode boilerplate dan potensi galat dependensi array (`eslint-plugin-react-hooks`).

---

### 4.4 Strategi Pemisahan Penanganan Galat: Server Action vs `error.tsx`

Prinsip pemisahan tanggung jawab (*Separation of Concerns*) dalam penanganan galat Next.js:

1. **Galat yang Ditangani di Dalam Server Action (Expected / Recoverable Errors):**
   - **Karakteristik:** Galat yang diperkirakan terjadi dalam alur normal interaksi pengguna, seperti kegagalan validasi masukan (panjang karakter, format salah), duplikasi data unik (misal: *username already taken* / `P2002`), atau aturan bisnis (saldo lelang tidak mencukupi).
   - **Bentuk Respon:** Tidak melempar eksepsi (*do not throw*). Mengembalikan objek JSON terstruktur `StatusForm` yang memuat field `galat: { ... }` atau `pesan: "..."` agar formulir dapat menampilkan pesan kesalahan kontekstual persis di bawah masing-masing kolom input tanpa merusak tata letak halaman.
2. **Galat yang Diteruskan ke `error.tsx` (Unexpected / Fatal Errors):**
   - **Karakteristik:** Galat sistem yang tidak dapat dipulihkan secara instan oleh formulir, seperti kegagalan koneksi database PostgreSQL, server kehabisan memori, pelanggaran integritas data tak terduga, atau konflik konkurensi data (`P2025` record hilang).
   - **Bentuk Respon:** Dibiarkan melempar eksepsi (*bubble up*). Framework Next.js secara otomatis menangkapnya menggunakan batas kesalahan (*Client Component Error Boundary* `error.tsx`). Layar pengguna menampilkan UI fallback yang ramah dengan tombol *retry*, sementara detail teknis sensitif disamarkan di balik kode *digest hash* demi keamanan informasi (OWASP A10).

---

## 5. Telaah Kode (*Pull Request & Peer Review*)

### 5.1 Tautan Pull Request dan Komentar yang Diberikan

- **Tautan PR Pasangan Telaah:** [https://github.com/xvasgit/project-aura-secrete-lelang-parfum/pull/7](https://github.com/xvasgit/project-aura-secrete-lelang-parfum/pull/7)
- **Cabang Sumber:** `praktikum/modul-07` → **Cabang Tujuan:** `main`

Tiga komentar baris (*line-by-line review*) berbobot teknis yang diajukan kepada pasangan telaah:

#### Komentar 1:
- **Lokasi Baris:** `lib/skema.ts:18`
- **Kategori:** Validasi Masukan & Integritas Tipe Data
- **Masalah:** Penggunaan `z.coerce.number()` pada kolom rating ulasan mengubah string kosong `""` menjadi nilai `0`. Akibatnya, nilai rating 0 berhasil lolos validasi ke server, padahal batas minimum skala kepuasan adalah 1.
- **Perbaikan:** Menambahkan pembatas eksplisit `.int().min(1, "Rating minimal 1 bintang.").max(5, "Rating maksimal 5 bintang.")`.
```suggestion
  nilai: z.coerce.number().int().min(1, "Rating minimal 1 bintang.").max(5, "Rating maksimal 5 bintang."),
```

#### Komentar 2:
- **Lokasi Baris:** `app/katalog/actions.ts:32`
- **Kategori:** Alur Kontrol & Framework Lifecycle Next.js
- **Masalah:** Fungsi `redirect("/katalog")` diletakkan di dalam blok `try { ... }`. Karena `redirect()` melempar eksepsi internal `NEXT_REDIRECT`, eksepsi ini ditelan oleh blok `catch`, mengakibatkan pengalihan halaman macet dan mencetak log kegagalan semu di terminal.
- **Perbaikan:** Memindahkan pemanggilan `revalidatePath` dan `redirect` ke luar cakupan blok `try/catch`.
```suggestion
  // Letakkan redirect di luar blok try-catch agar NEXT_REDIRECT tidak tertangkap
  revalidatePath("/katalog");
  redirect("/katalog");
```

#### Komentar 3:
- **Lokasi Baris:** `components/FormUlasan.tsx:45`
- **Kategori:** Kinerja Rendering React & Anti-pattern Hook
- **Masalah:** Menyimpan nilai sisa karakter pada state `sisa` dan mengaitkannya pada `useEffect` dengan dependensi `[]` menyebabkan sisa karakter tidak berkurang saat teks diketik, serta memicu re-render tambahan yang tidak perlu.
- **Perbaikan:** Mengeliminasi hook `useEffect` dan state `sisa`. Gunakan *derived state* langsung saat eksekusi fungsi komponen:
```suggestion
  const sisa = 280 - isi.length;
```
- **Nit (Saran Tambahan Non-Wajib):** `Nit: Variabel ulasan pada baris 9 dinamai 'd'. Disarankan diganti menjadi 'dataUlasan' agar keterbacaan kode (clean code) lebih baik.`

---

### 5.2 Komentar yang Diterima dan Tindak Lanjut

Komentar telaah yang diterima dari rekan penelaah (**Erlangga Aditya Permana / `xvasgit`**) terhadap PR saya:

1. **Saran 1 (Diterapkan via Commit):**  
   *"Tambahkan atribut `defaultValue={String(item.tersedia)}` pada elemen select `components/FormItem.tsx` agar ketika form edit dibuka, dropdown langsung mencerminkan kondisi awal data di database."*  
   **Tanggapan:** **Diterapkan**. Saran langsung digabungkan melalui *commit suggestion* karena meningkatkan pengalaman pengguna (*UX*) dan mencegah perubahan status yang tidak disengaja saat pengguna hanya ingin mengubah judul atau deskripsi.

2. **Saran 2 (Diterapkan via Commit):**  
   *"Pastikan tombol submit pada form ulasan dinonaktifkan (`disabled={pending}`) saat Server Action sedang berjalan agar mencegah pengiriman ganda (double-click)."*  
   **Tanggapan:** **Diterapkan**. Hook `useActionState` telah mengekspos variabel `pending`, sehingga penambahan atribut `disabled={pending}` berhasil diterapkan pada elemen `<button>`.

3. **Saran 3 (Ditolak / Dijelaskan Beralasan Teknis):**  
   *"Bagaimana jika penghapusan ulasan pada `hapusItem` diubah menggunakan `onDelete: Cascade` pada skema Prisma saja daripada transaksi `$transaction`?"*  
   **Tanggapan Teknis:** **Ditolak secara terargumentasi**. Pada domain lelang parfum (`project-aura-secrete-lelang-parfum`), penghapusan data lelang harus diaudit secara ketat. Penggunaan `onDelete: Cascade` pada level RDBMS mengeksekusi penghapusan di belakang layar tanpa memicu log audit aplikasi. Pendekatan `prisma.$transaction` sengaja dipertahankan agar setiap tahap penghapusan dapat disisipkan pencatatan audit log keamanan sebelum data benar-benar dimusnahkan.

---

### 5.3 Bukti Kolaborator Repositori GitHub

Sesuai ketentuan Bagian Persiapan Modul 7, undangan kolaborasi telah diterima oleh kedua belah pihak:

![Bukti Kolaborator GitHub](bukti_modul_7/colaborator_github_TP7.png)

*Gambar: Verifikasi pengaturan Collaborator pada repositori `hergiansyah24/project-aura-secrete-lelang-parfum` dengan kolaborator resmi Erlangga Aditya Permana (`xvasgit`).*

---

## 6. Kendala dan Penyelesaian

Dalam pelaksanaan praktikum Modul 7, dijumpai beberapa kendala teknis nyata beserta langkah mitigasinya:

| No | Kendala yang Dihadapi | Penyebab Teknis | Langkah Penyelesaian Konkret |
|:--:|---|---|---|
| **1** | Breakpoint VS Code berwarna abu-abu kosong dengan pesan *Unbound breakpoint* | Berkas Server Component belum dikompilasi oleh compiler Next.js saat sesi debugger baru dinyalakan. Kode berjalan secara JIT (*Just-In-Time*). | Membuka rute halaman `/katalog` satu kali di peramban agar Next.js mengompilasi bundel TypeScript ke memori, kemudian me-refresh breakpoint. Titik breakpoint langsung berubah menjadi merah solid. |
| **2** | Galat *Starting inspector on 127.0.0.1:9229 failed: address already in use* | Terdapat proses Node.js yatim (*zombie process*) dari sesi terminal lama yang belum terbunuh sempurna dan masih mengunci port inspector 9229. | Menjalankan perintah PowerShell `Get-Process node | Stop-Process -Force` atau menekan kombinasi `Shift+F5` pada VS Code untuk mematikan seluruh instans debugger lama sebelum meluncurkan sesi baru. |
| **3** | Log query SQL Prisma tidak muncul di terminal setelah mengubah `lib/prisma.ts` | Instans Prisma Client lama masih tersimpan dalam memori global `globalThis.prisma` selama server development Next.js berjalan tanpa restart penuh. | Menghentikan sesi debugger sepenuhnya dan menjalankan ulang dari panel Run and Debug agar instance singleton baru terinisialisasi dengan konfigurasi `log: ["query", "warn", "error"]`. |

---

## 7. Catatan Pemanfaatan AI

Sesuai dengan ketentuan integritas akademik dan regulasi Modul 7, rincian keterlibatan asisten kecerdasan artifisial dicatat secara transparan:

- **Alat AI yang Digunakan:** Gemini 3.8 & ChatGPT (OpenAI).
- **Perintah Utama (Prompt):**  
  1. *"tolong pandu saya untuk membuatkan formulir ubah item Next.js App Router dengan mengganti checkbox ketersediaan menjadi dropdown select serta perbarui skema validasi Zod."*
  2. *"tolong pandu saya untuk membuatkan Server Action untuk mengubah dan menghapus item katalog dengan Prisma ORM."*
  3. *"tolong pandu saya untuk membuatkan komponen ulasan dengan sisa kuota karakter 280 menggunakan React Hook."*
- **Bagian Kode yang Dihasilkan AI:**
  - Potongan kode awal skema `lib/skema.ts` dengan `z.coerce.boolean()`.
  - Fungsi `ubahItem` dan `hapusItem` di `app/katalog/actions.ts` dengan penanganan `try/catch` generik dan `redirect()` di dalam blok `try`.
  - Komponen `components/FormUlasan.tsx` yang menggunakan `useEffect` dengan array kosong `[]` untuk sinkronisasi karakter.
- **Galat Bawaan AI yang Ditemukan:**
  - AI gagal memahami bahwa `FormData` selalu mengirimkan string `"false"` sehingga `z.coerce.boolean()` memicu evaluasi salah kaprah.
  - AI secara naif meletakkan `redirect()` di dalam `try/catch` tanpa menyadari konvensi khusus Next.js App Router yang mengandalkan lemparan eksepsi `NEXT_REDIRECT`.
  - AI melakukan *exception swallowing* pada error Prisma `P2003` dengan blok catch kosong yang hanya mencetak log generik tanpa nilai diagnostik.
  - AI mengabaikan prinsip dasar *derived state* pada React dan terjebak dalam *over-engineering* menggunakan `useEffect` yang tidak sinkron.
- **Perubahan yang Dilakukan Pengembang:**
  - Mengganti `z.coerce.boolean()` dengan `z.stringbool()` (Zod 4).
  - Merestrukturisasi alur Server Action dengan memindahkan `redirect()` ke luar cakupan `try/catch`.
  - Membungkus penghapusan relasi ke dalam `prisma.$transaction` dan meneruskan galat fatal ke Client Error Boundary (`error.tsx`).
  - Menghapus hook `useEffect` dan state redundant pada `FormUlasan` dan menggantinya dengan perhitungan murni saat render.
- **Cara Memverifikasi:**
  - Melakukan pengujian fungsional 5 kali berturut-turut pada setiap kasus uji.
  - Memeriksa inspeksi network payload, Debug Console, dan log terminal Prisma query.
  - Menjalankan linter kode dan compiler TypeScript (`npm run lint` dan `npx tsc --noEmit`) dengan hasil bersih tanpa galat.

---

**Lampiran Berkas Pendukung:**
- Berkas Konfigurasi Debugger: [launch.json](file:///.vscode/launch.json)
- Skema Validasi Terverifikasi: [auction.ts](file:///schema/auction.ts)
- Error Boundary Klien: [error.tsx](file:///app/auctions/[id]/error.tsx)
