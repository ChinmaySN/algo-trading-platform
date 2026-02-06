/**
 * Strategy Leg Entity (Stub)
 * Replace with real Prisma entity when leg-based execution is fully integrated
 */

export interface StrategyLegEntity {
  id: string;
  strategyId: string;
  symbol: string;
  quantity: number;
  productType: string; // 'INTRADAY' | 'DELIVERY'
  state: string; // 'IDLE' | 'ENTERED' | 'EXITED'
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Find all legs for a strategy (stub)
 */
export async function findLegsByStrategyId(strategyId: string): Promise<StrategyLegEntity[]> {
  // Stub implementation - returns empty array
  // Replace with: return prisma.strategyLeg.findMany({ where: { strategyId } });
  return [];
}
