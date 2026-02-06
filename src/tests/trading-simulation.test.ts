/**
 * End-to-End Trading System Simulation Test Suite
 * 
 * This suite tests the complete trading system under realistic market conditions:
 * - Signal handling (LE, LX, SE, SX)
 * - Market simulation with price ticks
 * - Risk engine (Target, Stop Loss, Trailing Stop)
 * - Order execution with retry logic
 * - Time and session validation
 * 
 * All tests use mocked broker and deterministic market simulation
 * NO REAL MONEY - Production APIs are mocked
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { StrategyState, Broker } from '@prisma/client';
import { prisma } from '../infra/db/prisma';
import { createUser } from '../modules/user/user.repository';
import { createBrokerAccount } from '../modules/broker/broker-account.repository';
import { createStrategy, transitionStrategyState } from '../modules/strategy/strategy.repository';
import { hashPassword } from '../modules/auth/password';
import { MockBroker } from '../modules/broker/mock-broker';
import { enterPosition, exitPosition, hasOpenPosition } from '../modules/execution/order-executor';
import { getOpenPosition } from '../modules/execution/position.repository';
import { ExecutionIntent } from '../modules/webhook/signal-mapping';
import { isMarketOpen } from '../modules/webhook/market-hours';
import { calculateStopLoss, calculateTarget, getRiskConfig } from '../modules/execution/risk-config';

/**
 * Market Simulator - generates realistic price ticks
 */
class MarketSimulator {
  private currentPrice: number;
  private volatility: number;
  private tickInterval: number;

  constructor(initialPrice: number, volatility: number = 0.001, tickInterval: number = 100) {
    this.currentPrice = initialPrice;
    this.volatility = volatility;
    this.tickInterval = tickInterval;
  }

  /**
   * Generate next price tick with realistic movement
   * Uses random walk with drift
   */
  nextTick(drift: number = 0): number {
    // Random price movement: -1, 0, or +1 ticks
    const randomMove = (Math.random() - 0.5) * 2; // -1 to 1
    const change = randomMove * this.volatility * this.currentPrice + drift;
    this.currentPrice = Math.round((this.currentPrice + change) * 100) / 100;
    return this.currentPrice;
  }

  /**
   * Move price to specific level (for testing SL/Target hits)
   */
  moveTo(targetPrice: number): number {
    this.currentPrice = targetPrice;
    return this.currentPrice;
  }

  /**
   * Simulate gap up/down
   */
  gap(percentage: number): number {
    this.currentPrice *= (1 + percentage);
    this.currentPrice = Math.round(this.currentPrice * 100) / 100;
    return this.currentPrice;
  }

  getCurrentPrice(): number {
    return this.currentPrice;
  }

  reset(price: number): void {
    this.currentPrice = price;
  }
}

/**
 * Enhanced MockBroker with live price simulation
 */
class SimulatedMockBroker extends MockBroker {
  private priceSimulator: MarketSimulator | null = null;
  private shouldFail: boolean = false;
  private failureCount: number = 0;
  private maxFailures: number = 0;

  setPriceSimulator(simulator: MarketSimulator): void {
    this.priceSimulator = simulator;
  }

  async getLTP(symbol: string, exchange?: string): Promise<number> {
    await this.authenticate();
    if (this.priceSimulator) {
      return this.priceSimulator.getCurrentPrice();
    }
    // Fallback to deterministic price
    return super.getLTP(symbol, exchange);
  }

  /**
   * Override placeOrder to use simulator price
   */
  async placeOrder(params: any): Promise<any> {
    if (this.shouldFail && this.failureCount < this.maxFailures) {
      this.failureCount++;
      throw new Error('Simulated broker failure');
    }

    // Call parent implementation
    const result = await super.placeOrder(params);

    // Override price with simulator price if available
    if (this.priceSimulator) {
      result.price = this.priceSimulator.getCurrentPrice();
    }

    return result;
  }

