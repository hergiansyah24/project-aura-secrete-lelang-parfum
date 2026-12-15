"use client";

import { useActionState } from "react";
import { hapusItem, type DasborActionState } from "./actions";

export function FormHapusItem({ id }: { id: number }) {
  const [state, formAction, pending] = useActionState<
    DasborActionState,
    FormData
  >(hapusItem, {});

  return (
    <form action={formAction} className="inline-flex items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <button
        type="submit"
        disabled={pending}
        className="rounded border border-red-500/40 bg-red-950/40 px-3 py-1.5 text-xs font-medium text-red-300 transition hover:bg-red-900/60 disabled:opacity-50"
      >
        {pending ? "Menghapus..." : "Hapus"}
      </button>
      {state.error && (
        <span role="alert" className="text-xs text-red-400">
          {state.error}
        </span>
      )}
    </form>
  );
}
