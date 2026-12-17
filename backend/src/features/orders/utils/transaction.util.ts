import mongoose, { type ClientSession } from 'mongoose';

function isStandaloneTransactionUnsupported(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    return false;
  }
  const code = (err as { code?: number }).code;
  const codeName = (err as { codeName?: string }).codeName;
  const msg = err instanceof Error ? err.message : '';

  return (
    code === 20 ||
    codeName === 'IllegalOperation' ||
    msg.includes('Transaction numbers are only allowed on a replica set') ||
    msg.includes('does not support retryable writes')
  );
}

/**
 * Runs critical multi-collection operations inside an ACID MongoDB transaction when deployed
 * against a replica set or MongoDB Atlas. When running against a standalone dev MongoDB server
 * without replica sets enabled, falls back cleanly to non-session execution paired with atomic
 * conditional updates and compensating rollback in the caller.
 */
export async function executeWithOptionalTransaction<T>(
  work: (session: ClientSession | null) => Promise<T>,
): Promise<T> {
  const session = await mongoose.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } catch (err) {
    if (isStandaloneTransactionUnsupported(err)) {
      return work(null);
    }
    throw err;
  } finally {
    await session.endSession();
  }
}
