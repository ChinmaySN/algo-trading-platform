import { Strategy, PositionDirection, ClosedReason, StrategyState } from '@prisma/client';
import { BrokerClient, OrderSide, OrderType, ProductType } from '../broker/broker-client.interface';
import { AngelOneBroker } from '../broker/angel-one-broker';
import {
  createPosition,
  getOpenPosition,
  closePosition,
  createOrder,
  updateOrderStatus,
} from './position.repository';
import { getRiskConfig } from './risk-config';
import { ExecutionIntent } from '../webhook/signal-mapping';
import { executeWithRetry } from './retry-policy';
import { transitionStrategyState } from '../strategy/strategy.repository';

/**
 * Execution result with explicit reason tracking
 */
export interface ExecutionResult {
  success: boolean;
  positionId?: string;
  orderId?: string;
  brokerOrderId?: string;
  price?: number;
  error?: string;
  reason?: string; // Explicit reason for failure/success
  attempts?: number; // Number of attempts made
  retriedAfterFailure?: boolean; // Whether retry was needed
  strategyTransitionedToError?: boolean; // Whether strategy was moved to ERROR
}

/**
 * Convert ExecutionIntent to PositionDirection
 */
function intentToDirection(intent: ExecutionIntent): PositionDirection {
  if (intent === ExecutionIntent.ENTER_LONG) {
    return PositionDirection.LONG;
  }
  if (intent === ExecutionIntent.ENTER_SHORT) {
    return PositionDirection.SHORT;
  }
  throw new Error(`Invalid entry intent: ${intent}`);
}

/**
 * Convert ClosedReason enum from ExecutionIntent
 */
function intentToClosedReason(intent: ExecutionIntent): ClosedReason {
  if (intent === ExecutionIntent.EXIT_LONG) {
    return ClosedReason.LX;
  }
  if (intent === ExecutionIntent.EXIT_SHORT) {
    return ClosedReason.SX;
  }
  throw new Error(`Invalid exit intent: ${intent}`);
}

/**
 * Enter a new position
 * Creates position record, places order via broker with retry, updates order status
 * On unrecoverable failure, transitions strategy to ERROR state
 */
export async function enterPosition(
  intent: ExecutionIntent,
  strategy: Strategy,
  brokerClient: BrokerClient,
  symbol: string,
  exchange: string = 'NSE',
): Promise<ExecutionResult> {
  // Reject execution if strategy is in ERROR state
  if (strategy.state === StrategyState.ERROR) {
    return {
      success: false,
      error: 'Strategy is in ERROR state',
      reason: 'strategy_in_error_state',
    };
  }

  try {
    // Get risk config with proper lot size for symbol/exchange
    const riskConfig = getRiskConfig(symbol, exchange);
    const direction = intentToDirection(intent);

    // Get current market price
    const ltp = await brokerClient.getLTP(symbol, exchange);

    // Create position record
    const position = await createPosition({
      strategyId: strategy.id,
      direction,
      entryPrice: ltp,
      quantity: riskConfig.quantity,
    });

    // Determine order side
    const orderSide = direction === PositionDirection.LONG ? OrderSide.BUY : OrderSide.SELL;

    // Create order record
    const order = await createOrder({
      positionId: position.id,
      symbol,
      side: orderSide,
      quantity: riskConfig.quantity,
    });

    // Place order via broker with retry
    const retryResult = await executeWithRetry(
      async () => {
        return await brokerClient.placeOrder({
          symbol,
          side: orderSide,
          quantity: riskConfig.quantity,
          orderType: OrderType.MARKET,
          productType: ProductType.INTRADAY,          exchange,          exchange,
        });
      },
      'placeOrder',
    );

    if (retryResult.success && retryResult.result) {
      // Order placed successfully
      await updateOrderStatus(order.id, {
        status: 'SUCCESS',
        brokerOrderId: retryResult.result.orderId,
        price: retryResult.result.price,
      });

      return {
        success: true,
        positionId: position.id,
        orderId: order.id,
        brokerOrderId: retryResult.result.orderId,
        price: retryResult.result.price,
        reason: 'order_placed_successfully',
        attempts: retryResult.attempts,
        retriedAfterFailure: retryResult.retriedAfterFailure,
      };
    } else {
      // Unrecoverable failure - both attempts failed
      const errorMessage = retryResult.error || 'Broker order failed';

      // Update order with failure
      await updateOrderStatus(order.id, {
        status: 'FAILED',
        errorMessage,
      });

      // Close position immediately (failed to enter)
      await closePosition(position.id, ClosedReason.SL);

      // Transition strategy to ERROR state
      try {
        await transitionStrategyState(strategy.id, StrategyState.ERROR);
      } catch (transitionError) {
        // Log but don't fail - we still want to return the execution failure
        console.error('Failed to transition strategy to ERROR:', transitionError);
      }

      return {
        success: false,
        positionId: position.id,
        orderId: order.id,
        error: errorMessage,
        reason: 'broker_order_failed_after_retry',
        attempts: retryResult.attempts,
        retriedAfterFailure: retryResult.retriedAfterFailure,
        strategyTransitionedToError: true,
      };
    }
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : 'Failed to enter position';
    
    // Transition strategy to ERROR on unexpected errors
    try {
      await transitionStrategyState(strategy.id, StrategyState.ERROR);
    } catch {
      // Ignore transition errors
    }

    return {
      success: false,
      error: errorMessage,
      reason: 'unexpected_error_in_enter_position',
      strategyTransitionedToError: true,
    };
  }
}

