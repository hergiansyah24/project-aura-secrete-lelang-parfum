"use client";

import { useTransition } from "react";
import { useAuth } from "./AuthContext";
import { keluar } from "@/app/(auth)/actions";

export function TombolKeluar() {
  const { logout } = useAuth();
  const [pending, startTransition] = useTransition();

  const handleKeluar = () => {
    startTransition(async () => {
      // 1. Hapus cookie JWT legacy (sealed_bid_session) & reset state AuthContext
      await logout();

      // 2. Hapus sesi Better Auth (better-auth.session_token) & redirect
      await keluar();
    });
  };

  return (
    <button
      type="button"
      onClick={handleKeluar}
      disabled={pending}
      className="rounded-full border border-black/10 bg-white/60 px-3 py-2 text-sm font-semibold text-[#6B5D50] hover:border-[#9E472A] disabled:opacity-60 cursor-pointer"
    >
      {pending ? "Keluar..." : "Keluar"}
    </button>
  );
}
