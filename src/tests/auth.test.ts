import { describe, it, expect, beforeEach, afterAll, beforeAll } from 'vitest';
import { buildApp } from '../app';
import { prisma } from '../infra/db/prisma';

describe('Authentication', () => {
  const app = buildApp({ logger: false });
  let isDbAvailable = false;

  // Check database availability
  beforeAll(async () => {
    try {
      await prisma.$connect();
      await prisma.$queryRaw`SELECT 1`;
      isDbAvailable = true;
    } catch {
      console.warn('Database not available - skipping auth tests that require DB');
      isDbAvailable = false;
    }
  });

  // Clean up users after all tests
  afterAll(async () => {
    try {
      await prisma.user.deleteMany();
    } catch {
      // Ignore cleanup errors
    }
    await app.close();
  });

  // Clean up before each test
  beforeEach(async () => {
    if (isDbAvailable) {
      try {
        await prisma.user.deleteMany();
      } catch {
        // Ignore cleanup errors if DB not available
      }
    }
  });

  describe('POST /auth/register', () => {
    it.skipIf(!isDbAvailable)('should register a new user successfully', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: {
          email: 'test@example.com',
          password: 'password123',
        },
      });

      expect(response.statusCode).toBe(201);
      const body = response.json();
      expect(body.token).toBeDefined();
      expect(body.user).toBeDefined();
      expect(body.user.email).toBe('test@example.com');
      expect(body.user.id).toBeDefined();
      expect(body.user.createdAt).toBeDefined();
      expect(body.user.passwordHash).toBeUndefined(); // Should not return password hash
    });

    it.skipIf(!isDbAvailable)('should fail with invalid email', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: {
          email: 'invalid-email',
          password: 'password123',
        },
      });

      expect(response.statusCode).toBe(400);
      const body = response.json();
      expect(body.error).toBe('Validation failed');
    });

    it.skipIf(!isDbAvailable)('should fail with short password', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: {
          email: 'test@example.com',
          password: 'short',
        },
      });

      expect(response.statusCode).toBe(400);
      const body = response.json();
      expect(body.error).toBe('Validation failed');
    });

    it.skipIf(!isDbAvailable)('should fail if user already exists', async () => {
      // Register first user
      await app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: {
          email: 'duplicate@example.com',
          password: 'password123',
        },
      });

      // Try to register same email
      const response = await app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: {
          email: 'duplicate@example.com',
          password: 'password456',
        },
      });

      expect(response.statusCode).toBe(409);
      const body = response.json();
      expect(body.error).toBe('User already exists');
    });
  });

  describe('POST /auth/login', () => {
    beforeEach(async () => {
      // Register a user before login tests
      await app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: {
          email: 'login@example.com',
          password: 'password123',
        },
      });
    });

    it.skipIf(!isDbAvailable)('should login successfully with correct credentials', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: {
          email: 'login@example.com',
          password: 'password123',
        },
      });

      expect(response.statusCode).toBe(200);
      const body = response.json();
      expect(body.token).toBeDefined();
      expect(body.user).toBeDefined();
      expect(body.user.email).toBe('login@example.com');
    });

    it.skipIf(!isDbAvailable)('should fail with incorrect password', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: {
          email: 'login@example.com',
          password: 'wrongpassword',
        },
      });

      expect(response.statusCode).toBe(401);
      const body = response.json();
      expect(body.error).toBe('Invalid credentials');
    });

    it.skipIf(!isDbAvailable)('should fail with non-existent email', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: {
          email: 'nonexistent@example.com',
          password: 'password123',
        },
      });

      expect(response.statusCode).toBe(401);
      const body = response.json();
      expect(body.error).toBe('Invalid credentials');
    });

    it.skipIf(!isDbAvailable)('should fail with invalid email format', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: {
          email: 'invalid-email',
          password: 'password123',
        },
      });

      expect(response.statusCode).toBe(400);
      const body = response.json();
      expect(body.error).toBe('Validation failed');
    });
  });

  describe('Protected Routes', () => {
    let authToken: string;

    beforeEach(async () => {
      // Register and get token
      const response = await app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: {
          email: 'protected@example.com',
          password: 'password123',
        },
      });

      const body = response.json();
      authToken = body.token;
    });

    it('should access health route without authentication', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/health',
      });

      expect(response.statusCode).toBe(200);
    });

    it.skipIf(!isDbAvailable)('should decode valid JWT token', async () => {
      // Verify token can be decoded
      expect(authToken).toBeDefined();
      expect(typeof authToken).toBe('string');

      // Token should have 3 parts (header.payload.signature)
      const parts = authToken.split('.');
      expect(parts.length).toBe(3);
    });

    it('should reject invalid token format', async () => {
      // We'll create a test route that requires auth in the future
      // For now, verify the token structure is correct
      const invalidToken = 'invalid.token.format';

      try {
        await app.jwt.verify(invalidToken);
        expect.fail('Should have thrown an error');
      } catch (error) {
        expect(error).toBeDefined();
      }
    });

    it.skipIf(!isDbAvailable)('should verify valid token successfully', async () => {
      const decoded = await app.jwt.verify(authToken);
      expect(decoded).toBeDefined();
      expect(decoded.email).toBe('protected@example.com');
      expect(decoded.userId).toBeDefined();
    });
  });

  describe('Security', () => {
    it.skipIf(!isDbAvailable)('should not return password hash in responses', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: {
          email: 'security@example.com',
          password: 'password123',
        },
      });

      const body = response.json();
      expect(body.user.passwordHash).toBeUndefined();
      expect(body.user.password).toBeUndefined();
    });

    it.skipIf(!isDbAvailable)('should hash passwords before storing', async () => {
      const password = 'testpassword123';

      await app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: {
          email: 'hash@example.com',
          password,
        },
      });

      // Fetch user from database
      const user = await prisma.user.findUnique({
        where: { email: 'hash@example.com' },
      });

      expect(user).toBeDefined();
      expect(user?.passwordHash).toBeDefined();
      expect(user?.passwordHash).not.toBe(password); // Should be hashed
      expect(user?.passwordHash.startsWith('$2b$')).toBe(true); // bcrypt hash format
    });
  });
});
