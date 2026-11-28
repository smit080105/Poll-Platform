import Redis from 'ioredis';
import RedisStore from 'rate-limit-redis';
import { logger } from './logger.js';

let redisClient;
let rateLimitStore;

export const getRateLimitStore = () => {
  if (rateLimitStore) return rateLimitStore;

  if (!process.env.REDIS_URL) return undefined;

  redisClient = new Redis(process.env.REDIS_URL, {
    maxRetriesPerRequest: 2,
    enableOfflineQueue: false,
    lazyConnect: true
  });
  redisClient.on('error', (error) => {
    logger.error({ err: error }, 'Redis rate-limit store connection failed');
  });
  redisClient.connect().catch((error) => {
    logger.error({ err: error }, 'Redis rate-limit store unavailable');
  });

  rateLimitStore = new RedisStore({
    sendCommand: (...args) => redisClient.call(...args)
  });
  return rateLimitStore;
};

export const closeRateLimitStore = async () => {
  if (redisClient) {
    await redisClient.quit().catch(() => redisClient.disconnect());
  }
};
