import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.ts";

async function main() {
  const email = process.argv[2];

  if (!email) {
    console.error("Gunakan: npx tsx prisma/jadikan-admin.ts <email>");
    process.exitCode = 1;
    return;
  }

  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    console.error("DATABASE_URL belum dikonfigurasi.");
    process.exitCode = 1;
    return;
  }

  const adapter = new PrismaPg({ connectionString });
  const prisma = new PrismaClient({ adapter });

  try {
    const user = await prisma.user.findUnique({ where: { email } });

    if (!user) {
      console.log(`Pengguna dengan email ${email} tidak ditemukan.`);
    } else {
      await prisma.user.update({
        where: { id: user.id },
        data: { role: "ADMIN" },
      });
      console.log(`Pengguna ${email} berhasil dijadikan ADMIN.`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

void main();
