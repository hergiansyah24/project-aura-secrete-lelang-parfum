import fs from "node:fs";
import path from "node:path";
import { expect, test as setup } from "@playwright/test";

const AUTH_DIR = path.resolve(process.cwd(), "playwright/.auth");
const AKUN_UJI = ["pengguna1", "pengguna2", "admin"] as const;

setup("siapkan sesi login untuk pengguna1, pengguna2, dan admin", async ({ browser }) => {
  const sandi = process.env.SANDI_UJI;
  expect(sandi, "SANDI_UJI wajib tersedia di .env.test").toBeDefined();

  fs.mkdirSync(AUTH_DIR, { recursive: true });

  for (const akun of AKUN_UJI) {
    const context = await browser.newContext();
    const page = await context.newPage();

    await page.goto("/masuk");
    await page.getByLabel("Email").fill(`${akun}@uji.local`);
    await page.getByLabel("Kata sandi").fill(sandi as string);
    await page.getByRole("button", { name: "Masuk" }).click();

    await expect(page).toHaveURL(/\/dasbor$/);
    await expect(
      page.getByRole("heading", { name: "Dasbor Lelang Parfum" })
    ).toBeVisible();

    await context.storageState({
      path: path.join(AUTH_DIR, `${akun}.json`),
    });
    await context.close();
  }
});
