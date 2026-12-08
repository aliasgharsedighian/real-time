const demoUsers = [
  { email: 'demo.alice@example.test', firstname: 'Alice' },
  { email: 'demo.bob@example.test', firstname: 'Bob' },
];

module.exports = async function seedDemoChat(tx, password) {
  const argon = require('argon2');
  const userIds = [];
  for (const { email, firstname } of demoUsers) {
    const { id } = await tx.user.upsert({
      where: { email },
      update: {},
      create: {
        email,
        password: await argon.hash(password),
        profile: { create: { firstname, lastname: 'Demo' } },
      },
      select: { id: true },
    });
    userIds.push(id);
  }

  const chat = await tx.chat.findFirst({
    where: {
      isGroup: false,
      savedOwnerId: null,
      AND: userIds.map((userId) => ({ participants: { some: { userId } } })),
    },
    select: { id: true },
  });
  if (!chat) {
    const [aliceId, bobId] = userIds;
    await tx.chat.create({
      data: {
        participants: { create: userIds.map((userId) => ({ userId })) },
        messages: {
          create: [
            {
              senderId: aliceId,
              content: 'سلام! این یک گفت‌وگوی آزمایشی است.',
            },
            { senderId: bobId, content: 'سلام! پیام را دریافت کردم.' },
          ],
        },
      },
    });
  }

  return `Demo users: ${demoUsers.map(({ email }) => email).join(', ')}`;
};
