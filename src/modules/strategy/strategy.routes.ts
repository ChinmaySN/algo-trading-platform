import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { StrategyState } from '@prisma/client';
import { authenticate } from '../../plugins/auth';
import { env } from '../../config/env';
import {
  createStrategy,
  findStrategyByIdAndUser,
  findStrategiesByUserId,
  updateStrategy,
  transitionStrategyState,
  deleteStrategy,
} from './strategy.repository';
import { InvalidStateTransitionError } from './strategy-state-machine';

// Note: avoid augmenting FastifyRequest here to prevent duplicate declaration conflicts.

// Helper to get user ID (bypasses auth in dev/test)
function getUserId(request: FastifyRequest): string {
  const DEV_FALLBACK = 'dev-user-00000000-0000-0000-0000-000000000001';
  if (env.NODE_ENV === 'development' || env.NODE_ENV === 'test') {
    return env.DEV_USER_ID || DEV_FALLBACK;
  }
  return (request.user as any).userId;
}

// Validation schemas
const createStrategySchema = z.object({
  name: z.string().min(1, 'Name is required').max(100, 'Name too long'),
  brokerAccountId: z.string().uuid('Invalid broker account ID'),
  isEnabled: z.boolean().optional(),
});

const updateStrategySchema = z.object({
  name: z.string().min(1, 'Name is required').max(100, 'Name too long').optional(),
  isEnabled: z.boolean().optional(),
});

type CreateStrategyBody = z.infer<typeof createStrategySchema>;
type UpdateStrategyBody = z.infer<typeof updateStrategySchema>;

