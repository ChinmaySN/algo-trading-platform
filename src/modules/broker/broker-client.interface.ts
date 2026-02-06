/**
 * Order side (Buy or Sell)
 */
export enum OrderSide {
  BUY = 'BUY',
  SELL = 'SELL',
}

/**
 * Order type
 */
export enum OrderType {
  MARKET = 'MARKET',
  LIMIT = 'LIMIT',
}

/**
 * Product type
 */
export enum ProductType {
  INTRADAY = 'INTRADAY',
  DELIVERY = 'DELIVERY',
}

/**
 * Parameters for placing an order
 */
export interface PlaceOrderParams {
  symbol: string;
  quantity: number;
  side: OrderSide;
  orderType: OrderType;
  productType: ProductType;
  price?: number; // Required for LIMIT orders
  exchange?: string; // Exchange (NSE, NFO, MCX, BSE) - defaults to NSE
}

/**
 * Parameters for exiting an order/position
 */
export interface ExitOrderParams {
  symbol: string;
  exchange?: string;
  side: string; // 'BUY' or 'SELL' (opposite of entry)
  quantity: number;
  productType: string;
  orderId?: string; // Optional for broker-specific exit tracking
}

/**
 * Order placement response
 */
export interface OrderResponse {
  orderId: string;
  status: string;
  price?: number; // Execution price (required for successful orders)
  message?: string;
}

/**
 * Login response containing session token
 */
export interface LoginResponse {
  sessionToken: string;
  feedToken?: string;
}

/**
 * Last traded price response
 */
export interface LTPResponse {
  symbol: string;
  ltp: number;
  timestamp: Date;
}

/**
 * User profile information
 */
export interface UserProfile {
  name: string;
  email?: string;
  clientId: string;
}

/**
 * Position information
 */
export interface Position {
  symbol: string;
  quantity: number;
  averagePrice: number;
  currentPrice?: number;
  pnl?: number;
}

/**
 * Abstraction for broker operations
 * All implementations must provide these methods
 */
export interface BrokerClient {
  /**
   * Authenticate with broker and establish session
   */
  login(): Promise<LoginResponse>;

  /**
   * Get user profile information
   */
  getUserProfile(): Promise<UserProfile>;

  /**
   * Get last traded price for a symbol. Returns numeric LTP.
   */
  getLTP(symbol: string, exchange?: string): Promise<number>;

  /**
   * Place a new order
   */
  placeOrder(params: PlaceOrderParams): Promise<OrderResponse>;

  /**
   * Exit an existing order (full or partial)
   */
  exitOrder(params: ExitOrderParams): Promise<OrderResponse>;
}
