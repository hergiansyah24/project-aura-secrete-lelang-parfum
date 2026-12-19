# Tugas 3 Keamanan Siber (`sec-0.3`) — Playbook Incident Response (IR)

- **Proyek**: `lelang-parfume` / Riggisa Parfume Secrète
- **Lingkup**: Aplikasi Web Next.js 16 (`127.0.0.1:3000`), Reverse Proxy TLS Caddy (`127.0.0.1:8443`), dan PostgreSQL 18 (`127.0.0.1:5432` / `riggisa_db`).

---

## 1. Peran & Tanggung Jawab Tim IR

| Peran | Tanggung Jawab Utama |
| :--- | :--- |
| **Incident Commander (IC)** | Memimpin koordinasi insiden, mengambil keputusan eskalasi (P1/P2/P3), menyetujui langkah penahanan yang berdampak pada ketersediaan layanan, serta memimpin evaluasi pascainsiden. |
| **Security Analyst** | Memantau log terpusat (`security-alerts.jsonl` dan `audit_logs`), melakukan triase *True Positive* vs *False Positive*, mengumpulkan bukti forensik (log, hash, koneksi jaringan), dan memverifikasi hasil pemulihan. |
| **Tech Lead / Developer** | Mengeksekusi tindakan teknis: memblokir IP/sesi, merotasi secret/kredensial, menambal celah kode/konfigurasi, menjalankan restore PostgreSQL (`pg_dump`/`psql`), dan memvalidasi layanan kembali normal. |

---

## 2. Target Pemulihan (RTO & RPO)

| Metrik | Target | Dasar Penetapan |
| :--- | :--- | :--- |
| **RTO (Recovery Time Objective)** | **`<= 15 menit`** | Meliputi triase (3 mnt), penahanan/isolasi (4 mnt), restore/restart layanan & validasi (5 mnt), dan verifikasi akhir (3 mnt). Uji teknis restore `riggisa_db` tercatat hanya `1,584 detik` (`1583 ms`). |
| **RPO (Recovery Point Objective)** | **`<= 5 menit`** (untuk skenario darurat dengan backup terjadwal) / **`0` data transaksi hilang** untuk insiden tanpa kerusakan DB | Didukung oleh durasi `pg_dump` yang sangat cepat (`3,573 detik` untuk `72.638 bytes`) dan pencatatan `audit_logs` di PostgreSQL. |

---

## 3. Matriks Klasifikasi & *Decision Point*

| Tingkat Keparahan | Kriteria Pemicu | *Decision Point* (Keputusan IC) |
| :--- | :--- | :--- |
| **P1 (Kritis)** | Indikasi kompromi akun `ADMIN`, kebocoran secret `.env`, atau modifikasi/korupsi data `riggisa_db`. | **Hentikan layanan publik segera** (matikan listener proxy/aplikasi), isolasi sesi, wajib rotasi secret & verifikasi/restore DB. |
| **P2 (Tinggi)** | Serangan aktif terdeteksi namun masih tertahan kontrol (`S1-BRUTEFORCE` `429`, `S2-UNAUTH-ADMIN` `403`, `S3-TAMPER-PAYLOAD` `401`). | **Pertahankan layanan tetap berjalan**, aktifkan penahanan terarah (blokir sumber/rate limit, audit akun target), pantau ketat 30 menit. |
| **P3 (Rendah)** | *False Positive* atau anomali tunggal (`N1-BASELINE` 1x `400`). | Tidak perlu penahanan; catat untuk *rule tuning* di dokumen analisis alert. |

---

## 4. Prosedur Operasional Standar (Tahap demi Tahap)

### Fase 1: Deteksi & Triase (Target: `<= 3 menit`)
1. Security Analyst memeriksa alert pada `security/bukti_tugas3/security-alerts.jsonl` dan mencocokkan timestamp WIB/UTC (terverifikasi NTP).
2. Verifikasi apakah alert merupakan *True Positive* (berulang/pola serangan) atau *False Positive*.
3. Tentukan tingkat keparahan (P1/P2/P3) dan laporkan ke IC.

### Fase 2: Penahanan / *Containment* (Target: `<= 4 menit`)
1. **Penahanan Jangka Pendek**:
   - Untuk P2: Pastikan rate limit (`429`) dan kontrol RBAC (`403`) memblokir permintaan; tambahkan aturan Windows Firewall / blokir IP sumber bila serangan berasal dari luar loopback.
   - Untuk P1: Hentikan proses Caddy (`8443`) / Next.js (`3000`) sementara agar tidak ada transaksi baru yang masuk.
   - Pastikan PostgreSQL tetap hanya listening di `127.0.0.1:5432` (`Get-NetTCPConnection -LocalPort 5432`).
2. **Penahanan Jangka Panjang**:
   - Revokasi seluruh sesi aktif pada tabel `session` (khusus P1).
   - Rotasi `BETTER_AUTH_SECRET` / kunci AEAD di `.env` (khusus indikasi kebocoran secret).

### Fase 3: Pemulihan / *Recovery* (Target: `<= 5 menit`)
1. Periksa integritas kode & riwayat Git (`gitleaks detect --source . --redact`).
2. Jika terjadi kerusakan data DB (P1), lakukan restore dari backup terakhir yang terverifikasi SHA-256 menggunakan `psql.exe`.
3. Validasi konfigurasi TLS Caddy (`security/Caddyfile` dengan `protocols tls1.2 tls1.3`) dan jalankan kembali Next.js pada `127.0.0.1:3000`.

### Fase 4: Verifikasi & Pascainsiden (Target: `<= 3 menit` verifikasi + evaluasi)
1. Uji endpoint kesehatan (`GET /api/auctions` -> `200 OK`) dan pastikan tidak ada port non-loopback yang terbuka (`nmap`).
2. Lakukan evaluasi pascainsiden (*post-incident review*) maksimal 24 jam setelah insiden selesai: dokumentasikan timeline, akar masalah, perbandingan aktual vs RTO/RPO, dan tindak lanjut perbaikan.
