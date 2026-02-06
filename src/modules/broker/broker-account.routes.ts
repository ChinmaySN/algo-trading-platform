import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { Broker } from '@prisma/client';
import { authenticate } from '../../plugins/auth';
import { env } from '../../config/env';
import {
  createBrokerAccount,
  findBrokerAccountsByUserId,
  findBrokerAccountById,
  deleteBrokerAccount,
  BrokerCredentials,
} from './broker-account.repository';

// Development mode user ID (bypass auth for testing)
const DEV_USER_ID = 'dev-user-00000000-0000-0000-0000-000000000001';

// Note: avoid augmenting FastifyRequest here to prevent duplicate declaration conflicts.

// Validation schemas
const createBrokerAccountSchema = z.object({
  broker: z.enum(['ANGEL_ONE']),
  clientId: z.string().min(1, 'Client ID is required'),
  apiKey: z.string().min(1, 'API Key is required'),
  apiSecret: z.string().optional(),
  totpSeed: z.string().min(1, 'TOTP Secret is required'),
  mpin: z.string().optional(),
});

type CreateBrokerAccountBody = z.infer<typeof createBrokerAccountSchema>;

export async function brokerAccountRoutes(fastify: FastifyInstance) {
  // Helper to get userId (dev mode bypass or from JWT)
  const getUserId = (request: FastifyRequest): string => {
    // In test/development mode, use dev user ID
    if (env.NODE_ENV === 'test' || env.NODE_ENV === 'development') {
      return DEV_USER_ID;
    }
    return (request.user as any).userId;
  };

  // POST /broker-accounts - Create a new broker account
  fastify.post<{ Body: CreateBrokerAccountBody }>(
    '/broker-accounts',
    async (request: FastifyRequest<{ Body: CreateBrokerAccountBody }>, reply: FastifyReply) => {
      try {
        const validation = createBrokerAccountSchema.safeParse(request.body);
        if (!validation.success) {
          return reply.code(400).send({
            error: 'Validation failed',
            details: validation.error.issues,
          });
        }

        const { broker, clientId, apiKey, apiSecret, totpSeed, mpin } = validation.data;
        const userId = getUserId(request);

        const credentials: BrokerCredentials = {
          clientId,
          apiKey,
          apiSecret,
          totpSeed,
          mpin,
        };

        const brokerAccount = await createBrokerAccount(userId, broker as Broker, credentials);

        return reply.code(201).send({
          id: brokerAccount.id,
          broker: brokerAccount.broker,
          clientId: brokerAccount.clientId,
          accountHolderName: brokerAccount.accountHolderName,
          createdAt: brokerAccount.createdAt,
          // Don't return encrypted credentials
        });
      } catch (error) {
        request.log.error(error);
        return reply.code(500).send({
          error: 'Failed to create broker account',
          message: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    },
  );

  // GET /broker-accounts - Get all broker accounts for the authenticated user
  fastify.get(
    '/broker-accounts',
    async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const userId = getUserId(request);
        const accounts = await findBrokerAccountsByUserId(userId);

        return reply.send(
          accounts.map((account) => ({
            id: account.id,
            broker: account.broker,
            clientId: account.clientId,
            accountHolderName: account.accountHolderName,
            createdAt: account.createdAt,
            // Don't return encrypted credentials
          })),
        );
      } catch (error) {
        request.log.error(error);
        
        // Check if it's a database connection error
        const isDbError = error instanceof Error && 
          (error.message.includes('database') || error.message.includes('connect') || error.message.includes('P1001'));
        
        return reply.code(500).send({
          error: 'Failed to fetch broker accounts',
          message: isDbError 
            ? 'Database connection failed. Please check your database configuration.'
            : (error instanceof Error ? error.message : 'Unknown error'),
        });
      }
    },
  );

  // GET /broker-accounts/:id - Get a specific broker account
  fastify.get<{ Params: { id: string } }>(
    '/broker-accounts/:id',
    async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
      try {
        const { id } = request.params;
        const userId = getUserId(request);

        const account = await findBrokerAccountById(id);

        if (!account) {
          return reply.code(404).send({ error: 'Broker account not found' });
        }

        // Verify ownership (skip in dev mode)
        if (env.NODE_ENV === 'production' && account.userId !== userId) {
          return reply.code(403).send({ error: 'Access denied' });
        }

        return reply.send({
          id: account.id,
          broker: account.broker,
          clientId: account.clientId,
          createdAt: account.createdAt,
          // Don't return encrypted credentials
        });
      } catch (error) {
        request.log.error(error);
        return reply.code(500).send({
          error: 'Failed to fetch broker account',
          message: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    },
  );

    // DELETE /broker-accounts/:id - Delete a broker account
    fastify.delete<{ Params: { id: string } }>(
      '/broker-accounts/:id',
      async (request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) => {
        try {
          const { id } = request.params;
          const userId = getUserId(request);

          const account = await findBrokerAccountById(id);
          if (!account) {
            return reply.code(404).send({ error: 'Broker account not found' });
          }

          // Verify ownership (skip in dev mode)
          if (env.NODE_ENV === 'production' && account.userId !== userId) {
            return reply.code(403).send({ error: 'Access denied' });
          }

          await deleteBrokerAccount(id);

          return reply.code(204).send();
        } catch (error) {
          request.log.error(error);
          return reply.code(500).send({
            error: 'Failed to delete broker account',
            message: error instanceof Error ? error.message : 'Unknown error',
          });
        }
      },
    );
}
