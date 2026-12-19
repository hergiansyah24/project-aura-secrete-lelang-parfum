# Tugas 3 Keamanan Siber (`sec-0.3`) — Simulasi Insiden End-to-End & Evaluasi Pascainsiden

- **Proyek**: `lelang-parfume` / Riggisa Parfume Secrète
- **Tanggal Simulasi**: 17 Desember 2026
- **Referensi Playbook**: `docs/Tugas_3/playbook-ir.md`
- **Bukti Terkait**: `security/bukti_tugas3/security-alerts.jsonl`, `security/bukti_tugas3/port-5432-after.txt`, `security/bukti_tugas3/backup-restore-test.txt`, `security/bukti_tugas3/gitleaks-report.txt`

---

## 1. Skenario Simulasi Insiden

**Judul Insiden**: *Serangan Kombinasi Brute-Force Login Admin, Probe Endpoint Administratif, dan Manipulasi Payload Lelang*  
**Klasifikasi Awal**: **P2 (Tinggi)** — Serangan aktif terdeteksi pada log terpusat, namun seluruh kontrol aplikasi (rate limiter `429`, RBAC `403`, otentikasi `401`) menahan akses ilegal. Untuk menguji kesiapan pemulihan menyeluruh, tim juga mengeksekusi validasi integritas database dan uji restore ke database uji (`riggisa_restore_test`).

---

## 2. Timeline Aktual Simulasi (WIB / UTC)

| Waktu (WIB) | Waktu (UTC) | Fase IR | Peran | Aktivitas & Bukti Terukur |
| :--- | :--- | :--- | :--- | :--- |
| `12:04:58.695` | `05:04:58.695Z` | **Deteksi** | Security Analyst | Skrip `trigger-attack-scenarios.ps1` memicu 6x brute-force login ke `/api/auth/login`; percobaan #5 (`12:04:58.965`) memicu `HTTP 429` dan alert `HIGH` (`RULE_AUTH_BRUTEFORCE_5X`). |
| `12:04:59.076` | `05:04:59.076Z` | **Deteksi** | Security Analyst | Terdeteksi 3x probe `/api/admin/users`, `/api/admin/audit-logs`, dan `DELETE /api/auctions/*` yang seluruhnya ditolak `HTTP 403` (`RULE_UNAUTH_ADMIN_ACCESS`). |
| `12:04:59.263` | `05:04:59.263Z` | **Deteksi** | Security Analyst | Terdeteksi 2x payload manipulatif (`' OR 1=1 --` dan `<script>alert(1)</script>`) ke `/api/bids/commit` & `/api/bids/reveal`, ditolak `HTTP 401`. |
| `12:05:30` | `05:05:30Z` | **Triase & Decision Point** | IC & Security Analyst | Seluruh 11 event serangan dikonfirmasi **True Positive** (bukan *False Positive* seperti 1x salah ketik di `12:04:58.607`). IC menetapkan status **P2** (layanan tetap berjalan, lanjutkan verifikasi penahanan & integritas). |
| `12:06:15` | `05:06:15Z` | **Penahanan (*Containment*)** | Tech Lead | Memverifikasi port `5432` hanya listening di `127.0.0.1` & `[::1]` (`port-5432-after.txt`), scan `nmap` IP LAN `10.7.7.54` menunjukkan `5432/tcp filtered` & `3000/tcp filtered`, serta memeriksa tidak ada kebocoran secret (`gitleaks` 0 temuan). |
| `12:07:30` | `05:07:30Z` | **Pemulihan & Uji Integritas** | Tech Lead | Menjalankan simulasi backup `riggisa_db` (`pg_dump`: **`3,573 detik`**, SHA-256 `56172E49...`) dan uji restore ke `riggisa_restore_test` (`psql`: **`1,584 detik`**, kecocokan baris 8 tabel 100% identik di `backup-restore-test.txt`). |
| `12:08:45` | `05:08:45Z` | **Verifikasi Akhir** | Security Analyst & IC | Layanan `GET /api/auctions` terverifikasi `200 OK`, TLS Caddy hanya menerima TLS 1.2 & 1.3 (`tls-audit.txt`), insiden dinyatakan **Selesai / Closed**. |

---

## 3. Perbandingan Durasi Aktual vs Target RTO / RPO

| Metrik | Target Playbook | Hasil Aktual Simulasi | Status |
| :--- | :---: | :---: | :---: |
| **Total Waktu Penanganan Insiden (Detection -> Verified Recovery)** | **RTO `<= 15 menit`** | **`~3 menit 47 detik`** (`12:04:58` -> `12:08:45`) | **TERCAPAI** (jauh di bawah batas 15 menit) |
| **Waktu Teknis Restore Database (`psql`)** | Bagian dari RTO (`<= 5 menit`) | **`1,584 detik`** (`1583 ms`) untuk 8 tabel (`72.638 bytes`) | **TERCAPAI** |
| **Kehilangan Data (RPO)** | **RPO `<= 5 menit`** (`0` untuk insiden P2) | **`0` data hilang** (seluruh 8 tabel pada `riggisa_db` & `riggisa_restore_test` cocok 100%) | **TERCAPAI** |

---

## 4. Evaluasi Pascainsiden (*Post-Incident Review*) & Rencana Perbaikan

### 4.1 Hal yang Berjalan Baik
1. **Rate Limiter & RBAC**: Serangan brute-force login otomatis diblokir pada percobaan ke-5 (`HTTP 429`), akses admin ilegal ditolak (`HTTP 403`), dan endpoint bid menolak permintaan tanpa sesi (`HTTP 401`).
2. **Segmentasi & TLS**: Port database `5432` tidak terekspos ke IP LAN (`filtered`), dan terminasi TLS lokal Caddy menolak TLS 1.0/1.1.
3. **Kecepatan Pemulihan**: Proses backup (`3,573 s`) dan restore (`1,584 s`) jauh lebih cepat dari target RTO 15 menit.

### 4.2 Celah & Rencana Perbaikan Konkret
| No | Temuan Saat Simulasi | Rencana Perbaikan Konkret | Target |
| :---: | :--- | :--- | :--- |
| 1 | Service `w32time` pada Windows 10 dalam status `Stopped` (meski offset NTP terukur kecil `-0,33s` via `w32tm /stripchart`). | Aktifkan dan jadwalkan service `w32time` agar sinkronisasi waktu berjalan otomatis saat boot. | Segera / Pra-produksi |
| 2 | Log terpusat JSONL saat ini masih dihasilkan melalui skrip harness pengujian (`trigger-attack-scenarios.ps1`), belum terintegrasi langsung sebagai *structured logger middleware* di Next.js ke file/SIEM. | Tambahkan middleware logging JSON terstruktur di Next.js yang menulis langsung ke `security-alerts.jsonl` atau *log shipper* lokal. | Milestone berikutnya |
| 3 | File backup `pg_dump` sementara masih berupa SQL polos (`%TEMP%`), belum terenkripsi otomatis dengan GPG/AES. | Otomatiskan skrip backup terjadwal dengan enkripsi file backup + verifikasi SHA-256 berkala. | Milestone berikutnya |
