import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { DEFAULT_AUCTION_IMAGE_URL } from "@/lib/api/auction";
import type { Pengguna, Peran } from "@/lib/otorisasi";
import { prisma } from "@/lib/prisma";

const authUji = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
  },
  user: {
    additionalFields: {
      role: {
        type: ["PENGGUNA", "ADMIN"],
        required: false,
        defaultValue: "PENGGUNA",
        input: false,
      },
    },
  },
  advanced: {
    database: {
      generateId: "serial",
    },
  },
});

function pastikanDatabaseUji(): void {
  const rawDbUrl = process.env.DATABASE_URL?.trim();
  if (!rawDbUrl) {
    throw new Error(
      "Penjaga DB Uji: DATABASE_URL belum diatur. Jalankan dengan .env.test."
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
      "Penjaga DB Uji: operasi destruktif ditolak karena database tidak memuat '_uji'."
    );
  }
}

/**
 * Menghapus seluruh baris tabel di database uji sesuai urutan relasi FK.
 * Selalu menolak bila DATABASE_URL tidak mengarah ke database *_uji.
 */
export async function bersihkanDb(): Promise<void> {
  pastikanDatabaseUji();

  await prisma.auditLog.deleteMany();
  await prisma.bid.deleteMany();
  await prisma.auction.deleteMany();
  await prisma.session.deleteMany();
  await prisma.account.deleteMany();
  await prisma.verification.deleteMany();
  await prisma.cryptoKey.deleteMany();
  await prisma.user.deleteMany();
}

export interface AkunUji extends Pengguna {
  numericId: number;
  email: string;
  name: string;
  username: string;
}

/**
 * Membuat akun uji memakai domain @uji.local dan process.env.SANDI_UJI
 * melalui Better Auth `auth.api.signUpEmail`, lalu mengatur peran via Prisma.
 */
export async function buatAkunUji(
  nama: string,
  peran: Peran = "PENGGUNA"
): Promise<AkunUji> {
  pastikanDatabaseUji();

  const sandi = process.env.SANDI_UJI;
  if (!sandi || sandi.length < 8) {
    throw new Error(
      "SANDI_UJI wajib diatur di .env.test (minimal 8 karakter)."
    );
  }

  const slug = nama.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "");
  if (!slug) {
    throw new Error("Nama akun uji tidak valid.");
  }

  const email = `${slug}@uji.local`;

  await authUji.api.signUpEmail({
    body: {
      name: nama,
      email,
      password: sandi,
    },
  });

  const updated = await prisma.user.update({
    where: { email },
    data: {
      role: peran,
      username: slug,
      emailVerified: true,
    },
    select: {
      id: true,
      name: true,
      email: true,
      username: true,
      role: true,
    },
  });

  return {
    id: String(updated.id),
    numericId: updated.id,
    email: updated.email,
    name: updated.name,
    username: updated.username ?? slug,
    peran: updated.role === "ADMIN" ? "ADMIN" : "PENGGUNA",
  };
}

export interface OpsiItemUji {
  id?: number;
  perfumeHouse?: string;
  startingPrice?: number;
  description?: string;
  currentStage?: "COMMIT" | "REVEAL" | "COMPLETED";
}

/**
 * Membuat record lelang parfum (Auction) di database uji.
 * Jika `id` eksplisit diberikan (mis. 9001, 9002), sequence PostgreSQL
 * otomatis disinkronkan agar insert berikutnya tidak bentrok PK.
 */
export async function buatItemUji(
  userId: number | string,
  title: string,
  opsi: OpsiItemUji = {}
) {
  pastikanDatabaseUji();

  const numericUserId = Number(userId);
  const now = Date.now();
  const commitEndTime = new Date(now + 24 * 60 * 60 * 1000);
  const revealEndTime = new Date(now + 48 * 60 * 60 * 1000);
  const perfumeHouse = opsi.perfumeHouse ?? "Maison Uji Secrète";
  const startingPrice = opsi.startingPrice ?? 15000000;
  const description =
    opsi.description ?? `${title} oleh ${perfumeHouse} untuk pengujian otomatis.`;

  const created = await prisma.auction.create({
    data: {
      ...(opsi.id !== undefined ? { id: opsi.id } : {}),
      title,
      perfumeHouse,
      bottleYear: "2024",
      concentration: "Extrait de Parfum",
      volumeMl: 50,
      description,
      topNotes: "Bergamot, Citrus",
      heartNotes: "Jasmine, Rose",
      baseNotes: "Sandalwood, Amber",
      imageUrl: DEFAULT_AUCTION_IMAGE_URL,
      startingPrice: BigInt(startingPrice),
      currentStage: opsi.currentStage ?? "COMMIT",
      commitEndTime,
      revealEndTime,
      userId: numericUserId,
    },
  });

  if (opsi.id !== undefined) {
    await prisma.$executeRawUnsafe(
      `SELECT setval(pg_get_serial_sequence('auctions', 'id'), COALESCE((SELECT MAX(id) FROM auctions), 1), true)`
    );
  }

  return created;
}
