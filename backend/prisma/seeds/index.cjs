const dotenv = require('dotenv');

const seeders = new Map([
  ['super-admin', require('./super-admin.cjs')],
  ['demo-chat', require('./demo-chat.cjs')],
]);

async function seed() {
  const [name, ...extraArgs] = process.argv.slice(2);
  if (extraArgs.length || (name !== undefined && !seeders.has(name))) {
    throw new Error(
      `Usage: npm run db:seed:dev -- [${[...seeders.keys()].join(' | ')}]`,
    );
  }
  const selectedSeeders =
    name === undefined ? [...seeders.values()] : [seeders.get(name)];

  const { parsed } = dotenv.config();
  if (
    process.env.NODE_ENV !== 'development' ||
    (parsed?.NODE_ENV && parsed.NODE_ENV !== 'development')
  ) {
    throw new Error('The seed requires a development environment.');
  }

  const password = process.env.DEV_SEED_PASSWORD;
  if (!password || password.length < 12 || password.length > 128) {
    throw new Error(
      'Set DEV_SEED_PASSWORD to a password of 12–128 characters.',
    );
  }

  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient();

  try {
    const results = await db.$transaction(async (tx) => {
      // Serialize runs even when a seeder is selected individually.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(110861, 1)`;
      const messages = [];
      for (const runSeeder of selectedSeeders) {
        messages.push(await runSeeder(tx, password));
      }
      return messages;
    });

    for (const message of results) console.log(message);
  } finally {
    await db.$disconnect();
  }
}

seed().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
