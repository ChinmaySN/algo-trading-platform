/**
 * Market Data Fetcher Module
 * Fetches LTP from Angel One SmartAPI with tick collection logic
 */

import { TransactionType } from './signal-parser';

export interface TickData {
  ltp: number;
  timestamp: number;
}

export interface MarketPrice {
  selectedPrice: number;
  ltpMin: number;
  ltpMax: number;
  tickCount: number;
  collectionDurationMs: number;
}

const TICK_COLLECTION_WINDOW_MS = 300;
const NFO_TICK_SIZE = 0.05;

export class MarketDataFetcher {
  /**
   * Collect LTP ticks for specified duration
   * In a real implementation, this would subscribe to WebSocket feed
   */
  static async collectTicks(
    _symbol: string,
    _durationMs: number = TICK_COLLECTION_WINDOW_MS
  ): Promise<TickData[]> {
    // TODO: Implement actual WebSocket subscription to Angel One SmartAPI
    // This is a placeholder that should be replaced with real market data feed
    
    // For now, simulate tick collection
    const ticks: TickData[] = [];
    // const _startTime = Date.now();
    
    // In production, this would be:
    // 1. Subscribe to WebSocket feed for symbol
    // 2. Collect ticks for durationMs
    // 3. Return collected ticks
    
    // Placeholder: Simulate receiving ticks
    // This should be replaced with actual SmartAPI WebSocket integration
    
    return ticks;
  }

  /**
   * Get current LTP from cache or API
   */
  static async getCurrentLTP(_symbol: string): Promise<number> {
    // TODO: Implement actual API call to Angel One SmartAPI
    // This should call the LTP endpoint or use cached data
    
    throw new Error(
      'getCurrentLTP must be implemented with actual SmartAPI integration'
    );
  }

  /**
   * Select best price from collected ticks based on transaction type
   * BUY → use minimum LTP (best price for buyer)
   * SELL → use maximum LTP (best price for seller)
   */
  static selectBestPrice(
    ticks: TickData[],
    transactionType: TransactionType,
    fallbackLTP?: number
  ): MarketPrice {
    // If no ticks collected, use fallback
    if (ticks.length === 0) {
      if (!fallbackLTP) {
        throw new Error('No ticks collected and no fallback LTP available');
      }
      
      return {
        selectedPrice: fallbackLTP,
        ltpMin: fallbackLTP,
        ltpMax: fallbackLTP,
        tickCount: 0,
        collectionDurationMs: 0,
      };
    }

    const ltps = ticks.map((t) => t.ltp);
    const ltpMin = Math.min(...ltps);
    const ltpMax = Math.max(...ltps);

    const selectedPrice =
      transactionType === TransactionType.BUY ? ltpMin : ltpMax;

    const collectionDurationMs =
      ticks[ticks.length - 1].timestamp - ticks[0].timestamp;

    return {
      selectedPrice,
      ltpMin,
      ltpMax,
      tickCount: ticks.length,
      collectionDurationMs,
    };
  }

  /**
   * Round price according to tick size
   * BUY → round up (favor execution)
   * SELL → round down (favor execution)
   */
  static roundToTickSize(
    price: number,
    transactionType: TransactionType,
    tickSize: number = NFO_TICK_SIZE
  ): number {
    if (transactionType === TransactionType.BUY) {
      // Round up for BUY
      const rounded = Math.ceil(price / tickSize) * tickSize;
      // Fix floating point precision issues
      return Math.round(rounded * 100) / 100;
    } else {
      // Round down for SELL
      const rounded = Math.floor(price / tickSize) * tickSize;
      // Fix floating point precision issues
      return Math.round(rounded * 100) / 100;
    }
  }

  /**
   * Get limit price for order
   * Collects ticks, selects best price, and rounds to tick size
   */
  static async getLimitPrice(
    symbol: string,
    transactionType: TransactionType
  ): Promise<{ price: number; marketData: MarketPrice }> {
    let ticks: TickData[] = [];
    let fallbackLTP: number | undefined;

    try {
      // Try to collect ticks
      ticks = await this.collectTicks(symbol, TICK_COLLECTION_WINDOW_MS);
    } catch (error) {
      console.warn('Failed to collect ticks, using fallback LTP', error);
    }

    // If no ticks, get current LTP as fallback
    if (ticks.length === 0) {
      try {
        fallbackLTP = await this.getCurrentLTP(symbol);
      } catch (error) {
        throw new Error('Failed to fetch market data for symbol: ' + symbol);
      }
    }

    const marketData = this.selectBestPrice(ticks, transactionType, fallbackLTP);
    const price = this.roundToTickSize(
      marketData.selectedPrice,
      transactionType
    );

    return { price, marketData };
  }
}
