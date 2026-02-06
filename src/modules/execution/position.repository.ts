import {
  Position,
  PositionDirection,
  PositionStatus,
  ClosedReason,
  Prisma,
  Order,
  OrderStatus,
  OrderSide,
} from '@prisma/client';
import { prisma } from '../../infra/db/prisma';

/**
 * Position with orders included
 */
export type PositionWithOrders = Prisma.PositionGetPayload<{
  include: { orders: true };
}>;

/**
 * Create a new position
 */
export async function createPosition(data: {
  strategyId: string;
  direction: PositionDirection;
  entryPrice: number;
  quantity: number;
}): Promise<Position> {
  return prisma.position.create({
    data: {
      strategyId: data.strategyId,
      direction: data.direction,
      entryPrice: data.entryPrice,
      quantity: data.quantity,
      status: PositionStatus.OPEN,
    },
  });
}

/**
 * Get open position for a strategy
 * Returns null if no open position exists
 */
export async function getOpenPosition(strategyId: string): Promise<Position | null> {
  return prisma.position.findFirst({
    where: {
      strategyId,
      status: PositionStatus.OPEN,
    },
    orderBy: {
      openedAt: 'desc',
    },
  });
}

/**
 * Get open position with orders
 */
export async function getOpenPositionWithOrders(
  strategyId: string,
): Promise<PositionWithOrders | null> {
  return prisma.position.findFirst({
    where: {
      strategyId,
      status: PositionStatus.OPEN,
    },
    include: {
      orders: true,
    },
    orderBy: {
      openedAt: 'desc',
    },
  });
}

/**
 * Close an open position
 */
export async function closePosition(
  positionId: string,
  reason: ClosedReason,
): Promise<Position> {
  return prisma.position.update({
    where: { id: positionId },
    data: {
      status: PositionStatus.CLOSED,
      closedAt: new Date(),
      closedReason: reason,
    },
  });
}

/**
 * Get all positions for a strategy
 */
export async function getStrategyPositions(strategyId: string): Promise<Position[]> {
  return prisma.position.findMany({
    where: { strategyId },
    orderBy: { openedAt: 'desc' },
  });
}

/**
 * Create an order for a position
 */
export async function createOrder(data: {
  positionId: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  quantity: number;
  price?: number;
}): Promise<Order> {
  return prisma.order.create({
    data: {
      positionId: data.positionId,
      symbol: data.symbol,
      side: data.side as OrderSide,
      quantity: data.quantity,
      price: data.price,
      status: OrderStatus.PENDING,
    },
  });
}

/**
 * Update order status after broker execution
 */
export async function updateOrderStatus(
  orderId: string,
  data: {
    status: 'SUCCESS' | 'FAILED';
    brokerOrderId?: string;
    price?: number;
    errorMessage?: string;
  },
): Promise<Order> {
  return prisma.order.update({
    where: { id: orderId },
    data: {
      status: data.status as OrderStatus,
      brokerOrderId: data.brokerOrderId,
      price: data.price,
      errorMessage: data.errorMessage,
    },
  });
}
