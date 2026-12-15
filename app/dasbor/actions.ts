"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { z } from "zod";
import { ambilSesi } from "@/lib/dal";
import { buatItemMilik, hapusItemMilik } from "@/lib/layanan/item";
import { boleh } from "@/lib/otorisasi";

export type DasborActionState = {
  ok?: boolean;
  error?: string;
  fieldErrors?: Record<string, string[]>;
};

const SkemaBuatItem = z.object({
  title: z.string().trim().min(1, "Judul parfum wajib diisi.").max(150),
  perfumeHouse: z.string().trim().min(1, "Rumah parfum wajib diisi.").max(100),
  startingPrice: z.coerce
    .number({ error: "Harga awal harus berupa angka." })
    .int("Harga awal harus bilangan bulat.")
    .positive("Harga awal harus lebih dari 0."),
  description: z.string().trim().max(2000).optional(),
});

const SkemaHapusItem = z.object({
  id: z.coerce
    .number({ error: "ID item tidak valid." })
    .int("ID item tidak valid.")
    .positive("ID item tidak valid."),
});

function formDataObject(formData: FormData): Record<string, unknown> {
  return Object.fromEntries(
    Array.from(formData.entries()).filter(([, value]) => typeof value === "string")
  );
}

export async function buatItem(
  _previousState: DasborActionState,
  formData: FormData
): Promise<DasborActionState> {
  const pengguna = await ambilSesi();
  if (!pengguna) {
    return { error: "Anda harus masuk terlebih dahulu." };
  }

  if (!boleh(pengguna, "item:buat")) {
    return { error: "Anda tidak memiliki izin untuk membuat lelang." };
  }

  const hasil = SkemaBuatItem.safeParse(formDataObject(formData));
  if (!hasil.success) {
    return {
      error: "Periksa kembali data lelang parfum.",
      fieldErrors: hasil.error.flatten().fieldErrors,
    };
  }

  await buatItemMilik(pengguna, hasil.data);
  revalidateTag("auctions", "max");
  revalidatePath("/dasbor");

  return { ok: true };
}

export async function hapusItem(
  _previousState: DasborActionState,
  formData: FormData
): Promise<DasborActionState> {
  const pengguna = await ambilSesi();
  if (!pengguna) {
    return { error: "Anda harus masuk terlebih dahulu." };
  }

  const hasil = SkemaHapusItem.safeParse(formDataObject(formData));
  if (!hasil.success) {
    return { error: "ID item tidak valid." };
  }

  const terhapus = await hapusItemMilik(pengguna, hasil.data.id);
  if (!terhapus) {
    return { error: "Item tidak ditemukan." };
  }

  revalidateTag("auctions", "max");
  revalidatePath("/dasbor");

  return { ok: true };
}
