import { PrismaClient } from '@prisma/client';
import { FastifyBaseLogger } from 'fastify';

// Singleton Prisma client instance
let prismaInstance: PrismaClient | null = null;

/**
 * Get or create the Prisma client singleton instance
 */
function getPrismaClient(): PrismaClient {
  if (!prismaInstance) {
    // Create Prisma client with native PostgreSQL support
    prismaInstance = new PrismaClient();
  }

  return prismaInstance;
}

// Export singleton instance
export const prisma = getPrismaClient();

/**
 * Connect to the database
 * App will continue to start even if DB is unreachable, but error is logged
 */
export async function connectDb(logger: FastifyBaseLogger): Promise<void> {
  try {
    await prisma.$connect();
    logger.info('✓ Database connected successfully');
  } catch (error) {
    logger.error(
      { err: error },
      '✗ Database connection failed - app will continue but DB operations will fail',
    );
    // Don't throw - allow app to start even if DB is temporarily unavailable
  }
}

/**
 * Disconnect from the database
 * Used during graceful shutdown
 */
export async function disconnectDb(logger: FastifyBaseLogger): Promise<void> {
  try {
    await prisma.$disconnect();

    logger.info('✓ Database disconnected successfully');
  } catch (error) {
    logger.error({ err: error }, '✗ Database disconnection failed');
    throw error;
  }
}
