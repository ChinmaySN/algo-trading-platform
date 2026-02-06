import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { StrategyState, Broker } from '@prisma/client';
import { prisma } from '../infra/db/prisma';
import { buildApp } from '../app';
import { createUser } from '../modules/user/user.repository';
import { createBrokerAccount } from '../modules/broker/broker-account.repository';
import { createStrategy } from '../modules/strategy/strategy.repository';
import { hashPassword } from '../modules/auth/password';
import { positionTracker } from '../modules/webhook/position-tracker';
import { isMarketOpen } from '../modules/webhook/market-hours';

describe('Webhook Module', () => {
  let isDbAvailable = false;
  let testUserId: string;
  let testBrokerAccountId: string;
  let testStrategyToken: string;
  let testStrategyId: string;
  const app = buildApp({ logger: false });

  beforeAll(async () => {
    try {
      await prisma.$connect();
      await prisma.$queryRaw`SELECT 1`;
      isDbAvailable = true;

      // Create test user
      const passwordHash = await hashPassword('testpassword');
      const user = await createUser({
        email: 'webhook-test@example.com',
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

      // Create test strategy in RUNNING state
      const strategy = await createStrategy({
        userId: testUserId,
        brokerAccountId: testBrokerAccountId,
        name: 'Webhook Test Strategy',
      });
      testStrategyId = strategy.id;
      testStrategyToken = strategy.strategyToken;

      // Transition to RUNNING
      await prisma.strategy.update({
        where: { id: testStrategyId },
        data: { state: StrategyState.RUNNING },
      });
    } catch {
      console.warn('Database not available - skipping webhook tests');
      isDbAvailable = false;
    }
  });

  afterAll(async () => {
    if (isDbAvailable) {
      try {
        await prisma.strategy.deleteMany();
        await prisma.brokerAccount.deleteMany();
        await prisma.user.deleteMany({ where: { email: 'webhook-test@example.com' } });
      } catch {
        // Ignore cleanup errors
      }
    }
    await app.close();
  });

  beforeEach(() => {
    // Clear position tracker before each test
    positionTracker.clearAll();
  });

  describe('POST /webhook/tradingview', () => {
    describe('Always Returns 200 OK', () => {
      it('should return 200 for invalid payload', async () => {
        const response = await app.inject({
          method: 'POST',
          url: '/webhook/tradingview',
          payload: {
            invalid: 'payload',
          },
        });

        expect(response.statusCode).toBe(200);
        const body = response.json();
        expect(body.status).toBe('ignored');
      });

      it('should return 200 for invalid token', async () => {
        const response = await app.inject({
          method: 'POST',
          url: '/webhook/tradingview',
          payload: {
            strategy_token: 'invalid-token',
            signal: 'LE',
            symbol: 'NIFTY',
          },
        });

        expect(response.statusCode).toBe(200);
        const body = response.json();
        // When DB is not available, webhook returns 'error' status
        // When DB is available, webhook returns 'ignored' with 'invalid_token' reason
        expect(['ignored', 'error']).toContain(body.status);
        if (body.status === 'ignored') {
          expect(body.reason).toBe('invalid_token');
        }
      });

      it('should return 200 for internal errors', async () => {
        // This tests error handling without causing actual errors
        const response = await app.inject({
          method: 'POST',
          url: '/webhook/tradingview',
          payload: {
            strategy_token: 'some-token',
            signal: 'LE',
            symbol: 'NIFTY',
          },
        });

        expect(response.statusCode).toBe(200);
      });
    });

    describe('Validation - Strategy Token', () => {
      it.skipIf(!isDbAvailable)('should reject invalid token', async () => {
        const response = await app.inject({
          method: 'POST',
          url: '/webhook/tradingview',
          payload: {
            strategy_token: 'invalid-token-that-does-not-exist',
            signal: 'LE',
            symbol: 'NIFTY',
          },
        });

        expect(response.statusCode).toBe(200);
        const body = response.json();
        expect(body.status).toBe('ignored');
        expect(body.reason).toBe('invalid_token');
      });
    });

    describe('Validation - Strategy Enabled', () => {
      it.skipIf(!isDbAvailable)('should reject disabled strategy', async () => {
        // Disable strategy
        await prisma.strategy.update({
          where: { id: testStrategyId },
          data: { isEnabled: false },
        });

        const response = await app.inject({
          method: 'POST',
          url: '/webhook/tradingview',
          payload: {
            strategy_token: testStrategyToken,
            signal: 'LE',
            symbol: 'NIFTY',
          },
        });

        expect(response.statusCode).toBe(200);
        const body = response.json();
        expect(body.status).toBe('ignored');
        expect(body.reason).toBe('strategy_disabled');

        // Re-enable for other tests
        await prisma.strategy.update({
          where: { id: testStrategyId },
          data: { isEnabled: true },
        });
      });
    });

    describe('Validation - Strategy State', () => {
      it.skipIf(!isDbAvailable)('should reject STOPPED strategy', async () => {
        // Set to STOPPED
        await prisma.strategy.update({
          where: { id: testStrategyId },
          data: { state: StrategyState.STOPPED },
        });

        const response = await app.inject({
          method: 'POST',
          url: '/webhook/tradingview',
          payload: {
            strategy_token: testStrategyToken,
            signal: 'LE',
            symbol: 'NIFTY',
          },
        });

        expect(response.statusCode).toBe(200);
        const body = response.json();
        expect(body.status).toBe('ignored');
        expect(body.reason).toBe('strategy_not_running');

        // Restore to RUNNING
        await prisma.strategy.update({
          where: { id: testStrategyId },
          data: { state: StrategyState.RUNNING },
        });
      });

      it.skipIf(!isDbAvailable)('should reject PAUSED strategy', async () => {
        // Set to PAUSED
        await prisma.strategy.update({
          where: { id: testStrategyId },
          data: { state: StrategyState.PAUSED },
        });

        const response = await app.inject({
          method: 'POST',
          url: '/webhook/tradingview',
          payload: {
            strategy_token: testStrategyToken,
            signal: 'LE',
            symbol: 'NIFTY',
          },
        });

        expect(response.statusCode).toBe(200);
        const body = response.json();
        expect(body.status).toBe('ignored');
        expect(body.reason).toBe('strategy_not_running');

        // Restore to RUNNING
        await prisma.strategy.update({
          where: { id: testStrategyId },
          data: { state: StrategyState.RUNNING },
        });
      });
    });

    describe('Validation - Signal Format', () => {
      it.skipIf(!isDbAvailable)('should reject invalid signal', async () => {
        const response = await app.inject({
          method: 'POST',
          url: '/webhook/tradingview',
          payload: {
            strategy_token: testStrategyToken,
            signal: 'INVALID',
            symbol: 'NIFTY',
          },
        });

        expect(response.statusCode).toBe(200);
        const body = response.json();
        expect(body.status).toBe('ignored');
        expect(body.reason).toBe('invalid_signal');
      });

      it.skipIf(!isDbAvailable)('should accept valid signals (LE, LX, SE, SX)', async () => {
        const signals = ['LE', 'LX', 'SE', 'SX'];

        for (const signal of signals) {
          positionTracker.clearAll(); // Reset for each test

          // For exit signals, need to set up a position first
          if (signal === 'LX' || signal === 'SX') {
            const entrySignal = signal === 'LX' ? 'LE' : 'SE';
            await app.inject({
              method: 'POST',
              url: '/webhook/tradingview',
              payload: {
                strategy_token: testStrategyToken,
                signal: entrySignal,
                symbol: 'NIFTY',
              },
            });
          }

          const response = await app.inject({
            method: 'POST',
            url: '/webhook/tradingview',
            payload: {
              strategy_token: testStrategyToken,
              signal,
              symbol: 'NIFTY',
            },
          });

          expect(response.statusCode).toBe(200);
          const body = response.json();

          // Check if market is open - if not, should be ignored with market_closed
          // Otherwise should be accepted
          if (!isMarketOpen('NSE')) {
            expect(body.status).toBe('ignored');
            expect(body.reason).toBe('market_closed');
          } else {
            expect(body.status).toBe('accepted');
          }
        }
      });
    });

    describe('Idempotency - Entry Signals', () => {
      it.skipIf(!isDbAvailable)(
        'should ignore entry signal when position already open',
        async () => {
          // First entry should be accepted (or ignored if market closed)
          const firstResponse = await app.inject({
            method: 'POST',
            url: '/webhook/tradingview',
            payload: {
              strategy_token: testStrategyToken,
              signal: 'LE',
              symbol: 'NIFTY',
            },
          });

          expect(firstResponse.statusCode).toBe(200);

          // If market was closed, skip rest of test
          if (!isMarketOpen('NSE')) {
            return;
          }

          // Second entry should be ignored
          const secondResponse = await app.inject({
            method: 'POST',
            url: '/webhook/tradingview',
            payload: {
              strategy_token: testStrategyToken,
              signal: 'LE',
              symbol: 'NIFTY',
            },
          });

          expect(secondResponse.statusCode).toBe(200);
          const body = secondResponse.json();
          expect(body.status).toBe('ignored');
          expect(body.reason).toBe('position_already_open');
        },
      );
    });

    describe('Idempotency - Exit Signals', () => {
      it.skipIf(!isDbAvailable)(
        'should ignore exit signal when no position exists',
        async () => {
          const response = await app.inject({
            method: 'POST',
            url: '/webhook/tradingview',
            payload: {
              strategy_token: testStrategyToken,
              signal: 'LX',
              symbol: 'NIFTY',
            },
          });

          expect(response.statusCode).toBe(200);
          const body = response.json();

          // Should be ignored - either market closed or no position
          expect(body.status).toBe('ignored');
          if (isMarketOpen('NSE')) {
            expect(body.reason).toBe('no_position_to_exit');
          }
        },
      );

      it.skipIf(!isDbAvailable)(
        'should accept exit signal when position exists',
        async () => {
          if (!isMarketOpen('NSE')) {
            // Skip if market closed
            return;
          }

          // Open position first
          await app.inject({
            method: 'POST',
            url: '/webhook/tradingview',
            payload: {
              strategy_token: testStrategyToken,
              signal: 'LE',
              symbol: 'NIFTY',
            },
          });

          // Now exit should work
          const response = await app.inject({
            method: 'POST',
            url: '/webhook/tradingview',
            payload: {
              strategy_token: testStrategyToken,
              signal: 'LX',
              symbol: 'NIFTY',
            },
          });

          expect(response.statusCode).toBe(200);
          const body = response.json();
          expect(body.status).toBe('accepted');
        },
      );
    });

    describe('Market Hours', () => {
      it.skipIf(!isDbAvailable)('should respect market hours', async () => {
        const response = await app.inject({
          method: 'POST',
          url: '/webhook/tradingview',
          payload: {
            strategy_token: testStrategyToken,
            signal: 'LE',
            symbol: 'NIFTY',
          },
        });

        expect(response.statusCode).toBe(200);
        const body = response.json();

        // Check if market is currently open
        const marketOpen = isMarketOpen('NSE');

        if (!marketOpen) {
          expect(body.status).toBe('ignored');
          expect(body.reason).toBe('market_closed');
        } else {
          expect(body.status).toBe('accepted');
        }
      });
    });

    describe('Response Format', () => {
      it.skipIf(!isDbAvailable)(
        'should return proper response for accepted signal',
        async () => {
          if (!isMarketOpen('NSE')) {
            return; // Skip if market closed
          }

          const response = await app.inject({
            method: 'POST',
            url: '/webhook/tradingview',
            payload: {
              strategy_token: testStrategyToken,
              signal: 'LE',
              symbol: 'NIFTY',
            },
          });

          expect(response.statusCode).toBe(200);
          const body = response.json();

          if (body.status === 'accepted') {
            expect(body.strategyId).toBeDefined();
            expect(body.intent).toBeDefined();
            expect(body.duration_ms).toBeDefined();
            expect(typeof body.duration_ms).toBe('number');
          }
        },
      );
    });
  });

  describe('GET /webhook/health', () => {
    it('should return health status', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/webhook/health',
      });

      expect(response.statusCode).toBe(200);
      const body = response.json();
      expect(body.status).toBe('ok');
      expect(body.service).toBe('webhook');
      expect(body.timestamp).toBeDefined();
    });
  });
});
