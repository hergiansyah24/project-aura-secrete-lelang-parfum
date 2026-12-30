import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mockAmbilSesi = vi.hoisted(() => vi.fn());
const mockBuatItemMilik = vi.hoisted(() => vi.fn());
const mockHapusItemMilik = vi.hoisted(() => vi.fn());
const mockRevalidatePath = vi.hoisted(() => vi.fn());
const mockRevalidateTag = vi.hoisted(() => vi.fn());

vi.mock("@/lib/dal", () => ({
  ambilSesi: mockAmbilSesi,
}));

vi.mock("@/lib/layanan/item", () => ({
  buatItemMilik: mockBuatItemMilik,
  hapusItemMilik: mockHapusItemMilik,
}));

vi.mock("next/cache", () => ({
  revalidatePath: mockRevalidatePath,
  revalidateTag: mockRevalidateTag,
}));

import { buatItem, hapusItem } from "./actions";

function buatFormLelang(overrides: Record<string, string> = {}): FormData {
  const formData = new FormData();
  formData.set("title", "  Guerlain Shalimar Vintage  ");
  formData.set("perfumeHouse", "  Maison Guerlain  ");
  formData.set("startingPrice", "35000000");
  formData.set("description", "  Botol kristal kolektor 1960  ");

  for (const [kunci, nilai] of Object.entries(overrides)) {
    formData.set(kunci, nilai);
  }
  return formData;
}

describe("Server Action app/dasbor/actions.ts (buatItem & hapusItem)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("buatItem — tambah lelang", () => {
    it("menolak permintaan tanpa sesi dan tidak memanggil DAL maupun cache revalidation", async () => {
      mockAmbilSesi.mockResolvedValue(null);

      const hasil = await buatItem({}, buatFormLelang());

      expect(hasil.ok).toBeUndefined();
      expect(hasil.error).toBe("Anda harus masuk terlebih dahulu.");
      expect(mockBuatItemMilik).not.toHaveBeenCalled();
      expect(mockRevalidateTag).not.toHaveBeenCalled();
      expect(mockRevalidatePath).not.toHaveBeenCalled();
    });

    it("mengambil userId dari sesi (id=42) meskipun form menyisipkan userId/pemilikId lain (999)", async () => {
      const sesiAsli = { id: "42", peran: "PENGGUNA" as const };
      mockAmbilSesi.mockResolvedValue(sesiAsli);
      mockBuatItemMilik.mockResolvedValue({ id: 101, userId: 42 });

      const formDenganSpoof = buatFormLelang({
        userId: "999",
        pemilikId: "888",
      });

      const hasil = await buatItem({}, formDenganSpoof);

      expect(hasil).toEqual({ ok: true });
      expect(mockBuatItemMilik).toHaveBeenCalledTimes(1);
      expect(mockBuatItemMilik).toHaveBeenCalledWith(sesiAsli, {
        title: "Guerlain Shalimar Vintage",
        perfumeHouse: "Maison Guerlain",
        startingPrice: 35000000,
        description: "Botol kristal kolektor 1960",
      });

      // Pastikan id pemilik yang diteruskan ke DAL benar-benar dari sesi, bukan dari formData
      const [argPengguna, argData] = mockBuatItemMilik.mock.calls[0];
      expect(argPengguna.id).toBe("42");
      expect(argPengguna.id).not.toBe("999");
      expect(argData).not.toHaveProperty("userId");
      expect(argData).not.toHaveProperty("pemilikId");

      expect(mockRevalidateTag).toHaveBeenCalledWith("auctions", "max");
      expect(mockRevalidatePath).toHaveBeenCalledWith("/dasbor");
    });

    it("menolak data tidak valid (judul hanya spasi / harga tidak positif) tanpa memanggil DAL", async () => {
      mockAmbilSesi.mockResolvedValue({ id: "42", peran: "PENGGUNA" as const });

      const hasil = await buatItem(
        {},
        buatFormLelang({ title: "   ", startingPrice: "0" })
      );

      expect(hasil.ok).toBeUndefined();
      expect(hasil.error).toBe("Periksa kembali data lelang parfum.");
      expect(hasil.fieldErrors?.title).toBeDefined();
      expect(hasil.fieldErrors?.startingPrice).toBeDefined();
      expect(mockBuatItemMilik).not.toHaveBeenCalled();
    });

    it("mengizinkan ADMIN menambah lelang dengan identitas dari sesi", async () => {
      const sesiAdmin = { id: "1", peran: "ADMIN" as const };
      mockAmbilSesi.mockResolvedValue(sesiAdmin);
      mockBuatItemMilik.mockResolvedValue({ id: 102, userId: 1 });

      const hasil = await buatItem({}, buatFormLelang());

      expect(hasil).toEqual({ ok: true });
      expect(mockBuatItemMilik).toHaveBeenCalledWith(
        sesiAdmin,
        expect.objectContaining({
          title: "Guerlain Shalimar Vintage",
          startingPrice: 35000000,
        })
      );
    });
  });

  describe("hapusItem — hapus lelang dalam cakupan sesi", () => {
    it("menolak tanpa sesi dan tidak memanggil DAL", async () => {
      mockAmbilSesi.mockResolvedValue(null);
      const fd = new FormData();
      fd.set("id", "10");

      const hasil = await hapusItem({}, fd);

      expect(hasil.error).toBe("Anda harus masuk terlebih dahulu.");
      expect(mockHapusItemMilik).not.toHaveBeenCalled();
    });

    it("menolak ID tidak valid tanpa memanggil DAL", async () => {
      mockAmbilSesi.mockResolvedValue({ id: "42", peran: "PENGGUNA" as const });
      const fd = new FormData();
      fd.set("id", "-5");

      const hasil = await hapusItem({}, fd);

      expect(hasil.error).toBe("ID item tidak valid.");
      expect(mockHapusItemMilik).not.toHaveBeenCalled();
    });

    it("mengembalikan galat bila item tidak ditemukan dalam cakupan pengguna", async () => {
      mockAmbilSesi.mockResolvedValue({ id: "42", peran: "PENGGUNA" as const });
      mockHapusItemMilik.mockResolvedValue(false);
      const fd = new FormData();
      fd.set("id", "77");

      const hasil = await hapusItem({}, fd);

      expect(hasil.error).toBe("Item tidak ditemukan.");
      expect(mockRevalidatePath).not.toHaveBeenCalled();
    });

    it("menghapus item dalam cakupan sesi dan memanggil revalidateTag + revalidatePath", async () => {
      const sesi = { id: "42", peran: "PENGGUNA" as const };
      mockAmbilSesi.mockResolvedValue(sesi);
      mockHapusItemMilik.mockResolvedValue(true);
      const fd = new FormData();
      fd.set("id", "77");

      const hasil = await hapusItem({}, fd);

      expect(hasil).toEqual({ ok: true });
      expect(mockHapusItemMilik).toHaveBeenCalledWith(sesi, 77);
      expect(mockRevalidateTag).toHaveBeenCalledWith("auctions", "max");
      expect(mockRevalidatePath).toHaveBeenCalledWith("/dasbor");
    });
  });
});