/**
 * Exit an existing position
 * Creates exit order, places via broker with retry, closes position
 * On unrecoverable failure, transitions strategy to ERROR state
 */
export async function exitPosition(
  intent: ExecutionIntent,
  strategy: Strategy,
  brokerClient: BrokerClient,
  symbol: string,
  exchange: string = 'NSE',
): Promise<ExecutionResult> {
  // Reject execution if strategy is in ERROR state
  if (strategy.state === StrategyState.ERROR) {
    return {
      success: false,
      error: 'Strategy is in ERROR state',
      reason: 'strategy_in_error_state',
    };
  }

  try {
    // Get open position
    const position = await getOpenPosition(strategy.id);
    if (!position) {
      return {
        success: false,
        error: 'No open position to exit',
        reason: 'no_open_position',
      };
    }

    // Determine order side (opposite of entry)
    const orderSide = position.direction === PositionDirection.LONG ? 'SELL' : 'BUY';

    // Create exit order record
    const order = await createOrder({
      positionId: position.id,
      symbol,
      side: orderSide,
      quantity: position.quantity,
    });

    // Place exit order via broker with retry
    const retryResult = await executeWithRetry(
      async () => {
        return await brokerClient.exitOrder({
          symbol,
          exchange,
          side: orderSide,
          quantity: position.quantity,
          productType: 'INTRADAY',
        });
      },
      'exitOrder',
    );

    if (retryResult.success && retryResult.result) {
      // Exit order placed successfully
      await updateOrderStatus(order.id, {
        status: 'SUCCESS',
        brokerOrderId: retryResult.result.orderId,
        price: retryResult.result.price,
      });

      // Close position
      const closedReason = intentToClosedReason(intent);
      await closePosition(position.id, closedReason);

      return {
        success: true,
        positionId: position.id,
        orderId: order.id,
        brokerOrderId: retryResult.result.orderId,
        price: retryResult.result.price,
        reason: 'exit_order_placed_successfully',
        attempts: retryResult.attempts,
        retriedAfterFailure: retryResult.retriedAfterFailure,
      };
    } else {
      // Unrecoverable failure - both attempts failed
      const errorMessage = retryResult.error || 'Broker exit order failed';

      // Update order with failure
      await updateOrderStatus(order.id, {
        status: 'FAILED',
        errorMessage,
      });

      // Transition strategy to ERROR state
      // Position remains OPEN for manual intervention
      try {
        await transitionStrategyState(strategy.id, StrategyState.ERROR);
      } catch (transitionError) {
        console.error('Failed to transition strategy to ERROR:', transitionError);
      }

      return {
        success: false,
        positionId: position.id,
        orderId: order.id,
        error: errorMessage,
        reason: 'broker_exit_order_failed_after_retry',
        attempts: retryResult.attempts,
        retriedAfterFailure: retryResult.retriedAfterFailure,
        strategyTransitionedToError: true,
      };
    }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Failed to exit position';
    
    // Transition strategy to ERROR on unexpected errors
    try {
      await transitionStrategyState(strategy.id, StrategyState.ERROR);
    } catch {
      // Ignore transition errors
    }

    return {
      success: false,
      error: errorMessage,
      reason: 'unexpected_error_in_exit_position',
      strategyTransitionedToError: true,
    };
  }
}

/**
 * Check if strategy has an open position (DB-backed check)
 */
export async function hasOpenPosition(strategyId: string): Promise<boolean> {
  const position = await getOpenPosition(strategyId);
  return position !== null;
}
