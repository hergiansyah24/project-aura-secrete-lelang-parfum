const target = process.env.TARGET ?? "http://localhost:3000/";

const headerWajib = [
  "content-security-policy",
  "x-content-type-options",
  "referrer-policy",
  "permissions-policy",
];

let gagal = false;

try {
  const res = await fetch(target, { redirect: "manual" });
  console.log(`Target: ${target}`);
  console.log(`Status: ${res.status} ${res.statusText}`);

  for (const nama of headerWajib) {
    const nilai = res.headers.get(nama);
    if (nilai) {
      console.log(`OK     ${nama}: ${nilai}`);
    } else {
      console.log(`HILANG ${nama}`);
      gagal = true;
    }
  }

  const poweredBy = res.headers.get("x-powered-by");
  if (poweredBy) {
    console.log(`BOCOR  x-powered-by: ${poweredBy}`);
    gagal = true;
  } else {
    console.log("OK     x-powered-by: (tidak muncul)");
  }
} catch (err) {
  console.error(`GAGAL menghubungi ${target}:`, err instanceof Error ? err.message : err);
  gagal = true;
}

process.exit(gagal ? 1 : 0);
