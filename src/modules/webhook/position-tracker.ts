import { PositionDirection } from './signal-mapping';

/**
 * In-memory position tracker for idempotency checks
 * Maps strategyId -> PositionDirection
 *
 * TODO: Replace with database-backed position tracking
 */
class PositionTracker {
  private positions: Map<string, PositionDirection> = new Map();

  /**
   * Get current position for a strategy
   *
   * @param strategyId Strategy ID
   * @returns Current position direction
   */
  getPosition(strategyId: string): PositionDirection {
    return this.positions.get(strategyId) || PositionDirection.FLAT;
  }

  /**
   * Set position for a strategy
   *
   * @param strategyId Strategy ID
   * @param direction Position direction
   */
  setPosition(strategyId: string, direction: PositionDirection): void {
    if (direction === PositionDirection.FLAT) {
      this.positions.delete(strategyId);
    } else {
      this.positions.set(strategyId, direction);
    }
  }

  /**
   * Check if strategy has an open position
   *
   * @param strategyId Strategy ID
   * @returns true if position is LONG or SHORT
   */
  hasPosition(strategyId: string): boolean {
    const position = this.getPosition(strategyId);
    return position !== PositionDirection.FLAT;
  }

  /**
   * Clear position for a strategy
   *
   * @param strategyId Strategy ID
   */
  clearPosition(strategyId: string): void {
    this.positions.delete(strategyId);
  }

  /**
   * Clear all positions (useful for testing)
   */
  clearAll(): void {
    this.positions.clear();
  }

  /**
   * Get all positions (for debugging)
   */
  getAllPositions(): Map<string, PositionDirection> {
    return new Map(this.positions);
  }
}

// Singleton instance
export const positionTracker = new PositionTracker();
