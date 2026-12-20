import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));

const mockAmbilSesi = vi.hoisted(() => vi.fn());
vi.mock("@/lib/dal", () => ({
  ambilSesi: mockAmbilSesi,
}));

const mockUpdateMany = vi.hoisted(() => vi.fn());
const mockFindUnique = vi.hoisted(() => vi.fn());
vi.mock("@/lib/prisma", () => ({
  prisma: {
    auction: {
      updateMany: mockUpdateMany,
      findUnique: mockFindUnique,
    },
  },
}));

const mockCatatKejadian = vi.hoisted(() => vi.fn());
vi.mock("@/lib/log-keamanan", () => ({
  catatKejadian: mockCatatKejadian,
}));

import { PATCH } from "@/app/api/v1/auctions/[id]/route";

function buatPermintaanPatch(id: number, body: Record<string, unknown>) {
  return new NextRequest(`http://localhost:3000/api/v1/auctions/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("Mitigasi A01 IDOR pada PATCH /api/v1/auctions/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("tanpa sesi mengembalikan 401 dan tidak memanggil updateMany", async () => {
    mockAmbilSesi.mockResolvedValue(null);

    const res = await PATCH(buatPermintaanPatch(35, { title: "Ubah Tanpa Sesi" }), {
      params: Promise.resolve({ id: "35" }),
    });

    expect(res.status).toBe(401);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
    expect(mockUpdateMany).not.toHaveBeenCalled();
    expect(mockCatatKejadian).not.toHaveBeenCalled();
  });

  it("PENGGUNA Budi mengubah lelang Ani mengembalikan 404, memfilter userId Budi, dan mencatat kejadian keamanan", async () => {
    mockAmbilSesi.mockResolvedValue({ id: "31", peran: "PENGGUNA" });
    mockUpdateMany.mockResolvedValue({ count: 0 });

    const res = await PATCH(buatPermintaanPatch(35, { title: "Diubah oleh Budi" }), {
      params: Promise.resolve({ id: "35" }),
    });

    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
    expect(mockUpdateMany).toHaveBeenCalledWith({
      where: {
        id: 35,
        userId: 31,
      },
      data: {
        title: "Diubah oleh Budi",
      },
    });
    expect(mockCatatKejadian).toHaveBeenCalledWith("akses_ditolak", {
      userId: "31",
      itemId: 35,
      rute: "PATCH /api/v1/auctions/[id]",
    });
  });

  it("ADMIN mengubah lelang Ani mengembalikan 200 dan memanggil updateMany tanpa filter userId", async () => {
    mockAmbilSesi.mockResolvedValue({ id: "32", peran: "ADMIN" });
    mockUpdateMany.mockResolvedValue({ count: 1 });
    mockFindUnique.mockResolvedValue({
      id: 35,
      title: "Diubah oleh Admin",
      perfumeHouse: "Maison Ani",
      bottleYear: "2026 Limited",
      concentration: "Extrait de Parfum",
      volumeMl: 50,
      description: "Lelang aktif milik Ani untuk pengujian keamanan dan otorisasi Modul 11.",
      topNotes: "Bergamot, Saffron",
      heartNotes: "Rose Damascena, Oud",
      baseNotes: "Ambergris, Sandalwood",
      imageUrl: "/products/oud-royale.png",
      startingPrice: BigInt(2500000),
      currentStage: "COMMIT",
      commitEndTime: new Date("2026-12-22T20:43:33.950Z"),
      revealEndTime: new Date("2026-12-23T20:43:33.950Z"),
      winnerId: null,
      winningBidAmount: null,
      winningBidHash: null,
      createdAt: new Date("2026-12-19T20:43:33.962Z"),
      winner: null,
      _count: { bids: 0 },
    });

    const res = await PATCH(buatPermintaanPatch(35, { title: "Diubah oleh Admin" }), {
      params: Promise.resolve({ id: "35" }),
    });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.title).toBe("Diubah oleh Admin");
    expect(mockUpdateMany).toHaveBeenCalledWith({
      where: {
        id: 35,
      },
      data: {
        title: "Diubah oleh Admin",
      },
    });
    expect(mockUpdateMany.mock.calls[0][0].where).not.toHaveProperty("userId");
    expect(mockCatatKejadian).not.toHaveBeenCalled();
  });
});
