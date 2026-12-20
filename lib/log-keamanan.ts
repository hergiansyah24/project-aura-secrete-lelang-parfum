import "server-only";

export type JenisKejadianKeamanan = "akses_ditolak" | "login_gagal";

export function catatKejadian(
  jenis: JenisKejadianKeamanan,
  data: Record<string, string | number>
): void {
  console.warn(
    JSON.stringify({
      waktu: new Date().toISOString(),
      jenis,
      ...data,
    })
  );
}

export function samarkanEmail(email: string): string {
  const bersih = email.trim();
  const posisiAt = bersih.indexOf("@");

  if (posisiAt <= 0 || posisiAt === bersih.length - 1) {
    return "***";
  }

  const awal = bersih.slice(0, 1);
  const domain = bersih.slice(posisiAt + 1);
  return `${awal}***@${domain}`;
}
