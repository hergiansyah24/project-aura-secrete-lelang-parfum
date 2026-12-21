import crypto from "node:crypto";
import type { AEADPayload } from "./crypto.ts";
import type { AuditAction, AuditSeverity } from "./audit.ts";
import {
  PUBLIC_KEY_ALGORITHM,
  canonicalizeJson,
  generateEd25519KeyPair,
  signCanonicalPayload,
  verifyCanonicalPayload,
} from "./public-key-crypto.ts";

export const DEFAULT_KEY_PURPOSE = "AUCTION_SIGNING" as const;

export type CryptoKeyStatusValue = "ACTIVE" | "ROTATED" | "REVOKED";

export interface StoredCryptoKey {
  id?: number;
  keyId: string;
  algorithm: string;
  purpose: string;
  status: CryptoKeyStatusValue;
  publicKeyPem: string;
  privateKeyEnvelope: string;
  fingerprintSha256: string;
  createdAt: Date;
  rotatedAt: Date | null;
  revokedAt: Date | null;
  revocationReason: string | null;
}

export type PublicCryptoKeyRecord = Omit<StoredCryptoKey, "privateKeyEnvelope">;

export interface KeyActor {
  userId?: number | null;
  userEmail?: string | null;
  ipAddress?: string | null;
}

export type KeyAuditLogger = (entry: {
  userId?: number | null;
  userEmail?: string | null;
  action: AuditAction;
  severity?: AuditSeverity;
  details: Record<string, unknown>;
  ipAddress?: string | null;
}) => Promise<void>;

export interface KeyStore {
  findActiveKey(purpose: string): Promise<StoredCryptoKey | null>;
  findByKeyId(keyId: string): Promise<StoredCryptoKey | null>;
  listKeys(purpose?: string): Promise<StoredCryptoKey[]>;
  createKey(data: Omit<StoredCryptoKey, "id">): Promise<StoredCryptoKey>;
  updateKeyStatus(
    keyId: string,
    update: {
      status: CryptoKeyStatusValue;
      rotatedAt?: Date | null;
      revokedAt?: Date | null;
      revocationReason?: string | null;
    }
  ): Promise<StoredCryptoKey>;
  rotateActiveKey(
    purpose: string,
    newKey: Omit<StoredCryptoKey, "id">,
    rotatedAt: Date
  ): Promise<{ previousKeys: StoredCryptoKey[]; newKey: StoredCryptoKey }>;
}

export interface KeyManagerOptions {
  purpose?: string;
  store?: KeyStore;
  masterSecret?: string;
  auditLogger?: KeyAuditLogger | null;
}

export interface GenerateKeyOptions extends KeyManagerOptions {
  actor?: KeyActor;
  keyId?: string;
}

export interface RotateSigningKeyResult {
  rotatedKeyIds: string[];
  activeKey: PublicCryptoKeyRecord;
}

export interface SignWithActiveKeyResult {
  signature: string;
  keyId: string;
  algorithm: string;
  fingerprintSha256: string;
  canonicalPayload: string;
  domain: string;
}

export type KeyVerificationFailureReason =
  | "KEY_NOT_FOUND"
  | "KEY_REVOKED"
  | "INVALID_SIGNATURE"
  | "INVALID_INPUT";

export interface KeyVerificationResult {
  valid: boolean;
  reason?: KeyVerificationFailureReason;
  keyId: string;
  keyStatus?: CryptoKeyStatusValue;
  algorithm?: string;
  fingerprintSha256?: string;
  revokedAt?: Date | null;
  revocationReason?: string | null;
}

export function buildKeyEnvelopeAAD(keyId: string, purpose: string): string {
  const cleanKeyId = keyId.trim();
  const cleanPurpose = purpose.trim();

  if (
    cleanKeyId.length === 0 ||
    cleanPurpose.length === 0 ||
    cleanKeyId.includes("|") ||
    cleanPurpose.includes("|") ||
    /[\r\n\0]/.test(cleanKeyId) ||
    /[\r\n\0]/.test(cleanPurpose)
  ) {
    throw new Error("Parameter AAD keyId/purpose tidak valid.");
  }

  return `keyId:${cleanKeyId}|purpose:${cleanPurpose}`;
}

