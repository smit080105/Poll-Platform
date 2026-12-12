import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const deleteMany = jest.fn();
const updateMany = jest.fn();

jest.unstable_mockModule('../database.js', () => ({
  prisma: {
    refreshSession: { deleteMany },
    user: { updateMany },
    auditLog: { deleteMany }
  }
}));

const { runDataRetentionCleanup } = await import('./dataRetention.js');

describe('data retention cleanup', () => {
  beforeEach(() => {
    deleteMany.mockReset().mockResolvedValue({ count: 2 });
    updateMany.mockReset().mockResolvedValue({ count: 1 });
  });

  it('cleans expired auth data without deleting audit history by default', async () => {
    const result = await runDataRetentionCleanup();

    expect(result).toEqual({
      refreshSessions: 2,
      verificationTokens: 1,
      resetTokens: 1,
      auditLogs: 0
    });
    expect(deleteMany).toHaveBeenCalledTimes(1);
    expect(updateMany).toHaveBeenCalledTimes(2);
    expect(deleteMany.mock.calls[0][0].where.OR).toHaveLength(2);
  });

  it('applies configured audit retention', async () => {
    const before = Date.now();
    const result = await runDataRetentionCleanup({ auditLogRetentionDays: 180 });
    const auditCall = deleteMany.mock.calls[1][0];

    expect(result.auditLogs).toBe(2);
    expect(auditCall.where.createdAt.lt.getTime()).toBeLessThan(before - 179 * 24 * 60 * 60 * 1000);
  });
});