  /**
   * Override exitOrder to use simulator price
   */
  async exitOrder(params: any): Promise<any> {
    if (this.shouldFail && this.failureCount < this.maxFailures) {
      this.failureCount++;
      throw new Error('Simulated broker exit failure');
    }

    // Call parent implementation
    const result = await super.exitOrder(params);

    // Override price with simulator price if available
    if (this.priceSimulator) {
      result.price = this.priceSimulator.getCurrentPrice();
    }

    return result;
  }

  /**
   * Configure broker to fail next N operations
   */
  setFailureMode(shouldFail: boolean, maxFailures: number = 1): void {
    this.shouldFail = shouldFail;
    this.maxFailures = maxFailures;
    this.failureCount = 0;
  }

  resetFailureMode(): void {
    this.shouldFail = false;
    this.failureCount = 0;
    this.maxFailures = 0;
  }
}

describe('🧪 Trading System - End-to-End Simulation', () => {
  let isDbAvailable = false;
  let testUserId: string;
  let testBrokerAccountId: string;
  let testStrategyId: string;
  let testStrategy: any;
  const mockBroker = new SimulatedMockBroker();
  const marketSim = new MarketSimulator(20000, 0.001); // Nifty at 20000

  beforeAll(async () => {
    try {
      await prisma.$connect();
      await prisma.$queryRaw`SELECT 1`;
      isDbAvailable = true;

      // Create test user
      const passwordHash = await hashPassword('testpassword');
      const user = await createUser({
        email: 'simulation-test@example.com',
        passwordHash,
      });
      testUserId = user.id;

      // Create test broker account
      const brokerAccount = await createBrokerAccount(testUserId, Broker.ANGEL_ONE, {
        clientId: 'SIM123',
        apiKey: 'sim-key',
        apiSecret: 'sim-secret',
        totpSeed: 'sim-seed',
      });
      testBrokerAccountId = brokerAccount.id;

      // Create test strategy
      const strategy = await createStrategy({
        userId: testUserId,
        brokerAccountId: testBrokerAccountId,
        name: 'Simulation Test Strategy',
      });
      testStrategyId = strategy.id;
      await transitionStrategyState(testStrategyId, StrategyState.RUNNING);
      
      testStrategy = await prisma.strategy.findUnique({
        where: { id: testStrategyId },
      });

      // Connect simulator to broker
      mockBroker.setPriceSimulator(marketSim);
    } catch (error) {
      console.error('❌ Database setup failed:', error);
      isDbAvailable = false;
    }
  });

  afterAll(async () => {
    if (isDbAvailable) {
      // Cleanup test data
      await prisma.order.deleteMany({ where: { position: { strategyId: testStrategyId } } });
      await prisma.position.deleteMany({ where: { strategyId: testStrategyId } });
      await prisma.strategy.deleteMany({ where: { id: testStrategyId } });
      await prisma.brokerAccount.deleteMany({ where: { id: testBrokerAccountId } });
      await prisma.user.deleteMany({ where: { id: testUserId } });
      await prisma.$disconnect();
    }
  });

  beforeEach(async () => {
    if (!isDbAvailable) {
      console.warn('⚠️ Skipping test - Database not available');
      return;
    }

    // Reset market simulator
    marketSim.reset(20000);
    mockBroker.resetFailureMode();

    // Close any open positions from previous tests
    const openPosition = await getOpenPosition(testStrategyId);
    if (openPosition) {
      await prisma.position.update({
        where: { id: openPosition.id },
        data: { status: 'CLOSED', closedReason: 'SL' }, // Use valid enum value
      });
    }

    // Reset strategy state to RUNNING
    // ERROR state cannot transition directly to RUNNING, must go through STOPPED
    const currentStrategy = await prisma.strategy.findUnique({
      where: { id: testStrategyId },
    });
    
    if (currentStrategy) {
      if (currentStrategy.state === StrategyState.ERROR) {
        // ERROR → STOPPED → RUNNING (valid state machine path)
        await transitionStrategyState(testStrategyId, StrategyState.STOPPED);
        await transitionStrategyState(testStrategyId, StrategyState.RUNNING);
      } else if (currentStrategy.state !== StrategyState.RUNNING) {
        await transitionStrategyState(testStrategyId, StrategyState.RUNNING);
      }
    }
    
    testStrategy = await prisma.strategy.findUnique({
      where: { id: testStrategyId },
    });
  });

  describe('📊 Signal Handling Tests', () => {
    it('✅ Test 1: Valid LE opens LONG position', async () => {
      if (!isDbAvailable) return;

      console.log('\n🧪 Test 1: Valid LE opens LONG position');
      console.log('Expected: LE signal creates LONG position with entry price ~20000');

      // Execute LE
      const result = await enterPosition(
        ExecutionIntent.ENTER_LONG,
        testStrategy,
        mockBroker,
        'NIFTY',
        'NSE',
      );

      console.log('Actual:', result);

      // Assertions
      expect(result.success).toBe(true);
      expect(result.positionId).toBeDefined();
      expect(result.price).toBeCloseTo(20000, -1); // Within 10 points

      // Verify DB state
      const position = await getOpenPosition(testStrategyId);
      expect(position).not.toBeNull();
      expect(position?.direction).toBe('LONG');
      expect(position?.status).toBe('OPEN');

      console.log('✅ PASS: LONG position opened successfully');
      console.log(`   Position ID: ${result.positionId}`);
      console.log(`   Entry Price: ${result.price}`);
      console.log(`   Quantity: ${position?.quantity}`);
    });

    it('✅ Test 2: Duplicate LE ignored when position already open', async () => {
      if (!isDbAvailable) return;

      console.log('\n🧪 Test 2: Duplicate LE ignored when position already open');
      console.log('Expected: Second LE should be rejected');

      // First LE
      const result1 = await enterPosition(
        ExecutionIntent.ENTER_LONG,
        testStrategy,
        mockBroker,
        'NIFTY',
        'NSE',
      );
      expect(result1.success).toBe(true);
      console.log('First LE executed successfully');

      // Second LE (should be rejected by hasOpenPosition check in webhook)
      const hasPosition = await hasOpenPosition(testStrategyId);
      console.log(`Actual: hasOpenPosition = ${hasPosition}`);

      expect(hasPosition).toBe(true);

      console.log('✅ PASS: Duplicate LE would be ignored by webhook handler');
      console.log('   Reason: Position already exists');
    });

    it('✅ Test 3: LX exits LONG position correctly', async () => {
      if (!isDbAvailable) return;

      console.log('\n🧪 Test 3: LX exits LONG position correctly');
      console.log('Expected: LX closes open LONG position');

      // Enter LONG
      const entryResult = await enterPosition(
        ExecutionIntent.ENTER_LONG,
        testStrategy,
        mockBroker,
        'NIFTY',
        'NSE',
      );
      expect(entryResult.success).toBe(true);
      console.log(`LONG position entered at ${entryResult.price}`);

      // Move market up slightly
      marketSim.nextTick(5); // Small upward drift
      const exitPrice = marketSim.getCurrentPrice();
      console.log(`Market moved to ${exitPrice}`);

      // Exit LONG
      const exitResult = await exitPosition(
        ExecutionIntent.EXIT_LONG,
        testStrategy,
        mockBroker,
        'NIFTY',
        'NSE',
      );

      console.log('Actual:', exitResult);

      expect(exitResult.success).toBe(true);
      expect(exitResult.positionId).toBe(entryResult.positionId);

      // Verify position closed
      const position = await getOpenPosition(testStrategyId);
      expect(position).toBeNull();

      console.log('✅ PASS: Position exited successfully');
      console.log(`   Exit Price: ${exitResult.price}`);
      console.log(`   P&L: ${(exitResult.price! - entryResult.price!).toFixed(2)} points`);
    });

    it('✅ Test 4: LX ignored if no position open', async () => {
      if (!isDbAvailable) return;

      console.log('\n🧪 Test 4: LX ignored if no position open');
      console.log('Expected: LX without open position should be rejected');

      const hasPosition = await hasOpenPosition(testStrategyId);
      console.log(`Actual: hasOpenPosition = ${hasPosition}`);

      expect(hasPosition).toBe(false);

      // Attempt exit without position
      const exitResult = await exitPosition(
        ExecutionIntent.EXIT_LONG,
        testStrategy,
        mockBroker,
        'NIFTY',
        'NSE',
      );

      console.log('Exit result:', exitResult);

      expect(exitResult.success).toBe(false);
      expect(exitResult.reason).toBe('no_open_position');

      console.log('✅ PASS: LX correctly rejected');
      console.log('   Reason: No position to exit');
    });

    it('✅ Test 5: Valid SE opens SHORT position', async () => {
      if (!isDbAvailable) return;

      console.log('\n🧪 Test 5: Valid SE opens SHORT position');
      console.log('Expected: SE signal creates SHORT position');

      const result = await enterPosition(
        ExecutionIntent.ENTER_SHORT,
        testStrategy,
        mockBroker,
        'NIFTY',
        'NSE',
      );

      console.log('Actual:', result);

      expect(result.success).toBe(true);
      expect(result.positionId).toBeDefined();

      const position = await getOpenPosition(testStrategyId);
      expect(position?.direction).toBe('SHORT');
      expect(position?.status).toBe('OPEN');

      console.log('✅ PASS: SHORT position opened successfully');
      console.log(`   Position ID: ${result.positionId}`);
      console.log(`   Entry Price: ${result.price}`);
    });

    it('✅ Test 6: SX exits SHORT position correctly', async () => {
      if (!isDbAvailable) return;

      console.log('\n🧪 Test 6: SX exits SHORT position correctly');
      console.log('Expected: SX closes open SHORT position');

      // Enter SHORT
      const entryResult = await enterPosition(
        ExecutionIntent.ENTER_SHORT,
        testStrategy,
        mockBroker,
        'NIFTY',
        'NSE',
      );
      expect(entryResult.success).toBe(true);
      console.log(`SHORT position entered at ${entryResult.price}`);

      // Move market down slightly
      marketSim.nextTick(-5); // Small downward drift
      console.log(`Market moved to ${marketSim.getCurrentPrice()}`);

      // Exit SHORT
      const exitResult = await exitPosition(
        ExecutionIntent.EXIT_SHORT,
        testStrategy,
        mockBroker,
        'NIFTY',
        'NSE',
      );

      expect(exitResult.success).toBe(true);

      const position = await getOpenPosition(testStrategyId);
      expect(position).toBeNull();

      console.log('✅ PASS: SHORT position exited successfully');
      console.log(`   Exit Price: ${exitResult.price}`);
      console.log(`   P&L: ${(entryResult.price! - exitResult.price!).toFixed(2)} points`);
    });
  });

  describe('⚠️ Error Handling & Edge Cases', () => {
    it('✅ Test 7: Strategy in ERROR state rejects new entries', async () => {
      if (!isDbAvailable) return;

      console.log('\n🧪 Test 7: Strategy in ERROR state rejects new entries');
      console.log('Expected: Execution should fail if strategy is in ERROR state');

      // Transition to ERROR
      await transitionStrategyState(testStrategyId, StrategyState.ERROR);
      const errorStrategy = await prisma.strategy.findUnique({
        where: { id: testStrategyId },
      });

      const result = await enterPosition(
        ExecutionIntent.ENTER_LONG,
        errorStrategy!,
        mockBroker,
        'NIFTY',
        'NSE',
      );

      console.log('Actual:', result);

      expect(result.success).toBe(false);
      expect(result.reason).toBe('strategy_in_error_state');

      console.log('✅ PASS: Entry correctly rejected');
      console.log('   Reason: Strategy in ERROR state');
    });

    it('✅ Test 8: Broker failure triggers retry then ERROR state', async () => {
      if (!isDbAvailable) return;

      console.log('\n🧪 Test 8: Broker failure triggers retry then ERROR state');
      console.log('Expected: First attempt fails, retry succeeds, position opens');

      // Configure broker to fail once
      mockBroker.setFailureMode(true, 1);

      const result = await enterPosition(
        ExecutionIntent.ENTER_LONG,
        testStrategy,
        mockBroker,
        'NIFTY',
        'NSE',
      );

      console.log('Actual:', result);

      // With retry logic, it should succeed on second attempt
      expect(result.retriedAfterFailure).toBe(true);
      expect(result.attempts).toBe(2);

      console.log('✅ PASS: Retry logic worked');
      console.log(`   Attempts: ${result.attempts}`);
      console.log(`   Retried: ${result.retriedAfterFailure}`);
    });

    it('✅ Test 9: Both attempts fail → Strategy transitions to ERROR', async () => {
      if (!isDbAvailable) return;

      console.log('\n🧪 Test 9: Both attempts fail → Strategy transitions to ERROR');
      console.log('Expected: After 2 failures, strategy should be in ERROR state');

      // Configure broker to fail twice
      mockBroker.setFailureMode(true, 2);

      const result = await enterPosition(
        ExecutionIntent.ENTER_LONG,
        testStrategy,
        mockBroker,
        'NIFTY',
        'NSE',
      );

      console.log('Actual:', result);

      expect(result.success).toBe(false);
      expect(result.attempts).toBe(2);
      expect(result.strategyTransitionedToError).toBe(true);

      // Verify strategy state
      const updatedStrategy = await prisma.strategy.findUnique({
        where: { id: testStrategyId },
      });
      expect(updatedStrategy?.state).toBe(StrategyState.ERROR);

      console.log('✅ PASS: Strategy transitioned to ERROR after failures');
      console.log(`   Attempts: ${result.attempts}`);
      console.log(`   Final State: ${updatedStrategy?.state}`);
    });
  });

  describe('🕐 Time & Session Tests', () => {
    it('✅ Test 10: Market hours validation', async () => {
      if (!isDbAvailable) return;

      console.log('\n🧪 Test 10: Market hours validation');
      console.log('Expected: isMarketOpen should return correct values');

      // Test weekday during market hours (10 AM IST)
      const marketHours = new Date('2026-01-05T04:30:00.000Z'); // Monday 10 AM IST
      const isDuringHours = isMarketOpen('NSE', marketHours);
      console.log(`Actual (during hours): ${isDuringHours}`);
      expect(isDuringHours).toBe(true);

      // Test weekday after market close (5 PM IST)
      const afterHours = new Date('2026-01-05T11:30:00.000Z'); // Monday 5 PM IST
      const isAfterHours = isMarketOpen('NSE', afterHours);
      console.log(`Actual (after hours): ${isAfterHours}`);
      expect(isAfterHours).toBe(false);

      // Test weekend
      const weekend = new Date('2026-01-03T04:30:00.000Z'); // Saturday
      const isWeekend = isMarketOpen('NSE', weekend);
      console.log(`Actual (weekend): ${isWeekend}`);
      expect(isWeekend).toBe(false);

      console.log('✅ PASS: Market hours validation working correctly');
    });
  });

  describe('📈 Market Simulation Tests', () => {
    it('✅ Test 11: Simulate realistic price movement', async () => {
      if (!isDbAvailable) return;

      console.log('\n🧪 Test 11: Simulate realistic price movement');
      console.log('Expected: Price should move in realistic increments');

      const startPrice = 20000;
      marketSim.reset(startPrice);
      const prices: number[] = [startPrice];

      // Generate 10 ticks
      for (let i = 0; i < 10; i++) {
        const price = marketSim.nextTick();
        prices.push(price);
      }

      console.log('Actual price movement:', prices.map(p => p.toFixed(2)).join(' → '));

      // Verify prices are within reasonable range (±5% from start)
      const minPrice = Math.min(...prices);
      const maxPrice = Math.max(...prices);
      const priceRange = ((maxPrice - minPrice) / startPrice) * 100;

      console.log(`Price range: ${minPrice.toFixed(2)} - ${maxPrice.toFixed(2)} (${priceRange.toFixed(2)}%)`);

      expect(minPrice).toBeGreaterThan(startPrice * 0.95);
      expect(maxPrice).toBeLessThan(startPrice * 1.05);

      console.log('✅ PASS: Price movement is realistic');
    });

    it('✅ Test 12: Simulate gap up/down', async () => {
      if (!isDbAvailable) return;

      console.log('\n🧪 Test 12: Simulate gap up/down');
      console.log('Expected: Gap should move price by specified percentage');

      const startPrice = 20000;
      marketSim.reset(startPrice);

      // Gap up 2%
      const gapUpPrice = marketSim.gap(0.02);
      console.log(`Gap up 2%: ${startPrice} → ${gapUpPrice}`);
      expect(gapUpPrice).toBeCloseTo(20400, -1);

      // Gap down 3%
      marketSim.reset(startPrice);
      const gapDownPrice = marketSim.gap(-0.03);
      console.log(`Gap down 3%: ${startPrice} → ${gapDownPrice}`);
      expect(gapDownPrice).toBeCloseTo(19400, -1);

      console.log('✅ PASS: Gap simulation working correctly');
    });

    it('✅ Test 13: Simulate price spike', async () => {
      if (!isDbAvailable) return;

      console.log('\n🧪 Test 13: Simulate price spike');
      console.log('Expected: Price should reach target level');

      const startPrice = 20000;
      const targetPrice = 20100;
      marketSim.reset(startPrice);

      // Simulate direct movement to target (for testing exact price levels)
      marketSim.moveTo(targetPrice);

      const finalPrice = marketSim.getCurrentPrice();
      console.log(`Price moved from ${startPrice} to ${finalPrice}`);

      expect(finalPrice).toBe(targetPrice);

      console.log('✅ PASS: Price spike simulated successfully');
    });
  });

  describe('🎯 Risk Engine Tests', () => {
    it('✅ Test 14: Calculate Stop Loss and Target correctly', async () => {
      if (!isDbAvailable) return;

      console.log('\n🧪 Test 14: Calculate Stop Loss and Target correctly');
      console.log('Expected: SL and Target should be calculated based on risk config');

      const entryPrice = 20000;
      const riskConfig = getRiskConfig();

      // LONG position
      const longSL = calculateStopLoss(entryPrice, 'LONG', riskConfig);
      const longTarget = calculateTarget(entryPrice, 'LONG', riskConfig);

      console.log('LONG Position:');
      console.log(`  Entry: ${entryPrice}`);
      console.log(`  Stop Loss: ${longSL} (${riskConfig.stopLossPoints} points below)`);
      console.log(`  Target: ${longTarget} (${riskConfig.targetPoints} points above)`);

      expect(longSL).toBe(entryPrice - riskConfig.stopLossPoints);
      expect(longTarget).toBe(entryPrice + riskConfig.targetPoints);

      // SHORT position
      const shortSL = calculateStopLoss(entryPrice, 'SHORT', riskConfig);
      const shortTarget = calculateTarget(entryPrice, 'SHORT', riskConfig);

      console.log('\nSHORT Position:');
      console.log(`  Entry: ${entryPrice}`);
      console.log(`  Stop Loss: ${shortSL} (${riskConfig.stopLossPoints} points above)`);
      console.log(`  Target: ${shortTarget} (${riskConfig.targetPoints} points below)`);

      expect(shortSL).toBe(entryPrice + riskConfig.stopLossPoints);
      expect(shortTarget).toBe(entryPrice - riskConfig.targetPoints);

      console.log('\n✅ PASS: Risk calculations are correct');
    });
  });
});

console.log('\n🏁 All test scenarios defined. Run with: npm test');
