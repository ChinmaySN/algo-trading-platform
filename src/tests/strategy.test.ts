import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { StrategyState, Broker } from '@prisma/client';
import { prisma } from '../infra/db/prisma';
import { buildApp } from '../app';
import { createUser } from '../modules/user/user.repository';
import { createBrokerAccount } from '../modules/broker/broker-account.repository';
import { hashPassword } from '../modules/auth/password';
import {
  generateStrategyToken,
  isValidTokenFormat,
} from '../modules/strategy/strategy-token';
import {
  isValidTransition,
  validateTransition,
  getValidNextStates,
  InvalidStateTransitionError,
} from '../modules/strategy/strategy-state-machine';
import {
  createStrategy,
  transitionStrategyState,
} from '../modules/strategy/strategy.repository';

describe('Strategy Module', () => {
  let isDbAvailable = false;
  let testUserId: string;
  let testBrokerAccountId: string;
  let authToken: string;
  const app = buildApp({ logger: false });

  // Check database availability
  beforeAll(async () => {
    try {
      await prisma.$connect();
      await prisma.$queryRaw`SELECT 1`;
      isDbAvailable = true;

      // Create test user
      const passwordHash = await hashPassword('testpassword');
      const user = await createUser({
        email: 'strategy-test@example.com',
        passwordHash,
      });
      testUserId = user.id;

      // Create test broker account
      const brokerAccount = await createBrokerAccount(testUserId, Broker.ANGEL_ONE, {
        clientId: 'TEST123',
        apiKey: 'test-key',
        apiSecret: 'test-secret',
        totpSeed: 'test-seed',
      });
      testBrokerAccountId = brokerAccount.id;

      // Get auth token
      const loginResponse = await app.inject({
        method: 'POST',
        url: '/auth/login',
        payload: {
          email: 'strategy-test@example.com',
          password: 'testpassword',
        },
      });
      authToken = loginResponse.json().token;
    } catch {
      console.warn('Database not available - skipping strategy tests');
      isDbAvailable = false;
    }
  });

  afterAll(async () => {
    if (isDbAvailable) {
      try {
        await prisma.strategy.deleteMany();
        await prisma.brokerAccount.deleteMany();
        await prisma.user.deleteMany({ where: { email: 'strategy-test@example.com' } });
      } catch {
        // Ignore cleanup errors
      }
    }
    await app.close();
  });

  beforeEach(async () => {
    if (isDbAvailable) {
      try {
        await prisma.strategy.deleteMany();
      } catch {
        // Ignore cleanup errors
      }
    }
  });

  describe('Strategy Token Generation', () => {
    it('should generate unique tokens', () => {
      const token1 = generateStrategyToken();
      const token2 = generateStrategyToken();
      const token3 = generateStrategyToken();

      expect(token1).not.toBe(token2);
      expect(token2).not.toBe(token3);
      expect(token1).not.toBe(token3);
    });

    it('should generate tokens with correct format', () => {
      const token = generateStrategyToken();

      expect(typeof token).toBe('string');
      expect(token.length).toBeGreaterThan(0);
      expect(isValidTokenFormat(token)).toBe(true);
    });

    it('should generate URL-safe tokens', () => {
      const token = generateStrategyToken();

      // Should not contain +, /, or =
      expect(token).not.toContain('+');
      expect(token).not.toContain('/');
      expect(token).not.toContain('=');

      // Should only contain URL-safe characters
      expect(/^[A-Za-z0-9_-]+$/.test(token)).toBe(true);
    });

    it('should reject invalid token formats', () => {
      expect(isValidTokenFormat('too-short')).toBe(false);
      expect(isValidTokenFormat('contains+invalid/chars=')).toBe(false);
      expect(isValidTokenFormat('')).toBe(false);
    });
  });

  describe('State Machine', () => {
    describe('Valid Transitions', () => {
      it('should allow STOPPED → RUNNING', () => {
        expect(isValidTransition(StrategyState.STOPPED, StrategyState.RUNNING)).toBe(
          true,
        );
        expect(() =>
          validateTransition(StrategyState.STOPPED, StrategyState.RUNNING),
        ).not.toThrow();
      });

      it('should allow RUNNING → PAUSED', () => {
        expect(isValidTransition(StrategyState.RUNNING, StrategyState.PAUSED)).toBe(
          true,
        );
        expect(() =>
          validateTransition(StrategyState.RUNNING, StrategyState.PAUSED),
        ).not.toThrow();
      });

      it('should allow PAUSED → RUNNING', () => {
        expect(isValidTransition(StrategyState.PAUSED, StrategyState.RUNNING)).toBe(true);
        expect(() =>
          validateTransition(StrategyState.PAUSED, StrategyState.RUNNING),
        ).not.toThrow();
      });

      it('should allow RUNNING → STOPPED', () => {
        expect(isValidTransition(StrategyState.RUNNING, StrategyState.STOPPED)).toBe(
          true,
        );
        expect(() =>
          validateTransition(StrategyState.RUNNING, StrategyState.STOPPED),
        ).not.toThrow();
      });

      it('should allow any state → ERROR', () => {
        expect(isValidTransition(StrategyState.STOPPED, StrategyState.ERROR)).toBe(true);
        expect(isValidTransition(StrategyState.RUNNING, StrategyState.ERROR)).toBe(true);
        expect(isValidTransition(StrategyState.PAUSED, StrategyState.ERROR)).toBe(true);
      });

      it('should allow ERROR → STOPPED (recovery)', () => {
        expect(isValidTransition(StrategyState.ERROR, StrategyState.STOPPED)).toBe(true);
      });
    });

    describe('Invalid Transitions', () => {
      it('should reject STOPPED → PAUSED', () => {
        expect(isValidTransition(StrategyState.STOPPED, StrategyState.PAUSED)).toBe(
          false,
        );
        expect(() =>
          validateTransition(StrategyState.STOPPED, StrategyState.PAUSED),
        ).toThrow(InvalidStateTransitionError);
      });

      it('should reject PAUSED → STOPPED', () => {
        expect(isValidTransition(StrategyState.PAUSED, StrategyState.STOPPED)).toBe(
          false,
        );
        expect(() =>
          validateTransition(StrategyState.PAUSED, StrategyState.STOPPED),
        ).toThrow(InvalidStateTransitionError);
      });

      it('should reject ERROR → RUNNING', () => {
        expect(isValidTransition(StrategyState.ERROR, StrategyState.RUNNING)).toBe(
          false,
        );
        expect(() =>
          validateTransition(StrategyState.ERROR, StrategyState.RUNNING),
        ).toThrow(InvalidStateTransitionError);
      });

      it('should reject ERROR → PAUSED', () => {
        expect(isValidTransition(StrategyState.ERROR, StrategyState.PAUSED)).toBe(false);
        expect(() =>
          validateTransition(StrategyState.ERROR, StrategyState.PAUSED),
        ).toThrow(InvalidStateTransitionError);
      });
    });

    describe('getValidNextStates', () => {
      it('should return correct next states for STOPPED', () => {
        const nextStates = getValidNextStates(StrategyState.STOPPED);
        expect(nextStates).toContain(StrategyState.RUNNING);
        expect(nextStates).toContain(StrategyState.ERROR);
        expect(nextStates).not.toContain(StrategyState.PAUSED);
      });

      it('should return correct next states for RUNNING', () => {
        const nextStates = getValidNextStates(StrategyState.RUNNING);
        expect(nextStates).toContain(StrategyState.PAUSED);
        expect(nextStates).toContain(StrategyState.STOPPED);
        expect(nextStates).toContain(StrategyState.ERROR);
      });

      it('should return correct next states for PAUSED', () => {
        const nextStates = getValidNextStates(StrategyState.PAUSED);
        expect(nextStates).toContain(StrategyState.RUNNING);
        expect(nextStates).toContain(StrategyState.ERROR);
        expect(nextStates).not.toContain(StrategyState.STOPPED);
      });
    });
  });

  describe('Strategy Repository', () => {
    it.skipIf(!isDbAvailable)('should create strategy with unique token', async () => {
      const strategy = await createStrategy({
        userId: testUserId,
        brokerAccountId: testBrokerAccountId,
        name: 'Test Strategy',
      });

      expect(strategy).toBeDefined();
      expect(strategy.id).toBeDefined();
      expect(strategy.name).toBe('Test Strategy');
      expect(strategy.state).toBe(StrategyState.STOPPED);
      expect(strategy.strategyToken).toBeDefined();
      expect(isValidTokenFormat(strategy.strategyToken)).toBe(true);
    });

    it.skipIf(!isDbAvailable)(
      'should transition strategy state with validation',
      async () => {
        const strategy = await createStrategy({
          userId: testUserId,
          brokerAccountId: testBrokerAccountId,
          name: 'Test Strategy',
        });

        // Valid transition: STOPPED → RUNNING
        const running = await transitionStrategyState(strategy.id, StrategyState.RUNNING);
        expect(running.state).toBe(StrategyState.RUNNING);

        // Valid transition: RUNNING → PAUSED
        const paused = await transitionStrategyState(strategy.id, StrategyState.PAUSED);
        expect(paused.state).toBe(StrategyState.PAUSED);
      },
    );

    it.skipIf(!isDbAvailable)(
      'should reject invalid state transitions',
      async () => {
        const strategy = await createStrategy({
          userId: testUserId,
          brokerAccountId: testBrokerAccountId,
          name: 'Test Strategy',
        });

        // Invalid transition: STOPPED → PAUSED
        await expect(
          transitionStrategyState(strategy.id, StrategyState.PAUSED),
        ).rejects.toThrow(InvalidStateTransitionError);
      },
    );
  });

  describe('Strategy Routes', () => {
    describe('POST /strategies', () => {
      it.skipIf(!isDbAvailable)('should create strategy when authenticated', async () => {
        const response = await app.inject({
          method: 'POST',
          url: '/strategies',
          headers: {
            authorization: `Bearer ${authToken}`,
          },
          payload: {
            name: 'My Strategy',
            brokerAccountId: testBrokerAccountId,
          },
        });

        expect(response.statusCode).toBe(201);
        const body = response.json();
        expect(body.name).toBe('My Strategy');
        expect(body.state).toBe(StrategyState.STOPPED);
        expect(body.strategyToken).toBeDefined();
      });

      it('should reject unauthenticated requests', async () => {
        const response = await app.inject({
          method: 'POST',
          url: '/strategies',
          payload: {
            name: 'My Strategy',
            brokerAccountId: testBrokerAccountId,
          },
        });

        expect(response.statusCode).toBe(401);
      });

      it.skipIf(!isDbAvailable)('should validate request body', async () => {
        const response = await app.inject({
          method: 'POST',
          url: '/strategies',
          headers: {
            authorization: `Bearer ${authToken}`,
          },
          payload: {
            name: '',
            brokerAccountId: 'invalid-uuid',
          },
        });

        expect(response.statusCode).toBe(400);
        const body = response.json();
        expect(body.error).toBe('Validation failed');
      });
    });

    describe('GET /strategies', () => {
      it.skipIf(!isDbAvailable)(
        'should list strategies for authenticated user',
        async () => {
          // Create some strategies
          await createStrategy({
            userId: testUserId,
            brokerAccountId: testBrokerAccountId,
            name: 'Strategy 1',
          });
          await createStrategy({
            userId: testUserId,
            brokerAccountId: testBrokerAccountId,
            name: 'Strategy 2',
          });

          const response = await app.inject({
            method: 'GET',
            url: '/strategies',
            headers: {
              authorization: `Bearer ${authToken}`,
            },
          });

          expect(response.statusCode).toBe(200);
          const body = response.json();
          expect(body.strategies).toHaveLength(2);
        },
      );
    });

    describe('POST /strategies/:id/start', () => {
      it.skipIf(!isDbAvailable)(
        'should start strategy when in STOPPED state',
        async () => {
          const strategy = await createStrategy({
            userId: testUserId,
            brokerAccountId: testBrokerAccountId,
            name: 'Test Strategy',
          });

          const response = await app.inject({
            method: 'POST',
            url: `/strategies/${strategy.id}/start`,
            headers: {
              authorization: `Bearer ${authToken}`,
            },
          });

          expect(response.statusCode).toBe(200);
          const body = response.json();
          expect(body.state).toBe(StrategyState.RUNNING);
        },
      );

      it.skipIf(!isDbAvailable)(
        'should reject invalid state transition',
        async () => {
          const strategy = await createStrategy({
            userId: testUserId,
            brokerAccountId: testBrokerAccountId,
            name: 'Test Strategy',
          });

          // Start it first
          await transitionStrategyState(strategy.id, StrategyState.RUNNING);
          await transitionStrategyState(strategy.id, StrategyState.PAUSED);

          // Now try to stop from PAUSED (invalid)
          const response = await app.inject({
            method: 'POST',
            url: `/strategies/${strategy.id}/stop`,
            headers: {
              authorization: `Bearer ${authToken}`,
            },
          });

          expect(response.statusCode).toBe(400);
          const body = response.json();
          expect(body.error).toBe('Invalid state transition');
        },
      );
    });

    describe('POST /strategies/:id/pause', () => {
      it.skipIf(!isDbAvailable)(
        'should pause strategy when in RUNNING state',
        async () => {
          const strategy = await createStrategy({
            userId: testUserId,
            brokerAccountId: testBrokerAccountId,
            name: 'Test Strategy',
          });

          // Start it first
          await transitionStrategyState(strategy.id, StrategyState.RUNNING);

          const response = await app.inject({
            method: 'POST',
            url: `/strategies/${strategy.id}/pause`,
            headers: {
              authorization: `Bearer ${authToken}`,
            },
          });

          expect(response.statusCode).toBe(200);
          const body = response.json();
          expect(body.state).toBe(StrategyState.PAUSED);
        },
      );
    });

    describe('POST /strategies/:id/stop', () => {
      it.skipIf(!isDbAvailable)(
        'should stop strategy when in RUNNING state',
        async () => {
          const strategy = await createStrategy({
            userId: testUserId,
            brokerAccountId: testBrokerAccountId,
            name: 'Test Strategy',
          });

          // Start it first
          await transitionStrategyState(strategy.id, StrategyState.RUNNING);

          const response = await app.inject({
            method: 'POST',
            url: `/strategies/${strategy.id}/stop`,
            headers: {
              authorization: `Bearer ${authToken}`,
            },
          });

          expect(response.statusCode).toBe(200);
          const body = response.json();
          expect(body.state).toBe(StrategyState.STOPPED);
        },
      );
    });

    describe('Ownership Enforcement', () => {
      it.skipIf(!isDbAvailable)(
        'should not allow access to other users strategies',
        async () => {
          // Create another user
          const otherPasswordHash = await hashPassword('otherpassword');
          const otherUser = await createUser({
            email: 'other@example.com',
            passwordHash: otherPasswordHash,
          });

          // Create strategy for test user
          const strategy = await createStrategy({
            userId: testUserId,
            brokerAccountId: testBrokerAccountId,
            name: 'Test Strategy',
          });

          // Login as other user
          const otherLoginResponse = await app.inject({
            method: 'POST',
            url: '/auth/login',
            payload: {
              email: 'other@example.com',
              password: 'otherpassword',
            },
          });
          const otherToken = otherLoginResponse.json().token;

          // Try to access test user's strategy
          const response = await app.inject({
            method: 'GET',
            url: `/strategies/${strategy.id}`,
            headers: {
              authorization: `Bearer ${otherToken}`,
            },
          });

          expect(response.statusCode).toBe(404);

          // Cleanup
          await prisma.user.delete({ where: { id: otherUser.id } });
        },
      );
    });
  });
});
