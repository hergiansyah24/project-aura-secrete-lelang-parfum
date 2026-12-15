"use client";

import Link from "next/link";
import { useActionState } from "react";
import { masuk, type AuthActionState } from "../actions";

const initialState: AuthActionState = {};

export default function FormMasuk() {
  const [state, formAction, pending] = useActionState(masuk, initialState);

  return (
    <form action={formAction} className="space-y-4">
      {state.error && <p className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-700">{state.error}</p>}
      <label className="block text-sm font-medium text-[#231B16]">Email
        <input name="email" type="email" required className="mt-1 w-full rounded-xl border border-black/10 bg-white px-3 py-2" />
      </label>
      <label className="block text-sm font-medium text-[#231B16]">Kata sandi
        <input name="password" type="password" required minLength={8} className="mt-1 w-full rounded-xl border border-black/10 bg-white px-3 py-2" />
      </label>
      <button disabled={pending} className="w-full rounded-xl bg-[#9E472A] px-4 py-3 font-semibold text-white disabled:opacity-60">{pending ? "Memproses..." : "Masuk"}</button>
      <p className="text-center text-sm text-[#6B5D50]">Belum punya akun? <Link className="text-[#9E472A] underline" href="/daftar">Daftar</Link></p>
    </form>
  );
}
