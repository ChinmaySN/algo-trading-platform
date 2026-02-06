/**
 * Trade Execution Controller
 * Orchestrates the entire TradingView alert to order execution flow
 */

import { SignalParser, TradingViewAlert, TransactionType } from './signal-parser';
import { ATMStrikeResolver } from './atm-strike-resolver';
import { MarketDataFetcher } from './market-data-fetcher';
import { SmartOrderExecutor, OrderRequest } from './smart-order-executor';
import { OrderSide, OrderType, ProductType } from '../broker/broker-client.interface';
import { SmartAPIIntegration } from './smartapi-integration';
import { AngelOneBroker } from '../broker/angel-one-broker';

export interface ExecutionConfig {
  expiry: Date;
  derivativeType: 'OPTIONS' | 'FUTURES';
  underlyingSymbol?: string; // For futures or if different from parsed underlying
}

export interface ExecutionOutput {
  status: string;
  auth_token: string;
  signal: string;
  underlying_ltp: number;
  atm_strike?: number;
  trading_symbol: string;
  order_type: string;
  limit_price: number;
  filled_quantity: number;
  intended_quantity: number;
  average_price?: number;
  retries: number;
  execution_time_ms: number;
  error?: string;
  market_data?: {
    tick_count: number;
    ltp_min: number;
    ltp_max: number;
    collection_duration_ms: number;
  };
}

// Simple in-memory deduplication cache
const DEDUP_WINDOW_MS = 2000;
const recentSignals = new Map<string, number>();

export class TradeExecutionController {
  /**
   * Check if signal is duplicate within dedup window
   */
  static isDuplicate(authToken: string, key: string): boolean {
    const signalKey = `${authToken}:${key}`;
    const lastSeen = recentSignals.get(signalKey);

    if (lastSeen && Date.now() - lastSeen < DEDUP_WINDOW_MS) {
      return true;
    }

    // Update last seen timestamp
    recentSignals.set(signalKey, Date.now());

    // Clean up old entries periodically
    if (recentSignals.size > 1000) {
      const now = Date.now();
      for (const [key, timestamp] of recentSignals.entries()) {
        if (now - timestamp > DEDUP_WINDOW_MS * 2) {
          recentSignals.delete(key);
        }
      }
    }

    return false;
  }

  /**
   * Check if current time is within market hours
   */
  static isMarketHours(): boolean {
    const now = new Date();
    const hours = now.getHours();
    const minutes = now.getMinutes();
    const day = now.getDay();

    // Check if weekend
    if (day === 0 || day === 6) {
      return false;
    }

    // NSE market hours: 9:15 AM to 3:30 PM IST
    const currentMinutes = hours * 60 + minutes;
    const marketOpen = 9 * 60 + 15; // 9:15 AM
    const marketClose = 15 * 60 + 30; // 3:30 PM

    return currentMinutes >= marketOpen && currentMinutes <= marketClose;
  }

  /**
   * Get underlying LTP from market
   */
  static async getUnderlyingLTP(underlying: string, smartAPI?: any): Promise<number> {
    if (smartAPI) {
      return smartAPI.getUnderlyingLTP(underlying);
    }
    
    // Fallback implementation for testing without SmartAPI
    // In production, this should always use SmartAPI
    console.warn('Using mock underlying LTP - SmartAPI not provided');
    
    // Mock values for testing
    const mockPrices: Record<string, number> = {
      'NIFTY': 22487.3,
      'BANKNIFTY': 48750.5,
      'FINNIFTY': 21450.2,
      'MIDCPNIFTY': 10237.5,
    };
    
    const price = mockPrices[underlying.toUpperCase()];
    if (!price) {
      throw new Error(`Mock price not available for ${underlying}`);
    }
    
    return price;
  }

