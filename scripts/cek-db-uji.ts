import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";

const envTestPath = path.resolve(process.cwd(), ".env.test");

if (!fs.existsSync(envTestPath)) {
  console.error(
    "GAGAL: File .env.test tidak ditemukan. Salin .env.test.example ke .env.test dan arahkan ke database uji (*_uji)."
  );
  process.exit(1);
}

dotenv.config({ path: envTestPath, override: false });

const dbUrl = process.env.DATABASE_URL?.trim();

if (!dbUrl) {
  console.error(
    "GAGAL: Variabel DATABASE_URL pada .env.test belum diatur."
  );
  process.exit(1);
}

let dbName = "";
try {
  const parsed = new URL(dbUrl);
  dbName = parsed.pathname.replace(/^\//, "");
} catch {
  console.error(
    "GAGAL: Format DATABASE_URL pada .env.test tidak valid."
  );
  process.exit(1);
}

if (!dbName.includes("_uji")) {
  console.error(
    "GAGAL: Database pengujian harus memuat '_uji' pada nama database (mis. riggisa_uji) agar database pengembangan tidak terhapus."
  );
  process.exit(1);
}

console.log(
  "OK: Verifikasi database pengujian lulus (.env.test tersedia dan mengarah ke database *_uji)."
);
