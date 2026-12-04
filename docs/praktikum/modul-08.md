# Dokumen Teknis Modul 8 — RESTful API dengan Route Handlers

**Nama / NIM** : Rizqy Hergiansyah / 105224010  
**Program Studi** : S1 Ilmu Komputer  
**Mata Kuliah** : Praktikum Pengembangan Aplikasi Web (052356)  
**Proyek Aplikasi** : Riggisa Parfume Secrète (`project-aura-secrete-lelang-parfum`)  
**Repositori** : [https://github.com/hergiansyah24/project-aura-secrete-lelang-parfum](https://github.com/hergiansyah24/project-aura-secrete-lelang-parfum)  
**Branch / Pull Request** : `praktikum/modul-08` → `main`  
**Dosen Pengampu** : Muhammad Fakhrul Safitra, S.Kom., M.Kom.  

---

## 1. Daftar Endpoint

Seluruh endpoint pada Modul 8 dikembangkan di bawah namespace `/api/v1` menggunakan Next.js App Router Route Handlers. Implementasi melayani resource katalog item lelang parfum (**Auction**) dan entitas anak berelasi (**Bid** / ulasan penawaran):

| No | Metode HTTP | Path Endpoint (`/api/v1/...`) | ID Kebutuhan & Deskripsi | Kode Status HTTP yang Dihasilkan |
|:--:|:-----------:|:------------------------------|:-------------------------|:---------------------------------|
| **1** | `GET` | `/api/v1/item` | **REQ-ITM-01**<br>Menampilkan daftar katalog item parfum dengan paginasi (`halaman`, `batas` maks 50) dan filter kategori (`Designer`, `Niche`, `Lokal`). | • `200 OK`: Berhasil mengembalikan array data item dan objek metadata `{ halaman, batas, total }`.<br>• `400 Bad Request`: Parameter query tidak valid (misal `batas > 50`, `halaman < 1`).<br>• `500 Internal Server Error`: Galat tak terduga pada server/database. |
| **2** | `POST` | `/api/v1/item` | **REQ-ITM-02**<br>Membuat entitas item katalog lelang parfum baru ke dalam sistem. | • `201 Created`: Sukses membuat item baru; menyertakan header `Location: /api/v1/item/{id}`.<br>• `400 Bad Request`: Payload body rusak / bukan format JSON yang valid.<br>• `422 Unprocessable Content`: JSON valid tetapi gagal validasi Zod.<br>• `500 Internal Server Error`: Galat tak terduga pada server. |
| **3** | `GET` | `/api/v1/item/{id}` | **REQ-ITM-03**<br>Mengambil detail lengkap satu entitas item lelang parfum berdasarkan ID numerik. | • `200 OK`: Data item ditemukan dan dikembalikan.<br>• `400 Bad Request`: ID path tidak valid (string alfabet, negatif, desimal).<br>• `404 Not Found`: ID sah tetapi item tidak ada di basis data.<br>• `500 Internal Server Error`: Galat tak terduga pada server. |
| **4** | `PATCH` | `/api/v1/item/{id}` | **REQ-ITM-04**<br>Memperbarui sebagian atribut item katalog lelang parfum secara parsial. | • `200 OK`: Data item berhasil diubah dan mengembalikan data terbaru.<br>• `400 Bad Request`: ID path tidak valid atau body bukan JSON.<br>• `404 Not Found`: Rekaman yang akan diubah tidak ditemukan (Prisma P2025).<br>• `422 Unprocessable Content`: Body kosong `{}` atau field melanggar validasi Zod.<br>• `500 Internal Server Error`: Galat tak terduga pada server. |
| **5** | `DELETE` | `/api/v1/item/{id}` | **REQ-ITM-05**<br>Menghapus data item lelang parfum dari basis data. | • `204 No Content`: Sukses dihapus, respons tanpa body (`null`).<br>• `400 Bad Request`: ID path tidak valid.<br>• `404 Not Found`: Item yang akan dihapus tidak ditemukan.<br>• `409 Conflict`: Ditolak karena item masih memiliki relasi data anak (ulasan/bid).<br>• `500 Internal Server Error`: Galat tak terduga pada server. |
| **6** | `GET` | `/api/v1/item/{id}/ulasan` | **REQ-ITM-06**<br>Mengambil daftar data berelasi (*nested resource*) berupa tawaran/ulasan untuk item tertentu. | • `200 OK`: Berhasil mengembalikan array data relasi milik item.<br>• `400 Bad Request`: ID path tidak valid.<br>• `404 Not Found`: Item induk tidak ditemukan di basis data.<br>• `500 Internal Server Error`: Galat tak terduga pada server. |

> **Catatan Metode HTTP Terlarang**: Metode `PUT` sengaja **tidak diekspor** pada handler mana pun. Sesuai arsitektur Next.js, setiap permintaan dengan metode `PUT` ke endpoint di atas otomatis dijawab dengan status **`405 Method Not Allowed`** beserta header `Allow: DELETE, GET, HEAD, OPTIONS, PATCH`.

---

## 2. Implementasi Route Handler dan Validasi

### 2.1 Struktur Folder dan Modul Helper

Struktur berkas API v1 pada proyek:
```text
app/api/v1/
├── item/
│   ├── route.ts                 # Handler GET (koleksi) dan POST
│   └── [id]/
│       ├── route.ts             # Handler GET (detail), PATCH, dan DELETE
│       └── ulasan/
│           └── route.ts         # Handler GET (nested child resources)
lib/
├── api/
│   └── problem.ts               # Helper standar Problem Details RFC 9457
└── skema.ts                     # Definisi skema Zod modular & terpadu
```

### 2.2 Rincian Skema Zod ([lib/skema.ts](file:///C:/Users/lenovo/Documents/SEMESTER%205/PemWeb.project/lelang-parfume/lib/skema.ts))

Aturan field divalidasi secara terpusat menggunakan Zod v4:
- **`skemaItemDasar`**:
  - `judul`: String trimmed, minimal 3 karakter, maksimal 80 karakter.
  - `kategori`: Enum `["Designer", "Niche", "Lokal"]` dengan pesan galat `"Kategori tidak dikenal"`.
  - `deskripsi`: String trimmed, minimal 10 karakter, maksimal 500 karakter.
- **`skemaItemBaru` (POST Body)**:
  - Memperluas `skemaItemDasar` dengan `tersedia: z.boolean().default(true)`.
  - Field yang dihasilkan sistem (`id`, `createdAt`) tidak diterima dalam skema.
- **`skemaItemUbah` (PATCH Body)**:
  - Mengubah seluruh atribut menjadi opsional menggunakan `.partial()`.
  - Dilengkapi `.refine((o) => Object.keys(o).length > 0, { error: "Kirim minimal satu field yang diubah." })` sehingga pengiriman payload kosong `{}` otomatis ditolak.
- **`skemaKueriItem` (Parameter Query)**:
  - `halaman`: `z.coerce.number().int().min(1).default(1)`.
  - `batas`: `z.coerce.number().int().min(1).max(50).default(10)`. Nilai maksimum dibatasi ketat pada 50.
  - `kategori`: `z.enum(KATEGORI).optional()`.
- **`skemaId` (Parameter Path)**:
  - `z.coerce.number().int().positive()`, memvalidasi bahwa parameter path dinamis harus berupa integer positif.

### 2.3 Aturan Pemetaan Hasil ke Kode Status HTTP

1. **`400 Bad Request`**:
   - Dihasilkan saat struktur pesan HTTP rusak (*malformed*), seperti badan permintaan bukan JSON yang valid via helper `bacaJson()`.
   - Dihasilkan saat parameter path dinamis `id` bernilai `null` / tidak lolos `skemaId` (misalnya string huruf `abc`, `0`, atau bilangan negatif).
   - Dihasilkan saat parameter query paginasi di luar batas ketentuan (`batas > 50` atau `halaman < 1`).
2. **`404 Not Found`**:
   - Dihasilkan saat ID yang diminta sah secara format, namun rekaman baris tidak ditemukan di database Prisma (`item === null` atau saat Prisma melempar kode eksepsi `P2025`).
3. **`409 Conflict`**:
   - Dihasilkan pada operasi `DELETE /api/v1/item/{id}` ketika item lelang masih memiliki data penawaran/ulasan anak (`jumlahUlasan > 0`) untuk menjaga integritas relasional data.
4. **`422 Unprocessable Content`**:
   - Dihasilkan saat sintaks JSON valid dan berhasil diurai, namun isinya melanggar aturan bisnis skema Zod (misal judul < 3 karakter, kategori di luar enum, atau body PATCH kosong `{}`).

---

## 3. Format Galat Problem Details (RFC 9457)

Seluruh respons galat `4xx` dan `5xx` dikembalikan dengan header wajib:
```http
Content-Type: application/problem+json
```

Berikut adalah contoh respons nyata dari helper [lib/api/problem.ts](file:///C:/Users/lenovo/Documents/SEMESTER%205/PemWeb.project/lelang-parfume/lib/api/problem.ts):

### 3.1 Contoh Respons 400 Bad Request (Body Bukan JSON)
```http
HTTP/1.1 400 Bad Request
Content-Type: application/problem+json

{
  "type": "about:blank",
  "title": "Bad Request",
  "status": 400,
  "detail": "Body harus JSON yang valid."
}
```

### 3.2 Contoh Respons 404 Not Found (Item Tidak Ada)
```http
HTTP/1.1 404 Not Found
Content-Type: application/problem+json

{
  "type": "about:blank",
  "title": "Not Found",
  "status": 404,
  "detail": "Item 99999 tidak ditemukan."
}
```

### 3.3 Contoh Respons 409 Conflict (Hapus Item Berelasi)
```http
HTTP/1.1 409 Conflict
Content-Type: application/problem+json

{
  "type": "about:blank",
  "title": "Conflict",
  "status": 409,
  "detail": "Item 1 masih memiliki 2 ulasan."
}
```

### 3.4 Contoh Respons 422 Unprocessable Content (Gagal Validasi Zod)
```http
HTTP/1.1 422 Unprocessable Content
Content-Type: application/problem+json

{
  "type": "about:blank",
  "title": "Unprocessable Content",
  "status": 422,
  "detail": "Data tidak lolos validasi.",
  "errors": {
    "judul": [
      "Judul minimal 3 karakter"
    ],
    "kategori": [
      "Kategori tidak dikenal"
    ]
  }
}
```

---

## 4. Spesifikasi OpenAPI 3.1

- **Berkas Spesifikasi**: [docs/api/openapi.yaml](file:///C:/Users/lenovo/Documents/SEMESTER%205/PemWeb.project/lelang-parfume/docs/api/openapi.yaml)
- **Berkas Konfigurasi Linter**: [redocly.yaml](file:///C:/Users/lenovo/Documents/SEMESTER%205/PemWeb.project/lelang-parfume/redocly.yaml)
- **Dokumentasi HTML Pratinjau**: [docs/api/index.html](file:///C:/Users/lenovo/Documents/SEMESTER%205/PemWeb.project/lelang-parfume/docs/api/index.html)

### 4.1 Keluaran Pemeriksaan Linter Redocly CLI
Pemeriksaan dilakukan dengan perintah:
```powershell
npx @redocly/cli lint docs/api/openapi.yaml
```
**Keluaran Konsol Aktual**:
```text
validating docs\api\openapi.yaml...
docs\api\openapi.yaml: validated in 243ms

Woohoo! Your API description is valid. 🎉
```
Hasil menunjukkan **0 errors** dan spesifikasi OpenAPI 3.1.0 sepenuhnya valid terhadap aturan bawaan `recommended`.

### 4.2 Keselarasan Kode dengan Spesifikasi dan Penyesuaian yang Dilakukan
1. **Aturan Keamanan Redocly**: Rule `recommended` mewajibkan deklarasi security di tingkat akar dokumen. Ditambahkan `security: []` secara eksplisit karena API v1 pada Modul 8 belum menerapkan sistem autentikasi (autentikasi dipasang pada Modul 10).
2. **Konsistensi Batasan Panjang Field**: Nilai `minLength: 3` dan `maxLength: 80` pada properti `judul` di OpenAPI disinkronkan persis dengan batasan `.min(3)` dan `.max(80)` pada Zod di `lib/skema.ts`.
3. **Pemberian Header Location**: Respons 201 pada `POST /item` mencantumkan header `Location: { schema: { type: string } }` di spesifikasi sesuai dengan implementasi Route Handler yang mengembalikan header `Location: /api/v1/item/${item.id}`.

---

## 5. Hasil Pengujian Manual

Pengujian dilakukan menggunakan rangkaian perintah `curl -i` dan simulasi klien HTTP API terhadap endpoint `/api/v1`:

### 5.1 Tabel Kasus Uji Manual (14 Skenario)

| No | Kasus Uji & Permintaan | Status Harapan | Status Aktual | Format Header Respons | Status Kelulusan |
|:--:|---|:---:|:---:|---|:---:|
| **1** | `POST /api/v1/item` (Payload JSON valid, data lengkap) | `201 Created` | `201 Created` | `application/json`<br>Header `Location: /api/v1/item/{id}` | **LULUS** |
| **2** | `POST /api/v1/item` (Body bukan JSON / JSON malformed `{"judul":`) | `400 Bad Request` | `400 Bad Request` | `application/problem+json` | **LULUS** |
| **3** | `POST /api/v1/item` (JSON valid tetapi kategori di luar enum dan judul < 3 karakter) | `422 Unprocessable Content` | `422 Unprocessable Content` | `application/problem+json`<br>Objek `errors` | **LULUS** |
| **4** | `GET /api/v1/item?halaman=1&batas=2` (Paginasi sah) | `200 OK` | `200 OK` | `application/json`<br>Metadata `meta` | **LULUS** |
| **5** | `GET /api/v1/item?batas=500` (Parameter `batas` melebihi kuota 50) | `400 Bad Request` | `400 Bad Request` | `application/problem+json` | **LULUS** |
| **6** | `GET /api/v1/item/abc` (ID path bukan bilangan bulat) | `400 Bad Request` | `400 Bad Request` | `application/problem+json` | **LULUS** |
| **7** | `GET /api/v1/item/99999` (ID path valid namun data tidak ada) | `404 Not Found` | `404 Not Found` | `application/problem+json` | **LULUS** |
| **8** | `GET /api/v1/item/1` (ID path valid dan data ditemukan) | `200 OK` | `200 OK` | `application/json` | **LULUS** |
| **9** | `PATCH /api/v1/item/1` (Update field sah `{"tersedia": false}`) | `200 OK` | `200 OK` | `application/json` | **LULUS** |
| **10** | `PATCH /api/v1/item/1` (Payload body kosong `{}`) | `422 Unprocessable Content` | `422 Unprocessable Content` | `application/problem+json` | **LULUS** |
| **11** | `PATCH /api/v1/item/99999` (Update pada ID yang tidak ditemukan) | `404 Not Found` | `404 Not Found` | `application/problem+json` | **LULUS** |
| **12** | `DELETE /api/v1/item/1` (Hapus item yang masih memiliki relasi bid/ulasan) | `409 Conflict` | `409 Conflict` | `application/problem+json` | **LULUS** |
| **13** | `DELETE /api/v1/item/{id}` (Hapus item tanpa relasi data) | `204 No Content` | `204 No Content` | Respons kosong (*no body*), Content-Length: 0 | **LULUS** |
| **14** | `GET /api/v1/item/1/ulasan` (Mengambil relasi ulasan/penawaran item 1) | `200 OK` | `200 OK` | `application/json`<br>Array `data` | **LULUS** |
| **15** | `PUT /api/v1/item/1` (Metode tidak diekspor pada rute) | `405 Method Not Allowed` | `405 Method Not Allowed` | Header `Allow: DELETE, GET, HEAD, OPTIONS, PATCH` | **LULUS** |

- **Total Kasus Uji**: 15 kasus
- **Jumlah Kasus Lulus**: 15 kasus
- **Persentase Kelulusan**: **100%** (Melampaui target indikator minimal 90%).

---

## 6. Keputusan Teknis dan Kendala

### 6.1 Alasan Memilih Status 400 vs 422
Mengacu pada **RFC 9110 (HTTP Semantics)** dan **RFC 4918 / WebDAV**:
- **HTTP 400 Bad Request**: Digunakan khusus untuk kesalahan sintaksis atau kegagalan struktural pesan di lapisan protokol. Jika klien mengirimkan body yang bukan JSON yang dapat diparse (`SyntaxError`), atau parameter kueri paginasi melanggar tipe dasar (misal `batas=500` yang melampaui batasan atas integritas query), permintaan dianggap cacat bentuk (*malformed request*).
- **HTTP 422 Unprocessable Content**: Digunakan ketika server berhasil memahami format sintaksis payload (berhasil diurai sebagai JSON), namun isinya melanggar aturan semantik domain atau batasan validasi Zod (seperti panjang string, opsi enum yang tidak dikenal, atau pengiriman body kosong `{}` pada operasi PATCH). Hal ini memisahkan secara tegas antara galat parsing protokol (400) dan galat validasi bisnis (422).

### 6.2 Alasan Memilih Status 409 Conflict pada DELETE
Mengacu pada **RFC 9110 Bagian 15.5.10**:
- Status **409 Conflict** menandakan bahwa permintaan tidak dapat diproses karena terjadi konflik dengan status sumber daya saat ini di server (*conflict with the current state of the target resource*).
- Pada aplikasi lelang parfum, menghapus item lelang yang sudah memiliki riwayat penawaran (*bid*) atau ulasan aktif akan merusak jejak audit dan menyebabkan inkonsistensi relasional data. Meskipun skema Prisma menyediakan konfigurasi `onDelete: Cascade`, handler aplikasi secara sadar mencegah penghapusan otomatis tersebut dan mengembalikan status 409 agar klien/admin mengetahui secara eksplisit bahwa terdapat entitas relasi yang menghalangi aksi hapus.

### 6.3 Batas Maksimum Paginasi (`batas=50`)
- Pembatasan nilai parameter `batas` pada maksimum 50 diatur secara ketat pada skema Zod `skemaKueriItem` (`.max(50)`). Tanpa pembatasan atas di sisi server, permintaan klien yang berniat jahat dapat mengirimkan parameter kueri ekstrim (seperti `batas=1000000`). Hal ini berisiko membebani memori server (*heap memory exhaustion*) dan memonopoli pool koneksi basis data PostgreSQL, yang berpotensi memicu serangan *Denial of Service* (DoS).

---

## 7. Catatan Pemanfaatan AI

| Komponen Evaluasi | Rincian Pencatatan Penggunaan AI |
|---|---|
| **Alat AI yang Digunakan** | Gemini 3.8 & Antigravity (VS Code Terminal Agent). |
| **Perintah / Prompt Utama** | 1. Meminta perancangan skema modular Zod v4 di `lib/skema.ts` agar kompatibel dengan form Modul 5 sekaligus mendukung API Modul 8.<br>2. Meminta implementasi helper RFC 9457 `problem()` dan `bacaId()` untuk Route Handlers Next.js 16.<br>3. Meminta penyusunan spesifikasi OpenAPI 3.1 di `docs/api/openapi.yaml` dan aturan linter `redocly.yaml`.<br>4. Meminta pembuatan dokumen teknis laporan praktikum sesuai rubrik penilaian. |
| **Bagian yang Dipakai & Disesuaikan** | - Arsitektur helper Problem Details pada `lib/api/problem.ts`.<br>- Pemetaan endpoint koleksi, item tunggal, dan resource berelasi pada `app/api/v1/`.<br>- Format dokumen OpenAPI 3.1.0 dan kerangka dokumen teknis Markdown. |
| **Cara Memverifikasi Kebenaran Hasil** | 1. Menjalankan kompilasi TypeScript statis via `npx tsc --noEmit` (hasil bersih tanpa galat tipe).<br>2. Menjalankan linter kode proyek via `npm run lint` (0 errors).<br>3. Menjalankan linter Redocly CLI via `npx @redocly/cli lint docs/api/openapi.yaml` (hasil *Your API description is valid*).<br>4. Memeriksa kepatuhan status code dan header terhadap RFC 9110 dan RFC 9457. |
