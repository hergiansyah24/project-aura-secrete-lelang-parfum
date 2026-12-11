import { Suspense } from "react";
import Link from "next/link";
import { Navbar } from "@/components/Navbar";
import { KartuCuaca } from "@/components/KartuCuaca";
import { getPublicAuctions } from "@/lib/services/auctions";

export default async function KatalogPage() {
  const { items, fetchedAt } = await getPublicAuctions();
  const formattedTime = new Date(fetchedAt).toLocaleTimeString("id-ID", {
    timeZone: "Asia/Jakarta",
  });

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <Navbar />
      <main className="mx-auto max-w-6xl px-6 py-10">
        <header className="mb-8 border-b border-zinc-800 pb-6">
          <h1 className="text-3xl font-bold tracking-tight text-white">
            Katalog Lelang Parfum
          </h1>
          <p className="mt-2 text-sm text-zinc-400">
            Koleksi lelang parfum sealed-bid yang di-cache dengan Next.js Cache
            Components.
          </p>
          <p className="mt-2 text-xs font-mono text-amber-400">
            Data fetched at {formattedTime} WIB
          </p>
          <Suspense
            fallback={
              <p className="mt-3 text-xs text-zinc-400">Memuat suhu kampus</p>
            }
          >
            <KartuCuaca />
          </Suspense>
        </header>

        {items.length === 0 ? (
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-8 text-center text-zinc-400">
            Belum ada lelang parfum yang tersedia.
          </div>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((auction) => (
              <article
                key={auction.id}
                className="flex flex-col justify-between rounded-xl border border-zinc-800 bg-zinc-900/70 p-5 transition hover:border-amber-500/50"
              >
                <div>
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-amber-400">
                      {auction.perfumeHouse}
                    </span>
                    <span className="rounded-full border border-zinc-700 bg-zinc-800 px-2.5 py-0.5 text-xs text-zinc-300">
                      {auction.currentStage}
                    </span>
                  </div>
                  <h2 className="text-lg font-semibold text-white">
                    {auction.title}
                  </h2>
                  <p className="mt-1 text-xs text-zinc-400">
                    {auction.concentration} &middot; {auction.volumeMl} ml
                    &middot; {auction.bottleYear}
                  </p>
                  <p className="mt-3 line-clamp-3 text-sm text-zinc-300">
                    {auction.description}
                  </p>
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-zinc-800 pt-4">
                  <div>
                    <p className="text-xs text-zinc-500">Harga Awal</p>
                    <p className="font-semibold text-white">
                      Rp {auction.startingPrice.toLocaleString("id-ID")}
                    </p>
                  </div>
                  <Link
                    href={`/auctions/${auction.id}`}
                    className="rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-amber-500"
                  >
                    Lihat Lelang
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
