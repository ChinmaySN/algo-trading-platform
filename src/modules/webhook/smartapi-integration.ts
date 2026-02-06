/**
 * SmartAPI Integration
 * - Resolves a `STRAT_...` token to a strategy
 * - Loads the associated broker account, decrypts credentials
 * - Creates and authenticates an `AngelOneBroker` client
 * - Exposes helper methods used by the execution controller
 */

import { BrokerClient, PlaceOrderParams } from '../broker/broker-client.interface';
import { AngelOneBroker } from '../broker/angel-one-broker';
import { findStrategyByToken } from '../strategy/strategy.repository';
import { getDecryptedBrokerAccount } from '../broker/broker-account.repository';

export class SmartAPIIntegration {
  private broker: BrokerClient;

  constructor(broker: BrokerClient) {
    this.broker = broker;
  }

  /**
   * Create instance from strategy token (STRAT_xxx)
   * Attempts to load strategy -> broker account -> decrypted credentials,
   * then instantiates and logs in AngelOneBroker.
   */
  static async fromStrategyToken(strategyToken: string): Promise<SmartAPIIntegration> {
    // Validate token
    if (!strategyToken || !strategyToken.startsWith('STRAT_')) {
      throw new Error('Invalid strategy token');
    }

    // Resolve strategy
    const strategy = await findStrategyByToken(strategyToken);
    if (!strategy) {
      throw new Error(`Strategy not found for token ${strategyToken}`);
    }

    // Load broker account and decrypt credentials
    const acct = await getDecryptedBrokerAccount(strategy.brokerAccountId);
    if (!acct) {
      throw new Error(`Broker account ${strategy.brokerAccountId} not found`);
    }

    // Build credentials object expected by AngelOneBroker
    const creds = {
      apiKey: acct.apiKey,
      clientId: acct.clientId,
      password: acct.apiSecret || '',
      totpSecret: acct.totpSeed,
    };

    const broker = new AngelOneBroker(creds as any);

    // Attempt to login; let caller handle failures
    await broker.login();

    return new SmartAPIIntegration(broker);
  }

  getBroker(): BrokerClient {
    return this.broker;
  }

  /**
   * Convenience wrapper used by execution controller to fetch underlying LTP
   */
  async getUnderlyingLTP(underlying: string): Promise<number> {
    // AngelOneBroker#getLTP expects a tradingsymbol or instrument identifier
    return (this.broker as AngelOneBroker).getLTP(underlying);
  }

  /**
   * Place an order through the underlying broker client
   */
  async placeOrder(params: PlaceOrderParams) {
    return (this.broker as AngelOneBroker).placeOrder(params);
  }
}
