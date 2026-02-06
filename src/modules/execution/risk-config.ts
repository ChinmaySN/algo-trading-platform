/**
 * Risk configuration for position management
 * These are hardcoded for now - will be moved to strategy-specific config later
 */

export interface RiskConfig {
  /**
   * Stop loss in points
   */
  stopLossPoints: number;

  /**
   * Target profit in points
   */
  targetPoints: number;

  /**
   * Enable trailing stop loss
   */
  enableTrailingSL: boolean;

  /**
   * Trailing SL activation points (profit must exceed this)
   */
  trailingSLActivationPoints: number;

  /**
   * Trailing SL distance in points (from current price)
   */
  trailingSLDistancePoints: number;

  /**
   * Quantity to trade
   */
  quantity: number;
}

/**
 * Default risk configuration (hardcoded)
 * TODO: Make this per-strategy configurable
 */
export const DEFAULT_RISK_CONFIG: RiskConfig = {
  stopLossPoints: 50, // 50 points stop loss
  targetPoints: 100, // 100 points target
  enableTrailingSL: false, // Disabled for now
  trailingSLActivationPoints: 75, // Activate after 75 points profit
  trailingSLDistancePoints: 25, // Trail 25 points behind
  quantity: 1, // Trade 1 lot/share
};

/**
 * Compute lot size based on symbol and exchange
 */
function computeLotSize(symbol: string, exchange: string): number {
  const upSymbol = symbol.toUpperCase();
  const upExchange = exchange.toUpperCase();

  // MCX Commodities
  if (upExchange === 'MCX') {
    if (upSymbol.includes('CRUDE') && upSymbol.includes('M')) return 10; // CRUDEOILM
    if (upSymbol.includes('CRUDE')) return 100; // CRUDEOIL
    if (upSymbol.includes('NATURAL')) return 1250; // NATURALGAS
    if (upSymbol.includes('GOLD')) return 100;
    if (upSymbol.includes('SILVER')) return 30;
    return 100; // Default MCX lot size
  }

  // NFO Options/Futures
  if (upExchange === 'NFO') {
    if (upSymbol.includes('NIFTY') && !upSymbol.includes('BANK')) return 25; // NIFTY (updated to 25 from 65)
    if (upSymbol.includes('BANKNIFTY')) return 15; // BANKNIFTY (updated to 15 from 30)
    if (upSymbol.includes('FINNIFTY')) return 25; // FINNIFTY (updated to 25 from 40)
    if (upSymbol.includes('MIDCPNIFTY')) return 50; // MIDCPNIFTY (updated to 50 from 75)
    return 25; // Default NFO lot size
  }

  // NSE Equity - no lot size, trade in shares
  return 1;
}

/**
 * Get risk config for a strategy
 * Currently returns default config for all strategies
 */
export function getRiskConfig(symbol?: string, exchange?: string): RiskConfig {
  const config = { ...DEFAULT_RISK_CONFIG };
  
  // Compute proper lot size based on symbol and exchange
  if (symbol && exchange) {
    config.quantity = computeLotSize(symbol, exchange);
  }
  
  return config;
}

/**
 * Calculate stop loss price for a position
 */
export function calculateStopLoss(
  entryPrice: number,
  direction: 'LONG' | 'SHORT',
  config: RiskConfig,
): number {
  if (direction === 'LONG') {
    return entryPrice - config.stopLossPoints;
  }
  return entryPrice + config.stopLossPoints;
}

/**
 * Calculate target price for a position
 */
export function calculateTarget(
  entryPrice: number,
  direction: 'LONG' | 'SHORT',
  config: RiskConfig,
): number {
  if (direction === 'LONG') {
    return entryPrice + config.targetPoints;
  }
  return entryPrice - config.targetPoints;
}

/**
 * Calculate trailing stop loss price
 * Returns null if trailing SL not activated yet
 */
export function calculateTrailingSL(
  entryPrice: number,
  currentPrice: number,
  direction: 'LONG' | 'SHORT',
  config: RiskConfig,
): number | null {
  if (!config.enableTrailingSL) {
    return null;
  }

  const profitPoints =
    direction === 'LONG' ? currentPrice - entryPrice : entryPrice - currentPrice;

  // Check if profit exceeds activation threshold
  if (profitPoints < config.trailingSLActivationPoints) {
    return null;
  }

  // Calculate trailing SL
  if (direction === 'LONG') {
    return currentPrice - config.trailingSLDistancePoints;
  }
  return currentPrice + config.trailingSLDistancePoints;
}
