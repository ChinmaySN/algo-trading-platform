/**
 * Signal Parser Module
 * Parses TradingView alerts and validates format
 */

export enum SignalType {
  LE = 'LE', // Long Entry
  LX = 'LX', // Long Exit
  SE = 'SE', // Short Entry
  SX = 'SX', // Short Exit
}

export enum TransactionType {
  BUY = 'BUY',
  SELL = 'SELL',
}

export enum OptionType {
  CE = 'CE',
  PE = 'PE',
}

export interface ParsedSignal {
  underlying: string;
  signal: SignalType;
  transactionType: TransactionType;
  optionType: OptionType;
}

export interface TradingViewAlert {
  'auth-token': string;
  key: string;
}

const SIGNAL_TO_TRANSACTION: Record<SignalType, TransactionType> = {
  [SignalType.LE]: TransactionType.BUY,
  [SignalType.LX]: TransactionType.SELL,
  [SignalType.SE]: TransactionType.SELL,
  [SignalType.SX]: TransactionType.BUY,
};

const SIGNAL_TO_OPTION_TYPE: Record<SignalType, OptionType> = {
  [SignalType.LE]: OptionType.CE,
  [SignalType.LX]: OptionType.CE,
  [SignalType.SE]: OptionType.PE,
  [SignalType.SX]: OptionType.PE,
};

export class SignalParser {
  /**
   * Parse TradingView alert and extract signal information
   * Format: <UNDERLYING>_<SIGNAL>
   * Examples: NIFTY_LE, BANKNIFTY_SX, RELIANCE_SE
   */
  static parse(alert: TradingViewAlert): ParsedSignal {
    const { key } = alert;

    // Validate format: must contain exactly one underscore
    const parts = key.split('_');
    if (parts.length !== 2) {
      throw new Error(
        `Invalid signal format: "${key}". Expected format: <UNDERLYING>_<SIGNAL>`
      );
    }

    const [underlying, signalStr] = parts;

    // Validate underlying is not empty
    if (!underlying || underlying.trim().length === 0) {
      throw new Error(`Invalid underlying: "${underlying}"`);
    }

    // Normalize signal to uppercase for case-insensitive matching
    const normalizedSignal = signalStr.toUpperCase();

    // Validate signal type
    if (!Object.values(SignalType).includes(normalizedSignal as SignalType)) {
      throw new Error(
        `Invalid signal type: "${signalStr}". Must be one of: LE, LX, SE, SX`
      );
    }

    const signal = normalizedSignal as SignalType;
    const transactionType = SIGNAL_TO_TRANSACTION[signal];
    const optionType = SIGNAL_TO_OPTION_TYPE[signal];

    return {
      underlying: underlying.toUpperCase(),
      signal,
      transactionType,
      optionType,
    };
  }

  /**
   * Validate auth token format
   */
  static validateAuthToken(authToken: string): void {
    if (!authToken || !authToken.startsWith('STRAT_')) {
      throw new Error(
        `Invalid auth token format. Expected format: STRAT_xxxxx`
      );
    }
  }
}
