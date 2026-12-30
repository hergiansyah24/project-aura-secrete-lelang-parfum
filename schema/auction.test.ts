import { describe, expect, it } from "vitest";
import {
  auctionQuerySchema,
  auctionStageSchema,
  createAuctionSchema,
  patchAuctionSchema,
} from "./auction";

const validCreateInput = {
  title: "Creed Aventus Vintage 2016",
  perfumeHouse: "The House of Creed",
  description: "Parfum vintage koleksi terbatas dengan aroma smoky pineapple.",
  startingPrice: 45000000,
};

describe("Skema Zod Entitas Utama Auction (schema/auction.ts)", () => {
  describe("createAuctionSchema — data sah & normalisasi trim", () => {
    it("menerima data sah, melakukan trim spasi tepi, dan mengisi nilai bawaan opsional", () => {
      const hasil = createAuctionSchema.safeParse({
        ...validCreateInput,
        title: "   Baccarat Rouge Extrait   ",
        perfumeHouse: "  Maison Francis Kurkdjian  ",
        description: "   Botol kolektor asli dengan segel utuh.   ",
        startingPrice: "55000000",
      });

      expect(hasil.success).toBe(true);
      if (hasil.success) {
        expect(hasil.data.title).toBe("Baccarat Rouge Extrait");
        expect(hasil.data.perfumeHouse).toBe("Maison Francis Kurkdjian");
        expect(hasil.data.description).toBe(
          "Botol kolektor asli dengan segel utuh."
        );
        expect(hasil.data.startingPrice).toBe(55000000);
        expect(hasil.data.volumeMl).toBe(50);
        expect(hasil.data.commitDurationHours).toBe(2);
        expect(hasil.data.revealDurationHours).toBe(2);
      }
    });
  });

  describe("createAuctionSchema — nilai batas panjang judul & trim sebelum min", () => {
    it.each([
      { kasus: "tepat batas bawah (3 karakter)", title: "Oud", sah: true },
      {
        kasus: "tepat batas atas (150 karakter)",
        title: "A".repeat(150),
        sah: true,
      },
      {
        kasus: "di bawah batas bawah (2 karakter)",
        title: "Ab",
        sah: false,
      },
      {
        kasus: "melebihi batas atas (151 karakter)",
        title: "A".repeat(151),
        sah: false,
      },
      {
        kasus: "judul hanya spasi (gagal karena .trim() sebelum .min())",
        title: "     ",
        sah: false,
      },
      {
        kasus: "judul 2 karakter diapit spasi (panjang mentah 6, setelah trim 2)",
        title: "  ab  ",
        sah: false,
      },
      {
        kasus: "judul string kosong",
        title: "",
        sah: false,
      },
    ])("$kasus -> sah=$sah", ({ title, sah }) => {
      const hasil = createAuctionSchema.safeParse({
        ...validCreateInput,
        title,
      });

      expect(hasil.success).toBe(sah);
    });
  });

  describe("createAuctionSchema — tolak field tambahan (z.strictObject)", () => {
    it.each([
      { kasus: "menyisipkan field userId", ekstra: { userId: 999 } },
      { kasus: "menyisipkan field pemilikId", ekstra: { pemilikId: "999" } },
      { kasus: "menyisipkan field role", ekstra: { role: "ADMIN" } },
      { kasus: "menyisipkan field winnerId", ekstra: { winnerId: 1 } },
    ])("menolak payload yang $kasus", ({ ekstra }) => {
      const hasil = createAuctionSchema.safeParse({
        ...validCreateInput,
        ...ekstra,
      });

      expect(hasil.success).toBe(false);
    });
  });

  describe("auctionStageSchema, patchAuctionSchema & auctionQuerySchema — validasi enum & strictObject", () => {
    it.each([
      { stage: "COMMIT", sah: true },
      { stage: "REVEAL", sah: true },
      { stage: "COMPLETED", sah: true },
      { stage: "DRAFT", sah: false },
      { stage: "OPEN", sah: false },
      { stage: "commit", sah: false },
      { stage: "", sah: false },
    ])("enum tahap lelang '$stage' -> sah=$sah", ({ stage, sah }) => {
      expect(auctionStageSchema.safeParse(stage).success).toBe(sah);
      expect(
        patchAuctionSchema.safeParse({ currentStage: stage }).success
      ).toBe(sah);
    });

    it.each([
      {
        kasus: "patch dengan field tambahan userId",
        body: { title: "Parfum Baru Valid", userId: 77 },
      },
      {
        kasus: "patch dengan field tambahan pemilikId",
        body: { title: "Parfum Baru Valid", pemilikId: "77" },
      },
      {
        kasus: "patch objek kosong tanpa perubahan",
        body: {},
      },
      {
        kasus: "patch dengan judul hanya spasi",
        body: { title: "    " },
      },
    ])("patchAuctionSchema menolak $kasus", ({ body }) => {
      expect(patchAuctionSchema.safeParse(body).success).toBe(false);
    });

    it.each([
      { kasus: "stage kueri tidak valid", query: { stage: "CANCELLED" } },
      { kasus: "sortBy tidak valid", query: { sortBy: "random" } },
      { kasus: "limit melebihi 50", query: { limit: "51" } },
    ])("auctionQuerySchema menolak $kasus", ({ query }) => {
      expect(auctionQuerySchema.safeParse(query).success).toBe(false);
    });
  });
});
