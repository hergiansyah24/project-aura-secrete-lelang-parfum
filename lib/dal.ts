import "server-only";

import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import type { Pengguna, Peran } from "@/lib/otorisasi";

export const ambilSesi = cache(async (): Promise<Pengguna | null> => {
  const sesi = await auth.api.getSession({ headers: await headers() });

  if (!sesi?.user) {
    return null;
  }

  const peran: Peran = sesi.user.role === "ADMIN" ? "ADMIN" : "PENGGUNA";

  return {
    id: String(sesi.user.id),
    peran,
  };
});

export async function sesiWajib(): Promise<Pengguna> {
  const pengguna = await ambilSesi();

  if (!pengguna) {
    redirect("/masuk");
  }

  return pengguna;
}

export async function sesiAdminWajib(): Promise<Pengguna> {
  const pengguna = await sesiWajib();

  if (pengguna.peran !== "ADMIN") {
    redirect("/masuk");
  }

  return pengguna;
}
