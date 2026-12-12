import { prisma } from '../database.js';

const REVOKED_SESSION_RETENTION_DAYS = 30;

export const runDataRetentionCleanup = async ({ auditLogRetentionDays = 0 } = {}) => {
  const now = new Date();
  const revokedSessionCutoff = new Date(now.getTime() - REVOKED_SESSION_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const cleanupOperations = [
    prisma.refreshSession.deleteMany({
      where: {
        OR: [
          { expiresAt: { lt: now } },
          { revokedAt: { not: null }, createdAt: { lt: revokedSessionCutoff } }
        ]
      }
    }),
    prisma.user.updateMany({
      where: {
        emailVerificationTokenHash: { not: null },
        emailVerificationExpiresAt: { lt: now }
      },
      data: { emailVerificationTokenHash: null, emailVerificationExpiresAt: null }
    }),
    prisma.user.updateMany({
      where: {
        passwordResetTokenHash: { not: null },
        passwordResetExpiresAt: { lt: now }
      },
      data: { passwordResetTokenHash: null, passwordResetExpiresAt: null }
    })
  ];

  if (auditLogRetentionDays > 0) {
    const auditLogCutoff = new Date(now.getTime() - auditLogRetentionDays * 24 * 60 * 60 * 1000);
    cleanupOperations.push(prisma.auditLog.deleteMany({
      where: { createdAt: { lt: auditLogCutoff } }
    }));
  }

  const [refreshSessions, verificationTokens, resetTokens, auditLogs] = await Promise.all(cleanupOperations);
  return {
    refreshSessions: refreshSessions.count,
    verificationTokens: verificationTokens.count,
    resetTokens: resetTokens.count,
    auditLogs: auditLogs?.count ?? 0
  };
};
