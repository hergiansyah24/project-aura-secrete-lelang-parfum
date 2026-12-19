# Tugas 3 Keamanan Siber (`sec-0.3`) — Bagian A: Keamanan Jaringan, TLS, Secret, dan Data

- **Proyek**: `lelang-parfume` / Riggisa Parfume Secrète (Next.js 16 + Prisma 7 + PostgreSQL 18 lokal di Windows 10)
- **Tanggal Audit & Hardening**: 17 Desember 2026
- **Referensi Risiko Awal**: `security/risk_register.md` (R01–R05)

---

## 1. Firewall & Segmentasi Jaringan (Port 3000, 5432, dan 8443)

### 1.1 Kondisi Sebelum (*Before*)
Bukti tersimpan di `security/bukti_tugas3/port-5432-before.txt`:
- **PostgreSQL (`5432`)**: `Get-NetTCPConnection` dan `netstat -ano` menunjukkan proses PostgreSQL (PID `5640`) listening di `0.0.0.0:5432` dan `[::]:5432` (seluruh antarmuka jaringan).
- **Scan `nmap -sT -Pn -p 5432,3000 10.7.7.54` (IP LAN)**: `5432/tcp open postgresql` (terekspos ke jaringan LAN), `3000/tcp filtered ppp`.
- **Scan `nmap -sT -Pn -p 5432,3000 127.0.0.1`**: `5432/tcp open postgresql`, `3000/tcp filtered ppp`.

### 1.2 Tindakan Hardening
1. Memeriksa file konfigurasi aktif PostgreSQL 18 melalui `SHOW config_file;` dan `SHOW data_directory;` (`psql`):
   - File konfigurasi aktif ternyata `C:\PostgreSQL\postgresql.conf` (bukan `C:\Program Files\PostgreSQL\18\data\postgresql.conf`).
2. Mengubah baris 60 pada `C:\PostgreSQL\postgresql.conf`:
   - Dari `listen_addresses = '*'` menjadi `listen_addresses = 'localhost'`.
3. Untuk aplikasi Next.js (port `3000`), dijalankan terikat ke loopback (`-H 127.0.0.1`) di belakang reverse proxy TLS Caddy (`bind 127.0.0.1` pada port `8443`).
4. Service `postgresql-x64-18` di-restart via PowerShell Administrator dan hasil verifikasi sesudah (*After*) tersimpan di `security/bukti_tugas3/port-5432-after.txt`:
   - **`Get-NetTCPConnection` & `netstat -ano`**: Port `5432` (PID `528`) sekarang **hanya** listening di `127.0.0.1:5432` dan `[::1]:5432` (tidak lagi di `0.0.0.0:5432` maupun `[::]:5432`).
   - **Scan `nmap -sT -Pn -p 5432,3000 10.7.7.54` (IP LAN)**: `5432/tcp filtered postgresql` dan `3000/tcp filtered ppp` (keduanya **tidak terekspos** ke jaringan LAN).
   - **Scan `nmap -sT -Pn -p 5432,3000 127.0.0.1`**: `5432/tcp open postgresql` (hanya dapat diakses dari localhost).

---

## 2. Konfigurasi TLS Lokal Tanpa Protokol Usang

### 2.1 Konfigurasi Reverse Proxy TLS (`security/Caddyfile`)
Terminasi TLS lokal dikonfigurasi menggunakan **Caddy v2.11.9** pada `https://localhost:8443` dengan binding eksklusif `bind 127.0.0.1` yang mem-proxy ke `127.0.0.1:3000`:
- Protokol yang diizinkan: **`tls1.2` dan `tls1.3` saja** (`protocols tls1.2 tls1.3`).
- Header keamanan tambahan: `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`.

### 2.2 Hasil Pengujian TLS (`security/bukti_tugas3/tls-audit.txt`)
Pengujian menggunakan `openssl s_client` (OpenSSL 3.5.7) dan `nmap -sT -Pn --script ssl-enum-ciphers -p 8443 127.0.0.1`:
- **Listening Socket**: `127.0.0.1:8443` (tidak terikat ke `0.0.0.0` maupun IP LAN).
- **TLS 1.0 (`-tls1`)**: **Ditolak** (`no protocols available` / handshake 0 byte dibaca).
- **TLS 1.1 (`-tls1_1`)**: **Ditolak** (`no protocols available` / handshake 0 byte dibaca).
- **TLS 1.2 (`-tls1_2`)**: **Diterima** — `Protocol: TLSv1.2`, `Cipher: ECDHE-ECDSA-AES128-GCM-SHA256`.
- **TLS 1.3 (`-tls1_3`)**: **Diterima** — `Protocol: TLSv1.3`, `Cipher: TLS_AES_128_GCM_SHA256`.
- **Nmap port `8443/tcp`**: `open https-alt` pada `127.0.0.1`.

---

## 3. Pemindaian Secret Riwayat Git Penuh (`gitleaks`)

- **Perintah**: `gitleaks detect --source . --verbose --redact`
- **Alat**: Gitleaks v8.30.1
- **Cakupan**: **28 commits** (~4,18 MB) pada seluruh riwayat Git dalam **3,23 detik**.
- **Hasil**: **`no leaks found`** (exit code `0`).
- **Bukti**: `security/bukti_tugas3/gitleaks-report.txt`.

---

## 4. Klasifikasi Data, Kontrol Perlindungan, dan Uji Backup/Restore

