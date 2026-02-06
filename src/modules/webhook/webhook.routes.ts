import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { StrategyState } from '@prisma/client';
import { findStrategyByToken } from '../strategy/strategy.repository';
import {
  mapSignalToIntent,
  isEntryIntent,
  isExitIntent,
  ExecutionIntent,
} from './signal-mapping';
import { isMarketOpen, getMarketStatus } from './market-hours';
import { enterPosition, exitPosition, hasOpenPosition } from '../execution/order-executor';
import { AngelOneBroker } from '../broker/angel-one-broker';
import { getDecryptedBrokerAccount } from '../broker/broker-account.repository';

/**
 * TradingView webhook payload schema
 */
const webhookPayloadSchema = z.object({
  strategy_token: z.string().min(1, 'Strategy token is required'),
  signal: z.string().min(1, 'Signal is required'),
  exchange: z.string().default('NSE'),
  symbol: z.string().min(1, 'Symbol is required'),
});

type WebhookPayload = z.infer<typeof webhookPayloadSchema>;

export async function webhookRoutes(fastify: FastifyInstance) {
  /**
   * POST /webhook/tradingview
   * Accept TradingView webhook signals
   * Always returns 200 (TradingView requirement)
   */
  fastify.post<{ Body: WebhookPayload }>(
    '/webhook/tradingview',
    async (request: FastifyRequest<{ Body: WebhookPayload }>, reply: FastifyReply) => {
      const startTime = Date.now();

      // Always return 200 OK (TradingView requirement)
      // Validation failures are logged but not returned as errors
      try {
        // Parse and validate payload
        const validation = webhookPayloadSchema.safeParse(request.body);
          if (!validation.success) {
            request.log.warn(
              { errors: validation.error.issues, body: request.body },
            '⚠️ Webhook validation failed',
          );
          return reply.code(200).send({ status: 'ignored', reason: 'invalid_payload' });
        }

        const { strategy_token, signal, exchange, symbol } = validation.data;

        // Find strategy by token
        const strategy = await findStrategyByToken(strategy_token);
        if (!strategy) {
          request.log.warn(
            { token: strategy_token.substring(0, 8) + '...' },
            '⚠️ Strategy not found for token',
          );
          return reply.code(200).send({ status: 'ignored', reason: 'invalid_token' });
        }

        // Check if strategy is enabled
        if (!strategy.isEnabled) {
          request.log.warn(
            { strategyId: strategy.id, strategyName: strategy.name },
            '⚠️ Strategy is disabled',
          );
          return reply
            .code(200)
            .send({ status: 'ignored', reason: 'strategy_disabled' });
        }

        // Check if strategy is in RUNNING state
        if (strategy.state !== StrategyState.RUNNING) {
          request.log.warn(
            {
              strategyId: strategy.id,
              strategyName: strategy.name,
              state: strategy.state,
            },
            '⚠️ Strategy is not running',
          );
          return reply
            .code(200)
            .send({ status: 'ignored', reason: 'strategy_not_running' });
        }

        // Map signal to execution intent
        let intent: ExecutionIntent;
        try {
          intent = mapSignalToIntent(signal);
        } catch {
          request.log.warn(
            { signal, strategyId: strategy.id },
            '⚠️ Invalid signal format',
          );
          return reply.code(200).send({ status: 'ignored', reason: 'invalid_signal' });
        }

        // Check market hours
        if (!isMarketOpen(exchange)) {
          const marketStatus = getMarketStatus(exchange);
          request.log.warn(
            {
              strategyId: strategy.id,
              exchange,
              marketStatus,
            },
            '⚠️ Market is closed',
          );
          return reply.code(200).send({ status: 'ignored', reason: 'market_closed' });
        }

        // Idempotency check: Use DB to check for open position
        const hasPosition = await hasOpenPosition(strategy.id);

        // Ignore redundant entry signals
        if (isEntryIntent(intent) && hasPosition) {
          request.log.warn(
            {
              strategyId: strategy.id,
              intent,
            },
            '⚠️ Entry signal ignored - position already open',
          );
          return reply
            .code(200)
            .send({ status: 'ignored', reason: 'position_already_open' });
        }

        // Ignore exit signals when no position
        if (isExitIntent(intent) && !hasPosition) {
          request.log.warn(
            {
              strategyId: strategy.id,
              intent,
            },
            '⚠️ Exit signal ignored - no position to exit',
          );
          return reply.code(200).send({ status: 'ignored', reason: 'no_position_to_exit' });
        }

        // Fetch broker account credentials
        const brokerAccount = await getDecryptedBrokerAccount(strategy.brokerAccountId);
        if (!brokerAccount) {
          request.log.error(
            { strategyId: strategy.id, brokerAccountId: strategy.brokerAccountId },
            '❌ Broker account not found',
          );
          return reply.code(200).send({
            status: 'error',
            error: 'Broker account not found',
            message: 'The broker account associated with this strategy does not exist',
          });
        }

        // Verify MPIN is available for authentication
        if (!brokerAccount.mpin) {
          request.log.error(
            { strategyId: strategy.id, brokerAccountId: strategy.brokerAccountId },
            '❌ MPIN not configured for broker account',
          );
          return reply.code(200).send({
            status: 'error',
            error: 'MPIN not configured',
            message: 'Please add your MPIN to the broker account to enable webhook trading',
          });
        }

        // Create broker client with decrypted credentials
        const brokerClient = new AngelOneBroker({
          apiKey: brokerAccount.apiKey,
          clientId: brokerAccount.clientId,
          password: brokerAccount.mpin,
          totpSecret: brokerAccount.totpSeed,
        });
        
        // Authenticate before executing trades
        try {
          await brokerClient.authenticate();
        } catch (authError) {
          request.log.error({ error: authError }, '❌ Angel One authentication failed');
          return reply.code(200).send({
            status: 'error',
            error: 'Broker authentication failed',
            message: authError instanceof Error ? authError.message : 'Angel One authentication failed',
          });
        }

        let executionResult;
        if (isEntryIntent(intent)) {
          request.log.info(
            { strategyId: strategy.id, intent, symbol },
            '🚀 Entering position',
          );
          executionResult = await enterPosition(intent, strategy, brokerClient, symbol, exchange);
        } else {
          request.log.info(
            { strategyId: strategy.id, intent, symbol },
            '🔚 Exiting position',
          );
          executionResult = await exitPosition(intent, strategy, brokerClient, symbol, exchange);
        }

        const duration = Date.now() - startTime;

        if (executionResult.success) {
          request.log.info(
            {
              strategyId: strategy.id,
              positionId: executionResult.positionId,
              orderId: executionResult.orderId,
              brokerOrderId: executionResult.brokerOrderId,
              price: executionResult.price,
              attempts: executionResult.attempts,
              retriedAfterFailure: executionResult.retriedAfterFailure,
            },
            '✅ Execution successful',
          );

          return reply.code(200).send({
            status: 'executed',
            strategyId: strategy.id,
            positionId: executionResult.positionId,
            orderId: executionResult.orderId,
            brokerOrderId: executionResult.brokerOrderId,
            price: executionResult.price,
            attempts: executionResult.attempts,
            retriedAfterFailure: executionResult.retriedAfterFailure,
            duration_ms: duration,
          });
        } else {
          request.log.error(
            {
              strategyId: strategy.id,
              error: executionResult.error,
              reason: executionResult.reason,
              attempts: executionResult.attempts,
              strategyTransitionedToError: executionResult.strategyTransitionedToError,
            },
            '❌ Execution failed',
          );
          return reply.code(200).send({
            status: 'failed',
            strategyId: strategy.id,
            error: executionResult.error,
            reason: executionResult.reason,
            attempts: executionResult.attempts,
            strategyTransitionedToError: executionResult.strategyTransitionedToError,
            duration_ms: duration,
          });
        }
      } catch (error) {
        // Log error but still return 200 OK
        request.log.error(error, '❌ Webhook processing error');
        return reply.code(200).send({ status: 'error', reason: 'internal_error' });
      }
    },
  );

  /**
   * GET /webhook/health
   * Health check for webhook endpoint
   */
  fastify.get('/webhook/health', async (_request, reply) => {
    return reply.code(200).send({
      status: 'ok',
      service: 'webhook',
      timestamp: new Date().toISOString(),
    });
  });

  /**
   * POST /webhook/angelone-postback
   * Receive Angel One postback (order status updates) as JSON.
   * Note: Angel One sends postbacks over HTTPS port 443 only.
   * If `POSTBACK_SECRET` env var is set, require header `x-postback-secret` to match.
   */
  const postbackSchema = z.object({
    variety: z.string().optional(),
    ordertype: z.string().optional(),
    producttype: z.string().optional(),
    duration: z.string().optional(),
    price: z.union([z.number(), z.string()]).optional(),
    triggerprice: z.union([z.number(), z.string()]).optional(),
    quantity: z.union([z.number(), z.string()]).optional(),
    disclosedquantity: z.union([z.number(), z.string()]).optional(),
    squareoff: z.union([z.number(), z.string()]).optional(),
    stoploss: z.union([z.number(), z.string()]).optional(),
    trailingstoploss: z.union([z.number(), z.string()]).optional(),
    tradingsymbol: z.string().optional(),
    transactiontype: z.string().optional(),
    exchange: z.string().optional(),
    symboltoken: z.union([z.number(), z.string()]).optional(),
    ordertag: z.string().optional(),
    instrumenttype: z.string().optional(),
    strikeprice: z.union([z.number(), z.string()]).optional(),
    optiontype: z.string().optional(),
    expirydate: z.string().optional(),
    lotsize: z.union([z.number(), z.string()]).optional(),
    cancelsize: z.union([z.number(), z.string()]).optional(),
    averageprice: z.union([z.number(), z.string()]).optional(),
    filledshares: z.union([z.number(), z.string()]).optional(),
    unfilledshares: z.union([z.number(), z.string()]).optional(),
    orderid: z.string().optional(),
    text: z.string().optional(),
    status: z.string().optional(),
    orderstatus: z.string().optional(),
    updatetime: z.string().optional(),
    exchtime: z.string().optional(),
    exchorderupdatetime: z.string().optional(),
    fillid: z.string().optional(),
    filltime: z.string().optional(),
    parentorderid: z.string().optional(),
    clientcode: z.string().optional(),
  });

  fastify.post('/webhook/angelone-postback', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      // Optional shared-secret header check
      const secret = process.env.POSTBACK_SECRET;
      if (secret) {
        const incoming = (request.headers['x-postback-secret'] || request.headers['x-api-key']) as string | undefined;
        if (!incoming || incoming !== secret) {
          request.log.warn({ headers: request.headers }, '⚠️ Invalid postback secret');
          return reply.code(401).send({ status: 'unauthorized' });
        }
      }

      const body = request.body as any;
      const parsed = postbackSchema.safeParse(body);
      if (!parsed.success) {
        request.log.warn({ errors: parsed.error.issues, body }, '⚠️ Invalid postback payload');
        return reply.code(200).send({ status: 'ignored', reason: 'invalid_payload' });
      }

      // Normalize numeric fields
      const normalizeNumber = (v: any) => {
        if (v === null || typeof v === 'undefined' || v === '') return null;
        if (typeof v === 'number') return v;
        const n = Number(String(v).replace(/,/g, ''));
        return Number.isFinite(n) ? n : null;
      };

      const payload = parsed.data as any;
      const normalized = {
        variety: payload.variety,
        ordertype: payload.ordertype,
        producttype: payload.producttype,
        duration: payload.duration,
        price: normalizeNumber(payload.price),
        triggerprice: normalizeNumber(payload.triggerprice),
        quantity: normalizeNumber(payload.quantity),
        disclosedquantity: normalizeNumber(payload.disclosedquantity),
        squareoff: normalizeNumber(payload.squareoff),
        stoploss: normalizeNumber(payload.stoploss),
        trailingstoploss: normalizeNumber(payload.trailingstoploss),
        tradingsymbol: payload.tradingsymbol,
        transactiontype: payload.transactiontype,
        exchange: payload.exchange,
        symboltoken: payload.symboltoken ? String(payload.symboltoken) : undefined,
        ordertag: payload.ordertag,
        strikeprice: normalizeNumber(payload.strikeprice),
        lotsize: normalizeNumber(payload.lotsize),
        cancelsize: normalizeNumber(payload.cancelsize),
        averageprice: normalizeNumber(payload.averageprice),
        filledshares: normalizeNumber(payload.filledshares),
        unfilledshares: normalizeNumber(payload.unfilledshares),
        orderid: payload.orderid,
        status: payload.status || payload.orderstatus,
        updatetime: payload.updatetime,
        exchtime: payload.exchtime,
        fillid: payload.fillid,
        filltime: payload.filltime,
        parentorderid: payload.parentorderid,
        clientcode: payload.clientcode,
        raw: payload,
      };

      // Log at info (structured)
      request.log.info({ postback: { orderid: normalized.orderid, status: normalized.status, clientcode: normalized.clientcode, symbol: normalized.tradingsymbol } }, '📬 Angel One postback received');

      // Emit internal event for other parts of the app to listen to (e.g., update order status)
      try {
        fastify.emit('angelone:postback', normalized);
      } catch (emitErr) {
        request.log.error({ err: emitErr }, '❌ Error emitting postback event');
      }

      // TODO: Persist into DB via repository (upsert) for auditing and idempotency

      // Always return 200 to acknowledge receipt
      return reply.code(200).send({ status: 'ok' });
    } catch (err) {
      request.log.error({ err }, '❌ Postback handler error');
      // Return 200 to avoid retries from sender; optionally return 500 if you prefer
      return reply.code(200).send({ status: 'error' });
    }
  });
}
