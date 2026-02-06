import { Strategy, StrategyState } from '@prisma/client';
import { prisma } from '../../infra/db/prisma';
import { generateStrategyToken } from './strategy-token';
import { validateTransition } from './strategy-state-machine';

/**
 * Data required to create a new strategy
 */
export interface CreateStrategyData {
  userId: string;
  brokerAccountId: string;
  name: string;
  isEnabled?: boolean;
}

/**
 * Data for updating a strategy
 */
export interface UpdateStrategyData {
  name?: string;
  isEnabled?: boolean;
}

/**
 * Create a new strategy with a unique token
 *
 * @param data Strategy creation data
 * @returns Created strategy
 */
export async function createStrategy(data: CreateStrategyData): Promise<Strategy> {
  const strategyToken = generateStrategyToken();

  return prisma.strategy.create({
    data: {
      userId: data.userId,
      brokerAccountId: data.brokerAccountId,
      name: data.name,
      isEnabled: data.isEnabled ?? true,
      state: StrategyState.STOPPED,
      strategyToken,
    },
  });
}

/**
 * Find strategy by ID
 *
 * @param id Strategy ID
 * @returns Strategy or null
 */
export async function findStrategyById(id: string): Promise<Strategy | null> {
  return prisma.strategy.findUnique({
    where: { id },
  });
}

/**
 * Find strategy by token
 *
 * @param token Strategy token
 * @returns Strategy or null
 */
export async function findStrategyByToken(token: string): Promise<Strategy | null> {
  return prisma.strategy.findUnique({
    where: { strategyToken: token },
  });
}

/**
 * Find all strategies for a user
 *
 * @param userId User ID
 * @returns Array of strategies
 */
export async function findStrategiesByUserId(userId: string): Promise<Strategy[]> {
  return prisma.strategy.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
  });
}

/**
 * Find strategy by ID and verify ownership
 * Returns null if strategy doesn't exist or user doesn't own it
 *
 * @param id Strategy ID
 * @param userId User ID to verify ownership
 * @returns Strategy or null
 */
export async function findStrategyByIdAndUser(
  id: string,
  userId: string,
): Promise<Strategy | null> {
  return prisma.strategy.findFirst({
    where: {
      id,
      userId,
    },
  });
}

/**
 * Update strategy metadata (name, isEnabled)
 * Does not change state
 *
 * @param id Strategy ID
 * @param data Update data
 * @returns Updated strategy
 */
export async function updateStrategy(
  id: string,
  data: UpdateStrategyData,
): Promise<Strategy> {
  return prisma.strategy.update({
    where: { id },
    data,
  });
}

/**
 * Transition strategy to a new state
 * Validates state transition using state machine rules
 *
 * @param id Strategy ID
 * @param newState New state
 * @returns Updated strategy
 * @throws InvalidStateTransitionError if transition is invalid
 */
export async function transitionStrategyState(
  id: string,
  newState: StrategyState,
): Promise<Strategy> {
  // Fetch current strategy
  const strategy = await findStrategyById(id);
  if (!strategy) {
    throw new Error(`Strategy ${id} not found`);
  }

  // Validate state transition
  validateTransition(strategy.state, newState);

  // Update state
  return prisma.strategy.update({
    where: { id },
    data: { state: newState },
  });
}

/**
 * Delete a strategy
 *
 * @param id Strategy ID
 */
export async function deleteStrategy(id: string): Promise<void> {
  await prisma.strategy.delete({
    where: { id },
  });
}

/**
 * Regenerate strategy token
 * Useful if token is compromised
 *
 * @param id Strategy ID
 * @returns Updated strategy with new token
 */
export async function regenerateStrategyToken(id: string): Promise<Strategy> {
  const newToken = generateStrategyToken();

  return prisma.strategy.update({
    where: { id },
    data: { strategyToken: newToken },
  });
}
