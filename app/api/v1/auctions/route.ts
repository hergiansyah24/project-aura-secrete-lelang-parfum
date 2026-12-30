import { NextRequest, NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { syncAuctionStages } from "@/lib/auction-sync";
import { ambilSesi } from "@/lib/dal";
import { boleh } from "@/lib/otorisasi";
import {
  DEFAULT_AUCTION_IMAGE_URL,
  serializeAuction,
} from "@/lib/api/auction";
import {
  parseJsonBody,
  problem,
  validationProblem,
} from "@/lib/api/problem";
import { auctionQuerySchema, createAuctionSchema } from "@/schema";

const ORDER_BY_MAP = {
  newest: { id: "desc" },
  price_asc: { startingPrice: "asc" },
  price_desc: { startingPrice: "desc" },
  ending_soon: { commitEndTime: "asc" },
} as const satisfies Record<string, Prisma.AuctionOrderByWithRelationInput>;

export async function GET(req: NextRequest) {
  try {
    await syncAuctionStages();

    const rawQuery = Object.fromEntries(req.nextUrl.searchParams.entries());
    const parsedQuery = auctionQuerySchema.safeParse(rawQuery);

    if (!parsedQuery.success) {
      return validationProblem(
        parsedQuery.error,
        400,
        "Parameter kueri tidak valid."
      );
    }

    const { page, limit, stage, search, perfumeHouse, sortBy } =
      parsedQuery.data;

    const where: Prisma.AuctionWhereInput = {
      ...(stage !== "ALL" ? { currentStage: stage } : {}),
      ...(perfumeHouse
        ? {
            perfumeHouse: {
              contains: perfumeHouse,
              mode: "insensitive",
            },
          }
        : {}),
      ...(search
        ? {
            OR: [
              { title: { contains: search, mode: "insensitive" } },
              { perfumeHouse: { contains: search, mode: "insensitive" } },
              { description: { contains: search, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const skip = (page - 1) * limit;

    const [auctions, total] = await prisma.$transaction([
      prisma.auction.findMany({
        where,
        orderBy: ORDER_BY_MAP[sortBy],
        skip,
        take: limit,
        include: {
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
        },
      }),
      prisma.auction.count({ where }),
    ]);

    return NextResponse.json({
      data: auctions.map(serializeAuction),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("GET /api/v1/auctions error:", error);
    return problem(500, "Gagal mengambil daftar lelang.");
  }
}

export async function POST(req: NextRequest) {
  try {
    const pengguna = await ambilSesi();
    if (!pengguna) {
      return problem(401, "Autentikasi diperlukan.");
    }

    if (!boleh(pengguna, "item:buat")) {
      return problem(403, "Anda tidak memiliki izin untuk membuat lelang.");
    }

    const bodyResult = await parseJsonBody(req);
    if (!bodyResult.ok) {
      return bodyResult.response;
    }

    const parsed = createAuctionSchema.safeParse(bodyResult.data);
    if (!parsed.success) {
      return validationProblem(
        parsed.error,
        422,
        "Data lelang tidak lolos validasi."
      );
    }

    const {
      title,
      perfumeHouse,
      bottleYear,
      concentration,
      volumeMl,
      description,
      topNotes,
      heartNotes,
      baseNotes,
      imageUrl,
      startingPrice,
      commitDurationHours,
      revealDurationHours,
    } = parsed.data;

    const now = Date.now();
    const commitEndTime = new Date(
      now + commitDurationHours * 60 * 60 * 1000
    );
    const revealEndTime = new Date(
      now + (commitDurationHours + revealDurationHours) * 60 * 60 * 1000
    );

    const created = await prisma.auction.create({
      data: {
        title,
        perfumeHouse,
        bottleYear,
        concentration,
        volumeMl,
        description,
        topNotes,
        heartNotes,
        baseNotes,
        imageUrl: imageUrl ?? DEFAULT_AUCTION_IMAGE_URL,
        startingPrice: BigInt(startingPrice),
        currentStage: "COMMIT",
        commitEndTime,
        revealEndTime,
        userId: Number(pengguna.id),
      },
      include: {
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
      },
    });

    revalidateTag("auctions", "max");

    return NextResponse.json(
      { data: serializeAuction(created) },
      {
        status: 201,
        headers: {
          Location: `/api/v1/auctions/${created.id}`,
        },
      }
    );
  } catch (error) {
    console.error("POST /api/v1/auctions error:", error);
    return problem(500, "Gagal membuat lelang baru.");
  }
}
