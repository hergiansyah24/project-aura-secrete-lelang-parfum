"use client";

import { useActionState } from "react";
import { buatItem, type DasborActionState } from "./actions";

export function FormBuatItem() {
  const [state, formAction, pending] = useActionState<
    DasborActionState,
    FormData
  >(buatItem, {});

  return (
    <form
      action={formAction}
      className="space-y-4 rounded-xl border border-zinc-800 bg-zinc-900/70 p-6"
    >
      <h2 className="text-lg font-semibold text-zinc-100">
        Tambah Lelang Parfum Baru
      </h2>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="title"
            className="block text-sm font-medium text-zinc-300"
          >
            Judul Parfum
          </label>
          <input
            id="title"
            name="title"
            type="text"
            required
            placeholder="Contoh: Creed Aventus Vintage"
            className="mt-1 block w-full rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-sm text-white"
          />
          {state.fieldErrors?.title?.[0] && (
            <p className="mt-1 text-xs text-red-400">
              {state.fieldErrors.title[0]}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="perfumeHouse"
            className="block text-sm font-medium text-zinc-300"
          >
            Rumah Parfum
          </label>
          <input
            id="perfumeHouse"
            name="perfumeHouse"
            type="text"
            required
            placeholder="Contoh: Creed"
            className="mt-1 block w-full rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-sm text-white"
          />
          {state.fieldErrors?.perfumeHouse?.[0] && (
            <p className="mt-1 text-xs text-red-400">
              {state.fieldErrors.perfumeHouse[0]}
            </p>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="startingPrice"
            className="block text-sm font-medium text-zinc-300"
          >
            Harga Awal (IDR)
          </label>
          <input
            id="startingPrice"
            name="startingPrice"
            type="number"
            min={1}
            required
            placeholder="2500000"
            className="mt-1 block w-full rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-sm text-white"
          />
          {state.fieldErrors?.startingPrice?.[0] && (
            <p className="mt-1 text-xs text-red-400">
              {state.fieldErrors.startingPrice[0]}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="description"
            className="block text-sm font-medium text-zinc-300"
          >
            Deskripsi (Opsional)
          </label>
          <input
            id="description"
            name="description"
            type="text"
            placeholder="Batch langka, kondisi botol 98%"
            className="mt-1 block w-full rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-sm text-white"
          />
        </div>
      </div>

      {state.error && (
        <p role="alert" className="text-sm text-red-400">
          {state.error}
        </p>
      )}
      {state.ok && (
        <p role="status" className="text-sm text-emerald-400">
          Lelang parfum berhasil ditambahkan.
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-50"
      >
        {pending ? "Menyimpan..." : "Buat Lelang"}
      </button>
    </form>
  );
}
