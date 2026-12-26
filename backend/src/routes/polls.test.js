import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';

const findUnique = jest.fn();
const userFindUnique = jest.fn();
const pollFindMany = jest.fn();
const pollCount = jest.fn();
const pollCreate = jest.fn();
const pollUpdate = jest.fn();
const pollDelete = jest.fn();
const ballotCount = jest.fn();
const ballotDeleteMany = jest.fn();
const participationDeleteMany = jest.fn();
const optionFindMany = jest.fn();
const optionDeleteMany = jest.fn();
const transaction = jest.fn();
const auditLogCreate = jest.fn();

jest.unstable_mockModule('../database.js', () => ({
  prisma: {
    poll: {
      findUnique,
      findMany: pollFindMany,
      count: pollCount,
      create: pollCreate,
      update: pollUpdate,
      delete: pollDelete
    },
    ballot: { count: ballotCount, deleteMany: ballotDeleteMany },
    participation: { deleteMany: participationDeleteMany },
    option: { findMany: optionFindMany, deleteMany: optionDeleteMany },
    user: { findUnique: userFindUnique },
    auditLog: { create: auditLogCreate },
    $transaction: transaction
  }
}));

const { default: pollRoutes, pollCreateLimiter } = await import('./polls.js');

const app = express();
app.use(express.json());
app.use('/api/polls', pollRoutes);

const secret = 'poll-access-test-secret';
const participantToken = jwt.sign({ id: 'participant-1', role: 'PARTICIPANT' }, secret);
const organizerToken = jwt.sign({ id: 'organizer-1', role: 'ORGANIZER' }, secret);

const makePoll = (overrides = {}) => ({
  id: 'poll-1',
  shortId: 'short-1',
  title: 'Community poll',
  description: '',
  status: 'ACTIVE',
  endDate: new Date(Date.now() + 60_000),
  isPublic: true,
  organizerId: 'organizer-1',
  options: [{ id: 'option-1', _count: { ballots: 8 } }],
  organizer: { name: 'Organizer' },
  _count: { ballots: 0 },
  ...overrides
});

describe('shareable poll access', () => {
  beforeEach(() => {
    process.env.JWT_SECRET = secret;
    findUnique.mockReset();
    userFindUnique.mockReset().mockResolvedValue({ id: 'participant-1' });
    pollCreateLimiter.resetKey('127.0.0.1');
  });

  it('allows anonymous access to a published public poll', async () => {
    findUnique.mockResolvedValue(makePoll());

    const response = await request(app).get('/api/polls/s/short-1');

    expect(response.status).toBe(200);
    expect(response.body.id).toBe('poll-1');
    expect(response.body).not.toHaveProperty('_count');
    expect(response.body.options[0]).not.toHaveProperty('_count');
  });

  it('requires sign-in for a published private poll', async () => {
    findUnique.mockResolvedValue(makePoll({ isPublic: false }));

    const response = await request(app).get('/api/polls/s/short-1');

    expect(response.status).toBe(401);
  });

  it('allows any signed-in account to access a published private poll', async () => {
    findUnique.mockResolvedValue(makePoll({ isPublic: false }));

    const response = await request(app)
      .get('/api/polls/s/short-1')
      .set('Authorization', `Bearer ${participantToken}`);

    expect(response.status).toBe(200);
  });

  it('keeps unpublished polls visible only to their organizer', async () => {
    findUnique.mockResolvedValue(makePoll({ status: 'DRAFT', isPublic: true }));

    const anonymousResponse = await request(app).get('/api/polls/s/short-1');
    const participantResponse = await request(app)
      .get('/api/polls/s/short-1')
      .set('Authorization', `Bearer ${participantToken}`);
    const organizerResponse = await request(app)
      .get('/api/polls/s/short-1')
      .set('Authorization', `Bearer ${organizerToken}`);

    expect(anonymousResponse.status).toBe(404);
    expect(participantResponse.status).toBe(404);
    expect(organizerResponse.status).toBe(200);
  });

  it('rate-limits poll creation attempts', async () => {
    let response;
    for (let attempt = 0; attempt < 21; attempt += 1) {
      response = await request(app).post('/api/polls').send({});
    }

    expect(response.status).toBe(429);
    expect(response.body.error).toMatch(/poll creation/i);
  });
});

