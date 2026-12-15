import { TombolKeluar } from "@/components/TombolKeluar";
import { sesiWajib } from "@/lib/dal";
import { daftarItemMilik } from "@/lib/layanan/item";
import { FormBuatItem } from "./form-buat-item";
import { FormHapusItem } from "./form-hapus-item";

export default async function DasborPage() {
  const pengguna = await sesiWajib();
  const items = await daftarItemMilik(pengguna);

  return (
    <main className="mx-auto max-w-5xl space-y-8 px-4 py-10 text-zinc-100">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Dasbor Lelang Parfum
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            ID Pengguna: <span className="font-mono text-zinc-200">{pengguna.id}</span>{" "}
            · Peran:{" "}
            <span className="rounded bg-zinc-800 px-2 py-0.5 font-mono text-xs text-amber-300">
              {pengguna.peran}
            </span>
          </p>
        </div>
        <TombolKeluar />
      </header>

      <FormBuatItem />

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">
          Daftar Lelang dalam Cakupan Anda ({items.length})
        </h2>

        {items.length === 0 ? (
          <p className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-6 text-sm text-zinc-400">
            Belum ada lelang parfum dalam cakupan akun Anda.
          </p>
        ) : (
          <ul className="divide-y divide-zinc-800 rounded-xl border border-zinc-800 bg-zinc-900/50">
            {items.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-4 p-4"
              >
                <div>
                  <p className="font-medium text-zinc-100">{item.title}</p>
                  <p className="text-xs text-zinc-400">
                    {item.perfumeHouse} · Harga awal Rp{" "}
                    {Number(item.startingPrice).toLocaleString("id-ID")} · Tahap{" "}
                    {item.currentStage}
                  </p>
                </div>
                <FormHapusItem id={item.id} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
