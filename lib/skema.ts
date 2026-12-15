import { z } from "zod";

/** Validation schema for catalog item updates. */
export const skemaItem = z.object({
  judul: z.string().trim().min(1, "Judul tidak boleh kosong."),
  deskripsi: z.string().trim().min(1, "Deskripsi tidak boleh kosong."),
});
