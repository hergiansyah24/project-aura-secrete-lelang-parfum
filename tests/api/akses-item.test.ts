import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));

const mockAmbilSesi = vi.hoisted(() => vi.fn());
vi.mock("@/lib/dal", () => ({
  ambilSesi: mockAmbilSesi,
}));

import { DELETE as deleteAuction } from "@/app/api/v1/auctions/[id]/route";
import { GET as getPengguna } from "@/app/api/v1/pengguna/route";
import { buatDataUji } from "@/tests/data-uji";

describe("Matriks akses API (IDOR & RBAC)", () => {
  let dataUji: Awaited<ReturnType<typeof buatDataUji>>;

  beforeEach(async () => {
    vi.clearAllMocks();
    dataUji = await buatDataUji();
  });

  it.each([
    { nama: "tanpa sesi", peran: null as null | "a" | "b" | "admin", status: 401 },
    { nama: "pengguna lain B (IDOR)", peran: "b" as const, status: 404 },
    { nama: "pemilik A", peran: "a" as const, status: 204 },
    { nama: "ADMIN", peran: "admin" as const, status: 204 },
  ])(
    "DELETE /api/v1/auctions/[id] untuk $nama mengembalikan $status",
    async ({ peran, status }) => {
      mockAmbilSesi.mockResolvedValue(peran ? dataUji[peran] : null);

      const req = new NextRequest(
        `http://localhost:3000/api/v1/auctions/${dataUji.item.id}`,
        { method: "DELETE" }
      );
      const res = await deleteAuction(req, {
        params: Promise.resolve({ id: String(dataUji.item.id) }),
      });

      expect(res.status).toBe(status);
    }
  );

  it.each([
    { nama: "tanpa sesi", peran: null as null | "a" | "admin", status: 401 },
    { nama: "PENGGUNA A", peran: "a" as const, status: 403 },
    { nama: "ADMIN", peran: "admin" as const, status: 200 },
  ])(
    "GET /api/v1/pengguna untuk $nama mengembalikan $status",
    async ({ peran, status }) => {
      mockAmbilSesi.mockResolvedValue(peran ? dataUji[peran] : null);

      const res = await getPengguna();
      expect(res.status).toBe(status);
    }
  );
});
