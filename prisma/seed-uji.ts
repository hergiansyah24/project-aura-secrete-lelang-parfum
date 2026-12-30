import dotenv from "dotenv";
import path from "node:path";

dotenv.config({
  path: path.resolve(process.cwd(), ".env.test"),
  override: false,
});

import { prisma } from "../lib/prisma";
import { bersihkanDb, buatAkunUji, buatItemUji } from "../tests/fixture";

async function main() {
  await bersihkanDb();

  const pengguna1 = await buatAkunUji("pengguna1", "PENGGUNA");
  const pengguna2 = await buatAkunUji("pengguna2", "PENGGUNA");
  const admin = await buatAkunUji("admin", "ADMIN");

  await buatItemUji(
    pengguna1.numericId,
    "Baccarat Vintage Milik Pengguna 1",
    {
      id: 9001,
      perfumeHouse: "Baccarat Parfumeur",
      startingPrice: 42000000,
      description: "Botol parfum kolektor untuk pengujian E2E milik pengguna1.",
    }
  );

  await buatItemUji(
    pengguna2.numericId,
    "Guerlain Rahasia Milik Pengguna 2",
    {
      id: 9002,
      perfumeHouse: "Maison Guerlain",
      startingPrice: 58000000,
      description: "Botol parfum privat milik pengguna2 untuk uji batas akses IDOR.",
    }
  );

  console.log(
    `Seed uji selesai: ${pengguna1.email}, ${pengguna2.email}, ${admin.email}; lelang ID 9001 & 9002.`
  );
}

main()
  .catch((error) => {
    console.error("Gagal menjalankan seed-uji:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
