/**
 * ATM Strike Resolver Module
 * Resolves nearest ATM strike for options trading
 */

import { OptionType } from '../webhook/signal-parser';

export interface StrikeConfig {
  underlying: string;
  strikeInterval: number;
  lotSize: number;
}

export interface ATMResolution {
  atmStrike: number;
  lotSize: number;
  tradingSymbol: string;
}

// Predefined strike intervals and lot sizes
const STRIKE_CONFIGS: Record<string, StrikeConfig> = {
  NIFTY: {
    underlying: 'NIFTY',
    strikeInterval: 50,
    lotSize: 65,
  },
  BANKNIFTY: {
    underlying: 'BANKNIFTY',
    strikeInterval: 100,
    lotSize: 30,
  },
  FINNIFTY: {
    underlying: 'FINNIFTY',
    strikeInterval: 50,
    lotSize: 40,
  },
  MIDCPNIFTY: {
    underlying: 'MIDCPNIFTY',
    strikeInterval: 25,
    lotSize: 75,
  },
  CRUDEOIL: {
    underlying: 'CRUDEOIL',
    strikeInterval: 100, // MCX commodity options strike interval
    lotSize: 100,
  },
  CRUDEOILM: {
    underlying: 'CRUDEOILM',
    strikeInterval: 100, // Mini contract options
    lotSize: 10,
  },
  // Add more underlyings as needed
};

// Tick size constants
// Tick sizes for different exchanges (retained for reference)
// const _NFO_TICK_SIZE = 0.05; // For NFO options
// const _MCX_TICK_SIZE = 10.0;  // For MCX commodity futures

export class ATMStrikeResolver {
  /**
   * Get strike configuration for an underlying
   */
  static getStrikeConfig(underlying: string): StrikeConfig {
    const config = STRIKE_CONFIGS[underlying.toUpperCase()];
    if (!config) {
      throw new Error(
        `No strike configuration found for underlying: ${underlying}. ` +
          `Supported underlyings: ${Object.keys(STRIKE_CONFIGS).join(', ')}`
      );
    }
    return config;
  }

  /**
   * Calculate ATM strike based on underlying LTP
   * Round to nearest strike interval
   */
  static calculateATMStrike(
    underlyingLTP: number,
    strikeInterval: number
  ): number {
    return Math.round(underlyingLTP / strikeInterval) * strikeInterval;
  }

  /**
   * Generate trading symbol in Angel One format
   * Example: NIFTY26SEP2025CE22500
   * Format: <SYMBOL><DDMMMYYYY><CE/PE><STRIKE>
   */
  static generateTradingSymbol(
    underlying: string,
    expiry: Date,
    optionType: OptionType,
    strike: number
  ): string {
    const day = expiry.getDate().toString().padStart(2, '0');
    const monthNames = [
      'JAN',
      'FEB',
      'MAR',
      'APR',
      'MAY',
      'JUN',
      'JUL',
      'AUG',
      'SEP',
      'OCT',
      'NOV',
      'DEC',
    ];
    const month = monthNames[expiry.getMonth()];
    const year = expiry.getFullYear();

    return `${underlying}${day}${month}${year}${optionType}${strike}`;
  }

  /**
   * Resolve ATM option details
   */
  static resolve(
    underlying: string,
    underlyingLTP: number,
    expiry: Date,
    optionType: OptionType
  ): ATMResolution {
    const config = this.getStrikeConfig(underlying);
    const atmStrike = this.calculateATMStrike(
      underlyingLTP,
      config.strikeInterval
    );
    const tradingSymbol = this.generateTradingSymbol(
      underlying,
      expiry,
      optionType,
      atmStrike
    );

    return {
      atmStrike,
      lotSize: config.lotSize,
      tradingSymbol,
    };
  }

  /**
   * Generate futures trading symbol
   * Example: NIFTY26SEP2025FUT
   */
  static generateFuturesSymbol(underlying: string, expiry: Date): string {
    const day = expiry.getDate().toString().padStart(2, '0');
    const monthNames = [
      'JAN',
      'FEB',
      'MAR',
      'APR',
      'MAY',
      'JUN',
      'JUL',
      'AUG',
      'SEP',
      'OCT',
      'NOV',
      'DEC',
    ];
    const month = monthNames[expiry.getMonth()];
    const year = expiry.getFullYear();

    return `${underlying}${day}${month}${year}FUT`;
  }
}
