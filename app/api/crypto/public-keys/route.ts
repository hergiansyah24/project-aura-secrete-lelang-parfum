import { NextResponse } from "next/server";
import { listSigningKeys } from "@/lib/key-manager";

export async function GET() {
  try {
    const keys = await listSigningKeys();

    // Explicitly whitelist public fields only; privateKeyEnvelope must never be exposed.
    const publicKeys = keys.map((key) => ({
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

    const activeKey = publicKeys.find((key) => key.status === "ACTIVE") ?? null;

    return NextResponse.json({
      keys: publicKeys,
      activeKeyId: activeKey?.keyId ?? null,
    });
  } catch (error) {
    console.error("GET /api/crypto/public-keys error:", error);
    return NextResponse.json(
      { error: "Gagal memuat daftar kunci publik." },
      { status: 500 }
    );
  }
}
