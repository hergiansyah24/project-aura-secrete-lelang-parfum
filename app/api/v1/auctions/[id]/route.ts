import { NextRequest, NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { syncAuctionStages } from "@/lib/auction-sync";
import { serializeAuction } from "@/lib/api/auction";
import { ambilSesi } from "@/lib/dal";
import { hapusItemMilik } from "@/lib/layanan/item";
import { catatKejadian } from "@/lib/log-keamanan";
import { cakupanItem, type Pengguna } from "@/lib/otorisasi";
import {
  hasPrismaErrorCode,
  parseJsonBody,
  parsePositiveIntId,
  problem,
  validationProblem,
} from "@/lib/api/problem";
import { patchAuctionSchema } from "@/schema";

function whereCakupan(p: Pengguna): Prisma.AuctionWhereInput {
  const cakupan = cakupanItem(p);
  if ("userId" in cakupan) {
    return { userId: Number(cakupan.userId) };
  }
  return {};
}

type RouteContext = {
  params: Promise<{ id: string }>;
};

const AUCTION_INCLUDE = {
  winner: {
    select: {
      id: true,
      username: true,
    },
  },
  _count: {
    select: {
      bids: true,
    },
  },
} as const;

export async function GET(_req: NextRequest, { params }: RouteContext) {
  try {
    const { id: rawId } = await params;
    const parsedId = parsePositiveIntId(rawId, "ID lelang");
    if (!parsedId.ok) {
      return parsedId.response;
    }

    await syncAuctionStages();

    const auction = await prisma.auction.findUnique({
      where: { id: parsedId.id },
      include: AUCTION_INCLUDE,
    });

    if (!auction) {
      return problem(404, `Lelang dengan ID ${parsedId.id} tidak ditemukan.`);
    }

    return NextResponse.json({
      data: serializeAuction(auction),
    });
  } catch (error) {
    console.error("GET /api/v1/auctions/[id] error:", error);
    return problem(500, "Gagal mengambil detail lelang.");
  }
}

export async function PATCH(req: NextRequest, { params }: RouteContext) {
  try {
    const pengguna = await ambilSesi();
    if (!pengguna) {
      return problem(401, "Autentikasi diperlukan.");
    }

    const { id: rawId } = await params;
    const parsedId = parsePositiveIntId(rawId, "ID lelang");
    if (!parsedId.ok) {
      return parsedId.response;
    }

    const bodyResult = await parseJsonBody(req);
    if (!bodyResult.ok) {
      return bodyResult.response;
    }

    const parsed = patchAuctionSchema.safeParse(bodyResult.data);
    if (!parsed.success) {
      return validationProblem(
        parsed.error,
        422,
        "Data pembaruan lelang tidak lolos validasi."
      );
    }

    const { startingPrice, ...rest } = parsed.data;
    const data: Prisma.AuctionUpdateManyMutationInput = {
      ...rest,
      ...(startingPrice !== undefined
        ? { startingPrice: BigInt(startingPrice) }
        : {}),
    };

    const cakupan = whereCakupan(pengguna);
    const hasil = await prisma.auction.updateMany({
      where: {
        id: parsedId.id,
        ...cakupan,
      },
      data,
    });

    if (hasil.count === 0) {
      catatKejadian("akses_ditolak", {
        userId: pengguna.id,
        itemId: parsedId.id,
        rute: "PATCH /api/v1/auctions/[id]",
      });
      return problem(404, `Lelang dengan ID ${parsedId.id} tidak ditemukan.`);
    }

    const updated = await prisma.auction.findUnique({
      where: { id: parsedId.id },
      include: AUCTION_INCLUDE,
    });

    if (!updated) {
      return problem(404, `Lelang dengan ID ${parsedId.id} tidak ditemukan.`);
    }

    revalidateTag("auctions", "max");

    return NextResponse.json({
      data: serializeAuction(updated),
    });
  } catch (error) {
    if (hasPrismaErrorCode(error, "P2025")) {
      const { id: rawId } = await params;
      return problem(404, `Lelang dengan ID ${rawId} tidak ditemukan.`);
    }

    console.error("PATCH /api/v1/auctions/[id] error:", error);
    return problem(500, "Gagal memperbarui data lelang.");
  }
}

export async function DELETE(_req: NextRequest, { params }: RouteContext) {
  try {
    const pengguna = await ambilSesi();
    if (!pengguna) {
      return problem(401, "Autentikasi diperlukan.");
    }

    const { id: rawId } = await params;
    const parsedId = parsePositiveIntId(rawId, "ID lelang");
    if (!parsedId.ok) {
      return parsedId.response;
    }

    // Meskipun relasi Bid -> Auction memakai onDelete: Cascade di schema Prisma,
    // penghapusan ditolak dengan 409 Conflict jika masih ada bid agar jejak lelang terjaga.
    const existing = await prisma.auction.findFirst({
      where: {
        id: parsedId.id,
        ...whereCakupan(pengguna),
      },
      select: {
        id: true,
        _count: {
          select: {
            bids: true,
          },
        },
      },
    });

    if (!existing) {
      return problem(404, `Lelang dengan ID ${parsedId.id} tidak ditemukan.`);
    }

    if (existing._count.bids > 0) {
      return problem(
        409,
        `Lelang ${parsedId.id} masih memiliki ${existing._count.bids} penawaran (bid) dan tidak dapat dihapus.`
      );
    }

    const terhapus = await hapusItemMilik(pengguna, parsedId.id);
    if (!terhapus) {
      return problem(404, `Lelang dengan ID ${parsedId.id} tidak ditemukan.`);
    }

    revalidateTag("auctions", "max");

    return new NextResponse(null, { status: 204 });
  } catch (error) {
    if (hasPrismaErrorCode(error, "P2003")) {
      const { id: rawId } = await params;
      return problem(
        409,
        `Lelang ${rawId} tidak dapat dihapus karena masih terhubung dengan data lain.`
      );
    }

    if (hasPrismaErrorCode(error, "P2025")) {
      const { id: rawId } = await params;
      return problem(404, `Lelang dengan ID ${rawId} tidak ditemukan.`);
    }

    console.error("DELETE /api/v1/auctions/[id] error:", error);
    return problem(500, "Gagal menghapus data lelang.");
  }
}