describe('organizer poll management', () => {
  const auth = (req, token = organizerToken) => req.set('Authorization', `Bearer ${token}`);
  const otherOrganizerToken = jwt.sign({ id: 'organizer-2', role: 'ORGANIZER' }, secret);

  beforeEach(() => {
    process.env.JWT_SECRET = secret;
    for (const mock of [
      findUnique, pollFindMany, pollCount, pollCreate, pollUpdate, pollDelete, ballotCount,
      ballotDeleteMany, participationDeleteMany, optionFindMany, optionDeleteMany, transaction
    ]) {
      mock.mockReset();
    }
    userFindUnique.mockReset().mockResolvedValue({ id: 'organizer-1' });
    auditLogCreate.mockReset().mockResolvedValue({});
    pollCreateLimiter.resetKey('127.0.0.1');
    pollCreateLimiter.resetKey('::ffff:127.0.0.1');
  });

  describe('GET /api/polls', () => {
    it('hides ballot counts for open polls but shows them for closed ones', async () => {
      pollFindMany.mockResolvedValue([
        makePoll({ id: 'open', _count: { ballots: 3 } }),
        makePoll({ id: 'closed', endDate: new Date(Date.now() - 60_000), _count: { ballots: 9 } })
      ]);
      pollCount.mockResolvedValue(2);
      ballotCount.mockResolvedValue(12);

      const response = await auth(request(app).get('/api/polls'));

      expect(response.status).toBe(200);
      expect(response.body[0]).not.toHaveProperty('_count');
      expect(response.body[1]._count).toEqual({ ballots: 9 });
      expect(response.headers['x-total-count']).toBe('2');
      expect(response.headers['x-total-votes']).toBe('12');
    });

    it('scopes queries to the signed-in organizer and applies filters', async () => {
      pollFindMany.mockResolvedValue([]);
      pollCount.mockResolvedValue(0);
      ballotCount.mockResolvedValue(0);

      await auth(request(app).get('/api/polls?status=draft&search=budget&sort=title&limit=500&page=2'));

      const query = pollFindMany.mock.calls[0][0];
      expect(query.where).toMatchObject({ organizerId: 'organizer-1', status: 'DRAFT' });
      expect(query.where.OR[0].title.contains).toBe('budget');
      expect(query.orderBy).toEqual({ title: 'asc' });
      expect(query.take).toBe(100);
      expect(query.skip).toBe(100);
    });

    it('rejects participants', async () => {
      const response = await auth(request(app).get('/api/polls'), participantToken);
      expect(response.status).toBe(403);
    });
  });

  describe('GET /api/polls/:id', () => {
    it("hides another organizer's poll behind a 404", async () => {
      findUnique.mockResolvedValue(makePoll());
      userFindUnique.mockResolvedValue({ id: 'organizer-2' });

      const response = await auth(request(app).get('/api/polls/poll-1'), otherOrganizerToken);

      expect(response.status).toBe(404);
      expect(response.body).toEqual({ error: 'Poll not found.' });
    });
  });

  describe('PUT /api/polls/:id', () => {
    it('refuses to edit a published poll', async () => {
      findUnique.mockResolvedValue(makePoll({ status: 'ACTIVE' }));

      const response = await auth(request(app).put('/api/polls/poll-1')).send({ title: 'New title' });

      expect(response.status).toBe(400);
      expect(pollUpdate).not.toHaveBeenCalled();
    });

    it("refuses to edit another organizer's poll", async () => {
      findUnique.mockResolvedValue(makePoll({ status: 'DRAFT' }));
      userFindUnique.mockResolvedValue({ id: 'organizer-2' });

      const response = await auth(request(app).put('/api/polls/poll-1'), otherOrganizerToken)
        .send({ title: 'Hijacked' });

      expect(response.status).toBe(404);
      expect(pollUpdate).not.toHaveBeenCalled();
    });
  });

  describe('POST /api/polls/:id/publish', () => {
    it('publishes a valid draft', async () => {
      findUnique.mockResolvedValue(makePoll({
        status: 'DRAFT',
        options: [{ id: 'a' }, { id: 'b' }]
      }));
      pollUpdate.mockResolvedValue(makePoll({ status: 'ACTIVE' }));

      const response = await auth(request(app).post('/api/polls/poll-1/publish'));

      expect(response.status).toBe(200);
      expect(pollUpdate).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'ACTIVE' } }));
    });

    it('rejects drafts with fewer than two options', async () => {
      findUnique.mockResolvedValue(makePoll({ status: 'DRAFT', options: [{ id: 'a' }] }));

      const response = await auth(request(app).post('/api/polls/poll-1/publish'));

      expect(response.status).toBe(400);
      expect(pollUpdate).not.toHaveBeenCalled();
    });

    it('rejects drafts whose end date has passed', async () => {
      findUnique.mockResolvedValue(makePoll({
        status: 'DRAFT',
        endDate: new Date(Date.now() - 1000),
        options: [{ id: 'a' }, { id: 'b' }]
      }));

      const response = await auth(request(app).post('/api/polls/poll-1/publish'));

      expect(response.status).toBe(400);
    });
  });

  describe('POST /api/polls/:id/duplicate', () => {
    it('creates a fresh draft copy without ballots', async () => {
      findUnique
        .mockResolvedValueOnce(makePoll({
          startDate: new Date(Date.now() - 1000),
          options: [{ id: 'a', text: 'Yes' }, { id: 'b', text: 'No' }]
        }))
        .mockResolvedValueOnce(null);
      pollCreate.mockImplementation(async ({ data }) => ({ id: 'poll-2', ...data }));

      const response = await auth(request(app).post('/api/polls/poll-1/duplicate'));

      expect(response.status).toBe(201);
      const { data } = pollCreate.mock.calls[0][0];
      expect(data.status).toBe('DRAFT');
      expect(data.title).toBe('Community poll (Copy)');
      expect(data.options.create).toEqual([{ text: 'Yes' }, { text: 'No' }]);
    });

    it('shares the poll creation rate limit', async () => {
      let response;
      for (let attempt = 0; attempt < 21; attempt += 1) {
        response = await request(app).post('/api/polls/poll-1/duplicate');
      }

      expect(response.status).toBe(429);
    });
  });

  describe('DELETE /api/polls/:id', () => {
    it('deletes ballots, participation, options and the poll atomically', async () => {
      findUnique.mockResolvedValue(makePoll());
      transaction.mockResolvedValue([]);

      const response = await auth(request(app).delete('/api/polls/poll-1'));

      expect(response.status).toBe(200);
      expect(transaction).toHaveBeenCalledTimes(1);
      expect(transaction.mock.calls[0][0]).toHaveLength(4);
    });

    it("refuses to delete another organizer's poll", async () => {
      findUnique.mockResolvedValue(makePoll());
      userFindUnique.mockResolvedValue({ id: 'organizer-2' });

      const response = await auth(request(app).delete('/api/polls/poll-1'), otherOrganizerToken);

      expect(response.status).toBe(404);
      expect(transaction).not.toHaveBeenCalled();
    });
  });
});
