import { describe, expect, it } from "vitest";
import {
  IZIN,
  boleh,
  cakupanItem,
  type Izin,
  type Pengguna,
  type Peran,
} from "./otorisasi";

describe("Matriks Otorisasi (lib/otorisasi.ts)", () => {
  const penggunaBiasa: Pengguna = { id: "42", peran: "PENGGUNA" };
  const admin: Pengguna = { id: "1", peran: "ADMIN" };

  const matriksAkses: Array<{ peran: Peran; izin: Izin; diizinkan: boolean }> = [
    // Seluruh baris untuk PENGGUNA (termasuk semua baris false)
    { peran: "PENGGUNA", izin: "item:buat", diizinkan: true },
    { peran: "PENGGUNA", izin: "item:kelola-semua", diizinkan: false },
    { peran: "PENGGUNA", izin: "pengguna:lihat", diizinkan: false },
    { peran: "PENGGUNA", izin: "pengguna:ubah-peran", diizinkan: false },
    // Seluruh baris untuk ADMIN
    { peran: "ADMIN", izin: "item:buat", diizinkan: true },
    { peran: "ADMIN", izin: "item:kelola-semua", diizinkan: true },
    { peran: "ADMIN", izin: "pengguna:lihat", diizinkan: true },
    { peran: "ADMIN", izin: "pengguna:ubah-peran", diizinkan: true },
  ];

  it("mencakup setiap izin yang terdaftar di IZIN untuk kedua peran", () => {
    const daftarIzin = Object.keys(IZIN);
    expect(matriksAkses).toHaveLength(daftarIzin.length * 2);
  });

  it.each(matriksAkses)(
    "boleh($peran, '$izin') -> $diizinkan",
    ({ peran, izin, diizinkan }) => {
      const subjek: Pengguna = { id: peran === "ADMIN" ? "1" : "42", peran };
      expect(boleh(subjek, izin)).toBe(diizinkan);
    }
  );

  it.each([
    { peran: "PENGGUNA" as const, izinTakDikenal: "item:hapus-semua" },
    { peran: "ADMIN" as const, izinTakDikenal: "izin:tidak-terdaftar" },
  ])(
    "menolak izin yang tidak terdaftar secara fail-closed untuk $peran ($izinTakDikenal)",
    ({ peran, izinTakDikenal }) => {
      const subjek: Pengguna = { id: "99", peran };
      expect(boleh(subjek, izinTakDikenal as Izin)).toBe(false);
    }
  );

  it("cakupanItem mengembalikan filter userId sesi untuk PENGGUNA", () => {
    expect(cakupanItem(penggunaBiasa)).toEqual({ userId: "42" });
  });

  it("cakupanItem mengembalikan objek kosong (akses global) untuk ADMIN", () => {
    expect(cakupanItem(admin)).toEqual({});
  });
});
