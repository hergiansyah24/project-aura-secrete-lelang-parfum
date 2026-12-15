import { NextResponse } from "next/server";
import { problem } from "@/lib/api/problem";
import { ambilSesi } from "@/lib/dal";
import { boleh } from "@/lib/otorisasi";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const pengguna = await ambilSesi();
    if (!pengguna) {
      return problem(401, "Autentikasi diperlukan.");
    }

    if (!boleh(pengguna, "pengguna:lihat")) {
      return problem(
        403,
        "Anda tidak memiliki izin untuk mengakses daftar pengguna."
      );
    }

    const users = await prisma.user.findMany({
      orderBy: { id: "asc" },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
      },
    });

    return NextResponse.json({ data: users });
  } catch (error) {
    console.error("GET /api/v1/pengguna error:", error);
    return problem(500, "Gagal mengambil daftar pengguna.");
  }
}
