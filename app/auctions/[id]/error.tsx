"use client";

import { useEffect } from "react";

export default function GalatItem({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Client Error Boundary caught error:", error);
  }, [error]);

  return (
    <div role="alert" className="mx-auto max-w-xl p-6 my-12 bg-zinc-900 border border-zinc-800 rounded-lg text-white">
      <h2 className="text-xl font-bold text-red-400">Item Lelang Gagal Diproses</h2>
      <p className="mt-2 text-sm text-zinc-400">
        Terjadi kesalahan saat memproses data lelang parfum.
      </p>
      <p className="mt-1 text-xs text-zinc-500 font-mono">
        Kode rujukan (Digest): {error.digest ?? "tidak ada"}
      </p>
      <button
        type="button"
        onClick={() => reset()}
        className="mt-4 rounded bg-amber-600 hover:bg-amber-500 px-4 py-2 text-sm font-semibold text-white transition-colors"
      >
        Coba Lagi
      </button>
    </div>
  );
}