function generateKeyId(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  const suffix = crypto.randomBytes(6).toString("hex");
  return `riggisa-ed25519-${y}${m}${d}-${suffix}`;
}

function toPublicCryptoKeyRecord(record: StoredCryptoKey): PublicCryptoKeyRecord {
  return {
    id: record.id,
    keyId: record.keyId,
    algorithm: record.algorithm,
    purpose: record.purpose,
    status: record.status,
    publicKeyPem: record.publicKeyPem,
    fingerprintSha256: record.fingerprintSha256,
    createdAt: record.createdAt,
    rotatedAt: record.rotatedAt,
    revokedAt: record.revokedAt,
    revocationReason: record.revocationReason,
  };
}

function cloneStoredKey(record: StoredCryptoKey): StoredCryptoKey {
  return {
    ...record,
    createdAt: new Date(record.createdAt.getTime()),
    rotatedAt: record.rotatedAt ? new Date(record.rotatedAt.getTime()) : null,
    revokedAt: record.revokedAt ? new Date(record.revokedAt.getTime()) : null,
  };
}

async function wrapPrivateKey(
  privateKeyPem: string,
  keyId: string,
  purpose: string,
  masterSecret?: string
): Promise<string> {
  const { encryptAEAD } = await import("./crypto.ts");
  const aad = buildKeyEnvelopeAAD(keyId, purpose);
  const envelope = encryptAEAD(privateKeyPem, aad, masterSecret);
  return JSON.stringify(envelope);
}

async function unwrapPrivateKey(
  privateKeyEnvelope: string,
  keyId: string,
  purpose: string,
  masterSecret?: string
): Promise<string> {
  let parsed: AEADPayload;
  try {
    parsed = JSON.parse(privateKeyEnvelope) as AEADPayload;
  } catch {
    throw new Error("Fail-Closed: Format envelope kunci privat tidak valid.");
  }

  const { decryptAEAD } = await import("./crypto.ts");
  const aad = buildKeyEnvelopeAAD(keyId, purpose);
  return decryptAEAD(parsed, aad, masterSecret);
}

async function emitKeyAudit(
  options: KeyManagerOptions | undefined,
  actor: KeyActor | undefined,
  action: AuditAction,
  details: Record<string, unknown>,
  severity: AuditSeverity = "INFO"
): Promise<void> {
  if (options?.auditLogger === null) {
    return;
  }

  if (options?.auditLogger) {
    await options.auditLogger({
      userId: actor?.userId ?? null,
      userEmail: actor?.userEmail ?? null,
      action,
      severity,
      details,
      ipAddress: actor?.ipAddress ?? null,
    });
    return;
  }

  // Skip default Prisma audit logging automatically when a custom (e.g. in-memory) store is injected.
  if (options?.store) {
    return;
  }

  const { recordAuditLog } = await import("./audit.ts");
  await recordAuditLog({
    userId: actor?.userId ?? null,
    userEmail: actor?.userEmail ?? null,
    action,
    severity,
    details,
    ipAddress: actor?.ipAddress ?? null,
  });
}

/**
 * In-memory KeyStore implementation for isolated unit tests without a production DB.
 */
