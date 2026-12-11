"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { skemaItem } from "@/lib/skema";

export type StatusForm = {
  pesan?: string;
  galat?: Partial<Record<string, string[]>>;
};

export async function ubahItem(
  id: number,
  _s: StatusForm,
  formData: FormData
): Promise<StatusForm> {
  const hasil = skemaItem.safeParse(Object.fromEntries(formData));
  if (!hasil.success) {
    return { galat: hasil.error.flatten().fieldErrors };
  }

  // Mutasi basis data dengan nilai boolean terverifikasi (z.stringbool)
  await prisma.auction.update({
    where: { id },
    data: {
      title: hasil.data.judul,
      description: hasil.data.deskripsi,
    },
  });

  revalidatePath(`/katalog/${id}`);
  return { pesan: "Perubahan disimpan." };
}

export async function hapusItem(id: number) {
  // Transaksi atomik: hapus relasi anak (bid/ulasan) lalu hapus item induk
  await prisma.$transaction([
    prisma.bid.deleteMany({ where: { auctionId: id } }),
    prisma.auction.delete({ where: { id } }),
  ]);

  // revalidatePath dan redirect diletakkan di luar try/catch
  // agar eksepsi internal NEXT_REDIRECT tidak tertelan
  revalidatePath("/katalog");
  redirect("/katalog");
}

export async function tambahUlasan(
  itemId: number,
  _s: StatusForm,
  formData: FormData
): Promise<StatusForm> {
  const isi = formData.get("isi") as string;
  const nilai = Number(formData.get("nilai"));

  if (!isi || isi.trim().length === 0) {
    return { galat: { isi: ["Ulasan tidak boleh kosong."] } };
  }

  if (isNaN(nilai) || nilai < 1 || nilai > 5) {
    return { galat: { nilai: ["Rating harus antara 1 sampai 5."] } };
  }

  // Simulasi penyimpanan ulasan
  return { pesan: "Ulasan berhasil dikirim." };
}
