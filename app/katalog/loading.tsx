import { Navbar } from "@/components/Navbar";

export default function LoadingKatalog() {
  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <Navbar />
      <main aria-busy="true" className="mx-auto max-w-6xl px-6 py-10">
        <span className="sr-only">Memuat katalog</span>

        <header className="mb-8 border-b border-zinc-800 pb-6 animate-pulse">
          <div className="h-9 w-64 rounded-lg bg-zinc-800" />
          <div className="mt-3 h-4 w-96 max-w-full rounded bg-zinc-800" />
          <div className="mt-3 h-3 w-44 rounded bg-zinc-800" />
        </header>

        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="flex flex-col justify-between rounded-xl border border-zinc-800 bg-zinc-900/70 p-5 animate-pulse"
            >
              <div>
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="h-3 w-24 rounded bg-zinc-800" />
                  <div className="h-5 w-16 rounded-full bg-zinc-800" />
                </div>
                <div className="h-6 w-3/4 rounded bg-zinc-800" />
                <div className="mt-2 h-3 w-1/2 rounded bg-zinc-800" />
                <div className="mt-4 space-y-2">
                  <div className="h-3 w-full rounded bg-zinc-800" />
                  <div className="h-3 w-5/6 rounded bg-zinc-800" />
                </div>
              </div>
              <div className="mt-5 flex items-center justify-between border-t border-zinc-800 pt-4">
                <div>
                  <div className="h-3 w-16 rounded bg-zinc-800" />
                  <div className="mt-1 h-5 w-28 rounded bg-zinc-800" />
                </div>
                <div className="h-8 w-24 rounded-lg bg-zinc-800" />
              </div>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
