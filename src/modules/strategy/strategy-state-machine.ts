import { StrategyState } from '@prisma/client';

/**
 * Defines valid state transitions for strategies
 * Key: current state
 * Value: array of valid next states
 */
const VALID_TRANSITIONS: Record<StrategyState, StrategyState[]> = {
  [StrategyState.STOPPED]: [StrategyState.RUNNING, StrategyState.ERROR],
  [StrategyState.RUNNING]: [StrategyState.PAUSED, StrategyState.STOPPED, StrategyState.ERROR],
  [StrategyState.PAUSED]: [StrategyState.RUNNING, StrategyState.ERROR],
  [StrategyState.ERROR]: [StrategyState.STOPPED, StrategyState.ERROR], // Can recover to STOPPED or stay in ERROR
};

/**
 * Error thrown when attempting an invalid state transition
 */
export class InvalidStateTransitionError extends Error {
  constructor(
    public readonly from: StrategyState,
    public readonly to: StrategyState,
  ) {
    super(`Invalid state transition from ${from} to ${to}`);
    this.name = 'InvalidStateTransitionError';
  }
}

/**
 * Validates whether a state transition is allowed
 *
 * @param currentState Current strategy state
 * @param nextState Desired next state
 * @returns true if transition is valid
 */
export function isValidTransition(
  currentState: StrategyState,
  nextState: StrategyState,
): boolean {
  const validNextStates = VALID_TRANSITIONS[currentState];
  return validNextStates.includes(nextState);
}

/**
 * Validates and enforces a state transition
 * Throws InvalidStateTransitionError if transition is invalid
 *
 * @param currentState Current strategy state
 * @param nextState Desired next state
 * @throws InvalidStateTransitionError
 */
export function validateTransition(
  currentState: StrategyState,
  nextState: StrategyState,
): void {
  if (!isValidTransition(currentState, nextState)) {
    throw new InvalidStateTransitionError(currentState, nextState);
  }
}

/**
 * Get all valid next states for a given current state
 *
 * @param currentState Current strategy state
 * @returns Array of valid next states
 */
export function getValidNextStates(currentState: StrategyState): StrategyState[] {
  return VALID_TRANSITIONS[currentState];
}
