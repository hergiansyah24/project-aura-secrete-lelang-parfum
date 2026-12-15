"use client";

import { useActionState } from "react";
import { ubahItem, type StatusForm } from "@/app/katalog/actions";

interface FormItemProps {
  item: {
    id: number;
    judul: string;
    kategori: string;
    deskripsi: string;
    tersedia: boolean;
  };
}

export default function FormItem({ item }: FormItemProps) {
  const [state, formAction, pending] = useActionState<StatusForm, FormData>(
    ubahItem.bind(null, item.id),
    {}
  );

  return (
    <form action={formAction} className="max-w-xl space-y-4 rounded-lg border border-zinc-800 bg-zinc-900 p-6">
      <div>
        <label htmlFor="judul" className="block text-sm font-medium text-zinc-300">
          Judul Item
        </label>
        <input
          id="judul"
          name="judul"
          type="text"
          defaultValue={item.judul}
          className="mt-1 block w-full rounded border border-zinc-700 bg-zinc-800 px-3 py-2 text-white"
        />
        {state?.galat?.judul && (
          <p className="mt-1 text-xs text-red-400">{state.galat.judul[0]}</p>
        )}
      </div>

      <div>
        <label htmlFor="kategori" className="block text-sm font-medium text-zinc-300">
          Kategori
        </label>
        <select
          id="kategori"
          name="kategori"
          defaultValue={item.kategori}
          className="mt-1 block w-full rounded border border-zinc-700 bg-zinc-800 px-3 py-2 text-white"
        >
          <option value="Designer">Designer</option>
          <option value="Niche">Niche</option>
          <option value="Lokal">Lokal</option>
        </select>
      </div>

      <div>
        <label htmlFor="deskripsi" className="block text-sm font-medium text-zinc-300">
          Deskripsi
        </label>
        <textarea
          id="deskripsi"
          name="deskripsi"
          rows={3}
          defaultValue={item.deskripsi}
          className="mt-1 block w-full rounded border border-zinc-700 bg-zinc-800 px-3 py-2 text-white"
        />
        {state?.galat?.deskripsi && (
          <p className="mt-1 text-xs text-red-400">{state.galat.deskripsi[0]}</p>
        )}
      </div>

      <div>
        <label htmlFor="tersedia" className="block text-sm font-medium text-zinc-300">
          Ketersediaan
        </label>
        <select
          id="tersedia"
          name="tersedia"
          defaultValue={String(item.tersedia)}
          className="mt-1 block w-full rounded border border-zinc-700 bg-zinc-800 px-3 py-2 text-white"
        >
          <option value="true">Tersedia</option>
          <option value="false">Tidak tersedia</option>
        </select>
        {state?.galat?.tersedia && (
          <p className="mt-1 text-xs text-red-400">{state.galat.tersedia[0]}</p>
        )}
      </div>

      <button
        type="submit"
        disabled={pending}
        className="rounded bg-amber-600 hover:bg-amber-500 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
      >
        {pending ? "Menyimpan..." : "Simpan Perubahan"}
      </button>

      {state?.pesan && (
        <p role="status" className="text-sm font-medium text-emerald-400 mt-2">
          {state.pesan}
        </p>
      )}
    </form>
  );
}
