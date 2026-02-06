import {
  BrokerClient,
  LoginResponse,
  OrderResponse,
  PlaceOrderParams,
  ExitOrderParams,
  OrderType,
} from './broker-client.interface';

/**
 * Mock broker implementation for testing
 * Uses deterministic responses based on inputs
 * No randomness, no external calls
 */
export class MockBroker implements BrokerClient {
  private isLoggedIn = false;
  private orders: Map<string, { quantity: number; symbol: string }> = new Map();

  /**
   * Mock authenticate - same as login for compatibility
   */
  async authenticate(): Promise<void> {
    await this.login();
  }

  /**
   * Mock login - always succeeds with deterministic token
   */
  async login(): Promise<LoginResponse> {
    this.isLoggedIn = true;
    return {
      sessionToken: 'mock-session-token-12345',
      feedToken: 'mock-feed-token-67890',
    };
  }

  /**
   * Get mock LTP - returns deterministic price based on symbol
   * Price is calculated from symbol hash for consistency
   */
  async getLTP(symbol: string): Promise<number> {
    if (!this.isLoggedIn) {
      throw new Error('Not authenticated. Call login() first.');
    }

    // Generate deterministic price from symbol
    const price = this.generateDeterministicPrice(symbol);
    return price;
  }

  /**
   * Get mock user profile
   */
  async getUserProfile(): Promise<{ name: string; email?: string; clientId: string }> {
    if (!this.isLoggedIn) {
      throw new Error('Not authenticated. Call login() first.');
    }

    return {
      name: 'Mock User',
      email: 'mock@example.com',
      clientId: 'MOCK12345',
    };
  }

  /**
   * Place mock order - returns deterministic order ID and execution price
   */
  async placeOrder(params: PlaceOrderParams): Promise<OrderResponse> {
    if (!this.isLoggedIn) {
      throw new Error('Not authenticated. Call login() first.');
    }

    // Validate LIMIT orders have price
    if (params.orderType === OrderType.LIMIT && !params.price) {
      throw new Error('Price is required for LIMIT orders');
    }

    // Validate quantity
    if (params.quantity <= 0) {
      throw new Error('Quantity must be positive');
    }

    // Generate deterministic order ID from params
    const orderId = this.generateOrderId(params);

    // Get execution price - use provided price for LIMIT orders, otherwise get LTP
    const executionPrice = params.orderType === OrderType.LIMIT && params.price
      ? params.price
      : this.generateDeterministicPrice(params.symbol);

    // Store order for exit operations
    this.orders.set(orderId, {
      quantity: params.quantity,
      symbol: params.symbol,
    });

    return {
      orderId,
      status: 'SUCCESS',
      price: executionPrice,
      message: `Order placed successfully for ${params.symbol}`,
    };
  }

  /**
   * Exit mock order - places opposite order to close position
   */
  async exitOrder(params: ExitOrderParams): Promise<OrderResponse> {
    if (!this.isLoggedIn) {
      throw new Error('Not authenticated. Call login() first.');
    }

    let orderDetails: { quantity: number; symbol: string } | undefined;
    let exitQuantity = params.quantity;
    let exitSymbol = params.symbol;

    // If orderId is provided, look up the order
    if (params.orderId) {
      orderDetails = this.orders.get(params.orderId);
      if (!orderDetails) {
        throw new Error(`Order ${params.orderId} not found`);
      }
      // Use provided quantity, or default to full order quantity if not specified
      exitQuantity = params.quantity !== undefined ? params.quantity : orderDetails.quantity;
      exitSymbol = params.symbol || orderDetails.symbol;
    } else {
      // Validate required parameters
      if (!exitSymbol || exitQuantity === undefined) {
        throw new Error('Either orderId or symbol and quantity must be provided');
      }
    }

    // Validate quantity
    if (exitQuantity <= 0) {
      throw new Error('Exit quantity must be positive');
    }

    // Check if exiting more than the order quantity
    if (orderDetails && exitQuantity > orderDetails.quantity) {
      throw new Error(`Exit quantity (${exitQuantity}) exceeds order quantity (${orderDetails.quantity})`);
    }

    // Get exit price (current market price)
    const exitPrice = this.generateDeterministicPrice(exitSymbol);

    // Generate exit order ID
    const orderId = params.orderId || `EXIT-${exitSymbol}-${exitQuantity}-${params.side || 'SELL'}`;

    // Remove or update the original order
    if (params.orderId && orderDetails) {
      if (exitQuantity >= orderDetails.quantity) {
        // Full exit
        this.orders.delete(params.orderId);
      } else {
        // Partial exit
        this.orders.set(params.orderId, {
          ...orderDetails,
          quantity: orderDetails.quantity - exitQuantity,
        });
      }
    }

    return {
      orderId,
      status: 'SUCCESS',
      price: exitPrice,
      message: 'Order exited successfully',
    };
  }

  /**
   * Generate deterministic price from symbol
   * Same symbol always returns same price
   */
  private generateDeterministicPrice(symbol: string): number {
    // Simple hash function for determinism
    let hash = 0;
    for (let i = 0; i < symbol.length; i++) {
      hash = (hash << 5) - hash + symbol.charCodeAt(i);
      hash = hash & hash; // Convert to 32bit integer
    }

    // Convert to price range 100-10000
    const price = 100 + (Math.abs(hash) % 9900);
    return Math.round(price * 100) / 100; // Round to 2 decimals
  }

  /**
   * Generate deterministic order ID from order params
   */
  private generateOrderId(params: PlaceOrderParams): string {
    const parts = [
      params.symbol,
      params.quantity.toString(),
      params.side,
      params.orderType,
      params.productType,
    ];
    const combined = parts.join('-');

    // Create simple hash
    let hash = 0;
    for (let i = 0; i < combined.length; i++) {
      hash = (hash << 5) - hash + combined.charCodeAt(i);
      hash = hash & hash;
    }

    return `MOCK-${Math.abs(hash)}`;
  }

  /**
   * Reset mock state (useful for testing)
   */
  reset(): void {
    this.isLoggedIn = false;
    this.orders.clear();
  }
}
