/**
 * Broker Execution Interface
 * 
 * Broker-agnostic interface for LIVE order execution.
 * All broker adapters (AngelOne, Zerodha, etc.) must implement this interface.
 * 
 * This abstraction allows the execution orchestrator to remain
 * broker-agnostic while supporting multiple broker backends.
 */

import { StrategyLegEntity } from '../strategy-leg/strategy-leg.entity';

/**
 * Order execution status returned by broker
 */
export type OrderStatus = 'SUCCESS' | 'FAILED';

/**
 * Broker execution adapter interface
 * 
 * All broker implementations must implement these methods.
 * The orchestrator calls these methods for LIVE execution.
 */
export interface BrokerExecutor {
  /**
   * Place ENTRY order with broker
   * 
   * @param leg Strategy leg entity to execute
   * @param price Optional limit price (market order if not provided)
   * @returns Broker order ID
   * @throws Error if order placement fails
   */
  placeEntryOrder(leg: StrategyLegEntity, price?: number): Promise<string>;

  /**
   * Place EXIT order with broker
   * 
   * @param leg Strategy leg entity to execute
   * @param price Optional limit price (market order if not provided)
   * @returns Broker order ID
   * @throws Error if order placement fails
   */
  placeExitOrder(leg: StrategyLegEntity, price?: number): Promise<string>;

  /**
   * Fetch order execution status from broker
   * 
   * @param brokerOrderId Order ID returned by placeEntryOrder/placeExitOrder
   * @returns Order status (SUCCESS or FAILED)
   * @throws Error if status fetch fails
   */
  fetchOrderStatus(brokerOrderId: string): Promise<OrderStatus>;

  /**
   * Fetch fill price from broker for executed order
   * 
   * @param brokerOrderId Order ID returned by placeEntryOrder/placeExitOrder
   * @returns Actual fill price
   * @throws Error if order was not filled or price fetch fails
   */
  fetchFillPrice(brokerOrderId: string): Promise<number>;
}
