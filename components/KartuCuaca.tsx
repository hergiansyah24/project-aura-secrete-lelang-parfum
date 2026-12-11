import { ambilCuaca } from "@/lib/eksternal/cuaca";

/**
 * Server Component asinkron untuk menampilkan suhu sekitar kampus dari Open-Meteo.
 * Tidak menggunakan "use cache" agar data suhu selalu segar dan terisolasi di Suspense.
 */
export async function KartuCuaca() {
  const cuaca = await ambilCuaca();

  if (!cuaca) {
    return (
      <p
        role="status"
        className="mt-3 rounded-lg border border-amber-500/60 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-300"
      >
        Data suhu kampus belum tersedia. Katalog tetap dapat digunakan.
      </p>
    );
  }

  const jamMenit = cuaca.waktu.slice(11, 16);

  return (
    <p className="mt-3 rounded-lg border border-zinc-800 bg-zinc-900/70 px-4 py-2.5 text-xs text-zinc-300">
      Suhu di sekitar kampus: {cuaca.suhuC} C (data pukul {jamMenit} WIB,
      sumber Open-Meteo)
    </p>
  );
}
