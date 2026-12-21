import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import { signWithActiveKey } from "@/lib/key-manager";
import { getClientIp } from "@/lib/rate-limiter";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const currentUser = await getCurrentUser();
    const isAdmin =
      currentUser &&
      (currentUser.role === "admin" ||
        (currentUser.role as string) === "ADMIN");

    if (!isAdmin) {
      return NextResponse.json(
        {
          error: "Akses ditolak. Hanya Admin yang dapat memfinalisasi lelang.",
        },
        { status: 403 }
      );
    }

    const { id } = await params;
    const auctionId = Number(id);

    if (!Number.isSafeInteger(auctionId) || auctionId <= 0) {
      return NextResponse.json(
        { error: "ID lelang tidak valid." },
        { status: 400 }
      );
    }

    const auction = await prisma.auction.findUnique({
      where: {
        id: auctionId,
      },
      select: {
        id: true,
        title: true,
        currentStage: true,
      },
    });

    if (!auction) {
      return NextResponse.json(
        { error: "Lelang tidak ditemukan." },
        { status: 404 }
      );
    }

    // Find the highest valid revealed bid.
    const highestBid = await prisma.bid.findFirst({
      where: {
        auctionId,
        status: "REVEALED",
        revealedAmount: {
          not: null,
        },
      },
      orderBy: [
        {
          revealedAmount: "desc",
        },
        {
          id: "asc",
        },
      ],
      include: {
        user: {
          select: {
            username: true,
            name: true,
          },
        },
      },
    });

    const settledAt = new Date();
    const ip = getClientIp(req.headers);

    if (highestBid && highestBid.revealedAmount !== null) {
      const winningAmount = Number(highestBid.revealedAmount);
      const winnerUsername =
        highestBid.user.username ||
        highestBid.user.name ||
        `user-${highestBid.userId}`;

      const settlementPayload = {
        auctionId: auction.id,
        title: auction.title,
        winnerId: highestBid.userId,
        winnerUsername,
        winningBidAmount: winningAmount,
        winningBidHash: highestBid.commitmentHash,
        settledAt: settledAt.toISOString(),
      };

      const signed = await signWithActiveKey(
        "AUCTION_SETTLEMENT",
        settlementPayload,
        {
          actor: {
            userId: currentUser.id,
            userEmail: currentUser.email,
            ipAddress: ip,
          },
        }
      );

      await prisma.auction.update({
        where: {
          id: auctionId,
        },
        data: {
          currentStage: "COMPLETED",
          winnerId: highestBid.userId,
          winningBidAmount: highestBid.revealedAmount,
          winningBidHash: highestBid.commitmentHash,
          settlementSignature: signed.signature,
          settlementKeyId: signed.keyId,
          settlementSignedPayload: signed.canonicalPayload,
          settledAt,
        },
      });

      await recordAuditLog({
        userId: currentUser.id,
        userEmail: currentUser.email,
        action: "AUCTION_FINALIZE",
        severity: "INFO",
        details: {
          auctionId,
          winnerId: highestBid.userId,
          winnerUsername,
          winningAmount,
          winningHash: highestBid.commitmentHash,
          settlementKeyId: signed.keyId,
          signatureAlgorithm: signed.algorithm,
          manualFinalizeByAdmin: true,
        },
        ipAddress: ip,
      });

      return NextResponse.json({
        success: true,
        message: `Lelang resmi diselesaikan & ditandatangani Ed25519! Pemenang: ${winnerUsername} dengan tawaran valid Rp ${winningAmount.toLocaleString("id-ID")}`,
        winner: {
          username: winnerUsername,
          amount: winningAmount,
          hash: highestBid.commitmentHash,
        },
        settlement: {
          keyId: signed.keyId,
          algorithm: signed.algorithm,
          signature: signed.signature,
          settledAt: settledAt.toISOString(),
        },
      });
    }

    await prisma.auction.update({
      where: {
        id: auctionId,
      },
      data: {
        currentStage: "COMPLETED",
        winnerId: null,
        winningBidAmount: null,
        winningBidHash: null,
        settlementSignature: null,
        settlementKeyId: null,
        settlementSignedPayload: null,
        settledAt,
      },
    });

    await recordAuditLog({
      userId: currentUser.id,
      userEmail: currentUser.email,
      action: "AUCTION_FINALIZE",
      severity: "WARN",
      details: {
        auctionId,
        message:
          "Lelang ditutup tanpa pemenang (tidak ada bid yang di-reveal secara valid).",
      },
      ipAddress: ip,
    });

    return NextResponse.json({
      success: true,
      message: "Lelang selesai. Tidak ada penawaran valid yang di-reveal.",
    });
  } catch (error) {
    console.error("Finalize error:", error);

    return NextResponse.json(
      { error: "Gagal memfinalisasi lelang." },
      { status: 500 }
    );
  }
}