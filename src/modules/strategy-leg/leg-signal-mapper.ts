/**
 * Leg Signal Mapper (Stub)
 * Maps incoming signals to leg execution intents
 */

import { StrategyLegEntity } from './strategy-leg.entity';

export interface LegIntent {
  leg: StrategyLegEntity;
  intentType: 'ENTRY' | 'EXIT';
  side: 'BUY' | 'SELL';
}

/**
 * Map signal to leg intents (stub)
 */
export function mapSignalToLegIntents(
  legs: StrategyLegEntity[],
  signal: string,
  _timestamp: Date
): LegIntent[] {
  // Stub implementation - returns empty array
  // Real implementation would filter eligible legs and map to intents
  return [];
}
