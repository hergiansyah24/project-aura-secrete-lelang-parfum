"use client";

import { useEffect } from "react";

export default function ErrorKatalog({
  error,
  retry,
  reset,
}: {
  error: Error & { digest?: string };
  retry?: () => void;
  reset?: () => void;
}) {
  useEffect(() => {
    console.error("galat katalog", error.digest);
  }, [error]);

  const handleRetry = () => {
    (retry ?? reset)?.();
  };

  return (
    <main
      role="alert"
      className="mx-auto my-12 max-w-xl rounded-xl border border-zinc-800 bg-zinc-900 p-6 text-white"
    >
      <h1 className="text-xl font-bold text-red-400">Katalog gagal dimuat</h1>
      <p className="mt-2 text-sm text-zinc-400">
        Periksa koneksi Anda, lalu coba lagi.
      </p>
      <button
        type="button"
        onClick={handleRetry}
        className="mt-4 rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-amber-500"
      >
        Coba lagi
      </button>
    </main>
  );
}
