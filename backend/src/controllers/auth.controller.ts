import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import prisma from '../config/database';
import { AuthRequest } from '../middlewares/auth.middleware';
import { resolveUploadedDocumentUrl } from '../middlewares/upload.middleware';
import { HttpError } from '../utils/http-error';

export const register = async (req: Request, res: Response): Promise<void> => {
  try {
    const { waNumber, password, fullName, address, inviteCode, documentType, documentUrl, documentName, documentNote } = req.body;

    if (!waNumber || !password || !fullName || !inviteCode) {
      res.status(400).json({ success: false, message: 'Mohon lengkapi seluruh field wajib pendaftaran.' });
      return;
    }

    const org = await prisma.organization.findUnique({
      where: { inviteCode: inviteCode.trim().toUpperCase() }
    });

    if (!org || org.status !== 'Aktif') {
      res.status(404).json({ success: false, message: 'Kode undangan organisasi tidak valid atau organisasi tidak aktif.' });
      return;
    }

    if (org.inviteExpires && new Date(org.inviteExpires) < new Date()) {
      res.status(400).json({ success: false, message: 'Kode undangan ini sudah kedaluwarsa.' });
      return;
    }

    const existingUser = await prisma.user.findUnique({
      where: { waNumber }
    });

    if (existingUser) {
      res.status(400).json({ success: false, message: 'Nomor WhatsApp sudah terdaftar. Silakan masuk.' });
      return;
    }

    const resolvedDocumentUrl = await resolveUploadedDocumentUrl(org.id, req.file, documentUrl);

    const resolvedDocumentName =
      (typeof documentName === 'string' && documentName.trim()) ||
      req.file?.originalname ||
      null;

    const passwordHash = await bcrypt.hash(password, 10);

    const user = await prisma.user.create({
      data: {
        waNumber,
        passwordHash,
        fullName,
        address: address || '',
        primaryOrgId: org.id,
        memberships: {
          create: {
            orgId: org.id,
            role: 'ANGGOTA',
            position: 'Anggota',
            status: 'MENUNGGU_VERIFIKASI',
            documentType: documentType || 'KTP',
            documentUrl: resolvedDocumentUrl,
            documentName: resolvedDocumentName,
            documentNote: (typeof documentNote === 'string' && documentNote.trim()) ? documentNote.trim() : null,
            address: address || ''
          }
        }
      },
      include: {
        memberships: {
          include: { organization: true }
        }
      }
    });

    const secret = process.env.JWT_SECRET || 'sarga_jwt_secret_dev';
    const token = jwt.sign({ id: user.id, waNumber: user.waNumber }, secret, {
      expiresIn: (process.env.JWT_EXPIRES_IN || '7d') as any
    });

    res.status(201).json({
      success: true,
      message: 'Pendaftaran berhasil. Akun Anda menunggu verifikasi pengurus.',
      token,
      user: {
        id: user.id,
        waNumber: user.waNumber,
        fullName: user.fullName,
        address: user.address,
        isPlatformAdmin: user.isPlatformAdmin,
        memberships: user.memberships
      }
    });
  } catch (error: any) {
    if (error instanceof HttpError) {
      res.status(error.statusCode).json({ success: false, message: error.message });
      return;
    }
    res.status(500).json({ success: false, message: error.message });
  }
};

