import { expect, test } from "@playwright/test";

const JUDUL_MILIK_PENGGUNA2 = "Guerlain Rahasia Milik Pengguna 2";

test.describe("Skenario Negatif Akses, IDOR & Kontrol Positif Admin (E2E)", () => {
  test("tanpa login membuka /dasbor diarahkan ke /masuk", async ({ browser }) => {
    const context = await browser.newContext({
      storageState: { cookies: [], origins: [] },
    });
    const page = await context.newPage();

    await page.goto("/dasbor");

    await expect(page).toHaveURL(/\/masuk$/);
    await expect(page.getByRole("heading", { name: "Masuk" })).toBeVisible();
    await context.close();
  });

  test("tanpa login POST /api/v1/auctions ditolak 401 dan tidak menambah baris di DB", async ({
    playwright,
    baseURL,
  }) => {
    const anonRequest = await playwright.request.newContext({
      baseURL,
      storageState: { cookies: [], origins: [] },
    });

    const sebelumRes = await anonRequest.get("/api/v1/auctions");
    expect(sebelumRes.status()).toBe(200);
    const sebelumJson = (await sebelumRes.json()) as {
      meta: { total: number };
    };

    const postRes = await anonRequest.post("/api/v1/auctions", {
      data: {
        title: "Lelang Anonim Ilegal",
        perfumeHouse: "Maison Ilegal",
        description: "Seharusnya ditolak 401 karena belum autentikasi.",
        startingPrice: 12000000,
      },
    });
    expect(postRes.status()).toBe(401);

    const sesudahRes = await anonRequest.get("/api/v1/auctions");
    expect(sesudahRes.status()).toBe(200);
    const sesudahJson = (await sesudahRes.json()) as {
      meta: { total: number };
    };
    expect(sesudahJson.meta.total).toBe(sebelumJson.meta.total);

    await anonRequest.dispose();
  });

  test("pengguna1 mengakses endpoint admin GET /api/v1/pengguna ditolak 403 tanpa bocor email @uji.local", async ({
    playwright,
    baseURL,
  }) => {
    const pengguna1Req = await playwright.request.newContext({
      baseURL,
      storageState: "playwright/.auth/pengguna1.json",
    });

    const res = await pengguna1Req.get("/api/v1/pengguna");
    const bodyText = await res.text();

    expect(res.status()).toBe(403);
    expect(bodyText).not.toContain("@uji.local");

    await pengguna1Req.dispose();
  });

  test("pengguna1 melakukan PATCH /api/v1/auctions/9002 milik pengguna2 ditolak 404 tanpa membocorkan judul lelang pengguna2", async ({
    playwright,
    baseURL,
  }) => {
    const pengguna1Req = await playwright.request.newContext({
      baseURL,
      storageState: "playwright/.auth/pengguna1.json",
    });

    const res = await pengguna1Req.patch("/api/v1/auctions/9002", {
      data: {
        title: "Judul Dibajak Oleh Pengguna 1",
      },
    });
    const bodyText = await res.text();

    expect(res.status()).toBe(404);
    expect(bodyText).not.toContain(JUDUL_MILIK_PENGGUNA2);

    await pengguna1Req.dispose();
  });

  test("admin mengakses endpoint admin GET /api/v1/pengguna mengembalikan 200 (kontrol positif)", async ({
    playwright,
    baseURL,
  }) => {
    const adminReq = await playwright.request.newContext({
      baseURL,
      storageState: "playwright/.auth/admin.json",
    });

    const res = await adminReq.get("/api/v1/pengguna");
    expect(res.status()).toBe(200);

    const json = (await res.json()) as {
      data: Array<{ email: string; role: string }>;
    };
    const emails = json.data.map((item) => item.email);

    expect(emails).toContain("pengguna1@uji.local");
    expect(emails).toContain("pengguna2@uji.local");
    expect(emails).toContain("admin@uji.local");

    await adminReq.dispose();
  });
});
