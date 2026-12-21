import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifyWithKeyRegistry } from "@/lib/key-manager";
import { canonicalizeJson } from "@/lib/public-key-crypto";
import { recordAuditLog } from "@/lib/audit";
import { getCurrentUser } from "@/lib/auth";
import { getClientIp } from "@/lib/rate-limiter";

const verifyRequestSchema = z.object({
  domain: z.string().trim().min(1, "Domain wajib diisi.").max(120),
  keyId: z.string().trim().min(1, "keyId wajib diisi.").max(100),
  signature: z.string().trim().min(1, "Signature wajib diisi.").max(512),
  payload: z.unknown().optional(),
  canonicalPayload: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json(
        {
          valid: false,
          reason: "INVALID_INPUT",
          error: "Body JSON tidak valid.",
        },
        { status: 400 }
      );
    }

    const parsed = verifyRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          valid: false,
          reason: "INVALID_INPUT",
          error:
            parsed.error.issues[0]?.message ||
            "Parameter verifikasi tidak valid.",
        },
        { status: 400 }
      );
    }

    const { domain, keyId, signature, payload, canonicalPayload } = parsed.data;

    let resolvedPayload: unknown = payload;

    if (resolvedPayload === undefined) {
      if (typeof canonicalPayload !== "string" || canonicalPayload.trim().length === 0) {
        return NextResponse.json(
          {
            valid: false,
            reason: "INVALID_INPUT",
            error: "Payload atau canonicalPayload wajib disertakan.",
          },
          { status: 400 }
        );
      }

      try {
        resolvedPayload = JSON.parse(canonicalPayload);
      } catch {
        return NextResponse.json(
          {
            valid: false,
            reason: "INVALID_INPUT",
            error: "canonicalPayload bukan JSON yang valid.",
          },
          { status: 400 }
        );
      }
    } else if (typeof canonicalPayload === "string" && canonicalPayload.length > 0) {
      // Fail-closed if caller supplied both payload and canonicalPayload that disagree.
      let serialized: string;
      try {
        serialized = canonicalizeJson(resolvedPayload);
      } catch {
        return NextResponse.json(
          {
            valid: false,
            reason: "INVALID_INPUT",
            error: "Payload tidak dapat dikanonisasi.",
          },
          { status: 400 }
        );
      }

      if (serialized !== canonicalPayload) {
        return NextResponse.json({
          valid: false,
          reason: "TAMPERED",
          keyId,
        });
      }
    }

    const result = await verifyWithKeyRegistry(
      domain,
      resolvedPayload,
      signature,
      keyId
    );

    if (domain === "AUCTION_SETTLEMENT") {
      const currentUser = await getCurrentUser().catch(() => null);
      const ip = getClientIp(req.headers);
      await recordAuditLog({
        userId: currentUser?.id ?? null,
        userEmail: currentUser?.email ?? null,
        action: "AUCTION_CERTIFICATE_VERIFIED",
        severity: result.valid ? "INFO" : "WARN",
        details: {
          domain,
          keyId: result.keyId,
          valid: result.valid,
          reason: result.reason ?? null,
          keyStatus: result.keyStatus ?? null,
        },
        ipAddress: ip,
      });
    }

    return NextResponse.json(result);
  } catch (error) {
    console.error("POST /api/crypto/verify error:", error);
    return NextResponse.json(
      {
        valid: false,
        reason: "INVALID_SIGNATURE",
        error: "Gagal memverifikasi tanda tangan digital.",
      },
      { status: 500 }
    );
  }
}
