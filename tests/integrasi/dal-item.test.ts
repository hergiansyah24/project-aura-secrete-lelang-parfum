import { beforeEach, describe, expect, it } from "vitest";
import {
  ambilItemMilik,
  daftarItemMilik,
  hapusItemMilik,
  ubahItemMilik,
} from "@/lib/layanan/item";
import { prisma } from "@/lib/prisma";
import {
  bersihkanDb,
  buatAkunUji,
  buatItemUji,
  type AkunUji,
} from "@/tests/fixture";

describe("Integration Test DAL Kepemilikan Lelang (lib/layanan/item.ts)", () => {
  let pengguna1: AkunUji;
  let pengguna2: AkunUji;
  let admin: AkunUji;
  let lelangMilik1Id: number;
  let lelangMilik2Id: number;

  beforeEach(async () => {
    await bersihkanDb();

    pengguna1 = await buatAkunUji("pengguna1", "PENGGUNA");
    pengguna2 = await buatAkunUji("pengguna2", "PENGGUNA");
    admin = await buatAkunUji("admin", "ADMIN");

    const item1 = await buatItemUji(
      pengguna1.numericId,
      "Lelang Rahasia Milik Pengguna 1",
      { id: 9001, perfumeHouse: "Maison Satu", startingPrice: 25000000 }
    );
    const item2 = await buatItemUji(
      pengguna2.numericId,
      "Lelang Rahasia Milik Pengguna 2",
      { id: 9002, perfumeHouse: "Maison Dua", startingPrice: 35000000 }
    );

    lelangMilik1Id = item1.id;
    lelangMilik2Id = item2.id;
  });

  it("daftarItemMilik hanya mengembalikan lelang milik pemanggil untuk PENGGUNA", async () => {
    const daftar1 = await daftarItemMilik(pengguna1);
    const daftar2 = await daftarItemMilik(pengguna2);
    const daftarAdmin = await daftarItemMilik(admin);

    expect(daftar1.map((item) => item.id)).toEqual([lelangMilik1Id]);
    expect(daftar2.map((item) => item.id)).toEqual([lelangMilik2Id]);
    expect(daftarAdmin.map((item) => item.id)).toEqual([
      lelangMilik2Id,
      lelangMilik1Id,
    ]);
  });

  it("ambilItemMilik mengembalikan null saat PENGGUNA mengambil lelang milik pengguna lain", async () => {
    const milikSendiri = await ambilItemMilik(pengguna1, lelangMilik1Id);
    const milikOrangLain = await ambilItemMilik(pengguna1, lelangMilik2Id);
    const olehAdmin = await ambilItemMilik(admin, lelangMilik2Id);

    expect(milikSendiri).not.toBeNull();
    expect(milikSendiri?.id).toBe(lelangMilik1Id);
    expect(milikOrangLain).toBeNull();
    expect(olehAdmin?.id).toBe(lelangMilik2Id);
  });

  it("ubahItemMilik mengembalikan null dan tidak mengubah baris di DB saat PENGGUNA mengubah lelang milik pengguna lain", async () => {
    const ditolak = await ubahItemMilik(pengguna1, lelangMilik2Id, {
      title: "Judul Dibajak Pengguna 1",
    });

    expect(ditolak).toBeNull();

    const barisDb = await prisma.auction.findUnique({
      where: { id: lelangMilik2Id },
      select: { title: true },
    });
    expect(barisDb?.title).toBe("Lelang Rahasia Milik Pengguna 2");

    const berhasil = await ubahItemMilik(pengguna1, lelangMilik1Id, {
      title: "Judul Diperbarui Pemilik Asli",
    });
    expect(berhasil?.title).toBe("Judul Diperbarui Pemilik Asli");
  });

  it("hapusItemMilik menolak penghapusan lelang milik pengguna lain dan baris tetap ada di DB", async () => {
    const terhapusOrangLain = await hapusItemMilik(pengguna1, lelangMilik2Id);
    expect(terhapusOrangLain).toBe(false);

    const sisaMilik2 = await prisma.auction.count({
      where: { id: lelangMilik2Id },
    });
    expect(sisaMilik2).toBe(1);

    // Pemilik sah dapat menghapus miliknya sendiri
    const terhapusPemilik = await hapusItemMilik(pengguna1, lelangMilik1Id);
    expect(terhapusPemilik).toBe(true);
    expect(
      await prisma.auction.count({ where: { id: lelangMilik1Id } })
    ).toBe(0);

    // ADMIN tetap dapat menghapus dalam cakupan global
    const terhapusAdmin = await hapusItemMilik(admin, lelangMilik2Id);
    expect(terhapusAdmin).toBe(true);
    expect(
      await prisma.auction.count({ where: { id: lelangMilik2Id } })
    ).toBe(0);
  });
});
