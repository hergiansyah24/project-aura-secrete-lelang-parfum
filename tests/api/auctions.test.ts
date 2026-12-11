import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));

import { revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { GET, POST } from "@/app/api/v1/auctions/route";

const VALID_AUCTION_INPUT = {
  title: "Creed Aventus Batch 2016",
  perfumeHouse: "Creed",
  bottleYear: "2016",
  concentration: "Eau de Parfum",
  volumeMl: 100,
  description: "Batch klasik kolektor dengan aroma nanas smokey dan birch.",
  topNotes: "Pineapple, Bergamot, Black Currant",
  heartNotes: "Birch, Patchouli, Moroccan Jasmine",
  baseNotes: "Musk, Oakmoss, Ambergris",
  imageUrl: "/products/aventus.png",
  startingPrice: 5500000,
  commitDurationHours: 2,
  revealDurationHours: 2,
};

describe("/api/v1/auctions", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await prisma.bid.deleteMany();
    await prisma.auction.deleteMany();

    const now = Date.now();
    await prisma.auction.create({
      data: {
        title: "Maison Francis Kurkdjian Baccarat Rouge 540",
        perfumeHouse: "Maison Francis Kurkdjian",
        bottleYear: "2023",
        concentration: "Extrait de Parfum",
        volumeMl: 70,
        description:
          "Parfum mewah dengan karakter saffron, amberwood, dan cedar.",
        topNotes: "Bitter Almond, Saffron",
        heartNotes: "Egyptian Jasmine, Cedar",
        baseNotes: "Ambergris, Woody Notes, Musk",
        imageUrl: "/products/br540.png",
        startingPrice: BigInt(4500000),
        currentStage: "COMMIT",
        commitEndTime: new Date(now + 2 * 60 * 60 * 1000),
        revealEndTime: new Date(now + 4 * 60 * 60 * 1000),
      },
    });
  });

  it("GET mengembalikan 200 beserta satu data lelang dan metadata paginasi", async () => {
    const req = new NextRequest("http://localhost:3000/api/v1/auctions");
    const res = await GET(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(body.data).toHaveLength(1);
    expect(body.data[0]).toMatchObject({
      title: "Maison Francis Kurkdjian Baccarat Rouge 540",
      perfumeHouse: "Maison Francis Kurkdjian",
      currentStage: "COMMIT",
      startingPrice: 4500000,
      bidCount: 0,
    });
    expect(body.meta).toEqual({
      page: 1,
      limit: 10,
      total: 1,
      totalPages: 1,
    });
  });

  it.each([
    { label: "limit melebihi batas maksimal 50", query: "limit=51" },
    { label: "page kurang dari 1", query: "page=0" },
    { label: "stage tidak valid", query: "stage=INVALID" },
    { label: "sortBy tidak valid", query: "sortBy=unknown" },
  ])("GET mengembalikan 400 Problem Details saat $label", async ({ query }) => {
    const req = new NextRequest(
      `http://localhost:3000/api/v1/auctions?${query}`
    );
    const res = await GET(req);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
    expect(body).toMatchObject({
      type: "about:blank",
      title: "Bad Request",
      status: 400,
    });
  });

  it("POST membuat lelang baru, mengembalikan 201 + header Location, dan memanggil revalidateTag", async () => {
    const req = new NextRequest("http://localhost:3000/api/v1/auctions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(VALID_AUCTION_INPUT),
    });

    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body.data).toMatchObject({
      title: VALID_AUCTION_INPUT.title,
      perfumeHouse: VALID_AUCTION_INPUT.perfumeHouse,
      startingPrice: VALID_AUCTION_INPUT.startingPrice,
      currentStage: "COMMIT",
      bidCount: 0,
    });
    expect(res.headers.get("Location")).toBe(`/api/v1/auctions/${body.data.id}`);
    expect(revalidateTag).toHaveBeenCalledTimes(1);
    expect(revalidateTag).toHaveBeenCalledWith("auctions", "max");
  });

  it.each([
    {
      label: "body bukan JSON (malformed JSON)",
      rawBody: "{invalid-json",
      expectedStatus: 400,
    },
    {
      label: "field wajib tidak lengkap",
      rawBody: JSON.stringify({ title: "Hanya Judul" }),
      expectedStatus: 422,
    },
    {
      label: "title kurang dari 3 karakter",
      rawBody: JSON.stringify({ ...VALID_AUCTION_INPUT, title: "AB" }),
      expectedStatus: 422,
    },
    {
      label: "startingPrice bernilai 0",
      rawBody: JSON.stringify({ ...VALID_AUCTION_INPUT, startingPrice: 0 }),
      expectedStatus: 422,
    },
  ])(
    "POST mengembalikan $expectedStatus Problem Details ($label) tanpa memanggil revalidateTag",
    async ({ rawBody, expectedStatus }) => {
      const req = new NextRequest("http://localhost:3000/api/v1/auctions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: rawBody,
      });

      const res = await POST(req);
      const body = await res.json();

      expect(res.status).toBe(expectedStatus);
      expect(res.headers.get("content-type")).toContain(
        "application/problem+json"
      );
      expect(body.status).toBe(expectedStatus);
      expect(revalidateTag).not.toHaveBeenCalled();
    }
  );
});
