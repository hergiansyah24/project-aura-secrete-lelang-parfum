-- AlterTable
ALTER TABLE "auctions" ADD COLUMN     "user_id" INTEGER;

-- CreateIndex
CREATE INDEX "auctions_user_id_idx" ON "auctions"("user_id");

-- AddForeignKey
ALTER TABLE "auctions" ADD CONSTRAINT "auctions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
