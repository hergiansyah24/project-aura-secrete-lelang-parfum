import dotenv from "dotenv";
import path from "node:path";
import { afterAll, vi } from "vitest";

vi.mock("server-only", () => ({}));

dotenv.config({
  path: path.resolve(process.cwd(), ".env.test"),
  override: false,
});

const rawDbUrl = process.env.DATABASE_URL?.trim();
if (!rawDbUrl) {
  throw new Error(
    "Penjaga DB Uji: DATABASE_URL belum diatur (pastikan .env.test tersedia)."
  );
}

let dbName = "";
try {
  dbName = new URL(rawDbUrl).pathname.replace(/^\//, "");
} catch {
  throw new Error("Penjaga DB Uji: format DATABASE_URL tidak valid.");
}

if (!dbName.includes("_uji")) {
  throw new Error(
    "Penjaga DB Uji: integrasi ditolak karena nama database tidak memuat '_uji'."
  );
}

afterAll(async () => {
  const { prisma } = await import("@/lib/prisma");
  await prisma.$disconnect();
});