export function createInMemoryKeyStore(
  initialKeys: StoredCryptoKey[] = []
): KeyStore {
  let nextId = 1;
  const records = new Map<string, StoredCryptoKey>();

  for (const key of initialKeys) {
    const id = key.id ?? nextId++;
    if (id >= nextId) {
      nextId = id + 1;
    }
    records.set(key.keyId, cloneStoredKey({ ...key, id }));
  }

  return {
    async findActiveKey(purpose: string): Promise<StoredCryptoKey | null> {
      const matches = Array.from(records.values())
        .filter((k) => k.purpose === purpose && k.status === "ACTIVE")
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      return matches.length > 0 ? cloneStoredKey(matches[0]) : null;
    },

    async findByKeyId(keyId: string): Promise<StoredCryptoKey | null> {
      const found = records.get(keyId);
      return found ? cloneStoredKey(found) : null;
    },

    async listKeys(purpose?: string): Promise<StoredCryptoKey[]> {
      return Array.from(records.values())
        .filter((k) => (purpose ? k.purpose === purpose : true))
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .map(cloneStoredKey);
    },

    async createKey(data: Omit<StoredCryptoKey, "id">): Promise<StoredCryptoKey> {
      if (records.has(data.keyId)) {
        throw new Error(`Kunci dengan keyId "${data.keyId}" sudah terdaftar.`);
      }
      const created: StoredCryptoKey = cloneStoredKey({
        ...data,
        id: nextId++,
      });
      records.set(created.keyId, created);
      return cloneStoredKey(created);
    },

    async updateKeyStatus(keyId, update): Promise<StoredCryptoKey> {
      const existing = records.get(keyId);
      if (!existing) {
        throw new Error("KEY_NOT_FOUND: Kunci tidak ditemukan.");
      }
      const updated: StoredCryptoKey = cloneStoredKey({
        ...existing,
        status: update.status,
        rotatedAt:
          update.rotatedAt !== undefined ? update.rotatedAt : existing.rotatedAt,
        revokedAt:
          update.revokedAt !== undefined ? update.revokedAt : existing.revokedAt,
        revocationReason:
          update.revocationReason !== undefined
            ? update.revocationReason
            : existing.revocationReason,
      });
      records.set(keyId, updated);
      return cloneStoredKey(updated);
    },

    async rotateActiveKey(purpose, newKey, rotatedAt) {
      if (records.has(newKey.keyId)) {
        throw new Error(`Kunci dengan keyId "${newKey.keyId}" sudah terdaftar.`);
      }

      const previousKeys: StoredCryptoKey[] = [];
      for (const [keyId, existing] of records.entries()) {
        if (existing.purpose === purpose && existing.status === "ACTIVE") {
          const rotated = cloneStoredKey({
            ...existing,
            status: "ROTATED",
            rotatedAt,
          });
          records.set(keyId, rotated);
          previousKeys.push(cloneStoredKey(rotated));
        }
      }

      const created = cloneStoredKey({
        ...newKey,
        id: nextId++,
      });
      records.set(created.keyId, created);

      return {
        previousKeys,
        newKey: cloneStoredKey(created),
      };
    },
  };
}

/**
 * Default Prisma-backed KeyStore (lazy-loads Prisma client only when invoked).
 */
