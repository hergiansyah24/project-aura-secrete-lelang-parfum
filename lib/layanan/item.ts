import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { DEFAULT_AUCTION_IMAGE_URL } from "@/lib/api/auction";
import { cakupanItem, type Pengguna } from "@/lib/otorisasi";
import { prisma } from "@/lib/prisma";

function whereCakupan(p: Pengguna): Prisma.AuctionWhereInput {
  const cakupan = cakupanItem(p);
  if ("userId" in cakupan) {
    return { userId: Number(cakupan.userId) };
  }
  return {};
}

const ITEM_SELECT = {
  id: true,
  title: true,
  perfumeHouse: true,
  startingPrice: true,
  currentStage: true,
  description: true,
  userId: true,
  createdAt: true,
} as const;

export async function daftarItemMilik(p: Pengguna) {
  return prisma.auction.findMany({
    where: whereCakupan(p),
    orderBy: { id: "desc" },
    select: ITEM_SELECT,
  });
}

export async function ambilItemMilik(p: Pengguna, id: number) {
  return prisma.auction.findFirst({
    where: {
      id,
      ...whereCakupan(p),
    },
    select: ITEM_SELECT,
  });
}

export interface UbahItemInput {
  title?: string;
  perfumeHouse?: string;
  startingPrice?: number;
  description?: string;
}

export async function ubahItemMilik(
  p: Pengguna,
  id: number,
  data: UbahItemInput
) {
  const payload: Prisma.AuctionUpdateManyMutationInput = {
    ...(data.title !== undefined ? { title: data.title } : {}),
    ...(data.perfumeHouse !== undefined
      ? { perfumeHouse: data.perfumeHouse }
      : {}),
    ...(data.startingPrice !== undefined
      ? { startingPrice: BigInt(data.startingPrice) }
      : {}),
    ...(data.description !== undefined
      ? { description: data.description }
      : {}),
  };

  const hasil = await prisma.auction.updateMany({
    where: {
      id,
      ...whereCakupan(p),
    },
    data: payload,
  });

  if (hasil.count === 0) {
    return null;
  }

  return ambilItemMilik(p, id);
}

export async function hapusItemMilik(p: Pengguna, id: number): Promise<boolean> {
  const hasil = await prisma.auction.deleteMany({
    where: {
      id,
      ...whereCakupan(p),
    },
  });

  return hasil.count > 0;
}

export interface BuatItemInput {
  title: string;
  perfumeHouse: string;
  startingPrice: number;
  description?: string;
}

export async function buatItemMilik(p: Pengguna, data: BuatItemInput) {
  const now = Date.now();
  const commitEndTime = new Date(now + 24 * 60 * 60 * 1000);
  const revealEndTime = new Date(now + 48 * 60 * 60 * 1000);

  return prisma.auction.create({
    data: {
      title: data.title,
      perfumeHouse: data.perfumeHouse,
      bottleYear: "2024",
      concentration: "Eau de Parfum",
      volumeMl: 50,
      description:
        data.description && data.description.length > 0
          ? data.description
          : `${data.title} oleh ${data.perfumeHouse}.`,
      topNotes: "Bergamot, Citrus",
      heartNotes: "Jasmine, Rose",
      baseNotes: "Sandalwood, Musk",
      imageUrl: DEFAULT_AUCTION_IMAGE_URL,
      startingPrice: BigInt(data.startingPrice),
      currentStage: "COMMIT",
      commitEndTime,
      revealEndTime,
      userId: Number(p.id),
    },
  });
}
