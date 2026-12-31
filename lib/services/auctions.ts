import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { serializeAuction } from "@/lib/api/auction";

/**
 * Mengambil seluruh data lelang parfum publik yang di-cache menggunakan
 * directive "use cache" (Next.js Cache Components) dengan tag "auctions".
 */
export async function getPublicAuctions() {
  "use cache";
  cacheLife("hours");
  cacheTag("auctions");

  if (process.env.DATABASE_URL?.includes("build_dummy")) {
    return {
      items: [],
      fetchedAt: new Date().toISOString(),
    };
  }

  const auctions = await prisma.auction.findMany({
    orderBy: { id: "asc" },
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

  return {
    items: auctions.map(serializeAuction),
    fetchedAt: new Date().toISOString(),
  };
}