### 4.1 Klasifikasi & Kontrol Perlindungan Data
| Kelas Data | Contoh Data di Proyek | Kontrol Perlindungan |
| :--- | :--- | :--- |
| **Publik** | Katalog lelang parfum (`auctions` publik), status lelang, ledger komitmen publik | Read-only via endpoint publik; validasi input dengan Zod; sanitasi output UI. |
| **Internal** | Log audit aplikasi (`audit_logs`), metadata migrasi (`_prisma_migrations`), konfigurasi non-rahasia | Akses dibatasi hanya untuk peran `ADMIN` dengan otorisasi sesi server-side. |
| **Rahasia / PII** | Data akun pengguna (`users`, `account`, `session`), email, kredensial login, isi backup database | Password di-hash menggunakan `bcrypt`; cookie sesi `HttpOnly`; akses DB dibatasi ke `localhost`; backup disimpan di luar repo. |
| **Kriptografis** | Kunci enkripsi AEAD (`AES-256-GCM`), commitment hash/nonce lelang tertutup, secret `.env` | Disimpan di `.env` (di-`gitignore`, terverifikasi bersih di Git via `gitleaks`); fail-closed validation jika secret tidak valid. |

### 4.2 Uji Backup & Pemulihan Database (`security/bukti_tugas3/backup-restore-test.txt`)
Pengujian dilakukan menggunakan `C:\Program Files\PostgreSQL\18\bin\pg_dump.exe` dan `psql.exe` tanpa mengubah atau menghapus data pada database utama `riggisa_db`:
- **Database sumber**: `riggisa_db`
- **Database uji restore**: `riggisa_restore_test`
- **File backup sementara (di luar repo)**: `%TEMP%\riggisa_db_backup_tugas3.sql` (`72.638 bytes`)
- **Checksum SHA-256**: `56172E49AA9E98CD9DC84AC2346237E01790F1DA7B109F758ED0DE2BCAA1C50A`
- **Durasi Backup (`pg_dump`)**: **`3573 ms` (`3,573 detik`)**
- **Durasi Restore (`psql`)**: **`1583 ms` (`1,584 detik`)**, exit code `0`
- **Verifikasi Integritas Jumlah Baris**: **MATCH (100% identik)** pada seluruh 8 tabel (`_prisma_migrations`: 4, `account`: 9, `auctions`: 7, `audit_logs`: 245, `bids`: 4, `session`: 10, `users`: 16, `verification`: 0).

---

## 5. Analisis Perbandingan Sebelum vs Sesudah Terhadap Risiko Prioritas

| ID / Risiko Prioritas | Kondisi Sebelum | Kondisi Sesudah Hardening | Perubahan Skor / Status | Risiko Tersisa (*Residual Risk*) & Alasan |
| :--- | :--- | :--- | :--- | :--- |
| **R-NET-01: Eksposur Port Database (`5432`) & Aplikasi (`3000`) ke LAN** | PostgreSQL listening di `0.0.0.0:5432` & `[::]:5432`; `nmap` ke IP LAN `10.7.7.54` menunjukkan `5432/tcp open`. | `C:\PostgreSQL\postgresql.conf` diubah ke `listen_addresses = 'localhost'` & service `postgresql-x64-18` sudah di-restart (`127.0.0.1:5432` & `[::1]:5432` saja; `nmap` IP LAN `10.7.7.54` menunjukkan `5432/tcp filtered` & `3000/tcp filtered`). Caddy & Next.js diikat ke `127.0.0.1`. | **Turun** (dari Tinggi ke Rendah). | Koneksi lokal dari proses lain di mesin yang sama tetap dapat mengakses `127.0.0.1:5432` jika memiliki kredensial DB; dimitigasi dengan otentikasi user PostgreSQL. |
| **R-TLS-01: Trafik Lokal Tanpa TLS / Risiko Protokol Usang** | Aplikasi diakses melalui HTTP polos (`http://localhost:3000`) tanpa terminasi TLS atau penegakan versi TLS. | Reverse proxy Caddy aktif di `127.0.0.1:8443` dengan `protocols tls1.2 tls1.3` dan header HSTS; uji OpenSSL membuktikan TLS 1.0/1.1 ditolak dan TLS 1.2/1.3 diterima. | **Turun** (dari Sedang-Tinggi ke Rendah). | Sertifikat lokal menggunakan `tls internal` (self-signed CA lokal) sehingga browser/klien menampilkan peringatan trust kecuali CA lokal dipercaya; aman untuk lingkungan uji lokal. |
| **R01: Kebocoran Secret Kriptografi & Kredensial di Git** | Belum pernah diaudit dengan pemindai secret di seluruh riwayat commit Git. | Pemindaian `gitleaks` pada 28 commit (~4,18 MB) menghasilkan `no leaks found`. | **Turun** (Likelihood 2 -> 1, Skor 10 -> 5). | Risiko kebocoran secret dari file `.env` lokal di luar Git (mis. salah salin atau akses file sistem) tetap ada sehingga `.env` wajib dijaga di luar VCS. |
| **R04: Kehilangan / Kerusakan Data Sensitif DB & Kegagalan Pemulihan** | Belum ada uji backup-restore terukur dan verifikasi checksum SHA-256. | Uji `pg_dump` (3,573 s) + SHA-256 + restore `psql` ke `riggisa_restore_test` (1,584 s) berhasil dengan kecocokan baris 100%. | **Turun** (dari Tinggi [10] ke Rendah-Sedang [5]). | Backup saat ini bersifat manual dan belum terenkripsi di disk (`%TEMP%`); diperlukan penjadwalan rutin dan enkripsi file backup untuk produksi. |
