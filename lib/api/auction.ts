import type { AuctionStage, BidStatus } from "@/generated/prisma/client";

export interface AuctionRecordForSerialization {
  id: number;
  title: string;
  perfumeHouse: string;
  bottleYear: string;
  concentration: string;
  volumeMl: number;
  description: string;
  topNotes: string;
  heartNotes: string;
  baseNotes: string;
  imageUrl: string;
  startingPrice: bigint;
  currentStage: AuctionStage;
  commitEndTime: Date;
  revealEndTime: Date;
  winnerId: number | null;
  winningBidAmount: bigint | null;
  winningBidHash: string | null;
  createdAt: Date;
  winner?: { id: number; username: string | null } | null;
  _count?: { bids: number };
}

export const DEFAULT_AUCTION_IMAGE_URL =
  "https://images.unsplash.com/photo-1594035910387-fea47794261f?auto=format&fit=crop&w=800&q=80";

/**
 * Mengonversi record Auction Prisma (termasuk field BigInt) menjadi objek JSON-safe.
 */
export function serializeAuction(auction: AuctionRecordForSerialization) {
  return {
    id: auction.id,
    title: auction.title,
    perfumeHouse: auction.perfumeHouse,
    bottleYear: auction.bottleYear,
    concentration: auction.concentration,
    volumeMl: auction.volumeMl,
    description: auction.description,
    topNotes: auction.topNotes,
    heartNotes: auction.heartNotes,
    baseNotes: auction.baseNotes,
    imageUrl: auction.imageUrl,
    startingPrice: Number(auction.startingPrice),
    currentStage: auction.currentStage,
    commitEndTime: auction.commitEndTime.toISOString(),
    revealEndTime: auction.revealEndTime.toISOString(),
    winnerId: auction.winnerId,
    winningBidAmount:
      auction.winningBidAmount !== null
        ? Number(auction.winningBidAmount)
        : null,
    winningBidHash: auction.winningBidHash,
    createdAt: auction.createdAt.toISOString(),
    winner: auction.winner ?? null,
    bidCount: auction._count?.bids ?? 0,
  };
}

export interface BidRecordForSerialization {
  id: number;
  auctionId: number;
  userId: number;
  commitmentHash: string;
  status: BidStatus;
  revealedAmount: bigint | null;
  revealedNonce: string | null;
  committedAt: Date;
  revealedAt: Date | null;
  user?: { id: number; username: string | null };
}

/**
 * Mengonversi record Bid Prisma (termasuk BigInt & proteksi sealed-bid) menjadi objek JSON-safe.
 */
export function serializeBid(
  bid: BidRecordForSerialization,
  auctionStage: AuctionStage
) {
  const canShowAmount =
    auctionStage === "COMPLETED" || bid.status === "REVEALED";
  const canShowNonce = auctionStage === "COMPLETED";

  return {
    id: bid.id,
    auctionId: bid.auctionId,
    userId: bid.userId,
    username: bid.user?.username ?? null,
    commitmentHash: bid.commitmentHash,
    status: bid.status,
    revealedAmount:
      canShowAmount && bid.revealedAmount !== null
        ? Number(bid.revealedAmount)
        : null,
    revealedNonce: canShowNonce ? bid.revealedNonce : null,
    committedAt: bid.committedAt.toISOString(),
    revealedAt: bid.revealedAt ? bid.revealedAt.toISOString() : null,
  };
}