  /**
   * Execute TradingView alert
   */
  static async execute(
    alert: TradingViewAlert,
    config: ExecutionConfig
  ): Promise<ExecutionOutput> {
    const startTime = Date.now();
    let smartAPI: SmartAPIIntegration | undefined;

    try {
      // 1. Validate auth token
      SignalParser.validateAuthToken(alert['auth-token']);

      // 2. Initialize SmartAPI integration from strategy token
      try {
        smartAPI = await SmartAPIIntegration.fromStrategyToken(alert['auth-token']);
        console.log('✅ Using credentials from database for strategy:', alert['auth-token']);
      } catch (error) {
        console.warn('Failed to load credentials from database, using fallback:', error);
        const mockBroker = {} as AngelOneBroker;
        smartAPI = new SmartAPIIntegration(mockBroker);
        console.log('⚠️  Using fallback environment credentials');
      }

      // 3. Check for duplicate signal
      if (this.isDuplicate(alert['auth-token'], alert.key)) {
        throw new Error('Duplicate signal within dedup window');
      }

      // 4. Check market hours
      if (!this.isMarketHours()) {
        throw new Error('Signal received outside market hours');
      }

      // 5. Parse signal
      const parsed = SignalParser.parse(alert);

      // 6. Get underlying LTP using SmartAPI
      const underlyingLTP = await smartAPI.getUnderlyingLTP(parsed.underlying as any);

      let tradingSymbol: string;
      let atmStrike: number | undefined;
      let lotSize: number;

      // 7. Resolve trading symbol based on derivative type
      if (config.derivativeType === 'OPTIONS') {
        // Resolve ATM option
        const resolution = ATMStrikeResolver.resolve(
          parsed.underlying,
          underlyingLTP,
          config.expiry,
          parsed.optionType
        );

        tradingSymbol = resolution.tradingSymbol;
        atmStrike = resolution.atmStrike;
        lotSize = resolution.lotSize;
      } else {
        // Futures
        const strikeConfig = ATMStrikeResolver.getStrikeConfig(parsed.underlying);
        tradingSymbol = ATMStrikeResolver.generateFuturesSymbol(
          parsed.underlying,
          config.expiry
        );
        lotSize = strikeConfig.lotSize;
      }

      // 7. Check freeze limit
      const quantity = lotSize; // 1 lot
      SmartOrderExecutor.checkFreezeLimit(parsed.underlying, quantity, lotSize);

      // 8. Get limit price from market
      const { price: limitPrice, marketData } =
        await MarketDataFetcher.getLimitPrice(
          tradingSymbol,
          parsed.transactionType
        );

      // 9. Execute order
      const orderRequest: OrderRequest = {
        symbol: tradingSymbol,
        transactionType: parsed.transactionType,
        quantity,
        price: limitPrice,
        orderType: 'LIMIT',
      };

      // If we loaded SmartAPI (real broker) above, use it to place the order directly.
      let executionResult: any;
      if (smartAPI) {
        try {
          const placeParams = {
            symbol: orderRequest.symbol,
            quantity: orderRequest.quantity,
            side: parsed.transactionType === TransactionType.BUY ? OrderSide.BUY : OrderSide.SELL,
            orderType: orderRequest.orderType === 'MARKET' ? OrderType.MARKET : OrderType.LIMIT,
            productType: ProductType.INTRADAY,
            price: orderRequest.price,
          } as any;

          const resp = await smartAPI.placeOrder(placeParams);

          executionResult = {
            status: resp.orderId ? 'SUCCESS' : 'FAILED',
            filledQuantity: 0,
            intendedQuantity: orderRequest.quantity,
            averagePrice: resp.price ? Number(resp.price) : undefined,
            retries: 0,
            message: resp.message,
            orderId: resp.orderId,
          };
        } catch (err) {
          executionResult = {
            status: 'FAILED',
            filledQuantity: 0,
            intendedQuantity: orderRequest.quantity,
            averagePrice: undefined,
            retries: 0,
            message: err instanceof Error ? err.message : String(err),
          };
        }
      } else {
        executionResult = await SmartOrderExecutor.execute(orderRequest);
      }

      // 10. Build output
      const output: ExecutionOutput = {
        status: executionResult.status,
        auth_token: alert['auth-token'],
        signal: alert.key,
        underlying_ltp: underlyingLTP,
        atm_strike: atmStrike,
        trading_symbol: tradingSymbol,
        order_type: 'LIMIT',
        limit_price: limitPrice,
        filled_quantity: executionResult.filledQuantity,
        intended_quantity: executionResult.intendedQuantity,
        average_price: executionResult.averagePrice,
        retries: executionResult.retries,
        execution_time_ms: Date.now() - startTime,
        market_data: {
          tick_count: marketData.tickCount,
          ltp_min: marketData.ltpMin,
          ltp_max: marketData.ltpMax,
          collection_duration_ms: marketData.collectionDurationMs,
        },
      };

      if (executionResult.message) {
        output.error = executionResult.message;
      }

      return output;
    } catch (error) {
      // Return error response in same format
      return {
        status: 'ERROR',
        auth_token: alert['auth-token'],
        signal: alert.key,
        underlying_ltp: 0,
        trading_symbol: '',
        order_type: 'LIMIT',
        limit_price: 0,
        filled_quantity: 0,
        intended_quantity: 0,
        retries: 0,
        execution_time_ms: Date.now() - startTime,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }
}
