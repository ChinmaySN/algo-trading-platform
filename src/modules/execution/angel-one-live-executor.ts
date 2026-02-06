/**
 * AngelOne Live Executor (Stub)
 * 
 * Stub implementation of BrokerExecutor for AngelOne.
 * All methods throw NOT_IMPLEMENTED errors until real API integration.
 * 
 * This allows LIVE mode to compile and fail safely without
 * accidentally executing real trades.
 */

import { StrategyLegEntity } from '../strategy-leg/strategy-leg.entity';
import { BrokerExecutor, OrderStatus } from './broker-execution-interface';
import { AngelOneBroker, AngelOneBrokerCredentials } from '../broker/angel-one-broker';
import { PlaceOrderParams, OrderSide, OrderType, ProductType } from '../broker/broker-client.interface';
import { config } from '../../config/env';

/**
 * AngelOne live executor
 *
 * Wraps the existing `AngelOneBroker` client and exposes the BrokerExecutor
 * interface expected by the orchestrator. All real network calls are gated
 * by the `ENABLE_LIVE_TRADING` environment variable (default: false).
 */
export class AngelOneLiveExecutor implements BrokerExecutor {
  private client: AngelOneBroker;

  constructor(credentials?: AngelOneBrokerCredentials) {
    this.client = new AngelOneBroker(credentials as any);
  }

  private ensureLiveEnabled() {
    if (!config.enableLiveTrading) {
      throw new Error('Live trading disabled: set ENABLE_LIVE_TRADING=true to enable');
    }
  }

  private mapProductType(product: string): ProductType {
    return product === 'INTRADAY' ? ProductType.INTRADAY : ProductType.DELIVERY;
  }

  async placeEntryOrder(leg: StrategyLegEntity, price?: number): Promise<string> {
    this.ensureLiveEnabled();

    const params: PlaceOrderParams = {
      symbol: leg.symbol,
      quantity: leg.quantity,
      side: OrderSide.BUY,
      orderType: price ? OrderType.LIMIT : OrderType.MARKET,
      productType: this.mapProductType(leg.productType),
      price,
    };

    const resp = await this.client.placeOrder(params);
    return resp.orderId;
  }

  async placeExitOrder(leg: StrategyLegEntity, price?: number): Promise<string> {
    this.ensureLiveEnabled();

    const params: PlaceOrderParams = {
      symbol: leg.symbol,
      quantity: leg.quantity,
      side: OrderSide.SELL,
      orderType: price ? OrderType.LIMIT : OrderType.MARKET,
      productType: this.mapProductType(leg.productType),
      price,
    };

    const resp = await this.client.placeOrder(params);
    return resp.orderId;
  }

  async fetchOrderStatus(brokerOrderId: string): Promise<OrderStatus> {
    this.ensureLiveEnabled();

    const resp = await this.client.getOrderStatus(brokerOrderId as any);
    const s = (resp.status || '').toString().toUpperCase();

    if (s.includes('FILLED') || s.includes('EXECUTED') || s.includes('COMPLETE')) {
      return 'SUCCESS';
    }

    if (s.includes('REJECT') || s.includes('CANCEL') || s.includes('FAIL')) {
      return 'FAILED';
    }

    // Order still pending or unknown status - surface as an error so caller can decide
    throw new Error(`Order not completed yet: status=${resp.status}`);
  }

  async fetchFillPrice(brokerOrderId: string): Promise<number> {
    this.ensureLiveEnabled();

    const resp = await this.client.getOrderStatus(brokerOrderId as any);
    if (resp.executionPrice !== undefined && resp.executionPrice !== null) {
      return resp.executionPrice as number;
    }

    // Try averageprice or price fields
    const possible = (resp as any).averageprice || (resp as any).price || (resp as any).filledPrice;
    if (possible) return Number(possible);

    throw new Error(`Fill price unavailable for order ${brokerOrderId}`);
  }
}
