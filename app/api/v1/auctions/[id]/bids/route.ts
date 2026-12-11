import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { syncAuctionStages } from "@/lib/auction-sync";
import { serializeBid } from "@/lib/api/auction";
import { parsePositiveIntId, problem } from "@/lib/api/problem";

type RouteContext = {
  params: Promise<{ id: string }>;
};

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
      select: {
        id: true,
        title: true,
        currentStage: true,
      },
    });

    if (!auction) {
      return problem(404, `Lelang dengan ID ${parsedId.id} tidak ditemukan.`);
    }

    const bids = await prisma.bid.findMany({
      where: { auctionId: parsedId.id },
      orderBy: { id: "asc" },
      include: {
        user: {
          select: {
            id: true,
            username: true,
          },
        },
      },
    });

    return NextResponse.json({
      data: bids.map((bid) => serializeBid(bid, auction.currentStage)),
      meta: {
        auctionId: auction.id,
        auctionTitle: auction.title,
        currentStage: auction.currentStage,
        total: bids.length,
      },
    });
  } catch (error) {
    console.error("GET /api/v1/auctions/[id]/bids error:", error);
    return problem(500, "Gagal mengambil daftar penawaran lelang.");
  }
}
