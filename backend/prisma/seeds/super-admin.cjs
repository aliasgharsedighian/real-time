const superAdminEmail = 'superadmin@example.test';

module.exports = async function seedSuperAdmin(tx, password) {
  const admin = await tx.adminStaff.findFirst({
    where: { isSuperAdmin: true },
    select: { email: true },
  });
  if (admin) return `Super Admin: ${admin.email}`;

  const argon = require('argon2');
  await tx.adminStaff.create({
    data: {
      email: superAdminEmail,
      name: 'Super Admin',
      isSuperAdmin: true,
      passwordHash: await argon.hash(password),
    },
  });
  return `Super Admin: ${superAdminEmail}`;
};
