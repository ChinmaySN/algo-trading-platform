import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { FastifyBaseLogger } from 'fastify';
import { prisma, connectDb, disconnectDb } from '../infra/db/prisma';

// Create a minimal logger for tests
const testLogger: FastifyBaseLogger = {
  info: () => {},
  error: () => {},
  warn: () => {},
  debug: () => {},
  fatal: () => {},
  trace: () => {},
  child: () => testLogger,
  level: 'info',
  silent: () => {},
} as FastifyBaseLogger;

describe('Database Integration', () => {
  let dbAvailable = false;

  beforeAll(async () => {
    // Try to connect to database before running tests
    try {
      await connectDb(testLogger);
      // Test if database is actually accessible
      await prisma.$queryRaw`SELECT 1 as result`;
      dbAvailable = true;
    } catch {
      // Database not available - tests will be skipped
      dbAvailable = false;
    }
  });

  afterAll(async () => {
    if (dbAvailable) {
      // Clean up test data
      try {
        await prisma.healthCheck.deleteMany();
      } catch {
        // Ignore cleanup errors
      }

      // Disconnect after all tests
      await disconnectDb(testLogger);
    }
  });

  it('should initialize Prisma client', () => {
    expect(prisma).toBeDefined();
    expect(prisma.$connect).toBeDefined();
    expect(prisma.$disconnect).toBeDefined();
  });

  it.skipIf(!dbAvailable)('should connect to database successfully', async () => {
    // Test connection by querying
    await expect(prisma.$queryRaw`SELECT 1 as result`).resolves.toBeDefined();
  });

  it.skipIf(!dbAvailable)('should create a HealthCheck record', async () => {
    const healthCheck = await prisma.healthCheck.create({
      data: {},
    });

    expect(healthCheck).toBeDefined();
    expect(healthCheck.id).toBeDefined();
    expect(healthCheck.createdAt).toBeInstanceOf(Date);
    expect(typeof healthCheck.id).toBe('string');
  });

  it.skipIf(!dbAvailable)('should read a HealthCheck record', async () => {
    // Create a record
    const created = await prisma.healthCheck.create({
      data: {},
    });

    // Read it back
    const found = await prisma.healthCheck.findUnique({
      where: { id: created.id },
    });

    expect(found).toBeDefined();
    expect(found?.id).toBe(created.id);
    expect(found?.createdAt).toEqual(created.createdAt);
  });

  it.skipIf(!dbAvailable)('should list all HealthCheck records', async () => {
    // Create multiple records
    await prisma.healthCheck.create({ data: {} });
    await prisma.healthCheck.create({ data: {} });

    // List all
    const records = await prisma.healthCheck.findMany();

    expect(records).toBeDefined();
    expect(Array.isArray(records)).toBe(true);
    expect(records.length).toBeGreaterThanOrEqual(2);
  });

  it.skipIf(!dbAvailable)('should delete a HealthCheck record', async () => {
    // Create a record
    const created = await prisma.healthCheck.create({
      data: {},
    });

    // Delete it
    await prisma.healthCheck.delete({
      where: { id: created.id },
    });

    // Verify it's gone
    const found = await prisma.healthCheck.findUnique({
      where: { id: created.id },
    });

    expect(found).toBeNull();
  });

  it.skipIf(!dbAvailable)('should handle database errors gracefully', async () => {
    // Try to find a non-existent record (should return null, not throw)
    const result = await prisma.healthCheck.findUnique({
      where: { id: 'non-existent-id' },
    });

    expect(result).toBeNull();
  });

  it.skipIf(!dbAvailable)('should enforce UUID format for id field', async () => {
    const healthCheck = await prisma.healthCheck.create({
      data: {},
    });

    // UUID v4 format: xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx
    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    expect(healthCheck.id).toMatch(uuidRegex);
  });
});
