import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { rotateSigningKey } from "@/lib/key-manager";
import { getClientIp } from "@/lib/rate-limiter";

function isAdminRole(role: string | undefined): boolean {
  return role === "admin" || role === "ADMIN";
}

export async function POST(req: NextRequest) {
  try {
    const currentUser = await getCurrentUser();

    if (!currentUser || !isAdminRole(currentUser.role)) {
      return NextResponse.json(
        { error: "Akses ditolak. Hanya Admin yang dapat merotasi kunci." },
        { status: 403 }
      );
    }

    const ip = getClientIp(req.headers);
    const result = await rotateSigningKey({
      userId: currentUser.id,
      userEmail: currentUser.email,
      ipAddress: ip,
    });

    return NextResponse.json({
      success: true,
      message:
        result.rotatedKeyIds.length > 0
          ? `Rotasi kunci berhasil! Kunci baru aktif: ${result.activeKey.keyId} (${result.rotatedKeyIds.length} kunci sebelumnya berstatus ROTATED).`
          : `Kunci penandatanganan Ed25519 baru berhasil dibuat dan diaktifkan: ${result.activeKey.keyId}.`,
      rotatedKeyIds: result.rotatedKeyIds,
      activeKey: result.activeKey,
    });
  } catch (error) {
    console.error("POST /api/admin/keys/rotate error:", error);
    return NextResponse.json(
      { error: "Gagal melakukan rotasi kunci penandatanganan." },
      { status: 500 }
    );
  }
}
