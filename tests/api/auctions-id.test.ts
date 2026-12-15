import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));

const mockAmbilSesi = vi.hoisted(() => vi.fn());
vi.mock("@/lib/dal", () => ({
  ambilSesi: mockAmbilSesi,
}));

vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));

import { revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { DELETE, GET, PATCH } from "@/app/api/v1/auctions/[id]/route";

describe("/api/v1/auctions/[id]", () => {
  let auctionId: number;

  beforeEach(async () => {
    vi.clearAllMocks();
    mockAmbilSesi.mockResolvedValue({ id: "1", peran: "ADMIN" });
    await prisma.bid.deleteMany();
    await prisma.auction.deleteMany();

    const now = Date.now();
    const created = await prisma.auction.create({
      data: {
        title: "Byredo Gypsy Water",
        perfumeHouse: "Byredo",
        bottleYear: "2024",
        concentration: "Eau de Parfum",
        volumeMl: 50,
        description:
          "Aroma woody aromatic dengan sentuhan juniper berries, pine needles, dan vanilla.",
        topNotes: "Bergamot, Juniper Berries, Lemon",
        heartNotes: "Incense, Pine Needles, Orris",
        baseNotes: "Amber, Sandalwood, Vanilla",
        imageUrl: "/products/gypsy-water.png",
        startingPrice: BigInt(3200000),
        currentStage: "COMMIT",
        commitEndTime: new Date(now + 2 * 60 * 60 * 1000),
        revealEndTime: new Date(now + 4 * 60 * 60 * 1000),
      },
    });
    auctionId = created.id;
  });

  it("GET mengembalikan 200 untuk ID yang ada", async () => {
    const req = new NextRequest(
      `http://localhost:3000/api/v1/auctions/${auctionId}`
    );
    const ctx = { params: Promise.resolve({ id: String(auctionId) }) };

    const res = await GET(req, ctx);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toMatchObject({
      id: auctionId,
      title: "Byredo Gypsy Water",
      perfumeHouse: "Byredo",
      startingPrice: 3200000,
    });
  });

  it("GET mengembalikan 404 Problem Details untuk ID yang tidak ditemukan", async () => {
    const req = new NextRequest("http://localhost:3000/api/v1/auctions/999999");
    const ctx = { params: Promise.resolve({ id: "999999" }) };

    const res = await GET(req, ctx);
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
    expect(body.status).toBe(404);
  });

  it("PATCH memperbarui sebagian atribut, mengembalikan 200, dan memanggil revalidateTag", async () => {
    const req = new NextRequest(
      `http://localhost:3000/api/v1/auctions/${auctionId}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Byredo Gypsy Water Collector Edition",
          startingPrice: 3600000,
        }),
      }
    );
    const ctx = { params: Promise.resolve({ id: String(auctionId) }) };

    const res = await PATCH(req, ctx);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toMatchObject({
      id: auctionId,
      title: "Byredo Gypsy Water Collector Edition",
      startingPrice: 3600000,
    });
    expect(revalidateTag).toHaveBeenCalledTimes(1);
    expect(revalidateTag).toHaveBeenCalledWith("auctions", "max");
  });

  it("PATCH mengembalikan 422 Problem Details untuk payload kosong {} tanpa memanggil revalidateTag", async () => {
    const req = new NextRequest(
      `http://localhost:3000/api/v1/auctions/${auctionId}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      }
    );
    const ctx = { params: Promise.resolve({ id: String(auctionId) }) };

    const res = await PATCH(req, ctx);
    const body = await res.json();

    expect(res.status).toBe(422);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
    expect(body.status).toBe(422);
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("DELETE mengembalikan 204, memanggil revalidateTag, lalu GET dan DELETE berikutnya mengembalikan 404", async () => {
    const ctx = { params: Promise.resolve({ id: String(auctionId) }) };

    const deleteRes = await DELETE(
      new NextRequest(`http://localhost:3000/api/v1/auctions/${auctionId}`, {
        method: "DELETE",
      }),
      ctx
    );
    expect(deleteRes.status).toBe(204);
    expect(await deleteRes.text()).toBe("");
    expect(revalidateTag).toHaveBeenCalledTimes(1);
    expect(revalidateTag).toHaveBeenCalledWith("auctions", "max");

    const getAfterDelete = await GET(
      new NextRequest(`http://localhost:3000/api/v1/auctions/${auctionId}`),
      ctx
    );
    expect(getAfterDelete.status).toBe(404);
    expect(getAfterDelete.headers.get("content-type")).toContain(
      "application/problem+json"
    );

    const deleteAgain = await DELETE(
      new NextRequest(`http://localhost:3000/api/v1/auctions/${auctionId}`, {
        method: "DELETE",
      }),
      ctx
    );
    expect(deleteAgain.status).toBe(404);
    expect(deleteAgain.headers.get("content-type")).toContain(
      "application/problem+json"
    );
  });
});
