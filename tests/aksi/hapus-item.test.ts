import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));

const mockAmbilSesi = vi.hoisted(() => vi.fn());
vi.mock("@/lib/dal", () => ({
  ambilSesi: mockAmbilSesi,
}));

import { hapusItem } from "@/app/dasbor/actions";
import { prisma } from "@/lib/prisma";
import { buatDataUji } from "@/tests/data-uji";

describe("Otorisasi Server Action hapusItem", () => {
  let dataUji: Awaited<ReturnType<typeof buatDataUji>>;

  beforeEach(async () => {
    vi.clearAllMocks();
    dataUji = await buatDataUji();
  });

  it.each([
    {
      nama: "tanpa sesi",
      peran: null as null | "a" | "b",
      harusBerhasil: false,
      pesanGalat: "Anda harus masuk terlebih dahulu.",
      sisaBaris: 1,
    },
    {
      nama: "pengguna lain B (IDOR)",
      peran: "b" as const,
      harusBerhasil: false,
      pesanGalat: "Item tidak ditemukan.",
      sisaBaris: 1,
    },
    {
      nama: "pemilik A",
      peran: "a" as const,
      harusBerhasil: true,
      pesanGalat: undefined,
      sisaBaris: 0,
    },
  ])(
    "hapusItem untuk $nama -> sisa baris $sisaBaris",
    async ({ peran, harusBerhasil, pesanGalat, sisaBaris }) => {
      mockAmbilSesi.mockResolvedValue(peran ? dataUji[peran] : null);

      const formData = new FormData();
      formData.set("id", String(dataUji.item.id));

      const hasil = await hapusItem({}, formData);

      if (harusBerhasil) {
        expect(hasil.ok).toBe(true);
        expect(hasil.error).toBeUndefined();
      } else {
        expect(hasil.error).toBe(pesanGalat);
      }

      const jumlah = await prisma.auction.count({
        where: { id: dataUji.item.id },
      });
      expect(jumlah).toBe(sisaBaris);
    }
  );
});
