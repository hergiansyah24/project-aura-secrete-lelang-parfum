import { expect, test } from "@playwright/test";

test.describe("Alur Inti Tambah Lelang Parfum (E2E)", () => {
  test.use({ storageState: "playwright/.auth/pengguna1.json" });

  test("pengguna1 menambah lelang lewat formulir nyata dan melihatnya tampil di /dasbor", async ({
    page,
  }) => {
    const judulBaru = `Roja Dove E2E Collector ${Date.now()}`;

    await page.goto("/dasbor");
    await expect(
      page.getByRole("heading", { name: "Dasbor Lelang Parfum" })
    ).toBeVisible();

    await page.getByLabel("Judul Parfum").fill(judulBaru);
    await page.getByLabel("Rumah Parfum").fill("Roja Parfums London");
    await page.getByLabel("Harga Awal (IDR)").fill("27500000");
    await page
      .getByLabel("Deskripsi (Opsional)")
      .fill("Botol kolektor E2E untuk verifikasi alur tambah lelang.");
    await page.getByRole("button", { name: "Buat Lelang" }).click();

    await expect(page.getByRole("status")).toHaveText(
      "Lelang parfum berhasil ditambahkan."
    );
    await expect(page.getByRole("list").getByText(judulBaru)).toBeVisible();

    // Muat ulang /dasbor untuk memastikan data benar-benar tersimpan di PostgreSQL riggisa_uji
    await page.reload();
    await expect(page.getByRole("list").getByText(judulBaru)).toBeVisible();
  });
});
