import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { prisma } from '../database.js';
import { authenticate, optionalAuthenticate } from '../middleware/auth.js';
import { roleGuard } from '../middleware/roleGuard.js';
import { generateShortId } from '../utils/generateId.js';
import { canAccessPoll } from '../utils/pollAccess.js';
import { validatePollInput } from '../utils/validators.js';
import { logError } from '../utils/logger.js';
import { recordAuditLog } from '../utils/audit.js';
import { getRateLimitStore } from '../utils/rateLimitStore.js';

const router = Router();

export const pollCreateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { error: 'Too many poll creation attempts. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
  store: getRateLimitStore(),
});

const getPagination = (req, defaultLimit = 50) => {
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || defaultLimit));
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  return { take: limit, skip: (page - 1) * limit, limit, page };
};

// Create poll (Organizer only)
router.post('/', pollCreateLimiter, authenticate, roleGuard('ORGANIZER'), async (req, res) => {
  try {
    const {
      title, description, type, options, startDate, endDate, maxVotes, minimumVotes, isPublic
    } = req.body ?? {};

    const errors = validatePollInput(req.body);
    if (errors.length > 0) {
      return res.status(400).json({ errors });
    }

    let shortId = generateShortId();
    while (await prisma.poll.findUnique({ where: { shortId } })) {
      shortId = generateShortId();
    }

    const poll = await prisma.poll.create({
      data: {
        shortId,
        title: title.trim(),
        description: description || '',
        type: type || 'SINGLE_CHOICE',
        startDate: new Date(startDate),
        endDate: new Date(endDate),
        maxVotes: maxVotes === undefined || maxVotes === null || maxVotes === '' ? null : Number(maxVotes),
        minimumVotes: minimumVotes === undefined || minimumVotes === null || minimumVotes === ''
          ? null
          : Number(minimumVotes),
        isPublic: isPublic !== undefined ? isPublic : true,
        status: 'DRAFT',
        organizerId: req.user.id,
        options: {
          create: options.map(opt => ({
            text: (typeof opt === 'string' ? opt : opt.text).trim()
          }))
        }
      },
      include: { options: true }
    });

    await recordAuditLog(req, {
      action: 'POLL_CREATED',
      targetType: 'POLL',
      targetId: poll.id,
      metadata: { title: poll.title, isPublic: poll.isPublic }
    });

    res.status(201).json(poll);
  } catch (error) {
    logError(req, error, 'Create poll request failed');
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// List organizer's polls
router.get('/', authenticate, roleGuard('ORGANIZER'), async (req, res) => {
  try {
    const { take, skip, limit, page } = getPagination(req);
    const now = new Date();
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const statusFilter = typeof req.query.status === 'string'
      ? req.query.status.trim().toUpperCase()
      : 'ALL';
    const sort = typeof req.query.sort === 'string'
      ? req.query.sort.trim().toUpperCase()
      : 'NEWEST';

    const where = { organizerId: req.user.id };
    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } }
      ];
    }

    if (statusFilter === 'DRAFT') {
      where.status = 'DRAFT';
    } else if (statusFilter === 'SCHEDULED') {
      where.status = 'ACTIVE';
      where.startDate = { gt: now };
    } else if (statusFilter === 'ACTIVE') {
      where.status = 'ACTIVE';
      where.startDate = { lte: now };
      where.endDate = { gte: now };
    } else if (statusFilter === 'ENDED') {
      where.status = 'ACTIVE';
      where.endDate = { lt: now };
    }

    const orderBy = sort === 'TITLE'
      ? { title: 'asc' }
      : sort === 'ENDING'
        ? { endDate: 'asc' }
        : { createdAt: 'desc' };

    const baseWhere = { organizerId: req.user.id };
    const [polls, total, totalPolls, activePolls, totalVotes] = await Promise.all([
      prisma.poll.findMany({
        where,
        include: {
          options: true,
          _count: { select: { ballots: true } }
        },
        orderBy,
        take,
        skip
      }),
      prisma.poll.count({ where }),
      prisma.poll.count({ where: baseWhere }),
      prisma.poll.count({
        where: {
          ...baseWhere,
          status: 'ACTIVE',
          startDate: { lte: now },
          endDate: { gte: now }
        }
      }),
      prisma.ballot.count({ where: { poll: baseWhere } })
    ]);

    res.setHeader('X-Total-Count', total);
    res.setHeader('X-Page', page);
    res.setHeader('X-Page-Size', limit);
    res.setHeader('X-Polls-Count', totalPolls);
    res.setHeader('X-Active-Polls', activePolls);
    res.setHeader('X-Total-Votes', totalVotes);
    res.json(polls.map((poll) => {
      if (poll.status === 'ACTIVE' && now <= new Date(poll.endDate)) {
        const { _count, ...pollWithoutCount } = poll;
        return pollWithoutCount;
      }
      return poll;
    }));
  } catch (error) {
    logError(req, error, 'List polls request failed');
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// Get public active polls (no auth required)
router.get('/public', async (req, res) => {
  try {
    const now = new Date();
    const { take, skip, limit, page } = getPagination(req);
    const where = {
      isPublic: true,
      status: 'ACTIVE',
      startDate: { lte: now },
      endDate: { gte: now }
    };
    const [polls, total] = await Promise.all([
      prisma.poll.findMany({
        where,
        include: {
          options: true,
          organizer: { select: { name: true } }
        },
        orderBy: { createdAt: 'desc' },
        take,
        skip
      }),
      prisma.poll.count({ where })
    ]);

    res.setHeader('X-Total-Count', total);
    res.setHeader('X-Page', page);
    res.setHeader('X-Page-Size', limit);
    res.json(polls);
  } catch (error) {
    logError(req, error, 'List public polls request failed');
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// Get a published poll by shareable link. Private polls require an account.
router.get('/s/:shortId', optionalAuthenticate, async (req, res) => {
  try {
    const poll = await prisma.poll.findUnique({
      where: { shortId: req.params.shortId },
      include: {
        options: {
          include: {
            _count: { select: { ballots: true } }
          }
        },
        organizer: { select: { name: true } },
        _count: { select: { ballots: true } }
      }
    });

    if (!poll) {
      return res.status(404).json({ error: 'Poll not found.' });
    }
    if (!canAccessPoll(poll, req.user)) {
      if (!req.user && poll.status === 'ACTIVE' && !poll.isPublic) {
        return res.status(401).json({ error: 'Sign in to view this private poll.' });
      }
      return res.status(404).json({ error: 'Poll not found.' });
    }

    if (poll.status === 'ACTIVE' && new Date() <= new Date(poll.endDate)) {
      poll.options = poll.options.map(({ _count, ...option }) => option);
      delete poll._count;
    }

    res.json(poll);
  } catch (error) {
    logError(req, error, 'Get poll request failed');
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// Get poll by ID (organizer only — owner's own poll details/results)
router.get('/:id', authenticate, async (req, res) => {
  try {
    const poll = await prisma.poll.findUnique({
      where: { id: req.params.id },
      include: {
        options: {
          include: {
            _count: { select: { ballots: true } }
          }
        },
        organizer: { select: { name: true } },
        _count: { select: { ballots: true } }
      }
    });

    if (!poll) {
      return res.status(404).json({ error: 'Poll not found.' });
    }
    if (poll.organizerId !== req.user.id) {
      return res.status(403).json({ error: 'Not authorized.' });
    }

    if (poll.status === 'ACTIVE' && new Date() <= new Date(poll.endDate)) {
      poll.options = poll.options.map(({ _count, ...option }) => option);
      delete poll._count;
    }

    res.json(poll);
  } catch (error) {
    logError(req, error, 'Get poll request failed');
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// Update poll (Organizer only, draft polls only)
router.put('/:id', authenticate, roleGuard('ORGANIZER'), async (req, res) => {
  try {
    const poll = await prisma.poll.findUnique({ where: { id: req.params.id } });

    if (!poll) {
      return res.status(404).json({ error: 'Poll not found.' });
    }
    if (poll.organizerId !== req.user.id) {
      return res.status(403).json({ error: 'Not authorized.' });
    }
    if (poll.status === 'ACTIVE') {
      return res.status(400).json({ error: 'Cannot edit an active poll.' });
    }

    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({ errors: ['Poll data must be an object.'] });
    }

    const {
      title, description, type, options, startDate, endDate, maxVotes, minimumVotes, isPublic
    } = req.body;
    const errors = validatePollInput({
      title: title === undefined ? poll.title : title,
      description: description === undefined ? poll.description : description,
      type: type === undefined ? poll.type : type,
      options: options === undefined ? (await prisma.option.findMany({
        where: { pollId: poll.id },
        select: { text: true }
      })) : options,
      startDate: startDate === undefined ? poll.startDate : startDate,
      endDate: endDate === undefined ? poll.endDate : endDate,
      maxVotes: maxVotes === undefined ? poll.maxVotes : maxVotes,
      minimumVotes: minimumVotes === undefined ? poll.minimumVotes : minimumVotes,
      isPublic: isPublic === undefined ? poll.isPublic : isPublic
    });
    if (errors.length > 0) {
      return res.status(400).json({ errors });
    }

    const updated = await prisma.poll.update({
      where: { id: req.params.id },
      data: {
        ...(title !== undefined && { title: title.trim() }),
        ...(description !== undefined && { description }),
        ...(type && { type }),
        ...(startDate && { startDate: new Date(startDate) }),
        ...(endDate && { endDate: new Date(endDate) }),
        ...(maxVotes !== undefined && {
          maxVotes: maxVotes === null || maxVotes === '' ? null : Number(maxVotes)
        }),
        ...(minimumVotes !== undefined && {
          minimumVotes: minimumVotes === null || minimumVotes === '' ? null : Number(minimumVotes)
        }),
        ...(isPublic !== undefined && { isPublic }),
        ...(options && {
          options: {
            deleteMany: {},
            create: options.map(opt => ({
              text: (typeof opt === 'string' ? opt : opt.text).trim()
            }))
          }
        })
      },
      include: { options: true }
    });

    await recordAuditLog(req, {
      action: 'POLL_UPDATED',
      targetType: 'POLL',
      targetId: updated.id,
      metadata: { status: updated.status }
    });

    res.json(updated);
  } catch (error) {
    logError(req, error, 'Update poll request failed');
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// Publish poll (set status to ACTIVE)
router.post('/:id/publish', authenticate, roleGuard('ORGANIZER'), async (req, res) => {
  try {
    const poll = await prisma.poll.findUnique({
      where: { id: req.params.id },
      include: { options: true }
    });

    if (!poll) {
      return res.status(404).json({ error: 'Poll not found.' });
    }
    if (poll.organizerId !== req.user.id) {
      return res.status(403).json({ error: 'Not authorized.' });
    }
    if (poll.status === 'ACTIVE') {
      return res.status(400).json({ error: 'Poll is already published.' });
    }
    if (poll.options.length < 2) {
      return res.status(400).json({ error: 'Poll must have at least 2 options to publish.' });
    }
    if (new Date(poll.endDate) <= new Date()) {
      return res.status(400).json({ error: 'Cannot publish a poll whose end date has already passed.' });
    }

    const updated = await prisma.poll.update({
      where: { id: req.params.id },
      data: { status: 'ACTIVE' },
      include: { options: true }
    });

    await recordAuditLog(req, {
      action: 'POLL_PUBLISHED',
      targetType: 'POLL',
      targetId: updated.id,
      metadata: { status: updated.status }
    });

    res.json(updated);
  } catch (error) {
    logError(req, error, 'Publish poll request failed');
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// Duplicate a poll as a new draft
router.post('/:id/duplicate', pollCreateLimiter, authenticate, roleGuard('ORGANIZER'), async (req, res) => {
  try {
    const poll = await prisma.poll.findUnique({
      where: { id: req.params.id },
      include: { options: true }
    });
    if (!poll) return res.status(404).json({ error: 'Poll not found.' });
    if (poll.organizerId !== req.user.id) return res.status(403).json({ error: 'Not authorized.' });

    let shortId = generateShortId();
    while (await prisma.poll.findUnique({ where: { shortId } })) {
      shortId = generateShortId();
    }

    const now = Date.now();
    const duration = new Date(poll.endDate).getTime() - new Date(poll.startDate).getTime();
    const duplicated = await prisma.poll.create({
      data: {
        shortId,
        title: `${poll.title} (Copy)`.slice(0, 200),
        description: poll.description,
        type: poll.type,
        startDate: new Date(now + 5 * 60 * 1000),
        endDate: new Date(now + 5 * 60 * 1000 + Math.max(duration, 60 * 60 * 1000)),
        maxVotes: poll.maxVotes,
        minimumVotes: poll.minimumVotes,
        isPublic: poll.isPublic,
        status: 'DRAFT',
        organizerId: req.user.id,
        options: { create: poll.options.map(option => ({ text: option.text })) }
      },
      include: { options: true }
    });
    await recordAuditLog(req, {
      action: 'POLL_DUPLICATED',
      targetType: 'POLL',
      targetId: duplicated.id,
      metadata: { sourcePollId: poll.id }
    });
    res.status(201).json(duplicated);
  } catch (error) {
    logError(req, error, 'Duplicate poll request failed');
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// Delete poll (Organizer only)
router.delete('/:id', authenticate, roleGuard('ORGANIZER'), async (req, res) => {
  try {
    const poll = await prisma.poll.findUnique({ where: { id: req.params.id } });

    if (!poll) {
      return res.status(404).json({ error: 'Poll not found.' });
    }
    if (poll.organizerId !== req.user.id) {
      return res.status(403).json({ error: 'Not authorized.' });
    }

    // All-or-nothing: ballots and participation → options → poll
    await prisma.$transaction([
      prisma.ballot.deleteMany({ where: { pollId: req.params.id } }),
      prisma.participation.deleteMany({ where: { pollId: req.params.id } }),
      prisma.option.deleteMany({ where: { pollId: req.params.id } }),
      prisma.poll.delete({ where: { id: req.params.id } })
    ]);

    await recordAuditLog(req, {
      action: 'POLL_DELETED',
      targetType: 'POLL',
      targetId: req.params.id
    });

    res.json({ message: 'Poll deleted successfully.' });
  } catch (error) {
    logError(req, error, 'Delete poll request failed');
    res.status(500).json({ error: 'Internal server error.' });
  }
});

export default router;