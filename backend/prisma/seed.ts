import { PrismaClient, Role, VerificationStatus } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('Starting initial database seed...');

  // Clean existing tables (in order of foreign keys)
  await prisma.auditLog.deleteMany();
  await prisma.announcement.deleteMany();
  await prisma.loanTransaction.deleteMany();
  await prisma.item.deleteMany();
  await prisma.membership.deleteMany();
  await prisma.user.deleteMany();
  await prisma.organization.deleteMany();

  const initialOrg = await prisma.organization.create({
    data: {
      name: 'Komunitas Graha Indah',
      type: 'Komunitas',
      address: '-',
      contact: '081234567890',
      inviteCode: 'GRAHA2026',
      status: 'Aktif'
    }
  });

  const passwordHash = await bcrypt.hash('admin123', 10);

  const adminUser = await prisma.user.create({
    data: {
      waNumber: '081234567890',
      fullName: 'Admin',
      passwordHash,
      address: '',
      isPlatformAdmin: true,
      primaryOrgId: initialOrg.id
    }
  });

  await prisma.membership.create({
    data: {
      userId: adminUser.id,
      orgId: initialOrg.id,
      role: Role.ADMIN,
      position: 'Ketua / Pengurus Utama',
      status: VerificationStatus.TERVERIFIKASI,
      address: ''
    }
  });

  console.log('Seed complete: 1 organization and 1 admin account created.');
}

main()
  .catch((e) => {
    console.error('Seeding failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
