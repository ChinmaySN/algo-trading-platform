import { describe, it, expect } from 'vitest';
import { z } from 'zod';

// Test the schema directly since module-level validation makes it hard to test different scenarios
const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().positive().default(3000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
});

describe('Environment Configuration', () => {
  it('should load valid environment configuration from current env', async () => {
    // The env is already loaded via vitest.config.ts
    const { env, config } = await import('../config/env');

    expect(env.NODE_ENV).toBe('test');
    expect(env.PORT).toBe(3000);
    expect(env.DATABASE_URL).toBe(
      'postgresql://test:test@localhost:5432/test_db',
    );

    expect(config.nodeEnv).toBe('test');
    expect(config.port).toBe(3000);
    expect(config.databaseUrl).toBe(
      'postgresql://test:test@localhost:5432/test_db',
    );
  });

  it('should validate and parse valid environment', () => {
    const validEnv = {
      NODE_ENV: 'test',
      PORT: '3000',
      DATABASE_URL: 'postgresql://localhost:5432/test',
    };

    const result = envSchema.safeParse(validEnv);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.NODE_ENV).toBe('test');
      expect(result.data.PORT).toBe(3000);
      expect(result.data.DATABASE_URL).toBe('postgresql://localhost:5432/test');
    }
  });

  it('should use default values when optional vars are missing', () => {
    const minimalEnv = {
      DATABASE_URL: 'postgresql://localhost:5432/test',
    };

    const result = envSchema.safeParse(minimalEnv);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.NODE_ENV).toBe('development');
      expect(result.data.PORT).toBe(3000);
    }
  });

  it('should fail when required DATABASE_URL is missing', () => {
    const invalidEnv = {
      NODE_ENV: 'test',
      PORT: '3000',
    };

    const result = envSchema.safeParse(invalidEnv);
    expect(result.success).toBe(false);
  });

  it('should fail when DATABASE_URL is empty string', () => {
    const invalidEnv = {
      DATABASE_URL: '',
    };

    const result = envSchema.safeParse(invalidEnv);
    expect(result.success).toBe(false);
  });

  it('should reject invalid NODE_ENV values', () => {
    const invalidEnv = {
      DATABASE_URL: 'postgresql://localhost:5432/test',
      NODE_ENV: 'invalid',
    };

    const result = envSchema.safeParse(invalidEnv);
    expect(result.success).toBe(false);
  });

  it('should convert PORT string to number', () => {
    const envWithStringPort = {
      DATABASE_URL: 'postgresql://localhost:5432/test',
      PORT: '8080',
    };

    const result = envSchema.safeParse(envWithStringPort);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.PORT).toBe(8080);
      expect(typeof result.data.PORT).toBe('number');
    }
  });

  it('should reject invalid PORT values', () => {
    const invalidEnv = {
      DATABASE_URL: 'postgresql://localhost:5432/test',
      PORT: 'not-a-number',
    };

    const result = envSchema.safeParse(invalidEnv);
    expect(result.success).toBe(false);
  });

  it('should reject negative PORT values', () => {
    const invalidEnv = {
      DATABASE_URL: 'postgresql://localhost:5432/test',
      PORT: '-1',
    };

    const result = envSchema.safeParse(invalidEnv);
    expect(result.success).toBe(false);
  });

  it('should reject zero PORT value', () => {
    const invalidEnv = {
      DATABASE_URL: 'postgresql://localhost:5432/test',
      PORT: '0',
    };

    const result = envSchema.safeParse(invalidEnv);
    expect(result.success).toBe(false);
  });
});
