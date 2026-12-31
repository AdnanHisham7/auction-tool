import { createClient } from 'redis';
import { logger } from '../utils/logger';

let redisClient: ReturnType<typeof createClient>;

export const connectRedis = async (): Promise<ReturnType<typeof createClient>> => {
  const url = process.env.REDIS_URL || 'redis://localhost:6379';

  redisClient = createClient({ url });

  redisClient.on('error', (err) => logger.error('Redis error:', err));
  redisClient.on('connect', () => logger.info('Redis connected'));
  redisClient.on('reconnecting', () => logger.warn('Redis reconnecting'));

  await redisClient.connect();
  return redisClient;
};

export const getRedisClient = (): ReturnType<typeof createClient> => {
  if (!redisClient) throw new Error('Redis client not initialized');
  return redisClient;
};

export class CacheService {
  private static TTL_DEFAULT = 300; // 5 minutes

  static async get<T>(key: string): Promise<T | null> {
    const client = getRedisClient();
    const data = await client.get(key);
    if (!data) return null;
    try {
      return JSON.parse(data) as T;
    } catch {
      return null;
    }
  }

  static async set(key: string, value: unknown, ttl = CacheService.TTL_DEFAULT): Promise<void> {
    const client = getRedisClient();
    await client.setEx(key, ttl, JSON.stringify(value));
  }

  static async del(key: string): Promise<void> {
    const client = getRedisClient();
    await client.del(key);
  }

  static async delPattern(pattern: string): Promise<void> {
    const client = getRedisClient();
    const batch: string[] = [];
    for await (const key of client.scanIterator({ MATCH: pattern, COUNT: 100 })) {
      batch.push(key);
      if (batch.length >= 100) {
        await client.del(batch.splice(0, batch.length));
      }
    }
    if (batch.length > 0) {
      await client.del(batch);
    }
  }

  static async exists(key: string): Promise<boolean> {
    const client = getRedisClient();
    const count = await client.exists(key);
    return count > 0;
  }

  static async setSession(sessionId: string, data: unknown, ttl = 86400): Promise<void> {
    await CacheService.set(`session:${sessionId}`, data, ttl);
  }

  static async getSession<T>(sessionId: string): Promise<T | null> {
    return CacheService.get<T>(`session:${sessionId}`);
  }

  static async invalidateSession(sessionId: string): Promise<void> {
    await CacheService.del(`session:${sessionId}`);
  }
}