export const login = async (req: Request, res: Response): Promise<void> => {
  try {
    const { waNumber, password } = req.body;

    const user = await prisma.user.findUnique({
      where: { waNumber },
      include: {
        memberships: {
          include: { organization: true }
        }
      }
    });

    if (!user) {
      res.status(401).json({ success: false, message: 'Nomor WhatsApp atau kata sandi tidak cocok.' });
      return;
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      res.status(401).json({ success: false, message: 'Nomor WhatsApp atau kata sandi tidak cocok.' });
      return;
    }

    const secret = process.env.JWT_SECRET || 'sarga_jwt_secret_dev';
    const token = jwt.sign({ id: user.id, waNumber: user.waNumber }, secret, {
      expiresIn: (process.env.JWT_EXPIRES_IN || '7d') as any
    });

    res.json({
      success: true,
      message: 'Berhasil masuk.',
      token,
      user: {
        id: user.id,
        waNumber: user.waNumber,
        fullName: user.fullName,
        address: user.address,
        isPlatformAdmin: user.isPlatformAdmin,
        memberships: user.memberships
      }
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getMe = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user?.id },
      select: {
        id: true,
        waNumber: true,
        fullName: true,
        address: true,
        isPlatformAdmin: true,
        memberships: {
          include: { organization: true }
        }
      }
    });

    res.json({ success: true, user });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const updateProfile = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user!.id;
    const currentUser = await prisma.user.findUnique({
      where: { id: userId },
      include: { memberships: true }
    });
    if (!currentUser) {
      res.status(404).json({ success: false, message: 'Pengguna tidak ditemukan.' });
      return;
    }

    const rawName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : currentUser.fullName;
    const rawWa = typeof req.body?.waNumber === 'string' ? req.body.waNumber.trim() : currentUser.waNumber;
    const rawAddress = typeof req.body?.address === 'string' ? req.body.address.trim() : currentUser.address;

    if (rawName.length < 2 || rawName.length > 100) {
      res.status(400).json({ success: false, message: 'Nama lengkap wajib diisi (2-100 karakter).' });
      return;
    }
    if (rawWa.length < 6 || rawWa.length > 20) {
      res.status(400).json({ success: false, message: 'Nomor WhatsApp wajib diisi (6-20 karakter).' });
      return;
    }

    if (rawWa !== currentUser.waNumber) {
      const taken = await prisma.user.findUnique({ where: { waNumber: rawWa } });
      if (taken && taken.id !== userId) {
        res.status(409).json({ success: false, message: 'Nomor WhatsApp sudah digunakan oleh akun lain.' });
        return;
      }
    }

    const activeOrgId =
      req.membership?.orgId ||
      currentUser.primaryOrgId ||
      currentUser.memberships[0]?.orgId ||
      null;

    const uploadedDocUrl = await resolveUploadedDocumentUrl(
      activeOrgId || 'profiles',
      req.file,
      req.body?.documentUrl
    );
    const hasDocUpdate =
      !!uploadedDocUrl ||
      typeof req.body?.documentType === 'string' ||
      typeof req.body?.documentNote === 'string';

    const updatedUser = await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          fullName: rawName,
          waNumber: rawWa,
          address: rawAddress
        }
      });

      if (activeOrgId) {
        const membership = currentUser.memberships.find((m) => m.orgId === activeOrgId);
        if (membership) {
          await tx.membership.update({
            where: { id: membership.id },
            data: {
              address: rawAddress,
              ...(hasDocUpdate
                ? {
                    ...(typeof req.body?.documentType === 'string' && req.body.documentType.trim()
                      ? { documentType: req.body.documentType.trim() }
                      : {}),
                    ...(uploadedDocUrl ? { documentUrl: uploadedDocUrl } : {}),
                    ...(typeof req.body?.documentName === 'string' && req.body.documentName.trim()
                      ? { documentName: req.body.documentName.trim() }
                      : req.file?.originalname
                        ? { documentName: req.file.originalname }
                        : {}),
                    ...(typeof req.body?.documentNote === 'string'
                      ? { documentNote: req.body.documentNote.trim() || null }
                      : {})
                  }
                : {})
            }
          });
        }
      }

      return tx.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          waNumber: true,
          fullName: true,
          address: true,
          isPlatformAdmin: true,
          memberships: {
            include: { organization: true }
          }
        }
      });
    });

    const secret = process.env.JWT_SECRET || 'sarga_jwt_secret_dev';
    const token = jwt.sign({ id: userId, waNumber: rawWa }, secret, {
      expiresIn: (process.env.JWT_EXPIRES_IN || '7d') as any
    });

    res.json({
      success: true,
      token,
      user: updatedUser,
      message: 'Identitas akun berhasil diperbarui.'
    });
  } catch (error: any) {
    if (error instanceof HttpError) {
      res.status(error.statusCode).json({ success: false, message: error.message });
      return;
    }
    res.status(500).json({ success: false, message: error.message });
  }
};

export const checkInviteCode = async (req: Request, res: Response): Promise<void> => {
  try {
    const { code } = req.params;
    if (!code || !code.trim()) {
      res.status(400).json({ success: false, message: 'Kode undangan wajib diisi.' });
      return;
    }

    const org = await prisma.organization.findUnique({
      where: { inviteCode: code.trim().toUpperCase() },
      select: {
        id: true,
        name: true,
        type: true,
        address: true,
        contact: true,
        status: true,
        inviteExpires: true,
        memberships: {
          where: { role: 'ADMIN', status: 'TERVERIFIKASI' },
          include: {
            user: { select: { fullName: true, waNumber: true } }
          },
          orderBy: { joinedAt: 'asc' },
          take: 5
        }
      }
    });

    if (!org || org.status !== 'Aktif') {
      res.status(404).json({ success: false, message: 'Kode undangan tidak ditemukan atau organisasi tidak aktif.' });
      return;
    }

    if (org.inviteExpires && new Date(org.inviteExpires) < new Date()) {
      res.status(400).json({ success: false, message: 'Kode undangan ini sudah kedaluwarsa.' });
      return;
    }

    const leaders = org.memberships.map((m) => ({
      position: m.position,
      user: m.user
    }));
    const ketua = leaders.find((l) => /ketua/i.test(l.position)) || leaders[0];
    const picName = ketua?.user.fullName || 'Pengurus Organisasi';
    const picContact = ketua?.user.waNumber || org.contact || 'Kontak Resmi Organisasi';
    const picPosition = ketua?.position || 'Pengurus Pertama';

    res.json({
      success: true,
      organization: {
        id: org.id,
        name: org.name,
        type: org.type,
        address: org.address,
        contact: org.contact
      },
      pic: {
        name: picName,
        contact: picContact,
        position: picPosition
      }
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const changePassword = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      res.status(400).json({ success: false, message: 'Kata sandi saat ini dan kata sandi baru wajib diisi.' });
      return;
    }
    if (typeof newPassword !== 'string' || newPassword.length < 6) {
      res.status(400).json({ success: false, message: 'Kata sandi baru minimal 6 karakter.' });
      return;
    }

    const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
    if (!user) {
      res.status(404).json({ success: false, message: 'Pengguna tidak ditemukan.' });
      return;
    }

    const isMatch = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!isMatch) {
      res.status(400).json({ success: false, message: 'Kata sandi saat ini tidak cocok.' });
      return;
    }

    const newHash = await bcrypt.hash(newPassword, 10);
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: newHash }
    });

    res.json({ success: true, message: 'Kata sandi berhasil diperbarui.' });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};
