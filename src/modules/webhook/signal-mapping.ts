/**
 * TradingView signal types (from webhook payload)
 */
export enum TradingViewSignal {
  LE = 'LE', // Long Entry
  LX = 'LX', // Long Exit
  SE = 'SE', // Short Entry
  SX = 'SX', // Short Exit
}

/**
 * Internal execution intent types
 */
export enum ExecutionIntent {
  ENTER_LONG = 'ENTER_LONG',
  EXIT_LONG = 'EXIT_LONG',
  ENTER_SHORT = 'ENTER_SHORT',
  EXIT_SHORT = 'EXIT_SHORT',
}

/**
 * Position direction
 */
export enum PositionDirection {
  LONG = 'LONG',
  SHORT = 'SHORT',
  FLAT = 'FLAT', // No position
}

/**
 * Map TradingView signals to execution intents
 */
export const SIGNAL_TO_INTENT_MAP: Record<TradingViewSignal, ExecutionIntent> = {
  [TradingViewSignal.LE]: ExecutionIntent.ENTER_LONG,
  [TradingViewSignal.LX]: ExecutionIntent.EXIT_LONG,
  [TradingViewSignal.SE]: ExecutionIntent.ENTER_SHORT,
  [TradingViewSignal.SX]: ExecutionIntent.EXIT_SHORT,
};

/**
 * Convert TradingView signal to execution intent
 *
 * @param signal TradingView signal
 * @returns Execution intent
 * @throws Error if signal is invalid
 */
export function mapSignalToIntent(signal: string): ExecutionIntent {
  const upperSignal = signal.toUpperCase();

  if (!Object.values(TradingViewSignal).includes(upperSignal as TradingViewSignal)) {
    throw new Error(`Invalid signal: ${signal}`);
  }

  return SIGNAL_TO_INTENT_MAP[upperSignal as TradingViewSignal];
}

/**
 * Check if intent is an entry signal
 */
export function isEntryIntent(intent: ExecutionIntent): boolean {
  return intent === ExecutionIntent.ENTER_LONG || intent === ExecutionIntent.ENTER_SHORT;
}

/**
 * Check if intent is an exit signal
 */
export function isExitIntent(intent: ExecutionIntent): boolean {
  return intent === ExecutionIntent.EXIT_LONG || intent === ExecutionIntent.EXIT_SHORT;
}

/**
 * Get position direction from entry intent
 */
export function getPositionDirectionFromIntent(intent: ExecutionIntent): PositionDirection {
  if (intent === ExecutionIntent.ENTER_LONG) {
    return PositionDirection.LONG;
  }
  if (intent === ExecutionIntent.ENTER_SHORT) {
    return PositionDirection.SHORT;
  }
  return PositionDirection.FLAT;
}
