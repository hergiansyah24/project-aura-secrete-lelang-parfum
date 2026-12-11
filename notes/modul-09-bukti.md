# Bukti Verifikasi Modul 9 (Bagian 1)

## 1. `GET /api/v1/cuaca` — 200 OK

```http
HTTP/1.1 200 OK
vary: rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch
cache-control: no-store
content-type: application/json
Date: Thu, 10 Dec 2026 01:20:10 GMT
Connection: keep-alive
Keep-Alive: timeout=5
Transfer-Encoding: chunked

{"suhuC":29.2,"waktu":"2026-12-10T08:15"}
```

## 2. `GET /api/v1/cuaca` — 503 Service Unavailable (`CUACA_API_URL=https://api.open-meteo.invalid/v1/forecast`)

```http
HTTP/1.1 503 Service Unavailable
vary: rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch
content-type: application/problem+json
Date: Thu, 10 Dec 2026 01:20:57 GMT
Connection: keep-alive
Keep-Alive: timeout=5
Transfer-Encoding: chunked

{"type":"about:blank","title":"Service Unavailable","status":503,"detail":"The weather service is currently unreachable. Please try again later."}
```

Log server:

```text
cuaca: gagal TypeError
 GET /api/v1/cuaca 503 in 674ms (next.js: 460ms, application-code: 214ms)
```

## 3. Hasil `npm run test:run` (Modul 9 — Bagian 4 / Checkpoint 4)

```text
> lelang-parfume@0.1.0 test:run
> vitest run

 RUN  v5.1.2 C:/Users/lenovo/Documents/SEMESTER 5/PemWeb.project/lelang-parfume

 ✓ tests/api/auctions-id.test.ts (5 tests) 1136ms
   ✓ /api/v1/auctions/[id] (5)
     ✓ GET mengembalikan 200 untuk ID yang ada 994ms
 ✓ tests/api/auctions.test.ts (10 tests) 674ms
   ✓ /api/v1/auctions (10)
     ✓ GET mengembalikan 200 beserta satu data lelang dan metadata paginasi 524ms

 Test Files  2 passed (2)
      Tests  15 passed (15)
   Start at  14:29:21
   Duration  6.68s (import 53%, tests 32%, transform 14%, worker 1%)
```

## 4. Mutation Testing (Ubah Sementara `422` → `400` di `POST /api/v1/auctions`)

```text
 ❯ tests/api/auctions.test.ts (10 tests | 3 failed) 995ms
   ❯ /api/v1/auctions (10)
     × POST mengembalikan 422 Problem Details (field wajib tidak lengkap) tanpa memanggil revalidateTag 24ms
     × POST mengembalikan 422 Problem Details (title kurang dari 3 karakter) tanpa memanggil revalidateTag 14ms
     × POST mengembalikan 422 Problem Details (startingPrice bernilai 0) tanpa memanggil revalidateTag 14ms

AssertionError: expected 400 to be 422 // Object.is equality

- Expected
+ Received

- 422
+ 400

 ❯ tests/api/auctions.test.ts:158:26
```
