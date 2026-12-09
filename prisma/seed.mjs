import { PrismaClient, UserRole } from "@prisma/client";
import { hash } from "@node-rs/argon2";

const prisma = new PrismaClient();
const defaultLensOptions = [
  { code: "WHITE", label: "WHITE" },
  { code: "PG", label: "P.G." },
  { code: "PB", label: "P.B." },
  { code: "KT", label: "K.T." },
  { code: "D_BIFOCAL", label: "D-DIFOCAL" },
  { code: "EXE_PROGRESSIVE", label: "EXE. PROGRESSIVE" },
];
const defaultFooterNotes = "Note: We shall not be responsible.";
const defaultTermsText = [
  "If the work is not ready for delivery in time due to some un-available circumstances.",
  "Once the order is placed, will not be cancelled & advance will not be returned.",
  "If the delivery is not taken in a month, order will be treated as cancelled & advance will not be returned.",
  "Any type of breakage after delivery and in case of old frame's repair/glass fitting.",
  "Sunday Closed.",
].map((term, index) => `${index + 1}. ${term}`).join("\n");

async function main() {
  const userCount = await prisma.user.count();
  if (userCount === 0) {
    const email = process.env.SEED_OWNER_EMAIL?.trim().toLowerCase();
    const password = process.env.SEED_OWNER_PASSWORD;
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error("Set SEED_OWNER_EMAIL to a valid email before seeding the first owner.");
    }
    if (!password || password.length < 12) {
      throw new Error("SEED_OWNER_PASSWORD must be at least 12 characters to seed the first owner.");
    }
    const passwordHash = await hash(password, {
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });
    await prisma.user.create({
      data: { email, name: "Shop Owner", passwordHash, role: UserRole.OWNER },
    });
    console.info("Seeded the first owner account.");
  } else {
    console.info("User records already exist; the first-owner seed was skipped.");
  }

  await prisma.shopSettings.upsert({
    where: { id: 1 },
    create: { id: 1, lensOptions: defaultLensOptions, footerNotes: defaultFooterNotes, termsText: defaultTermsText },
    update: {},
  });
  console.info("Shop settings are ready.");
}

main()
  .catch((error) => {
    console.error("Database seed failed.", error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