export function createPrismaKeyStore(): KeyStore {
  return {
    async findActiveKey(purpose: string): Promise<StoredCryptoKey | null> {
      const { prisma } = await import("./prisma.ts");
      const found = await prisma.cryptoKey.findFirst({
        where: { purpose, status: "ACTIVE" },
        orderBy: { createdAt: "desc" },
      });
      return found ? (found as StoredCryptoKey) : null;
    },

    async findByKeyId(keyId: string): Promise<StoredCryptoKey | null> {
      const { prisma } = await import("./prisma.ts");
      const found = await prisma.cryptoKey.findUnique({
        where: { keyId },
      });
      return found ? (found as StoredCryptoKey) : null;
    },

    async listKeys(purpose?: string): Promise<StoredCryptoKey[]> {
      const { prisma } = await import("./prisma.ts");
      const rows = await prisma.cryptoKey.findMany({
        where: purpose ? { purpose } : undefined,
        orderBy: { createdAt: "desc" },
      });
      return rows as StoredCryptoKey[];
    },

    async createKey(data: Omit<StoredCryptoKey, "id">): Promise<StoredCryptoKey> {
      const { prisma } = await import("./prisma.ts");
      const created = await prisma.cryptoKey.create({
        data: {
          keyId: data.keyId,
          algorithm: data.algorithm,
          purpose: data.purpose,
          status: data.status,
          publicKeyPem: data.publicKeyPem,
          privateKeyEnvelope: data.privateKeyEnvelope,
          fingerprintSha256: data.fingerprintSha256,
          createdAt: data.createdAt,
          rotatedAt: data.rotatedAt,
          revokedAt: data.revokedAt,
          revocationReason: data.revocationReason,
        },
      });
      return created as StoredCryptoKey;
    },

    async updateKeyStatus(keyId, update): Promise<StoredCryptoKey> {
      const { prisma } = await import("./prisma.ts");
      const updated = await prisma.cryptoKey.update({
        where: { keyId },
        data: {
          status: update.status,
          ...(update.rotatedAt !== undefined ? { rotatedAt: update.rotatedAt } : {}),
          ...(update.revokedAt !== undefined ? { revokedAt: update.revokedAt } : {}),
          ...(update.revocationReason !== undefined
            ? { revocationReason: update.revocationReason }
            : {}),
        },
      });
      return updated as StoredCryptoKey;
    },

    async rotateActiveKey(purpose, newKey, rotatedAt) {
      const { prisma } = await import("./prisma.ts");
      return prisma.$transaction(async (tx) => {
        const activeKeys = await tx.cryptoKey.findMany({
          where: { purpose, status: "ACTIVE" },
        });

        if (activeKeys.length > 0) {
          await tx.cryptoKey.updateMany({
            where: { purpose, status: "ACTIVE" },
            data: { status: "ROTATED", rotatedAt },
          });
        }

        const created = await tx.cryptoKey.create({
          data: {
            keyId: newKey.keyId,
            algorithm: newKey.algorithm,
            purpose: newKey.purpose,
            status: newKey.status,
            publicKeyPem: newKey.publicKeyPem,
            privateKeyEnvelope: newKey.privateKeyEnvelope,
            fingerprintSha256: newKey.fingerprintSha256,
            createdAt: newKey.createdAt,
            rotatedAt: newKey.rotatedAt,
            revokedAt: newKey.revokedAt,
            revocationReason: newKey.revocationReason,
          },
        });

        return {
          previousKeys: activeKeys.map((k) => ({
            ...(k as StoredCryptoKey),
            status: "ROTATED" as const,
            rotatedAt,
          })),
          newKey: created as StoredCryptoKey,
        };
      });
    },
  };
}

function resolveStore(options?: KeyManagerOptions): KeyStore {
  return options?.store ?? createPrismaKeyStore();
}

function resolvePurpose(options?: KeyManagerOptions): string {
  const purpose = options?.purpose?.trim() || DEFAULT_KEY_PURPOSE;
  if (purpose.length === 0 || purpose.includes("|") || /[\r\n\0]/.test(purpose)) {
    throw new Error("Purpose kunci tidak valid.");
  }
  return purpose;
}

async function generateAndStoreRawKey(
  options?: GenerateKeyOptions
): Promise<StoredCryptoKey> {
  const store = resolveStore(options);
  const purpose = resolvePurpose(options);
  const keyId = options?.keyId?.trim() || generateKeyId();
  const { publicKeyPem, privateKeyPem, fingerprintSha256 } =
    generateEd25519KeyPair();
  const privateKeyEnvelope = await wrapPrivateKey(
    privateKeyPem,
    keyId,
    purpose,
    options?.masterSecret
  );

  const stored = await store.createKey({
    keyId,
    algorithm: PUBLIC_KEY_ALGORITHM,
    purpose,
    status: "ACTIVE",
    publicKeyPem,
    privateKeyEnvelope,
    fingerprintSha256,
    createdAt: new Date(),
    rotatedAt: null,
    revokedAt: null,
    revocationReason: null,
  });

  await emitKeyAudit(options, options?.actor, "CRYPTO_KEY_GENERATED", {
    keyId: stored.keyId,
    algorithm: stored.algorithm,
    purpose: stored.purpose,
    fingerprintSha256: stored.fingerprintSha256,
  });

  return stored;
}

