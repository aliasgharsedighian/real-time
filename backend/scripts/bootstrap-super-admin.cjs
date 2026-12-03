const { readFileSync } = require('node:fs');
const { PrismaClient } = require('@prisma/client');
const argon = require('argon2');

async function main() {
  const [, , email, option] = process.argv;
  if (
    !email ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    email.length > 254 ||
    (option !== undefined && option !== '--reset')
  ) {
    throw new Error(
      'Usage: bootstrap-super-admin.cjs EMAIL [--reset]. Provide the password on stdin.',
    );
  }
  if (process.stdin.isTTY)
    throw new Error('Pass the password through stdin without echoing it.');
  const password = readFileSync(0, 'utf8').replace(/\r?\n$/, '');
  if (password.length < 12 || password.length > 128)
    throw new Error('Password must contain 12–128 characters.');

  const db = new PrismaClient();
  try {
    const passwordHash = await argon.hash(password);
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "AdminStaff" WHERE "isSuperAdmin" FOR UPDATE`;
      const staff = await tx.adminStaff.findFirst({
        where: { isSuperAdmin: true },
      });
      if (!staff && option !== '--reset') {
        await tx.adminStaff.create({
          data: {
            email: email.toLowerCase(),
            name: 'Super Admin',
            isSuperAdmin: true,
            passwordHash,
          },
        });
      } else if (staff?.email === email.toLowerCase() && option === '--reset') {
        await tx.adminStaff.update({
          where: { id: staff.id },
          data: { passwordHash },
        });
        await tx.adminSession.deleteMany({ where: { staffId: staff.id } });
      } else {
        throw new Error(
          'Super Admin already exists or the recovery email does not match.',
        );
      }
    });
    console.log(
      option === '--reset'
        ? 'Super Admin password reset.'
        : 'Super Admin created.',
    );
  } finally {
    await db.$disconnect();
  }
}

main().catch((error) => {
  console.error(
    error instanceof Error
      ? error.message
      : 'Super Admin initialization failed.',
  );
  process.exitCode = 1;
});
