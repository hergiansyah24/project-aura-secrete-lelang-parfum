-- CreateEnum
CREATE TYPE "CryptoKeyStatus" AS ENUM ('ACTIVE', 'ROTATED', 'REVOKED');

-- AlterTable
ALTER TABLE "auctions" ADD COLUMN     "settled_at" TIMESTAMP(3),
ADD COLUMN     "settlement_key_id" VARCHAR(100),
ADD COLUMN     "settlement_signature" TEXT,
ADD COLUMN     "settlement_signed_payload" TEXT;

-- AlterTable
ALTER TABLE "bids" ADD COLUMN     "commit_key_id" VARCHAR(100),
ADD COLUMN     "commit_signature" TEXT,
ADD COLUMN     "commit_signed_payload" TEXT;

-- CreateTable
CREATE TABLE "crypto_keys" (
    "id" SERIAL NOT NULL,
    "key_id" VARCHAR(100) NOT NULL,
    "algorithm" VARCHAR(50) NOT NULL DEFAULT 'Ed25519',
    "purpose" VARCHAR(100) NOT NULL DEFAULT 'AUCTION_SIGNING',
    "status" "CryptoKeyStatus" NOT NULL DEFAULT 'ACTIVE',
    "public_key_pem" TEXT NOT NULL,
    "private_key_envelope" TEXT NOT NULL,
    "fingerprint_sha256" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "rotated_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    "revocation_reason" TEXT,

    CONSTRAINT "crypto_keys_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "crypto_keys_key_id_key" ON "crypto_keys"("key_id");

-- CreateIndex
CREATE INDEX "crypto_keys_status_purpose_idx" ON "crypto_keys"("status", "purpose");
