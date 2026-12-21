import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { revokeSigningKey } from "@/lib/key-manager";
import { getClientIp } from "@/lib/rate-limiter";

const revokeKeySchema = z.object({
  reason: z
    .string()
    .trim()
    .min(5, "Alasan pencabutan kunci minimal 5 karakter.")
    .max(500, "Alasan pencabutan kunci maksimal 500 karakter."),
});

function isAdminRole(role: string | undefined): boolean {
  return role === "admin" || role === "ADMIN";
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ keyId: string }> }
) {
  try {
    const currentUser = await getCurrentUser();

    if (!currentUser || !isAdminRole(currentUser.role)) {
      return NextResponse.json(
        { error: "Akses ditolak. Hanya Admin yang dapat mencabut kunci." },
        { status: 403 }
      );
    }

    const { keyId } = await params;
    const decodedKeyId = decodeURIComponent(keyId || "").trim();

    if (!decodedKeyId) {
      return NextResponse.json(
        { error: "keyId tidak valid." },
        { status: 400 }
      );
    }

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json(
        { error: "Body JSON tidak valid." },
        { status: 400 }
      );
    }

    const parsed = revokeKeySchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            "Alasan pencabutan kunci tidak valid.",
        },
        { status: 400 }
      );
    }

    const ip = getClientIp(req.headers);
    const revokedKey = await revokeSigningKey(
      decodedKeyId,
      parsed.data.reason,
      {
        userId: currentUser.id,
        userEmail: currentUser.email,
        ipAddress: ip,
      }
    );

    return NextResponse.json({
      success: true,
      message: `Kunci ${revokedKey.keyId} berhasil dicabut (REVOKED). Semua verifikasi menggunakan kunci ini kini ditolak (fail-closed).`,
      key: revokedKey,
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("KEY_NOT_FOUND")) {
      return NextResponse.json(
        { error: "Kunci kriptografi tidak ditemukan." },
        { status: 404 }
      );
    }

    console.error("POST /api/admin/keys/[keyId]/revoke error:", error);
    return NextResponse.json(
      { error: "Gagal mencabut kunci penandatanganan." },
      { status: 500 }
    );
  }
}
