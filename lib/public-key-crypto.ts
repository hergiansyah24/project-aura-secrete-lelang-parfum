import crypto from "node:crypto";

export const PUBLIC_KEY_ALGORITHM = "Ed25519" as const;
export const DOMAIN_SEPARATION_PREFIX = "RIGGISA_AUCTION_ED25519_V1" as const;

const ED25519_SIGNATURE_BYTES = 64;
const STRICT_BASE64_REGEX = /^[A-Za-z0-9+/]+={0,2}$/;

export interface Ed25519KeyPair {
  publicKeyPem: string;
  privateKeyPem: string;
  fingerprintSha256: string;
}

function serializeCanonicalValue(value: unknown, seen: Set<object>): string {
  if (value === null) {
    return "null";
  }

  switch (typeof value) {
    case "boolean":
      return value ? "true" : "false";
    case "string":
      return JSON.stringify(value);
    case "number": {
      if (!Number.isFinite(value)) {
        throw new Error("Canonical JSON menolak angka non-finite (NaN/Infinity).");
      }
      return Object.is(value, -0) ? "0" : JSON.stringify(value);
    }
    case "bigint":
      return JSON.stringify(value.toString());
    case "undefined":
    case "function":
    case "symbol":
      throw new Error(
        `Canonical JSON tidak mendukung tipe nilai: ${typeof value}.`
      );
    case "object":
      break;
  }

  const obj = value as object;

  if (obj instanceof Date) {
    if (Number.isNaN(obj.getTime())) {
      throw new Error("Canonical JSON menolak objek Date yang tidak valid.");
    }
    return JSON.stringify(obj.toISOString());
  }

  if (seen.has(obj)) {
    throw new Error("Canonical JSON menolak referensi sirkular.");
  }

  seen.add(obj);
  try {
    if (Array.isArray(obj)) {
      const items = obj.map((item) =>
        item === undefined ? "null" : serializeCanonicalValue(item, seen)
      );
      return `[${items.join(",")}]`;
    }

    const record = obj as Record<string, unknown>;
    const keys = Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

    const entries = keys.map(
      (key) =>
        `${JSON.stringify(key)}:${serializeCanonicalValue(record[key], seen)}`
    );
    return `{${entries.join(",")}}`;
  } finally {
    seen.delete(obj);
  }
}

/**
 * Deterministic canonical JSON serialization with lexicographically sorted keys.
 */
export function canonicalizeJson(value: unknown): string {
  return serializeCanonicalValue(value, new Set<object>());
}

function normalizeDomain(domain: string): string {
  if (typeof domain !== "string") {
    throw new Error("Domain separation wajib berupa string non-kosong.");
  }
  const trimmed = domain.trim();
  if (trimmed.length === 0 || /[\r\n\0]/.test(trimmed)) {
    throw new Error(
      "Domain separation harus non-kosong dan tidak boleh mengandung karakter kontrol/newline."
    );
  }
  return trimmed;
}

/**
 * Construct domain-separated signing bytes:
 * RIGGISA_AUCTION_ED25519_V1\n<domain>\n<canonical_json>
 */
export function buildDomainSeparatedMessage(
  payload: unknown,
  domain: string
): Buffer {
  const normalizedDomain = normalizeDomain(domain);
  const canonicalPayload = canonicalizeJson(payload);
  return Buffer.from(
    `${DOMAIN_SEPARATION_PREFIX}\n${normalizedDomain}\n${canonicalPayload}`,
    "utf8"
  );
}

/**
 * Compute deterministic SHA-256 fingerprint (64 hex chars) from Ed25519 SPKI DER bytes.
 */
export function computePublicKeyFingerprint(publicKeyPem: string): string {
  if (typeof publicKeyPem !== "string" || publicKeyPem.trim().length === 0) {
    throw new Error("Public key PEM wajib diisi.");
  }

  const publicKey = crypto.createPublicKey(publicKeyPem);
  if (publicKey.asymmetricKeyType !== "ed25519") {
    throw new Error("Kunci publik harus bertipe Ed25519.");
  }

  const spkiDer = publicKey.export({ type: "spki", format: "der" });
  return crypto.createHash("sha256").update(spkiDer).digest("hex");
}

/**
 * Generate a new Ed25519 signing key pair encoded in SPKI/PKCS#8 PEM formats.
 */
export function generateEd25519KeyPair(): Ed25519KeyPair {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519", {
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });

  const publicKeyPem = String(publicKey);
  const privateKeyPem = String(privateKey);
  const fingerprintSha256 = computePublicKeyFingerprint(publicKeyPem);

  return {
    publicKeyPem,
    privateKeyPem,
    fingerprintSha256,
  };
}

/**
 * Sign a canonicalized payload bound to a domain separation string using Ed25519.
 * Returns a Base64-encoded 64-byte Ed25519 signature.
 */
export function signCanonicalPayload(
  payload: unknown,
  privateKeyPem: string,
  domain: string
): string {
  if (typeof privateKeyPem !== "string" || privateKeyPem.trim().length === 0) {
    throw new Error("Private key PEM wajib diisi untuk penandatanganan.");
  }

  const privateKey = crypto.createPrivateKey(privateKeyPem);
  if (privateKey.asymmetricKeyType !== "ed25519") {
    throw new Error("Kunci privat harus bertipe Ed25519.");
  }

  const message = buildDomainSeparatedMessage(payload, domain);
  const signature = crypto.sign(null, message, privateKey);
  return signature.toString("base64");
}

/**
 * Verify an Ed25519 signature over a canonicalized, domain-separated payload.
 * Strictly fail-closed: returns false on any malformed input, wrong key type, or error.
 */
export function verifyCanonicalPayload(
  payload: unknown,
  signature: string,
  publicKeyPem: string,
  domain: string
): boolean {
  try {
    if (
      typeof signature !== "string" ||
      signature.length === 0 ||
      signature !== signature.trim() ||
      signature.length % 4 !== 0 ||
      !STRICT_BASE64_REGEX.test(signature)
    ) {
      return false;
    }

    const signatureBuffer = Buffer.from(signature, "base64");
    if (
      signatureBuffer.length !== ED25519_SIGNATURE_BYTES ||
      signatureBuffer.toString("base64") !== signature
    ) {
      return false;
    }

    if (typeof publicKeyPem !== "string" || publicKeyPem.trim().length === 0) {
      return false;
    }

    const publicKey = crypto.createPublicKey(publicKeyPem);
    if (publicKey.asymmetricKeyType !== "ed25519") {
      return false;
    }

    const message = buildDomainSeparatedMessage(payload, domain);
    return crypto.verify(null, message, publicKey, signatureBuffer);
  } catch {
    return false;
  }
}
