export type Peran = "PENGGUNA" | "ADMIN";

export type Pengguna = {
  id: string;
  peran: Peran;
};

export const IZIN: Record<string, readonly Peran[]> = {
  "item:buat": ["PENGGUNA", "ADMIN"],
  "item:kelola-semua": ["ADMIN"],
  "pengguna:lihat": ["ADMIN"],
  "pengguna:ubah-peran": ["ADMIN"],
};

export type Izin = keyof typeof IZIN;

export function boleh(p: Pengguna, izin: Izin): boolean {
  return IZIN[izin]?.includes(p.peran) ?? false;
}

export function cakupanItem(p: Pengguna): Record<string, never> | { userId: string } {
  if (boleh(p, "item:kelola-semua")) {
    return {};
  }

  return { userId: p.id };
}