async function ensureActiveRawSigningKey(
  options?: KeyManagerOptions & { actor?: KeyActor }
): Promise<StoredCryptoKey> {
  const store = resolveStore(options);
  const purpose = resolvePurpose(options);
  const existing = await store.findActiveKey(purpose);
  if (existing) {
    return existing;
  }
  return generateAndStoreRawKey(options);
}

/**
 * Generate a new Ed25519 key pair, wrap the private key with AES-256-GCM AEAD,
 * store it in the registry, and emit an audit entry.
 */
export async function generateAndStoreKey(
  options?: GenerateKeyOptions
): Promise<PublicCryptoKeyRecord> {
  const stored = await generateAndStoreRawKey(options);
  return toPublicCryptoKeyRecord(stored);
}

/**
 * Return the active signing key for the configured purpose, or generate one if none exists.
 */
export async function ensureActiveSigningKey(
  options?: KeyManagerOptions & { actor?: KeyActor }
): Promise<PublicCryptoKeyRecord> {
  const stored = await ensureActiveRawSigningKey(options);
  return toPublicCryptoKeyRecord(stored);
}

/**
 * Rotate the active signing key: mark previous ACTIVE key(s) as ROTATED
 * (still valid for historical verification) and activate a newly generated key.
 */
export async function rotateSigningKey(
  actor?: KeyActor,
  options?: KeyManagerOptions
): Promise<RotateSigningKeyResult> {
  const store = resolveStore(options);
  const purpose = resolvePurpose(options);
  const now = new Date();
  const newKeyId = generateKeyId();
  const { publicKeyPem, privateKeyPem, fingerprintSha256 } =
    generateEd25519KeyPair();
  const privateKeyEnvelope = await wrapPrivateKey(
    privateKeyPem,
    newKeyId,
    purpose,
    options?.masterSecret
  );

  const { previousKeys, newKey } = await store.rotateActiveKey(
    purpose,
    {
      keyId: newKeyId,
      algorithm: PUBLIC_KEY_ALGORITHM,
      purpose,
      status: "ACTIVE",
      publicKeyPem,
      privateKeyEnvelope,
      fingerprintSha256,
      createdAt: now,
      rotatedAt: null,
      revokedAt: null,
      revocationReason: null,
    },
    now
  );

  const rotatedKeyIds = previousKeys.map((k) => k.keyId);

  await emitKeyAudit(options, actor, "CRYPTO_KEY_ROTATED", {
    previousKeyIds: rotatedKeyIds,
    newKeyId: newKey.keyId,
    algorithm: newKey.algorithm,
    purpose: newKey.purpose,
    fingerprintSha256: newKey.fingerprintSha256,
  });

  return {
    rotatedKeyIds,
    activeKey: toPublicCryptoKeyRecord(newKey),
  };
}

/**
 * Revoke a signing key by keyId. Revoked keys fail closed for all future verifications.
 */
export async function revokeSigningKey(
  keyId: string,
  reason: string,
  actor?: KeyActor,
  options?: KeyManagerOptions
): Promise<PublicCryptoKeyRecord> {
  const cleanKeyId = typeof keyId === "string" ? keyId.trim() : "";
  const cleanReason = typeof reason === "string" ? reason.trim() : "";

  if (cleanKeyId.length === 0) {
    throw new Error("keyId wajib diisi untuk pencabutan kunci.");
  }
  if (cleanReason.length === 0) {
    throw new Error("Alasan pencabutan kunci (reason) wajib diisi.");
  }

  const store = resolveStore(options);
  const existing = await store.findByKeyId(cleanKeyId);
  if (!existing) {
    throw new Error(`KEY_NOT_FOUND: Kunci "${cleanKeyId}" tidak ditemukan.`);
  }

  if (existing.status === "REVOKED") {
    return toPublicCryptoKeyRecord(existing);
  }

  const revokedAt = new Date();
  const updated = await store.updateKeyStatus(cleanKeyId, {
    status: "REVOKED",
    revokedAt,
    revocationReason: cleanReason,
  });

  await emitKeyAudit(
    options,
    actor,
    "CRYPTO_KEY_REVOKED",
    {
      keyId: updated.keyId,
      previousStatus: existing.status,
      purpose: updated.purpose,
      fingerprintSha256: updated.fingerprintSha256,
      revocationReason: cleanReason,
    },
    "WARN"
  );

  return toPublicCryptoKeyRecord(updated);
}

