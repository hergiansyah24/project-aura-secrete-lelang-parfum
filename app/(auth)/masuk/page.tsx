import FormMasuk from "./form-masuk";

export default function MasukPage() {
  return (
    <main className="min-h-screen bg-[#F7F1EA] px-4 py-16">
      <section className="mx-auto max-w-md rounded-3xl bg-white p-8 shadow-xl">
        <h1 className="mb-2 text-3xl font-serif font-bold text-[#231B16]">Masuk</h1>
        <p className="mb-6 text-sm text-[#6B5D50]">Masuk ke akun lelang parfum Anda.</p>
        <FormMasuk />
      </section>
    </main>
  );
}
