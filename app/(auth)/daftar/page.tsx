import FormDaftar from "./form-daftar";

export default function DaftarPage() {
  return (
    <main className="min-h-screen bg-[#F7F1EA] px-4 py-16">
      <section className="mx-auto max-w-md rounded-3xl bg-white p-8 shadow-xl">
        <h1 className="mb-2 text-3xl font-serif font-bold text-[#231B16]">Daftar</h1>
        <p className="mb-6 text-sm text-[#6B5D50]">Buat akun untuk mengikuti lelang parfum.</p>
        <FormDaftar />
      </section>
    </main>
  );
}
