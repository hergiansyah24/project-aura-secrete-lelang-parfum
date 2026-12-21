import { describe, expect, it } from "vitest";
import {
  DOMAIN_SEPARATION_PREFIX,
  PUBLIC_KEY_ALGORITHM,
  canonicalizeJson,
  generateEd25519KeyPair,
  signCanonicalPayload,
  verifyCanonicalPayload,
} from "@/lib/public-key-crypto";

describe("Tugas 3 Bagian A — Tanda Tangan Digital Ed25519 Alur Utama", () => {
  it("1. [POSITIF] Generate keypair Ed25519 + sign & verify BID_COMMIT_RECEIPT berhasil", () => {
    const keyPair = generateEd25519KeyPair();

    expect(PUBLIC_KEY_ALGORITHM).toBe("Ed25519");
    expect(DOMAIN_SEPARATION_PREFIX).toBe("RIGGISA_AUCTION_ED25519_V1");
    expect(keyPair.publicKeyPem).toContain("PUBLIC KEY");
    expect(keyPair.fingerprintSha256).toMatch(/^[0-9a-f]{64}$/);

    const syntheticCommitReceipt = {
      auctionId: 101,
      userId: 202,
      commitmentHash:
        "a".repeat(64),
      committedAt: "2026-12-22T01:00:00.000Z",
    };

    const signature = signCanonicalPayload(
      syntheticCommitReceipt,
      keyPair.privateKeyPem,
      "BID_COMMIT_RECEIPT"
    );

    expect(typeof signature).toBe("string");
    expect(signature.length).toBeGreaterThan(64);
    expect(
      verifyCanonicalPayload(
        syntheticCommitReceipt,
        signature,
        keyPair.publicKeyPem,
        "BID_COMMIT_RECEIPT"
      )
    ).toBe(true);
  });

  it("2. [POSITIF] Sign & verify AUCTION_SETTLEMENT (penetapan pemenang) berhasil", () => {
    const keyPair = generateEd25519KeyPair();

    const syntheticSettlement = {
      auctionId: 404,
      title: "Parfum Sintetis Edisi Kolektor 1999",
      winnerId: 17,
      winnerUsername: "collector_synth_01",
      winningBidAmount: 85000000,
      winningBidHash: "b".repeat(64),
      settledAt: "2026-12-22T02:30:00.000Z",
    };

    const signature = signCanonicalPayload(
      syntheticSettlement,
      keyPair.privateKeyPem,
      "AUCTION_SETTLEMENT"
    );

    expect(
      verifyCanonicalPayload(
        syntheticSettlement,
        signature,
        keyPair.publicKeyPem,
        "AUCTION_SETTLEMENT"
      )
    ).toBe(true);
  });

  it("3. [POSITIF] Canonical JSON serialization tahan terhadap perbedaan urutan properti objek", () => {
    const keyPair = generateEd25519KeyPair();

    const payloadOrderA = {
      settledAt: "2026-12-22T03:00:00.000Z",
      winner: { username: "synth_bidder", id: 9 },
      winningBidAmount: 62000000,
      auctionId: 12,
    };

    const payloadOrderB = {
      auctionId: 12,
      winningBidAmount: 62000000,
      winner: { id: 9, username: "synth_bidder" },
      settledAt: "2026-12-22T03:00:00.000Z",
    };

    expect(canonicalizeJson(payloadOrderA)).toBe(
      canonicalizeJson(payloadOrderB)
    );

    const signature = signCanonicalPayload(
      payloadOrderA,
      keyPair.privateKeyPem,
      "AUCTION_SETTLEMENT"
    );

    expect(
      verifyCanonicalPayload(
        payloadOrderB,
        signature,
        keyPair.publicKeyPem,
        "AUCTION_SETTLEMENT"
      )
    ).toBe(true);
  });

  it("4. [NEGATIF] Nominal bid atau nama pemenang diubah setelah ditandatangani -> DITOLAK (fail-closed)", () => {
    const keyPair = generateEd25519KeyPair();

    const originalSettlement = {
      auctionId: 501,
      title: "Sintetis Ambergris Reserve",
      winnerId: 8,
      winnerUsername: "bidder_asli_synth",
      winningBidAmount: 75000000,
      winningBidHash: "c".repeat(64),
      settledAt: "2026-12-22T04:00:00.000Z",
    };

    const signature = signCanonicalPayload(
      originalSettlement,
      keyPair.privateKeyPem,
      "AUCTION_SETTLEMENT"
    );

    const tamperedAmount = {
      ...originalSettlement,
      winningBidAmount: 75000001,
    };
    const tamperedWinner = {
      ...originalSettlement,
      winnerUsername: "bidder_palsu_synth",
    };

    expect(
      verifyCanonicalPayload(
        tamperedAmount,
        signature,
        keyPair.publicKeyPem,
        "AUCTION_SETTLEMENT"
      )
    ).toBe(false);

    expect(
      verifyCanonicalPayload(
        tamperedWinner,
        signature,
        keyPair.publicKeyPem,
        "AUCTION_SETTLEMENT"
      )
    ).toBe(false);
  });

  it("5. [NEGATIF] 1 karakter signature diubah -> DITOLAK (fail-closed)", () => {
    const keyPair = generateEd25519KeyPair();
    const payload = {
      auctionId: 303,
      userId: 44,
      commitmentHash: "d".repeat(64),
      committedAt: "2026-12-22T05:00:00.000Z",
    };

    const signature = signCanonicalPayload(
      payload,
      keyPair.privateKeyPem,
      "BID_COMMIT_RECEIPT"
    );

    const flippedChar = signature[0] === "A" ? "B" : "A";
    const tamperedSignature = flippedChar + signature.slice(1);

    expect(tamperedSignature).not.toBe(signature);
    expect(
      verifyCanonicalPayload(
        payload,
        tamperedSignature,
        keyPair.publicKeyPem,
        "BID_COMMIT_RECEIPT"
      )
    ).toBe(false);
  });

  it("6. [NEGATIF] Verifikasi menggunakan kunci publik berbeda -> DITOLAK (fail-closed)", () => {
    const signingKeyPair = generateEd25519KeyPair();
    const otherKeyPair = generateEd25519KeyPair();

    const payload = {
      auctionId: 77,
      title: "Sintetis Oud Royale",
      winnerId: 5,
      winnerUsername: "synth_winner",
      winningBidAmount: 99000000,
      winningBidHash: "e".repeat(64),
      settledAt: "2026-12-22T06:00:00.000Z",
    };

    const signature = signCanonicalPayload(
      payload,
      signingKeyPair.privateKeyPem,
      "AUCTION_SETTLEMENT"
    );

    expect(
      verifyCanonicalPayload(
        payload,
        signature,
        otherKeyPair.publicKeyPem,
        "AUCTION_SETTLEMENT"
      )
    ).toBe(false);
  });

  it("7. [NEGATIF] Signature kosong/malformed atau domain tidak cocok -> DITOLAK (fail-closed)", () => {
    const keyPair = generateEd25519KeyPair();
    const payload = {
      auctionId: 88,
      userId: 12,
      commitmentHash: "f".repeat(64),
      committedAt: "2026-12-22T07:00:00.000Z",
    };

    const validSignature = signCanonicalPayload(
      payload,
      keyPair.privateKeyPem,
      "BID_COMMIT_RECEIPT"
    );

    // Domain mismatch
    expect(
      verifyCanonicalPayload(
        payload,
        validSignature,
        keyPair.publicKeyPem,
        "AUCTION_SETTLEMENT"
      )
    ).toBe(false);

    // Empty / malformed signatures
    expect(
      verifyCanonicalPayload(
        payload,
        "",
        keyPair.publicKeyPem,
        "BID_COMMIT_RECEIPT"
      )
    ).toBe(false);
    expect(
      verifyCanonicalPayload(
        payload,
        "not-valid-base64!!!",
        keyPair.publicKeyPem,
        "BID_COMMIT_RECEIPT"
      )
    ).toBe(false);
    expect(
      verifyCanonicalPayload(
        payload,
        Buffer.from("too-short").toString("base64"),
        keyPair.publicKeyPem,
        "BID_COMMIT_RECEIPT"
      )
    ).toBe(false);

    // Malformed PEM / empty domain
    expect(
      verifyCanonicalPayload(
        payload,
        validSignature,
        "INVALID_PEM",
        "BID_COMMIT_RECEIPT"
      )
    ).toBe(false);
    expect(
      verifyCanonicalPayload(payload, validSignature, keyPair.publicKeyPem, "")
    ).toBe(false);
  });
});
