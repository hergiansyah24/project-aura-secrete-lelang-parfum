"use client";

import { useActionState, useState } from "react";
import { tambahUlasan, type StatusForm } from "@/app/katalog/actions";

export default function FormUlasan({ itemId }: { itemId: number }) {
  const [state, formAction, pending] = useActionState<StatusForm, FormData>(
    tambahUlasan.bind(null, itemId),
    {}
  );

  // 1 state untuk menampung teks masukan pengguna
  const [isi, setIsi] = useState("");

  // Derived state: dihitung langsung saat render tanpa useEffect
  const sisa = 280 - isi.length;

  return (
    <form action={formAction} className="mt-6 max-w-xl space-y-3 rounded-lg border border-zinc-800 bg-zinc-900 p-6">
      <h3 className="text-base font-semibold text-white">Beri Ulasan Parfum</h3>
      
      <div>
        <label htmlFor="isi" className="block text-sm font-medium text-zinc-300">
          Ulasan
        </label>
        <textarea
          id="isi"
          name="isi"
          value={isi}
          maxLength={280}
          onChange={(e) => setIsi(e.target.value)}
          placeholder="Tulis ulasan aroma parfum..."
          className="mt-1 block w-full rounded border border-zinc-700 bg-zinc-800 p-2.5 text-sm text-white"
        />
        <p className={`mt-1 text-xs ${sisa < 20 ? "text-amber-400 font-semibold" : "text-zinc-500"}`}>
          {sisa} karakter tersisa
        </p>
        {state?.galat?.isi && (
          <p className="mt-1 text-xs text-red-400">{state.galat.isi[0]}</p>
        )}
      </div>

      <div>
        <label htmlFor="nilai" className="block text-sm font-medium text-zinc-300">
          Rating (1-5)
        </label>
        <input
          id="nilai"
          name="nilai"
          type="number"
          min={1}
          max={5}
          required
          defaultValue={5}
          className="mt-1 block w-24 rounded border border-zinc-700 bg-zinc-800 px-3 py-2 text-sm text-white"
        />
        {state?.galat?.nilai && (
          <p className="mt-1 text-xs text-red-400">{state.galat.nilai[0]}</p>
        )}
      </div>

      <button
        type="submit"
        disabled={pending}
        className="rounded bg-amber-600 hover:bg-amber-500 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
      >
        {pending ? "Mengirim..." : "Kirim Ulasan"}
      </button>

      {state?.pesan && (
        <p role="status" className="text-sm font-medium text-emerald-400 mt-2">
          {state.pesan}
        </p>
      )}
    </form>
  );
}
