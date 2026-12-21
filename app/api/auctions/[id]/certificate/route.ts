import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { DOMAIN_SEPARATION_PREFIX } from "@/lib/public-key-crypto";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const auctionId = Number(id);

    if (!Number.isSafeInteger(auctionId) || auctionId <= 0) {
      return NextResponse.json(
        { error: "ID lelang tidak valid." },
        { status: 400 }
      );
    }

    const auction = await prisma.auction.findUnique({
      where: { id: auctionId },
      include: {
        winner: {
          select: {
            id: true,
            username: true,
            name: true,
          },
        },
      },
    });

    if (!auction) {
      return NextResponse.json(
        { error: "Lelang parfum tidak ditemukan." },
        { status: 404 }
      );
    }

    if (auction.currentStage !== "COMPLETED") {
      return NextResponse.json(
        {
          error:
            "Sertifikat pemenang hanya tersedia setelah lelang berstatus COMPLETED.",
        },
        { status: 400 }
      );
    }

    if (!auction.winnerId || auction.winningBidAmount === null || !auction.winningBidHash) {
      return NextResponse.json(
        {
          error: "Lelang selesai tanpa pemenang yang sah.",
        },
        { status: 404 }
      );
    }

    if (
      !auction.settlementSignature ||
      !auction.settlementKeyId ||
      !auction.settlementSignedPayload
    ) {
      return NextResponse.json(
        {
          error:
            "Tanda tangan digital Ed25519 belum tersedia untuk lelang historis ini. Finalisasi ulang diperlukan untuk menerbitkan sertifikat bertanda tangan.",
        },
        { status: 409 }
      );
    }

    const [keyRecord, winningBid] = await Promise.all([
      prisma.cryptoKey.findUnique({
        where: { keyId: auction.settlementKeyId },
        select: {
          keyId: true,
          algorithm: true,
          purpose: true,
          status: true,
          publicKeyPem: true,
          fingerprintSha256: true,
          createdAt: true,
          rotatedAt: true,
          revokedAt: true,
          revocationReason: true,
        },
      }),
      prisma.bid.findUnique({
        where: {
          auctionId_userId: {
            auctionId: auction.id,
            userId: auction.winnerId,
          },
        },
        select: {
          commitmentHash: true,
          revealedNonce: true,
          committedAt: true,
          revealedAt: true,
        },
      }),
    ]);

    let parsedPayload: Record<string, unknown>;
    try {
      parsedPayload = JSON.parse(auction.settlementSignedPayload) as Record<
        string,
        unknown
      >;
    } catch {
      return NextResponse.json(
        { error: "Payload tanda tangan sertifikat tidak valid." },
        { status: 500 }
      );
    }

    const certificate = {
      certificateVersion: "1.0",
      issuer: "Riggisa Parfume Secrète",
      domain: "AUCTION_SETTLEMENT",
      domainSeparationPrefix: DOMAIN_SEPARATION_PREFIX,
      algorithm: keyRecord?.algorithm ?? "Ed25519",
      auction: {
        id: auction.id,
        title: auction.title,
        perfumeHouse: auction.perfumeHouse,
        bottleYear: auction.bottleYear,
        concentration: auction.concentration,
        volumeMl: auction.volumeMl,
        currentStage: auction.currentStage,
      },
      winner: {
        id: auction.winnerId,
        username:
          auction.winner?.username ??
          auction.winner?.name ??
          `user-${auction.winnerId}`,
        winningBidAmount: Number(auction.winningBidAmount),
        winningBidHash: auction.winningBidHash,
        revealedNonce: winningBid?.revealedNonce ?? null,
      },
      settlement: {
        settledAt: auction.settledAt?.toISOString() ?? null,
        keyId: auction.settlementKeyId,
        keyStatus: keyRecord?.status ?? null,
        fingerprintSha256: keyRecord?.fingerprintSha256 ?? null,
        publicKeyPem: keyRecord?.publicKeyPem ?? null,
        signature: auction.settlementSignature,
        payload: parsedPayload,
        canonicalPayload: auction.settlementSignedPayload,
      },
      generatedAt: new Date().toISOString(),
    };

    return new NextResponse(JSON.stringify(certificate, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="riggisa-certificate-auction-${auction.id}.json"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("GET /api/auctions/[id]/certificate error:", error);
    return NextResponse.json(
      { error: "Gagal membuat sertifikat digital pemenang." },
      { status: 500 }
    );
  }
}
