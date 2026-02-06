import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { getDecryptedBrokerAccount } from '../broker/broker-account.repository';
import { AngelOneBroker } from '../broker/angel-one-broker';
import { OrderSide, OrderType, ProductType } from '../broker/broker-client.interface';
import { getLotSize } from './futures-calculator';

const buySchema = z.object({
  brokerAccountId: z.string().uuid(),
  symbol: z.string().optional(),
  quantity: z.number().int().positive().optional(),
  productType: z.nativeEnum(ProductType).optional(),
  orderType: z.nativeEnum(OrderType).optional(),
  mpin: z.string().optional(), // one-time MPIN for authentication (not stored)
});

type BuyBody = z.infer<typeof buySchema>;

export async function liveOrderRoutes(fastify: FastifyInstance) {
  // POST /orders/live-buy - place a single market buy using stored broker credentials
  fastify.post<{ Body: BuyBody }>(
    '/orders/live-buy',
    async (request: FastifyRequest<{ Body: BuyBody }>, reply: FastifyReply) => {
      try {
        const validation = buySchema.safeParse(request.body);
        if (!validation.success) {
          return reply.code(400).send({ error: 'Validation failed', details: validation.error.issues });
        }

        const { brokerAccountId, symbol = 'NIFTY', quantity: quantityRaw, productType = ProductType.INTRADAY, orderType = OrderType.MARKET, mpin } = validation.data;

        const acct = await getDecryptedBrokerAccount(brokerAccountId);
        if (!acct) return reply.code(404).send({ error: 'Broker account not found' });

        // Build broker client using decrypted credentials and optional one-time MPIN
        const brokerClient = new AngelOneBroker({
          apiKey: acct.apiKey,
          clientId: acct.clientId,
          password: mpin, // may be undefined; AngelOneBroker handles auth with TOTP/MPIN
          totpSecret: acct.totpSeed,
        });

        // Authenticate (will throw if auth fails)
        await brokerClient.login();

        // Determine lot size and default quantity; validate multiples for commodities
        const upSymbol = String(symbol || '').toUpperCase();
        let lotSize = 1;
        if (upSymbol.includes('CRUDE') || upSymbol.includes('NATURALGAS') || upSymbol.includes('GOLD') || upSymbol.includes('SILVER')) {
          // Determine underlying name for lot lookup (simple mapping)
          let underlying = 'CRUDEOIL';
          if (upSymbol.includes('NATURAL')) underlying = 'NATURALGAS';
          else if (upSymbol.includes('SILVER')) underlying = 'SILVER';
          else if (upSymbol.includes('GOLD')) underlying = 'GOLD';
          else if (upSymbol.includes('CRUDEM')) underlying = 'CRUDEOILM';

          lotSize = getLotSize(underlying);
        }

        // Compute final quantity: if caller provided quantity use it, otherwise default to 1 lot for the underlying
        const quantity = typeof quantityRaw === 'number' ? quantityRaw : (lotSize > 1 ? lotSize : 65);

        // Validate multiplicity now that we have final quantity
        if (lotSize > 1 && quantity % lotSize !== 0) {
          return reply.code(400).send({ error: `Quantity must be a multiple of lot size (${lotSize})` });
        }

        // Place order using broker client
        const orderResp = await brokerClient.placeOrder({
          symbol,
          quantity,
          side: OrderSide.BUY,
          orderType,
          productType,
        });

        return reply.code(200).send({ success: true, order: orderResp });
      } catch (error) {
        fastify.log.error(error, 'Error placing live buy');
        return reply.code(500).send({ error: error instanceof Error ? error.message : 'Internal Server Error' });
      }
    },
  );
}
