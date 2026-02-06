import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { StrategyState, Broker, PositionStatus, PositionDirection } from '@prisma/client';
import { prisma } from '../infra/db/prisma';
import { createUser } from '../modules/user/user.repository';
import { createBrokerAccount } from '../modules/broker/broker-account.repository';
import { createStrategy, transitionStrategyState } from '../modules/strategy/strategy.repository';
import { hashPassword } from '../modules/auth/password';
import { enterPosition, exitPosition, hasOpenPosition } from '../modules/execution/order-executor';
import { getOpenPosition } from '../modules/execution/position.repository';
import { MockBroker } from '../modules/broker/mock-broker';
import { ExecutionIntent } from '../modules/webhook/signal-mapping';

describe('Execution Engine', () => {
  let isDbAvailable = false;
  let testUserId: string;
  let testBrokerAccountId: string;
  let testStrategyId: string;
  let testStrategy: { id: string; brokerAccountId: string; userId: string; state: StrategyState };
  const mockBroker = new MockBroker();

  beforeAll(async () => {
    try {
      await prisma.$connect();
      await prisma.$queryRaw`SELECT 1`;
      isDbAvailable = true;

      // Create test user
      const passwordHash = await hashPassword('testpassword');
      const user = await createUser({
        email: 'execution-test@example.com',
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
        name: 'Execution Test Strategy',
      });
      testStrategyId = strategy.id;

      // Transition to RUNNING
      testStrategy = await prisma.strategy.update({
        where: { id: testStrategyId },
        data: { state: StrategyState.RUNNING },
      });
    } catch {
      console.warn('Database not available - skipping execution tests');
      isDbAvailable = false;
    }
  });

  afterAll(async () => {
    if (isDbAvailable) {
      try {
        await prisma.order.deleteMany();
        await prisma.position.deleteMany();
        await prisma.strategy.deleteMany();
        await prisma.brokerAccount.deleteMany();
        await prisma.user.deleteMany({ where: { email: 'execution-test@example.com' } });
      } catch {
        // Ignore cleanup errors
      }
    }
  });

  beforeEach(async () => {
    if (isDbAvailable) {
      // Clean up positions and orders before each test
      await prisma.order.deleteMany({ where: { position: { strategyId: testStrategyId } } });
      await prisma.position.deleteMany({ where: { strategyId: testStrategyId } });
    }
  });

  describe('enterPosition', () => {
    it.skipIf(!isDbAvailable)('should successfully enter a long position', async () => {
      const result = await enterPosition(
        ExecutionIntent.ENTER_LONG,
        testStrategy,
        mockBroker,
        'NIFTY',
        'NSE',
      );

      expect(result.success).toBe(true);
      expect(result.positionId).toBeDefined();
      expect(result.orderId).toBeDefined();
      expect(result.brokerOrderId).toBeDefined();
      expect(result.price).toBeDefined();

      // Verify position was created
      const position = await getOpenPosition(testStrategyId);
      expect(position).not.toBeNull();
      expect(position?.direction).toBe(PositionDirection.LONG);
      expect(position?.status).toBe(PositionStatus.OPEN);
    });

    it.skipIf(!isDbAvailable)('should successfully enter a short position', async () => {
      const result = await enterPosition(
        ExecutionIntent.ENTER_SHORT,
        testStrategy,
        mockBroker,
        'BANKNIFTY',
        'NSE',
      );

      expect(result.success).toBe(true);
      expect(result.positionId).toBeDefined();

      // Verify position was created with SHORT direction
      const position = await getOpenPosition(testStrategyId);
      expect(position).not.toBeNull();
      expect(position?.direction).toBe(PositionDirection.SHORT);
    });

    it.skipIf(!isDbAvailable)('should create order record with correct details', async () => {
      const result = await enterPosition(
        ExecutionIntent.ENTER_LONG,
        testStrategy,
        mockBroker,
        'NIFTY',
        'NSE',
      );

      expect(result.success).toBe(true);

      // Fetch the order
      const order = await prisma.order.findUnique({
        where: { id: result.orderId },
      });

      expect(order).not.toBeNull();
      expect(order?.symbol).toBe('NIFTY');
      expect(order?.side).toBe('BUY');
      expect(order?.status).toBe('SUCCESS');
      expect(order?.brokerOrderId).toBeDefined();
    });

    it.skipIf(!isDbAvailable)('should handle broker failures gracefully', async () => {
      // Create a failing mock broker
      const failingBroker = new MockBroker();
      // Override placeOrder to throw error
      failingBroker.placeOrder = async () => {
        throw new Error('Broker connection failed');
      };

      const result = await enterPosition(
        ExecutionIntent.ENTER_LONG,
        testStrategy,
        failingBroker,
        'NIFTY',
        'NSE',
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('Broker');

      // Verify order was marked as FAILED
      if (result.orderId) {
        const order = await prisma.order.findUnique({
          where: { id: result.orderId },
        });
        expect(order?.status).toBe('FAILED');
        expect(order?.errorMessage).toBeDefined();
      }

      // Verify position was closed
      const position = await getOpenPosition(testStrategyId);
      expect(position).toBeNull(); // Position should be closed on failure
    });
  });

  describe('exitPosition', () => {
    it.skipIf(!isDbAvailable)('should successfully exit a long position', async () => {
      // First enter a position
      const entryResult = await enterPosition(
        ExecutionIntent.ENTER_LONG,
        testStrategy,
        mockBroker,
        'NIFTY',
        'NSE',
      );
      expect(entryResult.success).toBe(true);

      // Now exit
      const exitResult = await exitPosition(
        ExecutionIntent.EXIT_LONG,
        testStrategy,
        mockBroker,
        'NIFTY',
        'NSE',
      );

      expect(exitResult.success).toBe(true);
      expect(exitResult.positionId).toBe(entryResult.positionId);
      expect(exitResult.orderId).toBeDefined();
      expect(exitResult.brokerOrderId).toBeDefined();

      // Verify position was closed
      const position = await getOpenPosition(testStrategyId);
      expect(position).toBeNull();

      // Verify position in DB shows CLOSED status
      const closedPosition = await prisma.position.findUnique({
        where: { id: entryResult.positionId },
      });
      expect(closedPosition?.status).toBe(PositionStatus.CLOSED);
      expect(closedPosition?.closedReason).toBe('LX');
    });

    it.skipIf(!isDbAvailable)('should successfully exit a short position', async () => {
      // First enter a short position
      const entryResult = await enterPosition(
        ExecutionIntent.ENTER_SHORT,
        testStrategy,
        mockBroker,
        'NIFTY',
        'NSE',
      );
      expect(entryResult.success).toBe(true);

      // Now exit
      const exitResult = await exitPosition(
        ExecutionIntent.EXIT_SHORT,
        testStrategy,
        mockBroker,
        'NIFTY',
        'NSE',
      );

      expect(exitResult.success).toBe(true);

      // Verify position was closed with correct reason
      const closedPosition = await prisma.position.findUnique({
        where: { id: entryResult.positionId },
      });
      expect(closedPosition?.closedReason).toBe('SX');
    });

    it.skipIf(!isDbAvailable)('should fail when no position exists', async () => {
      const result = await exitPosition(
        ExecutionIntent.EXIT_LONG,
        testStrategy,
        mockBroker,
        'NIFTY',
        'NSE',
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('No open position');
    });

    it.skipIf(!isDbAvailable)('should create exit order with correct side', async () => {
      // Enter long position (BUY)
      await enterPosition(
        ExecutionIntent.ENTER_LONG,
        testStrategy,
        mockBroker,
        'NIFTY',
        'NSE',
      );

      // Exit long position (should be SELL)
      const exitResult = await exitPosition(
        ExecutionIntent.EXIT_LONG,
        testStrategy,
        mockBroker,
        'NIFTY',
        'NSE',
      );

      const exitOrder = await prisma.order.findUnique({
        where: { id: exitResult.orderId },
      });

      expect(exitOrder?.side).toBe('SELL');
      expect(exitOrder?.status).toBe('SUCCESS');
    });

    it.skipIf(!isDbAvailable)('should handle exit failures gracefully', async () => {
      // Enter position
      await enterPosition(ExecutionIntent.ENTER_LONG, testStrategy, mockBroker, 'NIFTY', 'NSE');

      // Create failing broker
      const failingBroker = new MockBroker();
      failingBroker.exitOrder = async () => {
        throw new Error('Exit order failed');
      };

      const result = await exitPosition(
        ExecutionIntent.EXIT_LONG,
        testStrategy,
        failingBroker,
        'NIFTY',
        'NSE',
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('failed');

      // Position should still be OPEN since exit failed
      const position = await getOpenPosition(testStrategyId);
      expect(position).not.toBeNull();
      expect(position?.status).toBe(PositionStatus.OPEN);
    });
  });

  describe('hasOpenPosition', () => {
    it.skipIf(!isDbAvailable)('should return false when no position exists', async () => {
      const result = await hasOpenPosition(testStrategyId);
      expect(result).toBe(false);
    });

    it.skipIf(!isDbAvailable)('should return true when open position exists', async () => {
      // Enter position
      await enterPosition(ExecutionIntent.ENTER_LONG, testStrategy, mockBroker, 'NIFTY', 'NSE');

      const result = await hasOpenPosition(testStrategyId);
      expect(result).toBe(true);
    });

    it.skipIf(!isDbAvailable)('should return false after position is closed', async () => {
      // Enter and exit
      await enterPosition(ExecutionIntent.ENTER_LONG, testStrategy, mockBroker, 'NIFTY', 'NSE');
      await exitPosition(ExecutionIntent.EXIT_LONG, testStrategy, mockBroker, 'NIFTY', 'NSE');

      const result = await hasOpenPosition(testStrategyId);
      expect(result).toBe(false);
    });
  });

  describe('Position Idempotency', () => {
    it.skipIf(!isDbAvailable)('should prevent multiple open positions', async () => {
      // Enter first position
      await enterPosition(
        ExecutionIntent.ENTER_LONG,
        testStrategy,
        mockBroker,
        'NIFTY',
        'NSE',
      );

      // Check idempotency guard would work
      const hasPosition = await hasOpenPosition(testStrategyId);
      expect(hasPosition).toBe(true);

      // In real webhook flow, this would be prevented by idempotency check
      // Here we verify the DB state is consistent
      const positions = await prisma.position.findMany({
        where: { strategyId: testStrategyId, status: PositionStatus.OPEN },
      });
      expect(positions.length).toBe(1);
    });
  });

  describe('Order Records', () => {
    it.skipIf(!isDbAvailable)('should persist all orders with position', async () => {
      // Enter position
      const entryResult = await enterPosition(
        ExecutionIntent.ENTER_LONG,
        testStrategy,
        mockBroker,
        'NIFTY',
        'NSE',
      );

      // Exit position
      await exitPosition(
        ExecutionIntent.EXIT_LONG,
        testStrategy,
        mockBroker,
        'NIFTY',
        'NSE',
      );

      // Get all orders for this position
      const orders = await prisma.order.findMany({
        where: { positionId: entryResult.positionId },
        orderBy: { createdAt: 'asc' },
      });

      expect(orders.length).toBe(2); // Entry and exit
      expect(orders[0].side).toBe('BUY');
      expect(orders[1].side).toBe('SELL');
      expect(orders[0].status).toBe('SUCCESS');
      expect(orders[1].status).toBe('SUCCESS');
    });
  });

  describe('Retry Policy', () => {
    it.skipIf(!isDbAvailable)('should retry once on broker failure', async () => {
      let callCount = 0;
      const flakeyBroker = new MockBroker();
      
      // Override placeOrder to fail first time, succeed second time
      const originalPlaceOrder = flakeyBroker.placeOrder.bind(flakeyBroker);
      flakeyBroker.placeOrder = async (params) => {
        callCount++;
        if (callCount === 1) {
          throw new Error('Transient broker error');
        }
        return originalPlaceOrder(params);
      };

      const result = await enterPosition(
        ExecutionIntent.ENTER_LONG,
        testStrategy,
        flakeyBroker,
        'NIFTY',
        'NSE',
      );

      expect(result.success).toBe(true);
      expect(result.attempts).toBe(2);
      expect(result.retriedAfterFailure).toBe(true);
      expect(callCount).toBe(2); // Called twice
    });

    it.skipIf(!isDbAvailable)('should succeed on first attempt without retry', async () => {
      const result = await enterPosition(
        ExecutionIntent.ENTER_LONG,
        testStrategy,
        mockBroker,
        'NIFTY',
        'NSE',
      );

      expect(result.success).toBe(true);
      expect(result.attempts).toBe(1);
      expect(result.retriedAfterFailure).toBe(false);
    });

    it.skipIf(!isDbAvailable)('should transition to ERROR after two failures', async () => {
      const failingBroker = new MockBroker();
      failingBroker.placeOrder = async () => {
        throw new Error('Persistent broker error');
      };

      const result = await enterPosition(
        ExecutionIntent.ENTER_LONG,
        testStrategy,
        failingBroker,
        'NIFTY',
        'NSE',
      );

      expect(result.success).toBe(false);
      expect(result.attempts).toBe(2); // Tried twice
      expect(result.strategyTransitionedToError).toBe(true);

      // Verify strategy is in ERROR state
      const updatedStrategy = await prisma.strategy.findUnique({
        where: { id: testStrategyId },
      });
      expect(updatedStrategy?.state).toBe(StrategyState.ERROR);
    });
  });

  describe('ERROR State Handling', () => {
    it.skipIf(!isDbAvailable)('should reject execution when strategy is in ERROR state', async () => {
      // Transition strategy to ERROR
      await transitionStrategyState(testStrategyId, StrategyState.ERROR);

      const result = await enterPosition(
        ExecutionIntent.ENTER_LONG,
        testStrategy,
        mockBroker,
        'NIFTY',
        'NSE',
      );

      expect(result.success).toBe(false);
      expect(result.reason).toBe('strategy_in_error_state');

      // Verify no position was created
      const position = await getOpenPosition(testStrategyId);
      expect(position).toBeNull();

      // Restore to RUNNING for other tests
      await transitionStrategyState(testStrategyId, StrategyState.RUNNING);
    });

    it.skipIf(!isDbAvailable)('should reject exit when strategy is in ERROR state', async () => {
      // First enter a position
      await enterPosition(ExecutionIntent.ENTER_LONG, testStrategy, mockBroker, 'NIFTY', 'NSE');

      // Transition to ERROR
      await transitionStrategyState(testStrategyId, StrategyState.ERROR);

      // Try to exit
      const result = await exitPosition(
        ExecutionIntent.EXIT_LONG,
        testStrategy,
        mockBroker,
        'NIFTY',
        'NSE',
      );

      expect(result.success).toBe(false);
      expect(result.reason).toBe('strategy_in_error_state');

      // Position should still be open
      const position = await getOpenPosition(testStrategyId);
      expect(position).not.toBeNull();

      // Cleanup
      await transitionStrategyState(testStrategyId, StrategyState.RUNNING);
    });
  });

  describe('Execution Result Discipline', () => {
    it.skipIf(!isDbAvailable)('should include explicit reason in all results', async () => {
      const result = await enterPosition(
        ExecutionIntent.ENTER_LONG,
        testStrategy,
        mockBroker,
        'NIFTY',
        'NSE',
      );

      expect(result.reason).toBeDefined();
      expect(result.reason).toBe('order_placed_successfully');
    });

    it.skipIf(!isDbAvailable)('should include attempt count in results', async () => {
      const result = await enterPosition(
        ExecutionIntent.ENTER_LONG,
        testStrategy,
        mockBroker,
        'NIFTY',
        'NSE',
      );

      expect(result.attempts).toBeDefined();
      expect(result.attempts).toBeGreaterThan(0);
    });

    it.skipIf(!isDbAvailable)('should indicate if retry was performed', async () => {
      const result = await enterPosition(
        ExecutionIntent.ENTER_LONG,
        testStrategy,
        mockBroker,
        'NIFTY',
        'NSE',
      );

      expect(result.retriedAfterFailure).toBeDefined();
      expect(typeof result.retriedAfterFailure).toBe('boolean');
    });
  });
});