/**
 * Sign a canonicalized payload using the currently ACTIVE signing key.
 */
export async function signWithActiveKey(
  domain: string,
  payload: unknown,
  options?: KeyManagerOptions & { actor?: KeyActor }
): Promise<SignWithActiveKeyResult> {
  const activeKey = await ensureActiveRawSigningKey(options);
  const privateKeyPem = await unwrapPrivateKey(
    activeKey.privateKeyEnvelope,
    activeKey.keyId,
    activeKey.purpose,
    options?.masterSecret
  );

  const canonicalPayload = canonicalizeJson(payload);
  const signature = signCanonicalPayload(payload, privateKeyPem, domain);

  return {
    signature,
    keyId: activeKey.keyId,
    algorithm: activeKey.algorithm,
    fingerprintSha256: activeKey.fingerprintSha256,
    canonicalPayload,
    domain: domain.trim(),
  };
}

/**
 * Verify a signature against the key registry with strict fail-closed semantics:
 * - ACTIVE and ROTATED keys are allowed to verify historical signatures.
 * - REVOKED keys are rejected with reason KEY_REVOKED.
 * - Unknown keys are rejected with reason KEY_NOT_FOUND.
 */
export async function verifyWithKeyRegistry(
  domain: string,
  payload: unknown,
  signature: string,
  keyId: string,
  options?: KeyManagerOptions
): Promise<KeyVerificationResult> {
  const cleanKeyId = typeof keyId === "string" ? keyId.trim() : "";
  if (
    typeof domain !== "string" ||
    domain.trim().length === 0 ||
    typeof signature !== "string" ||
    signature.trim().length === 0 ||
    cleanKeyId.length === 0
  ) {
    return {
      valid: false,
      reason: "INVALID_INPUT",
      keyId: cleanKeyId,
    };
  }

  try {
    const store = resolveStore(options);
    const record = await store.findByKeyId(cleanKeyId);

    if (!record) {
      return {
        valid: false,
        reason: "KEY_NOT_FOUND",
        keyId: cleanKeyId,
      };
    }

    if (record.status === "REVOKED") {
      return {
        valid: false,
        reason: "KEY_REVOKED",
        keyId: record.keyId,
        keyStatus: record.status,
        algorithm: record.algorithm,
        fingerprintSha256: record.fingerprintSha256,
        revokedAt: record.revokedAt,
        revocationReason: record.revocationReason,
      };
    }

    if (record.status !== "ACTIVE" && record.status !== "ROTATED") {
      return {
        valid: false,
        reason: "KEY_REVOKED",
        keyId: record.keyId,
        keyStatus: record.status,
      };
    }

    const isValid = verifyCanonicalPayload(
      payload,
      signature,
      record.publicKeyPem,
      domain
    );

    if (!isValid) {
      return {
        valid: false,
        reason: "INVALID_SIGNATURE",
        keyId: record.keyId,
        keyStatus: record.status,
        algorithm: record.algorithm,
        fingerprintSha256: record.fingerprintSha256,
      };
    }

    return {
      valid: true,
      keyId: record.keyId,
      keyStatus: record.status,
      algorithm: record.algorithm,
      fingerprintSha256: record.fingerprintSha256,
    };
  } catch {
    return {
      valid: false,
      reason: "INVALID_SIGNATURE",
      keyId: cleanKeyId,
    };
  }
}

/**
 * List public metadata for registered signing keys (never exposes privateKeyEnvelope).
 */
export async function listSigningKeys(
  options?: KeyManagerOptions
): Promise<PublicCryptoKeyRecord[]> {
  const store = resolveStore(options);
  const rows = await store.listKeys(options?.purpose);
  return rows.map(toPublicCryptoKeyRecord);
}
