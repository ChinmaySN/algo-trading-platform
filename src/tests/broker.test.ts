import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { Broker } from '@prisma/client';
import { prisma } from '../infra/db/prisma';
import {
  createBrokerAccount,
  findBrokerAccountById,
  findBrokerAccountByUserAndBroker,
  findBrokerAccountsByUserId,
  getDecryptedBrokerAccount,
  deleteBrokerAccount,
} from '../modules/broker/broker-account.repository';
import {
  MockBroker,
} from '../modules/broker/mock-broker';
import {
  OrderSide,
  OrderType,
  ProductType,
} from '../modules/broker/broker-client.interface';
import { createUser } from '../modules/user/user.repository';
import { hashPassword } from '../modules/auth/password';

describe('Broker Module', () => {
  let isDbAvailable = false;
  let testUserId: string;

  // Check database availability
  beforeAll(async () => {
    try {
      await prisma.$connect();
      await prisma.$queryRaw`SELECT 1`;
      isDbAvailable = true;

      // Create test user
      const passwordHash = await hashPassword('testpassword');
      const user = await createUser({
        email: 'broker-test@example.com',
        passwordHash,
      });
      testUserId = user.id;
    } catch {
      console.warn('Database not available - skipping broker repository tests');
      isDbAvailable = false;
    }
  });

  afterAll(async () => {
    if (isDbAvailable) {
      try {
        await prisma.brokerAccount.deleteMany();
        await prisma.user.deleteMany({ where: { email: 'broker-test@example.com' } });
      } catch {
        // Ignore cleanup errors
      }
    }
  });

  beforeEach(async () => {
    if (isDbAvailable) {
      try {
        await prisma.brokerAccount.deleteMany();
      } catch {
        // Ignore cleanup errors
      }
    }
  });

  describe('BrokerAccount Repository', () => {
    it.skipIf(!isDbAvailable)('should create broker account with encrypted credentials', async () => {
      const credentials = {
        clientId: 'TEST123',
        apiKey: 'test-api-key',
        apiSecret: 'test-api-secret',
        totpSeed: 'JBSWY3DPEHPK3PXP',
      };

      const account = await createBrokerAccount(testUserId, Broker.ANGEL_ONE, credentials);

      expect(account).toBeDefined();
      expect(account.id).toBeDefined();
      expect(account.userId).toBe(testUserId);
      expect(account.broker).toBe(Broker.ANGEL_ONE);
      expect(account.clientId).toBe(credentials.clientId);

      // Credentials should be encrypted (not plain text)
      expect(account.apiKeyEncrypted).not.toBe(credentials.apiKey);
      expect(account.apiSecretEncrypted).not.toBe(credentials.apiSecret);
      expect(account.totpSeedEncrypted).not.toBe(credentials.totpSeed);

      // Encrypted values should be base64 strings
      expect(typeof account.apiKeyEncrypted).toBe('string');
      expect(account.apiKeyEncrypted.length).toBeGreaterThan(0);
    });

    it.skipIf(!isDbAvailable)('should find broker account by ID', async () => {
      const credentials = {
        clientId: 'TEST123',
        apiKey: 'test-api-key',
        apiSecret: 'test-api-secret',
        totpSeed: 'JBSWY3DPEHPK3PXP',
      };

      const created = await createBrokerAccount(testUserId, Broker.ANGEL_ONE, credentials);
      const found = await findBrokerAccountById(created.id);

      expect(found).toBeDefined();
      expect(found?.id).toBe(created.id);
      expect(found?.userId).toBe(testUserId);
    });

    it.skipIf(!isDbAvailable)('should return null for non-existent ID', async () => {
      const found = await findBrokerAccountById('00000000-0000-0000-0000-000000000000');
      expect(found).toBeNull();
    });

    it.skipIf(!isDbAvailable)('should find broker account by user and broker', async () => {
      const credentials = {
        clientId: 'TEST123',
        apiKey: 'test-api-key',
        apiSecret: 'test-api-secret',
        totpSeed: 'JBSWY3DPEHPK3PXP',
      };

      await createBrokerAccount(testUserId, Broker.ANGEL_ONE, credentials);
      const found = await findBrokerAccountByUserAndBroker(testUserId, Broker.ANGEL_ONE);

      expect(found).toBeDefined();
      expect(found?.userId).toBe(testUserId);
      expect(found?.broker).toBe(Broker.ANGEL_ONE);
    });

    it.skipIf(!isDbAvailable)('should upsert broker account (create or update)', async () => {
      const credentials = {
        clientId: 'TEST123',
        apiKey: 'test-api-key',
        apiSecret: 'test-api-secret',
        totpSeed: 'JBSWY3DPEHPK3PXP',
      };

      // First call should create
      const firstAccount = await createBrokerAccount(testUserId, Broker.ANGEL_ONE, credentials);
      expect(firstAccount.clientId).toBe('TEST123');

      // Second call with different clientId should update
      const updatedCredentials = {
        ...credentials,
        clientId: 'UPDATED123',
      };
      const secondAccount = await createBrokerAccount(testUserId, Broker.ANGEL_ONE, updatedCredentials);
      expect(secondAccount.clientId).toBe('UPDATED123');
      expect(secondAccount.id).toBe(firstAccount.id); // Same account ID
    });

    it.skipIf(!isDbAvailable)('should find all broker accounts for user', async () => {
      const credentials = {
        clientId: 'TEST123',
        apiKey: 'test-api-key',
        apiSecret: 'test-api-secret',
        totpSeed: 'JBSWY3DPEHPK3PXP',
      };

      await createBrokerAccount(testUserId, Broker.ANGEL_ONE, credentials);

      const accounts = await findBrokerAccountsByUserId(testUserId);

      expect(accounts).toHaveLength(1);
      expect(accounts[0].userId).toBe(testUserId);
    });

    it.skipIf(!isDbAvailable)('should decrypt broker account credentials', async () => {
      const credentials = {
        clientId: 'TEST123',
        apiKey: 'test-api-key-decrypted',
        apiSecret: 'test-api-secret-decrypted',
        totpSeed: 'JBSWY3DPEHPK3PXP',
      };

      const created = await createBrokerAccount(testUserId, Broker.ANGEL_ONE, credentials);
      const decrypted = await getDecryptedBrokerAccount(created.id);

      expect(decrypted).toBeDefined();
      expect(decrypted?.apiKey).toBe(credentials.apiKey);
      expect(decrypted?.apiSecret).toBe(credentials.apiSecret);
      expect(decrypted?.totpSeed).toBe(credentials.totpSeed);
    });

    it.skipIf(!isDbAvailable)('should delete broker account', async () => {
      const credentials = {
        clientId: 'TEST123',
        apiKey: 'test-api-key',
        apiSecret: 'test-api-secret',
        totpSeed: 'JBSWY3DPEHPK3PXP',
      };

      const created = await createBrokerAccount(testUserId, Broker.ANGEL_ONE, credentials);
      await deleteBrokerAccount(created.id);

      const found = await findBrokerAccountById(created.id);
      expect(found).toBeNull();
    });
  });

  describe('MockBroker', () => {
    let broker: MockBroker;

    beforeEach(() => {
      broker = new MockBroker();
    });

    describe('login()', () => {
      it('should return session token', async () => {
        const response = await broker.login();

        expect(response).toBeDefined();
        expect(response.sessionToken).toBe('mock-session-token-12345');
        expect(response.feedToken).toBe('mock-feed-token-67890');
      });
    });

    describe('getLTP()', () => {
      it('should require login before getting LTP', async () => {
        await expect(broker.getLTP('SBIN-EQ')).rejects.toThrow('Not authenticated');
      });

      it('should return deterministic LTP for symbol', async () => {
        await broker.login();

        const ltp1 = await broker.getLTP('SBIN-EQ');
        const ltp2 = await broker.getLTP('SBIN-EQ');

        expect(ltp1.symbol).toBe('SBIN-EQ');
        expect(ltp1.ltp).toBeGreaterThan(0);
        expect(ltp1.ltp).toBe(ltp2.ltp); // Deterministic
        expect(ltp1.timestamp).toEqual(new Date('2026-01-02T10:00:00.000Z'));
      });

      it('should return different LTP for different symbols', async () => {
        await broker.login();

        const sbin = await broker.getLTP('SBIN-EQ');
        const hdfc = await broker.getLTP('HDFCBANK-EQ');

        expect(sbin.ltp).not.toBe(hdfc.ltp);
      });
    });

    describe('placeOrder()', () => {
      it('should require login before placing order', async () => {
        await expect(
          broker.placeOrder({
            symbol: 'SBIN-EQ',
            quantity: 10,
            side: OrderSide.BUY,
            orderType: OrderType.MARKET,
            productType: ProductType.INTRADAY,
          }),
        ).rejects.toThrow('Not authenticated');
      });

      it('should place market order successfully', async () => {
        await broker.login();

        const response = await broker.placeOrder({
          symbol: 'SBIN-EQ',
          quantity: 10,
          side: OrderSide.BUY,
          orderType: OrderType.MARKET,
          productType: ProductType.INTRADAY,
        });

        expect(response.status).toBe('SUCCESS');
        expect(response.orderId).toBeDefined();
        expect(response.orderId).toContain('MOCK-');
      });

      it('should place limit order successfully', async () => {
        await broker.login();

        const response = await broker.placeOrder({
          symbol: 'SBIN-EQ',
          quantity: 10,
          side: OrderSide.BUY,
          orderType: OrderType.LIMIT,
          productType: ProductType.DELIVERY,
          price: 500.50,
        });

        expect(response.status).toBe('SUCCESS');
        expect(response.orderId).toBeDefined();
      });

      it('should require price for limit orders', async () => {
        await broker.login();

        await expect(
          broker.placeOrder({
            symbol: 'SBIN-EQ',
            quantity: 10,
            side: OrderSide.SELL,
            orderType: OrderType.LIMIT,
            productType: ProductType.INTRADAY,
          }),
        ).rejects.toThrow('Price is required for LIMIT orders');
      });

      it('should reject zero or negative quantity', async () => {
        await broker.login();

        await expect(
          broker.placeOrder({
            symbol: 'SBIN-EQ',
            quantity: 0,
            side: OrderSide.BUY,
            orderType: OrderType.MARKET,
            productType: ProductType.INTRADAY,
          }),
        ).rejects.toThrow('Quantity must be positive');
      });

      it('should generate deterministic order IDs', async () => {
        await broker.login();

        const order1 = await broker.placeOrder({
          symbol: 'SBIN-EQ',
          quantity: 10,
          side: OrderSide.BUY,
          orderType: OrderType.MARKET,
          productType: ProductType.INTRADAY,
        });

        broker.reset();
        await broker.login();

        const order2 = await broker.placeOrder({
          symbol: 'SBIN-EQ',
          quantity: 10,
          side: OrderSide.BUY,
          orderType: OrderType.MARKET,
          productType: ProductType.INTRADAY,
        });

        expect(order1.orderId).toBe(order2.orderId);
      });
    });

    describe('exitOrder()', () => {
      it('should require login before exiting order', async () => {
        await expect(
          broker.exitOrder({ orderId: 'MOCK-123' }),
        ).rejects.toThrow('Not authenticated');
      });

      it('should exit full order successfully', async () => {
        await broker.login();

        const placeResponse = await broker.placeOrder({
          symbol: 'SBIN-EQ',
          quantity: 10,
          side: OrderSide.BUY,
          orderType: OrderType.MARKET,
          productType: ProductType.INTRADAY,
        });

        const exitResponse = await broker.exitOrder({
          orderId: placeResponse.orderId,
        });

        expect(exitResponse.status).toBe('SUCCESS');
        expect(exitResponse.orderId).toBe(placeResponse.orderId);
      });

      it('should exit partial order successfully', async () => {
        await broker.login();

        const placeResponse = await broker.placeOrder({
          symbol: 'SBIN-EQ',
          quantity: 10,
          side: OrderSide.BUY,
          orderType: OrderType.MARKET,
          productType: ProductType.INTRADAY,
        });

        const exitResponse = await broker.exitOrder({
          orderId: placeResponse.orderId,
          quantity: 5,
        });

        expect(exitResponse.status).toBe('SUCCESS');
      });

      it('should reject exit of non-existent order', async () => {
        await broker.login();

        await expect(
          broker.exitOrder({ orderId: 'FAKE-ORDER-123' }),
        ).rejects.toThrow('Order FAKE-ORDER-123 not found');
      });

      it('should reject partial exit exceeding order quantity', async () => {
        await broker.login();

        const placeResponse = await broker.placeOrder({
          symbol: 'SBIN-EQ',
          quantity: 10,
          side: OrderSide.BUY,
          orderType: OrderType.MARKET,
          productType: ProductType.INTRADAY,
        });

        await expect(
          broker.exitOrder({
            orderId: placeResponse.orderId,
            quantity: 20,
          }),
        ).rejects.toThrow('Exit quantity (20) exceeds order quantity (10)');
      });

      it('should reject zero or negative exit quantity', async () => {
        await broker.login();

        const placeResponse = await broker.placeOrder({
          symbol: 'SBIN-EQ',
          quantity: 10,
          side: OrderSide.BUY,
          orderType: OrderType.MARKET,
          productType: ProductType.INTRADAY,
        });

        await expect(
          broker.exitOrder({
            orderId: placeResponse.orderId,
            quantity: 0,
          }),
        ).rejects.toThrow('Exit quantity must be positive');
      });
    });

    describe('reset()', () => {
      it('should reset broker state', async () => {
        await broker.login();
        broker.reset();

        await expect(broker.getLTP('SBIN-EQ')).rejects.toThrow('Not authenticated');
      });
    });
  });
});
