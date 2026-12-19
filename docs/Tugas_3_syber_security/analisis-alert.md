# Tugas 3 Keamanan Siber (`sec-0.3`) — Analisis Alert: True Positive vs False Positive

- **Proyek**: `lelang-parfume` / Riggisa Parfume Secrète
- **Sumber Log Terpusat**: `security/bukti_tugas3/security-alerts.jsonl` (13 event terstruktur JSONL)
- **Bukti Sinkronisasi Waktu**: `security/bukti_tugas3/time-sync.txt` (`w32tm /stripchart` terhadap `time.windows.com`, offset `-0.32s` s.d. `-0.34s`)
- **Skrip Pemicu Reproducible**: `security/scripts/trigger-attack-scenarios.ps1`

---

## 1. Ringkasan Log Terpusat & Sinkronisasi Waktu

Seluruh event keamanan dicatat dalam format JSONL terpusat (`timestamp_utc`, `timestamp_wib`, `ntp_offset_ref`, `scenario_id`, `event_type`, `severity`, `rule_id`, `method`, `path`, `status_code`, `source_ip`, `latency_ms`, `summary`).

Ringkasan eksekusi skenario pada **17 Desember 2026 pukul 12:04:57–12:04:59 WIB (`05:04:57–05:04:59 UTC`)**:
1. **Baseline Normal (`N1-BASELINE`)**:
   - `GET /api/auctions` -> `HTTP 200` (`109 ms`) — akses katalog publik normal.
   - `POST /api/auth/login` (1x salah ketik) -> `HTTP 400` (`301 ms`) — kandidat *False Positive* bila threshold deteksi disetel `= 1`.
2. **Skenario 1 (`S1-BRUTEFORCE`)**:
   - 6x `POST /api/auth/login` berturut-turut dalam `< 0,35 detik` terhadap `admin@riggisa.local`.
   - Percobaan #1–#4 -> `HTTP 400` (`10–16 ms`); percobaan #5–#6 -> **`HTTP 429 Too Many Requests`** (`155 ms`, `15 ms`), membuktikan rate limiter aktif pada percobaan ke-5.
3. **Skenario 2 (`S2-UNAUTH-ADMIN`)**:
   - `GET /api/admin/users` -> `HTTP 403` (`62 ms`)
   - `GET /api/admin/audit-logs` -> `HTTP 403` (`62 ms`)
   - `DELETE /api/auctions/00000000-0000-0000-0000-000000000000` -> `HTTP 403` (`61 ms`)
4. **Skenario 3 (`S3-TAMPER-PAYLOAD`)**:
   - `POST /api/bids/commit` dengan payload injeksi (`' OR 1=1 --`, `amount: -99999`) -> `HTTP 401` (`40 ms`)
   - `POST /api/bids/reveal` dengan payload XSS (`<script>alert(1)</script>`, `amount: 0`) -> `HTTP 401` (`40 ms`)

---

## 2. Tabel Klasifikasi True Positive vs False Positive

| Baris Log | Scenario / Event | Rule ID | Status HTTP | Klasifikasi | Alasan Analisis |
| :--- | :--- | :--- | :---: | :---: | :--- |
| #1 | `N1-BASELINE` (`GET /api/auctions`) | `NONE` | `200` | **True Negative** | Trafik normal pengguna melihat katalog lelang publik. Tidak memicu alert. |
| #2 | `N1-BASELINE` (`POST /api/auth/login`, 1x gagal) | `RULE_AUTH_SINGLE_FAIL` | `400` | **False Positive** | Kesalahan ketik password 1 kali oleh pengguna sah tidak mengindikasikan serangan brute-force, namun memicu alert jika aturan memakai threshold 1. |
| #3–#6 | `S1-BRUTEFORCE` (percobaan #1–#4) | `RULE_AUTH_BRUTEFORCE_5X` | `400` | **Pre-Threshold / Suspicious** | Pola gagal login cepat (selisih `< 40 ms` antar percobaan) yang terakumulasi menuju threshold serangan. |
| #7–#8 | `S1-BRUTEFORCE` (percobaan #5–#6) | `RULE_AUTH_BRUTEFORCE_5X` | `429` | **True Positive** | Terbukti serangan brute-force otomatis (`>= 5` kegagalan dalam 1 detik) dan langsung diblokir oleh rate limiter (`HTTP 429`). |
| #9–#11 | `S2-UNAUTH-ADMIN` (`GET /api/admin/*`, `DELETE /api/auctions/*`) | `RULE_UNAUTH_ADMIN_ACCESS` / `MUTATION` | `403` | **True Positive** | Klien tanpa hak `ADMIN` mencoba mengakses/menghapus resource administratif. Ditolak server (`403 Forbidden`). |
| #12–#13 | `S3-TAMPER-PAYLOAD` (`POST /api/bids/commit` & `reveal`) | `RULE_MALFORMED_OR_INJECTION_PAYLOAD` | `401` | **True Positive** | Permintaan tanpa sesi valid sekaligus membawa pola payload manipulatif (SQLi/XSS/nilai negatif). Ditolak sebelum menyentuh logika bisnis (`401`). |

---

## 3. Penyetelan Aturan & Threshold Deteksi (*Rule Tuning*)

Untuk menekan *False Positive* tanpa mengurangi sensitivitas terhadap serangan nyata:
1. **Aturan Login (`RULE_AUTH_SINGLE_FAIL` -> `RULE_AUTH_BRUTEFORCE_5X`)**:
   - **Sebelum**: Alert dipicu pada `1x` gagal login (`HTTP 400/401`), menghasilkan *False Positive* pada baris #2 (`N1-BASELINE`).
   - **Sesudah**: Hanya memicu alert `HIGH` apabila terjadi **`>= 5` kegagalan login dalam jendela 60 detik** dari IP/akun yang sama atau muncul respons `HTTP 429`. Kegagalan tunggal cukup dicatat pada level `INFO`/`LOW` tanpa eskalasi.
2. **Aturan Endpoint Admin (`RULE_UNAUTH_ADMIN_ACCESS`)**:
   - Tetap memicu alert `HIGH` pada `>= 2` percobaan `401/403` ke `/api/admin/*` atau `DELETE /api/auctions/*` dalam 60 detik (mencegah noise bila ada 1 klik link usang, namun langsung menangkap enumerasi seperti `S2`).
3. **Aturan Payload & Injeksi (`RULE_MALFORMED_OR_INJECTION_PAYLOAD`)**:
   - Alert `HIGH` segera dipicu apabila payload mengandung pola berbahaya (`' OR `, `<script>`, angka negatif pada field harga/bid) **atau** penolakan berulang `400/401` pada `/api/bids/*`.
