import { describe, expect, it } from "vitest";
import { boleh, cakupanItem, type Pengguna } from "@/lib/otorisasi";

describe("matriks otorisasi", () => {
  const pengguna: Pengguna = { id: "10", peran: "PENGGUNA" };
  const admin: Pengguna = { id: "1", peran: "ADMIN" };

  it("mengizinkan pengguna dan admin membuat item", () => {
    expect(boleh(pengguna, "item:buat")).toBe(true);
    expect(boleh(admin, "item:buat")).toBe(true);
  });

  it("membatasi pengelolaan global dan administrasi kepada admin", () => {
    expect(boleh(pengguna, "item:kelola-semua")).toBe(false);
    expect(boleh(pengguna, "pengguna:lihat")).toBe(false);
    expect(boleh(pengguna, "pengguna:ubah-peran")).toBe(false);
    expect(boleh(admin, "item:kelola-semua")).toBe(true);
    expect(boleh(admin, "pengguna:lihat")).toBe(true);
    expect(boleh(admin, "pengguna:ubah-peran")).toBe(true);
  });

  it("membatasi cakupan pengguna berdasarkan id sesi", () => {
    expect(cakupanItem(pengguna)).toEqual({ userId: "10" });
  });

  it("memberi admin cakupan global", () => {
    expect(cakupanItem(admin)).toEqual({});
  });
});
