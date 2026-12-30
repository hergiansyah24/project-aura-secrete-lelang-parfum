import crypto from "node:crypto";
import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.ts";
import {
  signWithActiveKey,
  type KeyStore,
  type StoredCryptoKey,
} from "../lib/key-manager.ts";

// Muat .env.local (jika ada, untuk ENCRYPTION_SECRET lokal) dan .env tanpa menimpa env proses.
dotenv.config({ path: ".env.local", override: false });
dotenv.config({ path: ".env", override: false });

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL belum dikonfigurasi.");
}

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

function createSeedKeyStore(client: PrismaClient): KeyStore {
  return {
    async findActiveKey(purpose: string): Promise<StoredCryptoKey | null> {
      const found = await client.cryptoKey.findFirst({
        where: { purpose, status: "ACTIVE" },
        orderBy: { createdAt: "desc" },
      });
      return found ? (found as StoredCryptoKey) : null;
    },
    async findByKeyId(keyId: string): Promise<StoredCryptoKey | null> {
      const found = await client.cryptoKey.findUnique({ where: { keyId } });
      return found ? (found as StoredCryptoKey) : null;
    },
    async listKeys(purpose?: string): Promise<StoredCryptoKey[]> {
      const rows = await client.cryptoKey.findMany({
        where: purpose ? { purpose } : undefined,
        orderBy: { createdAt: "desc" },
      });
      return rows as StoredCryptoKey[];
    },
    async createKey(data: Omit<StoredCryptoKey, "id">): Promise<StoredCryptoKey> {
      const created = await client.cryptoKey.create({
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
      const updated = await client.cryptoKey.update({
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
      return client.$transaction(async (tx) => {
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

async function main() {
  const hasEncryptionSecret =
    typeof process.env.ENCRYPTION_SECRET === "string" &&
    process.env.ENCRYPTION_SECRET.length >= 32;

  let encryptPii: (value: string) => string | null = () => null;
  if (hasEncryptionSecret) {
    const { encryptSensitiveData } = await import("../lib/crypto.ts");
    encryptPii = (value: string) => encryptSensitiveData(value);
  }

  // 1. Pertahankan akun seed_bidder agar kompatibel dengan tes database lama.
  const seedPasswordHash = await bcrypt.hash("SeedOnly-Password-123!", 10);
  const existingSeedBidder = await prisma.user.findFirst({
    where: {
      OR: [{ username: "seed_bidder" }, { email: "seed_bidder@example.test" }],
    },
  });

  const seedBidder =
    existingSeedBidder ??
    (await prisma.user.create({
      data: {
        name: "Seed Bidder",
        username: "seed_bidder",
        email: "seed_bidder@example.test",
        passwordHash: seedPasswordHash,
        role: "bidder",
      },
    }));

  // 2. Tiga akun demo sintetis yang cocok dengan tombol pintasan di app/login/page.tsx.
  const adminPasswordHash = await bcrypt.hash("AdminSecret123!", 10);
  const bidderPasswordHash = await bcrypt.hash("BidderSecret123!", 10);

  const demoAccounts = [
    {
      username: "admin",
      name: "Monsieur Jean-Luc Vaultier",
      email: "curator@aurasecrete.luxury",
      passwordHash: adminPasswordHash,
      role: "admin",
      fullName: "Monsieur Jean-Luc Vaultier",
      phone: "+62 811 8899 0011",
      address: "The Grand Vault Room 88, Menteng Executive, Jakarta Pusat",
    },
    {
      username: "alexander",
      name: "Alexander Surya Wardhana",
      email: "alex@perfumecollector.id",
      passwordHash: bidderPasswordHash,
      role: "bidder",
      fullName: "Alexander Surya Wardhana",
      phone: "+62 812 3456 7890",
      address: "Jl. Senopati Boulevard No. 19, Kebayoran Baru, Jakarta Selatan",
    },
    {
      username: "clara",
      name: "Clara Isabella Wijaya",
      email: "clara@nicheparfums.com",
      passwordHash: bidderPasswordHash,
      role: "bidder",
      fullName: "Clara Isabella Wijaya",
      phone: "+62 813 9876 5432",
      address: "Apartemen Dharmawangsa Residence Tower A Lt. 22, Jakarta Selatan",
    },
  ] as const;

  const seededDemoUsers: Record<string, { id: number; username: string | null; email: string }> = {};

  for (const acc of demoAccounts) {
    const encryptedFields = hasEncryptionSecret
      ? {
          fullNameEncrypted: encryptPii(acc.fullName),
          phoneEncrypted: encryptPii(acc.phone),
          addressEncrypted: encryptPii(acc.address),
        }
      : {};

    const [existingByEmail, existingByUsername] = await Promise.all([
      prisma.user.findUnique({
        where: { email: acc.email },
        select: {
          id: true,
          username: true,
          email: true,
          passwordHash: true,
          fullNameEncrypted: true,
        },
      }),
      prisma.user.findUnique({
        where: { username: acc.username },
        select: {
          id: true,
          username: true,
          email: true,
          passwordHash: true,
          fullNameEncrypted: true,
        },
      }),
    ]);

    const existing = existingByEmail ?? existingByUsername;
    let userRecord: { id: number; username: string | null; email: string };

    if (existing) {
      const canSetUsername =
        !existingByUsername || existingByUsername.id === existing.id;
      const canSetEmail = !existingByEmail || existingByEmail.id === existing.id;

      userRecord = await prisma.user.update({
        where: { id: existing.id },
        data: {
          name: acc.name,
          role: acc.role,
          ...(canSetUsername ? { username: acc.username } : {}),
          ...(canSetEmail ? { email: acc.email } : {}),
          ...(!existing.passwordHash ? { passwordHash: acc.passwordHash } : {}),
          ...(hasEncryptionSecret && !existing.fullNameEncrypted
            ? encryptedFields
            : {}),
        },
        select: {
          id: true,
          username: true,
          email: true,
        },
      });
    } else {
      userRecord = await prisma.user.create({
        data: {
          name: acc.name,
          username: acc.username,
          email: acc.email,
          emailVerified: true,
          passwordHash: acc.passwordHash,
          role: acc.role,
          ...encryptedFields,
        },
        select: {
          id: true,
          username: true,
          email: true,
        },
      });
    }

    seededDemoUsers[acc.username] = userRecord;
  }

  // 3. Pertahankan Auction contoh untuk kompatibilitas tes lama.
  const now = Date.now();
  const oneHour = 60 * 60 * 1000;
  const oneDay = 24 * 60 * 60 * 1000;

  let exampleAuction = await prisma.auction.findFirst({
    where: {
      title: "Seed Auction - Example Perfume",
      perfumeHouse: "Seed House",
    },
  });

  if (!exampleAuction) {
    exampleAuction = await prisma.auction.create({
      data: {
        title: "Seed Auction - Example Perfume",
        perfumeHouse: "Seed House",
        bottleYear: "2024",
        concentration: "Eau de Parfum",
        volumeMl: 50,
        description: "Data contoh untuk pengujian relasi dan CRUD.",
        topNotes: "Citrus",
        heartNotes: "Rose",
        baseNotes: "Musk",
        imageUrl: "",
        startingPrice: BigInt(100000),
        currentStage: "COMMIT",
        commitEndTime: new Date(now + oneDay),
        revealEndTime: new Date(now + 2 * oneDay),
      },
    });
  }

  const exampleBid = await prisma.bid.upsert({
    where: {
      auctionId_userId: {
        auctionId: exampleAuction.id,
        userId: seedBidder.id,
      },
    },
    update: {},
    create: {
      auctionId: exampleAuction.id,
      userId: seedBidder.id,
      commitmentHash: "a".repeat(64),
      status: "COMMITTED",
    },
  });

  // 4. Koleksi lelang parfum mewah sintetis (COMMIT, REVEAL, COMPLETED) dari lib/db.ts.
  const luxuryAuctions = [
    {
      title: "Baccarat Les Larmes Sacrées de Thèbes (1998 Flacon)",
      perfumeHouse: "Baccarat Parfumeur Paris",
      bottleYear: "1998 Limited Edition #14/100",
      concentration: "Pure Parfum Extrait",
      volumeMl: 30,
      description:
        "Salah satu parfum paling langka dan bernilai tinggi di dunia. Dikemas dalam botol piramida kristal Baccarat murni bertatahkan amethyst ungu. Formula aroma dibuat oleh Christine Nagel, menangkap kemegahan ritual kuil Thebes kuno di Mesir.",
      topNotes: "Frankincense Kuno, Cardamom Liar, Myrtle, Green Fig",
      heartNotes: "Egyptian Jasmine, Geranium, Cananga, Golden Amber",
      baseNotes: "Aged Sandalwood, Rare Myrrh, Egyptian Musk, Benzoin",
      imageUrl:
        "https://images.unsplash.com/photo-1594035910387-fea47794261f?auto=format&fit=crop&w=800&q=80",
      startingPrice: BigInt(68000000),
      currentStage: "COMMIT" as const,
      commitEndTime: new Date(now + 7 * oneDay),
      revealEndTime: new Date(now + 10 * oneDay),
    },
    {
      title: "Clive Christian No. 1 Imperial Majesty (Vintage 2006)",
      perfumeHouse: "Clive Christian",
      bottleYear: "2006 Original Release Batch",
      concentration: "20% Concentrated Parfum Extrait",
      volumeMl: 50,
      description:
        "Parfum legendaris pemegang Guinness World Record. Dipersembahkan dalam botol kristal polesan tangan dengan leher emas 18 karat bertahtakan berlian putih lima karat. Minyak aromanya membutuhkan waktu ekstraksi lebih dari enam bulan.",
      topNotes: "Calabrian Bergamot, Sicilian Mandarin, Pink Pepper, Thyme",
      heartNotes: "Lily of the Valley, Heliotrope, Cardamom, Rose de Mai",
      baseNotes:
        "50-Year Aged Indian Sandalwood, Tahitian Vanilla, Cedarwood, Tonka",
      imageUrl:
        "https://images.unsplash.com/photo-1523293182086-7651a899d37f?auto=format&fit=crop&w=800&q=80",
      startingPrice: BigInt(95000000),
      currentStage: "COMMIT" as const,
      commitEndTime: new Date(now + 8 * oneDay),
      revealEndTime: new Date(now + 12 * oneDay),
    },
    {
      title: "Guerlain Djedi (1927 Bouchon Bouché Flacon Antique)",
      perfumeHouse: "Maison Guerlain Paris",
      bottleYear: "1927 Pre-War Original Antique",
      concentration: "Extrait Antique Flacon",
      volumeMl: 60,
      description:
        "Koleksi museum pribadi Jacques Guerlain dari tahun 1927. Menghormati sang penyihir misterius dalam mitologi Mesir Djedi. Botol kaca Baccarat orisinil masih memiliki segel kawat benang emas pabrikan Paris.",
      topNotes: "Antique Vetiver, Bergamot, Orris Root, Green Leaves",
      heartNotes:
        "Cuir Antique (Vintage Leather), Bulgarian Rose, Civet, Animalic Musk",
      baseNotes: "Cistus Labdanum, French Oakmoss, Ambergris, Dark Patchouli",
      imageUrl:
        "https://images.unsplash.com/photo-1547887537-6158d64c35b3?auto=format&fit=crop&w=800&q=80",
      startingPrice: BigInt(120000000),
      currentStage: "REVEAL" as const,
      commitEndTime: new Date(now - 30 * 60 * 1000),
      revealEndTime: new Date(now + 7 * oneDay),
    },
    {
      title: "Roja Parfums Haute Luxe (Bespoke 24K Gold Leaf Flacon)",
      perfumeHouse: "Roja Parfums London",
      bottleYear: "2014 Reserve Masterpiece",
      concentration: "Parfum Absolu",
      volumeMl: 100,
      description:
        "Karya agung sang maestro Roja Dove yang mengandung serpihan emas murni 24 karat yang melayang di dalam cairan parfum. Menggunakan bahan-bahan termahal di dunia wewangian termasuk Ambergris laut alami dan Orris Florentine murni.",
      topNotes: "Bergamot, Sicilian Lemon, Mandarin",
      heartNotes: "Rose de Mai de Grasse, Jasmin de Grasse, Ylang-Ylang",
      baseNotes: "Ginger, Cinnamon, Clove, 24K Ambergris, Benzoin, Oakmoss",
      imageUrl:
        "https://images.unsplash.com/photo-1592945403244-b3fbafd7f539?auto=format&fit=crop&w=800&q=80",
      startingPrice: BigInt(50000000),
      currentStage: "COMPLETED" as const,
      commitEndTime: new Date(now - 2 * oneDay),
      revealEndTime: new Date(now - oneDay),
    },
  ];

  const createdOrFoundAuctions: Array<{ id: number; title: string; stage: string }> = [];
  let completedAuctionId: number | null = null;
  let completedAuctionTitle = "";
  let completedHasSignature = false;

  for (const item of luxuryAuctions) {
    let record = await prisma.auction.findFirst({
      where: {
        title: item.title,
        perfumeHouse: item.perfumeHouse,
      },
      select: {
        id: true,
        title: true,
        currentStage: true,
        settlementSignature: true,
      },
    });

    if (!record) {
      record = await prisma.auction.create({
        data: {
          ...item,
          userId: seededDemoUsers.admin.id,
        },
        select: {
          id: true,
          title: true,
          currentStage: true,
          settlementSignature: true,
        },
      });
    }

    createdOrFoundAuctions.push({
      id: record.id,
      title: record.title,
      stage: record.currentStage,
    });

    if (item.currentStage === "COMPLETED") {
      completedAuctionId = record.id;
      completedAuctionTitle = record.title;
      completedHasSignature = Boolean(record.settlementSignature);
    }
  }

  // 5. Pemenang sah + tanda tangan digital Ed25519 untuk lelang COMPLETED
  // agar Audit Proof & /verify-certificate langsung bisa diuji di produksi/Vercel.
  let signedKeyId: string | null = null;
  if (completedAuctionId !== null && seededDemoUsers.alexander) {
    const winner = seededDemoUsers.alexander;
    const winningBidAmount = 78500000;
    const winningNonce =
      "4a9f1165bc938b81d77a06f36402ec94c158bd31ffb91a72983da608c0ef95b7";
    const winningHash = crypto
      .createHash("sha256")
      .update(`${completedAuctionId}:${winningBidAmount}:${winningNonce}`, "utf8")
      .digest("hex");

    await prisma.bid.upsert({
      where: {
        auctionId_userId: {
          auctionId: completedAuctionId,
          userId: winner.id,
        },
      },
      update: {
        commitmentHash: winningHash,
        status: "REVEALED",
        revealedAmount: BigInt(winningBidAmount),
        revealedNonce: winningNonce,
      },
      create: {
        auctionId: completedAuctionId,
        userId: winner.id,
        commitmentHash: winningHash,
        status: "REVEALED",
        revealedAmount: BigInt(winningBidAmount),
        revealedNonce: winningNonce,
        committedAt: new Date(now - 2 * oneDay),
        revealedAt: new Date(now - oneDay - oneHour),
      },
    });

    if (!completedHasSignature && hasEncryptionSecret) {
      const settledAt = new Date(now - oneDay);
      const settlementPayload = {
        auctionId: completedAuctionId,
        title: completedAuctionTitle,
        winnerId: winner.id,
        winnerUsername: winner.username ?? "alexander",
        winningBidAmount,
        winningBidHash: winningHash,
        settledAt: settledAt.toISOString(),
      };

      const seedKeyStore = createSeedKeyStore(prisma);
      const signed = await signWithActiveKey(
        "AUCTION_SETTLEMENT",
        settlementPayload,
        {
          store: seedKeyStore,
          auditLogger: null,
        }
      );

      signedKeyId = signed.keyId;

      await prisma.auction.update({
        where: { id: completedAuctionId },
        data: {
          currentStage: "COMPLETED",
          winnerId: winner.id,
          winningBidAmount: BigInt(winningBidAmount),
          winningBidHash: winningHash,
          settlementSignature: signed.signature,
          settlementKeyId: signed.keyId,
          settlementSignedPayload: signed.canonicalPayload,
          settledAt,
        },
      });
    } else if (!completedHasSignature) {
      await prisma.auction.update({
        where: { id: completedAuctionId },
        data: {
          currentStage: "COMPLETED",
          winnerId: winner.id,
          winningBidAmount: BigInt(winningBidAmount),
          winningBidHash: winningHash,
          settledAt: new Date(now - oneDay),
        },
      });
    }
  }

  console.log("Seed berhasil dijalankan (idempoten)!");
  console.log({
    seedBidderId: seedBidder.id,
    exampleAuctionId: exampleAuction.id,
    exampleBidId: exampleBid.id,
    demoUsers: Object.keys(seededDemoUsers),
    luxuryAuctions: createdOrFoundAuctions,
    completedAuctionId,
    ed25519SettlementSigned: Boolean(signedKeyId || completedHasSignature),
    signedKeyId,
  });
}

main()
  .catch((error) => {
    console.error("Seed gagal:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
