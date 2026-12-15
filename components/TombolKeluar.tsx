"use client";

import { useActionState } from "react";
import { keluar } from "@/app/(auth)/actions";

export function TombolKeluar() {
  const [, formAction, pending] = useActionState(async () => {
    await keluar();
    return null;
  }, null);

  return (
    <form action={formAction}>
      <button type="submit" disabled={pending} className="rounded-full border border-black/10 bg-white/60 px-3 py-2 text-sm font-semibold text-[#6B5D50] hover:border-[#9E472A] disabled:opacity-60">
        {pending ? "Keluar..." : "Keluar"}
      </button>
    </form>
  );
}
