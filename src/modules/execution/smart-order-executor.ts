/**
 * Smart Order Executor Module
 * Handles order placement with partial fill handling and retry logic
 */

import { TransactionType } from '../webhook/signal-parser';

export interface OrderRequest {
  symbol: string;
  transactionType: TransactionType;
  quantity: number;
  price: number;
  orderType: 'LIMIT' | 'MARKET';
}

export interface OrderResponse {
  orderId: string;
  status: 'COMPLETE' | 'OPEN' | 'REJECTED' | 'CANCELLED';
  filledQuantity: number;
  averagePrice: number;
  message?: string;
}

export interface ExecutionResult {
  status:
    | 'SUCCESS'
    | 'SUCCESS_PARTIAL'
    | 'FAILED'
    | 'REJECTED'
    | 'TIMEOUT'
    | 'CANCELLED';
  orderId?: string;
  filledQuantity: number;
  intendedQuantity: number;
  averagePrice?: number;
  retries: number;
  executionTimeMs: number;
  message?: string;
}

const RETRY_TIMEOUT_MS = 9000; // 9 seconds total
const RETRY_INTERVAL_MS = 500; // Check every 500ms

export class SmartOrderExecutor {
  /**
   * Check if quantity exceeds freeze limit
   */
  static checkFreezeLimit(
    underlying: string,
    quantity: number,
    lotSize: number
  ): void {
    // Freeze limits for NSE F&O
    const FREEZE_LIMITS: Record<string, number> = {
      NIFTY: 1800, // lots
      BANKNIFTY: 900, // lots
      FINNIFTY: 1800, // lots
      MIDCPNIFTY: 1800, // lots
    };

    const freezeLimit = FREEZE_LIMITS[underlying.toUpperCase()];
    if (freezeLimit) {
      const lots = quantity / lotSize;
      if (lots > freezeLimit) {
        throw new Error(
          `Quantity exceeds freeze limit. Requested: ${lots} lots, Limit: ${freezeLimit} lots`
        );
      }
    }
  }

  /**
   * Place order via Angel One SmartAPI
   */
  static async placeOrder(
    _request: OrderRequest
  ): Promise<OrderResponse> {
    // TODO: Implement actual Angel One SmartAPI order placement
    // This should call the order placement endpoint
    
    throw new Error(
      'placeOrder must be implemented with actual SmartAPI integration'
    );
  }

  /**
   * Get order status
   */
  static async getOrderStatus(_orderId: string): Promise<OrderResponse> {
    // TODO: Implement actual Angel One SmartAPI order status check
    
    throw new Error(
      'getOrderStatus must be implemented with actual SmartAPI integration'
    );
  }

  /**
   * Cancel order
   */
  static async cancelOrder(_orderId: string): Promise<void> {
    // TODO: Implement actual Angel One SmartAPI order cancellation
    
    throw new Error(
      'cancelOrder must be implemented with actual SmartAPI integration'
    );
  }

  /**
   * Execute order with partial fill handling and retry logic
   */
  static async execute(request: OrderRequest): Promise<ExecutionResult> {
    const startTime = Date.now();
    let retries = 0;
    let totalFilledQuantity = 0;
    let remainingQuantity = request.quantity;
    let lastOrderId: string | undefined;
    let totalFilledValue = 0;

    try {
      // Place initial order
      retries++;
      const initialOrder = await this.placeOrder(request);
      lastOrderId = initialOrder.orderId;

      if (initialOrder.status === 'REJECTED') {
        return {
          status: 'REJECTED',
          orderId: initialOrder.orderId,
          filledQuantity: 0,
          intendedQuantity: request.quantity,
          retries,
          executionTimeMs: Date.now() - startTime,
          message: initialOrder.message,
        };
      }

      // Check if completely filled immediately
      if (initialOrder.status === 'COMPLETE') {
        return {
          status: 'SUCCESS',
          orderId: initialOrder.orderId,
          filledQuantity: initialOrder.filledQuantity,
          intendedQuantity: request.quantity,
          averagePrice: initialOrder.averagePrice,
          retries,
          executionTimeMs: Date.now() - startTime,
        };
      }

      // Handle partial fills with retry logic
      const retryDeadline = startTime + RETRY_TIMEOUT_MS;

      while (Date.now() < retryDeadline) {
        // Wait before checking status
        await new Promise((resolve) => setTimeout(resolve, RETRY_INTERVAL_MS));

        // Check order status
        const status = await this.getOrderStatus(lastOrderId);

        if (status.status === 'COMPLETE') {
          totalFilledQuantity += status.filledQuantity;
          totalFilledValue += status.filledQuantity * status.averagePrice;

          return {
            status: 'SUCCESS',
            orderId: lastOrderId,
            filledQuantity: totalFilledQuantity,
            intendedQuantity: request.quantity,
            averagePrice: totalFilledValue / totalFilledQuantity,
            retries,
            executionTimeMs: Date.now() - startTime,
          };
        }

        if (status.status === 'OPEN' && status.filledQuantity > 0) {
          // Partial fill detected
          totalFilledQuantity += status.filledQuantity;
          totalFilledValue += status.filledQuantity * status.averagePrice;
          remainingQuantity -= status.filledQuantity;

          // Cancel unfilled quantity
          await this.cancelOrder(lastOrderId);

          // Retry remaining quantity if time permits
          if (remainingQuantity > 0 && Date.now() < retryDeadline) {
            retries++;
            const retryOrder = await this.placeOrder({
              ...request,
              quantity: remainingQuantity,
            });
            lastOrderId = retryOrder.orderId;

            if (retryOrder.status === 'COMPLETE') {
              totalFilledQuantity += retryOrder.filledQuantity;
              totalFilledValue +=
                retryOrder.filledQuantity * retryOrder.averagePrice;

              return {
                status: 'SUCCESS',
                orderId: lastOrderId,
                filledQuantity: totalFilledQuantity,
                intendedQuantity: request.quantity,
                averagePrice: totalFilledValue / totalFilledQuantity,
                retries,
                executionTimeMs: Date.now() - startTime,
              };
            }
          }
        }
      }

      // Timeout reached - cancel any remaining open orders
      if (lastOrderId) {
        try {
          await this.cancelOrder(lastOrderId);
        } catch (error) {
          console.warn('Failed to cancel order on timeout', error);
        }
      }

      // Return partial success if any quantity was filled
      if (totalFilledQuantity > 0) {
        return {
          status: 'SUCCESS_PARTIAL',
          orderId: lastOrderId,
          filledQuantity: totalFilledQuantity,
          intendedQuantity: request.quantity,
          averagePrice: totalFilledValue / totalFilledQuantity,
          retries,
          executionTimeMs: Date.now() - startTime,
          message: `Partially filled: ${totalFilledQuantity}/${request.quantity}`,
        };
      }

      return {
        status: 'TIMEOUT',
        orderId: lastOrderId,
        filledQuantity: 0,
        intendedQuantity: request.quantity,
        retries,
        executionTimeMs: Date.now() - startTime,
        message: 'Order timeout with no fills',
      };
    } catch (error) {
      return {
        status: 'FAILED',
        orderId: lastOrderId,
        filledQuantity: totalFilledQuantity,
        intendedQuantity: request.quantity,
        retries,
        executionTimeMs: Date.now() - startTime,
        message: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }
}
