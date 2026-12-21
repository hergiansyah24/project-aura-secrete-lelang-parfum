import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  DEFAULT_KEY_PURPOSE,
  buildKeyEnvelopeAAD,
  createInMemoryKeyStore,
  generateAndStoreKey,
  revokeSigningKey,
  rotateSigningKey,
  signWithActiveKey,
  verifyWithKeyRegistry,
  type KeyManagerOptions,
} from "@/lib/key-manager";

describe("Tugas 3 Bagian B — Sertifikat Pemenang & Manajemen Siklus Hidup Kunci", () => {
  const originalEnvSecret = process.env.ENCRYPTION_SECRET;
  const ephemeralMasterSecret = crypto.randomBytes(32).toString("hex");

  beforeAll(() => {
    // Use ephemeral in-memory CSPRNG secret; never depend on production secrets.
    process.env.ENCRYPTION_SECRET = ephemeralMasterSecret;
  });

  afterAll(() => {
    if (originalEnvSecret === undefined) {
      delete process.env.ENCRYPTION_SECRET;
    } else {
      process.env.ENCRYPTION_SECRET = originalEnvSecret;
    }
  });

  it("1. [POSITIF] Generate & store membungkus private key dengan AES-256-GCM AEAD (bukan plaintext PEM) dan dapat didekripsi kembali dengan AAD yang tepat", async () => {
    const store = createInMemoryKeyStore();
    const auditEvents: string[] = [];
    const options: KeyManagerOptions = {
      store,
      masterSecret: ephemeralMasterSecret,
      auditLogger: async (entry) => {
        auditEvents.push(entry.action);
      },
    };

    const publicRecord = await generateAndStoreKey(options);

    // Public return value must never expose privateKeyEnvelope
    expect("privateKeyEnvelope" in publicRecord).toBe(false);
    expect(publicRecord.status).toBe("ACTIVE");
    expect(publicRecord.algorithm).toBe("Ed25519");
    expect(publicRecord.fingerprintSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(auditEvents).toEqual(["CRYPTO_KEY_GENERATED"]);

    const stored = await store.findByKeyId(publicRecord.keyId);
    expect(stored).not.toBeNull();

    const pemMarker = ["PRIVATE", "KEY"].join(" ");
    expect(stored!.privateKeyEnvelope).not.toContain(pemMarker);

    const envelope = JSON.parse(stored!.privateKeyEnvelope) as {
      iv: string;
      ciphertext: string;
      tag: string;
      aad: string;
    };
    const expectedAAD = buildKeyEnvelopeAAD(
      publicRecord.keyId,
      DEFAULT_KEY_PURPOSE
    );

    expect(envelope.aad).toBe(expectedAAD);
    expect(envelope.iv).toMatch(/^[0-9a-f]{24}$/);
    expect(envelope.tag).toMatch(/^[0-9a-f]{32}$/);

    const { decryptAEAD } = await import("@/lib/crypto");
    const decryptedPem = decryptAEAD(
      envelope,
      expectedAAD,
      ephemeralMasterSecret
    );
    expect(decryptedPem).toContain(pemMarker);
  });

  it("2. [POSITIF] Penerbitan & verifikasi Sertifikat Pemenang Lelang valid dengan kunci ACTIVE", async () => {
    const store = createInMemoryKeyStore();
    const options: KeyManagerOptions = {
      store,
      masterSecret: ephemeralMasterSecret,
      auditLogger: null,
    };

    const certificatePayload = {
      auctionId: 901,
      title: "Flacon Sintetis Prestige 1988",
      winnerId: 33,
      winnerUsername: "collector_alpha_synth",
      winningBidAmount: 125000000,
      winningBidHash: "1".repeat(64),
      settledAt: "2026-12-22T08:00:00.000Z",
    };

    const signed = await signWithActiveKey(
      "AUCTION_SETTLEMENT",
      certificatePayload,
      options
    );

    const verification = await verifyWithKeyRegistry(
      "AUCTION_SETTLEMENT",
      certificatePayload,
      signed.signature,
      signed.keyId,
      options
    );

    expect(verification.valid).toBe(true);
    expect(verification.keyId).toBe(signed.keyId);
    expect(verification.keyStatus).toBe("ACTIVE");
    expect(verification.algorithm).toBe("Ed25519");
    expect(verification.reason).toBeUndefined();
  });

  it("3. [POSITIF] Rotasi kunci (ACTIVE -> ROTATED): sertifikat historis dari kunci ROTATED TETAP valid, penandatanganan baru memakai keyId baru yang ACTIVE", async () => {
    const store = createInMemoryKeyStore();
    const auditEvents: string[] = [];
    const options: KeyManagerOptions = {
      store,
      masterSecret: ephemeralMasterSecret,
      auditLogger: async (entry) => {
        auditEvents.push(entry.action);
      },
    };

    const historicalCertPayload = {
      auctionId: 902,
      title: "Flacon Historis Sintetis #1",
      winnerId: 41,
      winnerUsername: "collector_hist_synth",
      winningBidAmount: 88000000,
      winningBidHash: "2".repeat(64),
      settledAt: "2026-12-22T09:00:00.000Z",
    };

    const signedBeforeRotate = await signWithActiveKey(
      "AUCTION_SETTLEMENT",
      historicalCertPayload,
      options
    );

    const rotated = await rotateSigningKey(
      { userId: 1, userEmail: "admin-synth@example.test" },
      options
    );

    expect(rotated.rotatedKeyIds).toContain(signedBeforeRotate.keyId);
    expect(rotated.activeKey.keyId).not.toBe(signedBeforeRotate.keyId);
    expect(rotated.activeKey.status).toBe("ACTIVE");

    // Historical certificate signed with ROTATED key must still verify as valid
    const verifyHistorical = await verifyWithKeyRegistry(
      "AUCTION_SETTLEMENT",
      historicalCertPayload,
      signedBeforeRotate.signature,
      signedBeforeRotate.keyId,
      options
    );
    expect(verifyHistorical.valid).toBe(true);
    expect(verifyHistorical.keyStatus).toBe("ROTATED");

    // New signature must use the newly activated keyId
    const newCertPayload = {
      auctionId: 903,
      title: "Flacon Baru Sintetis #2",
      winnerId: 42,
      winnerUsername: "collector_new_synth",
      winningBidAmount: 94000000,
      winningBidHash: "3".repeat(64),
      settledAt: "2026-12-22T10:00:00.000Z",
    };

    const signedAfterRotate = await signWithActiveKey(
      "AUCTION_SETTLEMENT",
      newCertPayload,
      options
    );
    expect(signedAfterRotate.keyId).toBe(rotated.activeKey.keyId);

    const verifyNew = await verifyWithKeyRegistry(
      "AUCTION_SETTLEMENT",
      newCertPayload,
      signedAfterRotate.signature,
      signedAfterRotate.keyId,
      options
    );
    expect(verifyNew.valid).toBe(true);
    expect(verifyNew.keyStatus).toBe("ACTIVE");
    expect(auditEvents).toEqual(["CRYPTO_KEY_GENERATED", "CRYPTO_KEY_ROTATED"]);
  });

  it("4. [NEGATIF] Pencabutan kunci (REVOKED): verifikasi sertifikat dari kunci tercabut langsung DITOLAK fail-closed (KEY_REVOKED)", async () => {
    const store = createInMemoryKeyStore();
    const auditEvents: string[] = [];
    const options: KeyManagerOptions = {
      store,
      masterSecret: ephemeralMasterSecret,
      auditLogger: async (entry) => {
        auditEvents.push(entry.action);
      },
    };

    const certPayload = {
      auctionId: 904,
      title: "Flacon Simulasi Pencabutan",
      winnerId: 55,
      winnerUsername: "collector_revoke_synth",
      winningBidAmount: 71000000,
      winningBidHash: "4".repeat(64),
      settledAt: "2026-12-22T11:00:00.000Z",
    };

    const signed = await signWithActiveKey(
      "AUCTION_SETTLEMENT",
      certPayload,
      options
    );

    const revoked = await revokeSigningKey(
      signed.keyId,
      "Simulasi indikasi kompromi kunci pada pengujian keamanan",
      { userId: 1, userEmail: "admin-synth@example.test" },
      options
    );
    expect(revoked.status).toBe("REVOKED");
    expect(revoked.revokedAt).not.toBeNull();

    const verification = await verifyWithKeyRegistry(
      "AUCTION_SETTLEMENT",
      certPayload,
      signed.signature,
      signed.keyId,
      options
    );

    expect(verification.valid).toBe(false);
    expect(verification.reason).toBe("KEY_REVOKED");
    expect(verification.keyStatus).toBe("REVOKED");

    // Non-existent keyId must also fail closed with KEY_NOT_FOUND
    const missingKeyVerification = await verifyWithKeyRegistry(
      "AUCTION_SETTLEMENT",
      certPayload,
      signed.signature,
      "non-existent-key-id",
      options
    );
    expect(missingKeyVerification.valid).toBe(false);
    expect(missingKeyVerification.reason).toBe("KEY_NOT_FOUND");
    expect(auditEvents).toEqual(["CRYPTO_KEY_GENERATED", "CRYPTO_KEY_REVOKED"]);
  });

  it("5. [NEGATIF] Isi sertifikat dimanipulasi (winningBidAmount/winnerUsername diubah) -> DITOLAK fail-closed", async () => {
    const store = createInMemoryKeyStore();
    const options: KeyManagerOptions = {
      store,
      masterSecret: ephemeralMasterSecret,
      auditLogger: null,
    };

    const originalCert = {
      auctionId: 905,
      title: "Flacon Integritas Sintetis",
      winnerId: 66,
      winnerUsername: "collector_legit_synth",
      winningBidAmount: 110000000,
      winningBidHash: "5".repeat(64),
      settledAt: "2026-12-22T12:00:00.000Z",
    };

    const signed = await signWithActiveKey(
      "AUCTION_SETTLEMENT",
      originalCert,
      options
    );

    const tamperedBid = await verifyWithKeyRegistry(
      "AUCTION_SETTLEMENT",
      { ...originalCert, winningBidAmount: 150000000 },
      signed.signature,
      signed.keyId,
      options
    );
    expect(tamperedBid.valid).toBe(false);
    expect(tamperedBid.reason).toBe("INVALID_SIGNATURE");

    const tamperedWinner = await verifyWithKeyRegistry(
      "AUCTION_SETTLEMENT",
      { ...originalCert, winnerUsername: "attacker_synth" },
      signed.signature,
      signed.keyId,
      options
    );
    expect(tamperedWinner.valid).toBe(false);
    expect(tamperedWinner.reason).toBe("INVALID_SIGNATURE");
  });

  it("6. [NEGATIF] Envelope private key atau AAD dimodifikasi (tampered envelope) -> gagal dekripsi secara fail-closed", async () => {
    const store = createInMemoryKeyStore();
    const options: KeyManagerOptions = {
      store,
      masterSecret: ephemeralMasterSecret,
      auditLogger: null,
    };

    const created = await generateAndStoreKey(options);
    const stored = await store.findByKeyId(created.keyId);
    expect(stored).not.toBeNull();

    const envelope = JSON.parse(stored!.privateKeyEnvelope) as {
      iv: string;
      ciphertext: string;
      tag: string;
      aad: string;
    };

    const { decryptAEAD } = await import("@/lib/crypto");

    // 6a. Mismatched AAD (context swapping to another keyId) must fail closed
    const wrongAAD = buildKeyEnvelopeAAD("forged-key-id", DEFAULT_KEY_PURPOSE);
    expect(() =>
      decryptAEAD(envelope, wrongAAD, ephemeralMasterSecret)
    ).toThrow(/Fail-Closed/);

    // 6b. Bit-flipped ciphertext inside stored privateKeyEnvelope must fail closed when signing
    const flipped = envelope.ciphertext[0] === "a" ? "b" : "a";
    const tamperedEnvelope = JSON.stringify({
      ...envelope,
      ciphertext: flipped + envelope.ciphertext.slice(1),
    });

    const tamperedStore = createInMemoryKeyStore([
      {
        ...stored!,
        privateKeyEnvelope: tamperedEnvelope,
      },
    ]);

    await expect(
      signWithActiveKey(
        "AUCTION_SETTLEMENT",
        { auctionId: 906, winnerUsername: "synth" },
        {
          store: tamperedStore,
          masterSecret: ephemeralMasterSecret,
          auditLogger: null,
        }
      )
    ).rejects.toThrow(/Fail-Closed/);
  });
});