export async function strategyRoutes(fastify: FastifyInstance) {
  // POST /strategies - Create a new strategy
  fastify.post<{ Body: CreateStrategyBody }>(
    '/strategies',
    async (request: FastifyRequest<{ Body: CreateStrategyBody }>, reply: FastifyReply) => {
      try {
        const validation = createStrategySchema.safeParse(request.body);
        if (!validation.success) {
          return reply.code(400).send({
            error: 'Validation failed',
            details: validation.error.issues,
          });
        }

        const { name, brokerAccountId, isEnabled } = validation.data;

        const strategy = await createStrategy({
          userId: getUserId(request),
          brokerAccountId,
          name,
          isEnabled,
        });

        return reply.code(201).send({
          id: strategy.id,
          name: strategy.name,
          brokerAccountId: strategy.brokerAccountId,
          isEnabled: strategy.isEnabled,
          state: strategy.state,
          strategyToken: strategy.strategyToken,
          createdAt: strategy.createdAt,
        });
      } catch (error) {
        fastify.log.error(error, 'Error creating strategy');
        return reply.code(500).send({ error: 'Internal Server Error' });
      }
    },
  );

  // GET /strategies - List all strategies for authenticated user
  fastify.get(
    '/strategies',
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const strategies = await findStrategiesByUserId(getUserId(request));

        return reply.code(200).send({
          strategies: strategies.map((s) => ({
            id: s.id,
            name: s.name,
            brokerAccountId: s.brokerAccountId,
            isEnabled: s.isEnabled,
            state: s.state,
            strategyToken: s.strategyToken,
            createdAt: s.createdAt,
          })),
        });
      } catch (error) {
        fastify.log.error(error, 'Error listing strategies');
        return reply.code(500).send({ error: 'Internal Server Error' });
      }
    },
  );

  // GET /strategies/:id - Get a specific strategy
  fastify.get<{ Params: { id: string } }>(
    '/strategies/:id',
    async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
      try {
        const strategy = await findStrategyByIdAndUser(
          request.params.id,
          getUserId(request),
        );

        if (!strategy) {
          return reply.code(404).send({ error: 'Strategy not found' });
        }

        return reply.code(200).send({
          id: strategy.id,
          name: strategy.name,
          brokerAccountId: strategy.brokerAccountId,
          isEnabled: strategy.isEnabled,
          state: strategy.state,
          strategyToken: strategy.strategyToken,
          createdAt: strategy.createdAt,
        });
      } catch (error) {
        fastify.log.error(error, 'Error fetching strategy');
        return reply.code(500).send({ error: 'Internal Server Error' });
      }
    },
  );

  // PATCH /strategies/:id - Update strategy metadata
  fastify.patch<{ Params: { id: string }; Body: UpdateStrategyBody }>(
    '/strategies/:id',
    async (
      request: FastifyRequest<{ Params: { id: string }; Body: UpdateStrategyBody }>,
      reply: FastifyReply,
    ) => {
      try {
        const validation = updateStrategySchema.safeParse(request.body);
        if (!validation.success) {
          return reply.code(400).send({
            error: 'Validation failed',
            details: validation.error.issues,
          });
        }

        // Verify ownership
        const existing = await findStrategyByIdAndUser(
          request.params.id,
          getUserId(request),
        );
        if (!existing) {
          return reply.code(404).send({ error: 'Strategy not found' });
        }

        const updated = await updateStrategy(request.params.id, validation.data);

        return reply.code(200).send({
          id: updated.id,
          name: updated.name,
          brokerAccountId: updated.brokerAccountId,
          isEnabled: updated.isEnabled,
          state: updated.state,
          strategyToken: updated.strategyToken,
          createdAt: updated.createdAt,
        });
      } catch (error) {
        fastify.log.error(error, 'Error updating strategy');
        return reply.code(500).send({ error: 'Internal Server Error' });
      }
    },
  );

  // DELETE /strategies/:id - Delete a strategy
  fastify.delete<{ Params: { id: string } }>(
    '/strategies/:id',
    async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
      try {
        // Verify ownership
        const existing = await findStrategyByIdAndUser(
          request.params.id,
          getUserId(request),
        );
        if (!existing) {
          return reply.code(404).send({ error: 'Strategy not found' });
        }

        await deleteStrategy(request.params.id);

        return reply.code(204).send();
      } catch (error) {
        fastify.log.error(error, 'Error deleting strategy');
        return reply.code(500).send({ error: 'Internal Server Error' });
      }
    },
  );

  // POST /strategies/:id/start - Start a strategy (STOPPED → RUNNING)
  fastify.post<{ Params: { id: string } }>(
    '/strategies/:id/start',
    async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
      try {
        // Verify ownership
        const existing = await findStrategyByIdAndUser(
          request.params.id,
          getUserId(request),
        );
        if (!existing) {
          return reply.code(404).send({ error: 'Strategy not found' });
        }

        const updated = await transitionStrategyState(
          request.params.id,
          StrategyState.RUNNING,
        );

        return reply.code(200).send({
          id: updated.id,
          name: updated.name,
          state: updated.state,
          message: 'Strategy started',
        });
      } catch (error) {
        if (error instanceof InvalidStateTransitionError) {
          return reply.code(400).send({
            error: 'Invalid state transition',
            message: error.message,
            currentState: error.from,
            requestedState: error.to,
          });
        }
        fastify.log.error(error, 'Error starting strategy');
        return reply.code(500).send({ error: 'Internal Server Error' });
      }
    },
  );

  // POST /strategies/:id/pause - Pause a strategy (RUNNING → PAUSED)
  fastify.post<{ Params: { id: string } }>(
    '/strategies/:id/pause',
    async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
      try {
        // Verify ownership
        const existing = await findStrategyByIdAndUser(
          request.params.id,
          getUserId(request),
        );
        if (!existing) {
          return reply.code(404).send({ error: 'Strategy not found' });
        }

        const updated = await transitionStrategyState(
          request.params.id,
          StrategyState.PAUSED,
        );

        return reply.code(200).send({
          id: updated.id,
          name: updated.name,
          state: updated.state,
          message: 'Strategy paused',
        });
      } catch (error) {
        if (error instanceof InvalidStateTransitionError) {
          return reply.code(400).send({
            error: 'Invalid state transition',
            message: error.message,
            currentState: error.from,
            requestedState: error.to,
          });
        }
        fastify.log.error(error, 'Error pausing strategy');
        return reply.code(500).send({ error: 'Internal Server Error' });
      }
    },
  );

  // POST /strategies/:id/stop - Stop a strategy (RUNNING/PAUSED → STOPPED)
  fastify.post<{ Params: { id: string } }>(
    '/strategies/:id/stop',
    async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
      try {
        // Verify ownership
        const existing = await findStrategyByIdAndUser(
          request.params.id,
          getUserId(request),
        );
        if (!existing) {
          return reply.code(404).send({ error: 'Strategy not found' });
        }

        const updated = await transitionStrategyState(
          request.params.id,
          StrategyState.STOPPED,
        );

        return reply.code(200).send({
          id: updated.id,
          name: updated.name,
          state: updated.state,
          message: 'Strategy stopped',
        });
      } catch (error) {
        if (error instanceof InvalidStateTransitionError) {
          return reply.code(400).send({
            error: 'Invalid state transition',
            message: error.message,
            currentState: error.from,
            requestedState: error.to,
          });
        }
        fastify.log.error(error, 'Error stopping strategy');
        return reply.code(500).send({ error: 'Internal Server Error' });
      }
    },
  );
}
