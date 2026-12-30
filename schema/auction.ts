import { z } from "zod";
import { text, optionalText, emptyToUndefined, BAD_BODY } from "./common.ts";

/** Skema pembuatan lelang (khusus admin). */

/** Gambar produk: path lokal ("/products/a.png") atau URL http(s) yang valid. */
function isSafeImageReference(value: string): boolean {
  if (value.startsWith("/")) {
    return !value.startsWith("//") && !value.includes("\\") && !value.includes("..");
  }
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

const durationHours = (label: string) =>
  z.preprocess(
    emptyToUndefined,
    z.coerce
      .number({ error: `${label} harus berupa angka.` })
      .positive(`${label} harus lebih dari 0 jam.`)
      .max(720, `${label} maksimal 720 jam (30 hari).`)
      .default(2)
  );

export const createAuctionSchema = z.strictObject({
  title: text("Judul")
    .trim()
    .min(3, "Judul minimal 3 karakter.")
    .max(150, "Judul maksimal 150 karakter."),

  perfumeHouse: text("Rumah parfum")
    .trim()
    .min(2, "Rumah parfum minimal 2 karakter.")
    .max(100, "Rumah parfum maksimal 100 karakter."),

  bottleYear: optionalText("Tahun botol", 100, "Limited Edition"),
  concentration: optionalText("Konsentrasi", 100, "Extrait de Parfum"),

  volumeMl: z.preprocess(
    emptyToUndefined,
    z.coerce
      .number({ error: "Volume harus berupa angka." })
      .int("Volume harus berupa bilangan bulat (ml).")
      .min(1, "Volume minimal 1 ml.")
      .max(1000, "Volume maksimal 1000 ml.")
      .default(50)
  ),

  description: text("Deskripsi")
    .trim()
    .min(10, "Deskripsi minimal 10 karakter.")
    .max(2000, "Deskripsi maksimal 2000 karakter."),

  topNotes: optionalText("Top notes", 300, "Bergamot, Citrus"),
  heartNotes: optionalText("Heart notes", 300, "Floral, Jasmin"),
  baseNotes: optionalText("Base notes", 300, "Sandalwood, Amber"),

  // undefined -> route memakai gambar bawaan.
  imageUrl: z
    .string({ error: "Gambar harus berupa teks." })
    .trim()
    .max(500, "Alamat gambar maksimal 500 karakter.")
    .nullish()
    .transform((value) => value || undefined)
    .refine(
      (value) => value === undefined || isSafeImageReference(value),
      "Gambar harus berupa path lokal (contoh: /products/nama.png) atau URL http/https yang valid."
    ),

  startingPrice: z.coerce
    .number({ error: "Starting price harus berupa angka." })
    .int("Starting price harus berupa bilangan bulat (Rupiah).")
    .positive("Starting price harus lebih dari 0.")
    .max(1e13, "Starting price melebihi batas yang diizinkan."),

  commitDurationHours: durationHours("Durasi commit"),
  revealDurationHours: durationHours("Durasi reveal"),
}, BAD_BODY);

export type CreateAuctionInput = z.infer<typeof createAuctionSchema>;
/** Skema perubahan informasi lelang (khusus admin). */
export const updateAuctionSchema = z.object({
  title: text("Judul")
    .trim()
    .min(3, "Judul minimal 3 karakter.")
    .max(150, "Judul maksimal 150 karakter."),

  perfumeHouse: text("Rumah parfum")
    .trim()
    .min(2, "Rumah parfum minimal 2 karakter.")
    .max(100, "Rumah parfum maksimal 100 karakter."),

  startingPrice: z.coerce
    .number({ error: "Starting price harus berupa angka." })
    .int("Starting price harus berupa bilangan bulat (Rupiah).")
    .min(100000, "Starting price minimal Rp100.000.")
    .max(1e13, "Starting price melebihi batas yang diizinkan."),
}, BAD_BODY);

export type UpdateAuctionInput = z.infer<typeof updateAuctionSchema>;

/** Enum tahap lelang yang valid sesuai Prisma AuctionStage. */
export const AUCTION_STAGES = ["COMMIT", "REVEAL", "COMPLETED"] as const;
export const AUCTION_SORT_OPTIONS = [
  "newest",
  "price_asc",
  "price_desc",
  "ending_soon",
] as const;

export const auctionStageSchema = z.enum(AUCTION_STAGES, {
  error: "Tahap lelang tidak valid. Pilih COMMIT, REVEAL, atau COMPLETED.",
});

/** Validasi parameter ID bertipe Int positif untuk resource Auction. */
export const auctionIdSchema = z.coerce
  .number({ error: "ID lelang harus berupa angka." })
  .int("ID lelang harus berupa bilangan bulat.")
  .positive("ID lelang harus bilangan bulat positif.");

/** Skema PATCH parsial untuk Auction (minimal satu field wajib dikirim). */
export const patchAuctionSchema = z
  .strictObject({
    title: text("Judul")
      .trim()
      .min(3, "Judul minimal 3 karakter.")
      .max(150, "Judul maksimal 150 karakter.")
      .optional(),

    perfumeHouse: text("Rumah parfum")
      .trim()
      .min(2, "Rumah parfum minimal 2 karakter.")
      .max(100, "Rumah parfum maksimal 100 karakter.")
      .optional(),

    bottleYear: text("Tahun botol")
      .trim()
      .min(1, "Tahun botol minimal 1 karakter.")
      .max(100, "Tahun botol maksimal 100 karakter.")
      .optional(),

    concentration: text("Konsentrasi")
      .trim()
      .min(1, "Konsentrasi minimal 1 karakter.")
      .max(100, "Konsentrasi maksimal 100 karakter.")
      .optional(),

    volumeMl: z.coerce
      .number({ error: "Volume harus berupa angka." })
      .int("Volume harus berupa bilangan bulat (ml).")
      .min(1, "Volume minimal 1 ml.")
      .max(1000, "Volume maksimal 1000 ml.")
      .optional(),

    description: text("Deskripsi")
      .trim()
      .min(10, "Deskripsi minimal 10 karakter.")
      .max(2000, "Deskripsi maksimal 2000 karakter.")
      .optional(),

    topNotes: text("Top notes")
      .trim()
      .min(1, "Top notes minimal 1 karakter.")
      .max(300, "Top notes maksimal 300 karakter.")
      .optional(),

    heartNotes: text("Heart notes")
      .trim()
      .min(1, "Heart notes minimal 1 karakter.")
      .max(300, "Heart notes maksimal 300 karakter.")
      .optional(),

    baseNotes: text("Base notes")
      .trim()
      .min(1, "Base notes minimal 1 karakter.")
      .max(300, "Base notes maksimal 300 karakter.")
      .optional(),

    imageUrl: text("Gambar")
      .trim()
      .max(500, "Alamat gambar maksimal 500 karakter.")
      .refine(
        (value) => isSafeImageReference(value),
        "Gambar harus berupa path lokal (contoh: /products/nama.png) atau URL http/https yang valid."
      )
      .optional(),

    startingPrice: z.coerce
      .number({ error: "Starting price harus berupa angka." })
      .int("Starting price harus berupa bilangan bulat (Rupiah).")
      .positive("Starting price harus lebih dari 0.")
      .max(1e13, "Starting price melebihi batas yang diizinkan.")
      .optional(),

    currentStage: auctionStageSchema.optional(),

    commitEndTime: z.coerce
      .date({ error: "Waktu akhir commit tidak valid." })
      .optional(),

    revealEndTime: z.coerce
      .date({ error: "Waktu akhir reveal tidak valid." })
      .optional(),
  }, BAD_BODY)
  .refine(
    (data) => Object.values(data).some((value) => value !== undefined),
    { message: "Kirim minimal satu field yang diubah." }
  );

export type PatchAuctionInput = z.infer<typeof patchAuctionSchema>;

/** Skema query koleksi Auction (paginasi max 50 + filter spesifik model). */
export const auctionQuerySchema = z.object({
  page: z.coerce
    .number({ error: "Parameter page harus berupa angka." })
    .int("Parameter page harus berupa bilangan bulat.")
    .min(1, "Parameter page minimal 1.")
    .default(1),

  limit: z.coerce
    .number({ error: "Parameter limit harus berupa angka." })
    .int("Parameter limit harus berupa bilangan bulat.")
    .min(1, "Parameter limit minimal 1.")
    .max(50, "Parameter limit maksimal 50.")
    .default(10),

  stage: z.preprocess(
    (value) =>
      typeof value === "string" && value.trim() !== ""
        ? value.trim().toUpperCase()
        : undefined,
    z
      .enum(["ALL", ...AUCTION_STAGES], {
        error: "Filter stage tidak valid. Pilih ALL, COMMIT, REVEAL, atau COMPLETED.",
      })
      .default("ALL")
  ),

  search: z.preprocess(
    emptyToUndefined,
    z
      .string({ error: "Parameter search harus berupa teks." })
      .trim()
      .max(50, "Kata kunci pencarian maksimal 50 karakter.")
      .optional()
  ),

  perfumeHouse: z.preprocess(
    emptyToUndefined,
    z
      .string({ error: "Parameter perfumeHouse harus berupa teks." })
      .trim()
      .max(100, "Filter perfumeHouse maksimal 100 karakter.")
      .optional()
  ),

  sortBy: z.preprocess(
    emptyToUndefined,
    z
      .enum(AUCTION_SORT_OPTIONS, {
        error: "Parameter sortBy tidak valid. Pilih newest, price_asc, price_desc, atau ending_soon.",
      })
      .default("newest")
  ),
});

export type AuctionQueryInput = z.infer<typeof auctionQuerySchema>;