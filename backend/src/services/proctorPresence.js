import { env } from '../config/env.js';
import { redis } from '../db/redis.js';

function presenceKey(attemptId) {
  return `proctor:alive:${attemptId}`;
}

export async function recordProctorPresence(attemptId, now, metadata) {
  const currentQuestion = metadata?.currentQuestion;
  await redis.set(presenceKey(attemptId), JSON.stringify({
    at: now.toISOString(),
    currentQuestion: Number.isSafeInteger(currentQuestion) && currentQuestion > 0 ? currentQuestion : undefined
  }), env.proctorHeartbeatTtlSeconds);
}

export async function loadProctorPresence(attempts, logger) {
  try {
    const values = await redis.getMany(attempts.map(attempt => presenceKey(attempt.id)));
    return values.map(value => value ? JSON.parse(value) : null);
  } catch (error) {
    logger.warn({ err: error }, 'Proctor presence unavailable. Using stored activity.');
    return [];
  }
}
