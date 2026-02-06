import Fastify, { FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import jwt from '@fastify/jwt';
import { healthRoutes } from './routes/health';
import { authRoutes } from './modules/auth/auth.routes';
import { brokerAccountRoutes } from './modules/broker/broker-account.routes';
import { strategyRoutes } from './modules/strategy/strategy.routes';
import { webhookRoutes } from './modules/webhook/webhook.routes';
import { liveOrderRoutes } from './modules/execution/live-order.routes';
import { leOrderRoutes } from './modules/execution/le-order.routes';
import { errorHandler } from './plugins/error-handler';
import { env } from './config/env';

export interface BuildAppOptions {
  logger?: boolean;
}

export function buildApp(opts: BuildAppOptions = {}): FastifyInstance {
  const fastify = Fastify({
    logger: opts.logger ?? true,
  });

  // Register security plugins
  fastify.register(cors, {
    origin: true, // Allow all origins
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });
  fastify.register(helmet);

  // Register JWT
  fastify.register(jwt, {
    secret: env.JWT_SECRET,
  });

  // Root route
  fastify.get('/', async () => {
    return {
      name: 'Algo Execution SaaS API',
      version: '1.0.0',
      status: 'running',
      endpoints: {
        health: '/health',
        auth: {
          register: 'POST /auth/register',
          login: 'POST /auth/login',
          googleOAuth: 'GET /auth/google',
          googleCallback: 'GET /auth/google/callback',
        },
        brokerAccounts: '/broker-accounts',
        strategies: '/strategies',
        webhooks: '/webhooks',
      },
    };
  });

  // Register routes
  fastify.register(healthRoutes);
  fastify.register(authRoutes);
  fastify.register(brokerAccountRoutes);
  fastify.register(strategyRoutes);
  fastify.register(webhookRoutes);
  fastify.register(liveOrderRoutes);
  fastify.register(leOrderRoutes);

  // Register error handler
  fastify.setErrorHandler(errorHandler);

  // Debug: list registered routes (dev only)
  if (env.NODE_ENV === 'development' || env.NODE_ENV === 'test') {
    fastify.get('/_debug/routes', async () => {
      try {
        // @ts-ignore printRoutes is available on fastify instance
        const routes = (fastify as any).printRoutes();
        return { routes };
      } catch (e) {
        return { error: String(e) };
      }
    });
  }

  return fastify;
}
