import { DEFAULT_AUCTION_IMAGE_URL } from "@/lib/api/auction";
import type { Pengguna } from "@/lib/otorisasi";
import { prisma } from "@/lib/prisma";

export const A: Pengguna = { id: "1001", peran: "PENGGUNA" };
export const B: Pengguna = { id: "1002", peran: "PENGGUNA" };
export const ADMIN: Pengguna = { id: "1003", peran: "ADMIN" };

const TEST_EMAILS = ["a@contoh.test", "b@contoh.test", "admin@contoh.test"];

export async function buatDataUji() {
  const existingUsers = await prisma.user.findMany({
    where: { email: { in: TEST_EMAILS } },
    select: { id: true },
  });
  const existingIds = existingUsers.map((u) => u.id);

  if (existingIds.length > 0) {
    await prisma.auction.deleteMany({
      where: { userId: { in: existingIds } },
    });
    await prisma.user.deleteMany({
      where: { id: { in: existingIds } },
    });
  }

  const userA = await prisma.user.create({
    data: {
      name: "Pengguna A",
      email: "a@contoh.test",
      role: "PENGGUNA",
    },
  });

  const userB = await prisma.user.create({
    data: {
      name: "Pengguna B",
      email: "b@contoh.test",
      role: "PENGGUNA",
    },
  });

  const userAdmin = await prisma.user.create({
    data: {
      name: "Admin Uji",
      email: "admin@contoh.test",
      role: "ADMIN",
    },
  });

  const now = Date.now();
  const item = await prisma.auction.create({
    data: {
      title: "Parfum Uji Milik A",
      perfumeHouse: "Maison Uji",
      bottleYear: "2024",
      concentration: "Eau de Parfum",
      volumeMl: 50,
      description: "Botol parfum uji untuk skenario otorisasi dan IDOR.",
      topNotes: "Bergamot",
      heartNotes: "Jasmine",
      baseNotes: "Sandalwood",
      imageUrl: DEFAULT_AUCTION_IMAGE_URL,
      startingPrice: BigInt(1500000),
      currentStage: "COMMIT",
      commitEndTime: new Date(now + 24 * 60 * 60 * 1000),
      revealEndTime: new Date(now + 48 * 60 * 60 * 1000),
      userId: userA.id,
    },
  });

  return {
    a: { id: String(userA.id), peran: "PENGGUNA" } satisfies Pengguna,
    b: { id: String(userB.id), peran: "PENGGUNA" } satisfies Pengguna,
    admin: { id: String(userAdmin.id), peran: "ADMIN" } satisfies Pengguna,
    item,
  };
}
