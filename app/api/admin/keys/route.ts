import { NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { listSigningKeys } from "@/lib/key-manager";

function isAdminRole(role: string | undefined): boolean {
  return role === "admin" || role === "ADMIN";
}

export async function GET() {
  try {
    const currentUser = await getCurrentUser();

    if (!currentUser || !isAdminRole(currentUser.role)) {
      return NextResponse.json(
        { error: "Akses ditolak. Hanya Admin yang dapat melihat manajemen kunci." },
        { status: 403 }
      );
    }

    const keys = await listSigningKeys();

    // Explicitly expose public key metadata only (never privateKeyEnvelope).
    const safeKeys = keys.map((key) => ({
      id: key.id,
      keyId: key.keyId,
      algorithm: key.algorithm,
      purpose: key.purpose,
      status: key.status,
      publicKeyPem: key.publicKeyPem,
      fingerprintSha256: key.fingerprintSha256,
      createdAt: key.createdAt,
      rotatedAt: key.rotatedAt,
      revokedAt: key.revokedAt,
      revocationReason: key.revocationReason,
    }));

    return NextResponse.json({
      keys: safeKeys,
      summary: {
        total: safeKeys.length,
        active: safeKeys.filter((k) => k.status === "ACTIVE").length,
        rotated: safeKeys.filter((k) => k.status === "ROTATED").length,
        revoked: safeKeys.filter((k) => k.status === "REVOKED").length,
      },
    });
  } catch (error) {
    unstable_rethrow(error);
    console.error("GET /api/admin/keys error:", error);
    return NextResponse.json(
      { error: "Gagal memuat daftar kunci kriptografi." },
      { status: 500 }
    );
  }
}
