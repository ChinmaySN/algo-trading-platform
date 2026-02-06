# Execution Modules Documentation

## Overview

These modules handle order execution for the trading system. They work together to:
1. Resolve ATM strikes and trading symbols
2. Fetch market data and determine limit prices
3. Execute orders with retry logic and partial fill handling
4. Interface with broker APIs (Angel One)

---

## Module Details

### 1. ATMStrikeResolver (`atm-strike-resolver.ts`)

**Purpose**: Calculates ATM (At-The-Money) strikes and generates trading symbols.

**Key Methods**:
- `getStrikeConfig(underlying)` - Returns strike interval and lot size
- `calculateATMStrike(ltp, interval)` - Rounds price to nearest strike
- `resolve(underlying, ltp, expiry, optionType)` - Complete ATM resolution
- `generateFuturesSymbol(underlying, expiry)` - Builds futures symbol

**Strike Configurations**:
```typescript
NIFTY:      50 point intervals, lot size 65
BANKNIFTY:  100 point intervals, lot size 30
FINNIFTY:   50 point intervals, lot size 40
MIDCPNIFTY: 25 point intervals, lot size 75
```

**Example**:
```typescript
const resolution = ATMStrikeResolver.resolve(
  'NIFTY',
  24387.50,  // LTP
  new Date('2026-02-12'),
  'CE'
);
// Returns: { 
//   atmStrike: 24400, 
//   lotSize: 65,
//   tradingSymbol: 'NIFTY12FEB2026CE24400'
// }
```

---

### 2. MarketDataFetcher (`market-data-fetcher.ts`)

**Purpose**: Collects market data ticks and determines optimal limit prices.

**Key Methods**:
- `collectTicks(symbol, duration)` - Collects LTP ticks (WebSocket - TODO)
- `getCurrentLTP(symbol)` - Fetches current LTP (REST API - TODO)
- `selectBestPrice(ticks, transactionType)` - Selects min (BUY) or max (SELL)
- `roundToTickSize(price, transactionType)` - Rounds to 0.05 tick size
- `getLimitPrice(symbol, transactionType)` - Main method returning limit price

**Constants**:
```typescript
TICK_COLLECTION_WINDOW_MS = 300  // 300ms tick collection
NFO_TICK_SIZE = 0.05              // Options tick size
```

**Price Selection Logic**:
- **BUY**: Uses minimum LTP from ticks (best for buyer), rounds UP
- **SELL**: Uses maximum LTP from ticks (best for seller), rounds DOWN

**Example**:
```typescript
const { price, marketData } = await MarketDataFetcher.getLimitPrice(
  'NIFTY12FEB2026CE24400',
  TransactionType.BUY
);
// Returns: {
//   price: 112.50,  // Rounded up to tick size
//   marketData: {
//     selectedPrice: 112.47,
//     ltpMin: 112.30,
//     ltpMax: 112.50,
//     tickCount: 5,
//     collectionDurationMs: 280
//   }
// }
```

---

### 3. SmartOrderExecutor (`smart-order-executor.ts`)

**Purpose**: Executes orders with retry logic and partial fill handling.

**Key Methods**:
- `checkFreezeLimit(underlying, quantity, lotSize)` - Validates freeze limits
- `placeOrder(request)` - Places order (TODO: SmartAPI integration)
- `getOrderStatus(orderId)` - Checks order status (TODO: SmartAPI integration)
- `cancelOrder(orderId)` - Cancels order (TODO: SmartAPI integration)
- `execute(request)` - Main execution method with retry logic

**Constants**:
```typescript
RETRY_TIMEOUT_MS = 9000   // 9 seconds max retry
RETRY_INTERVAL_MS = 500   // Check every 500ms
```

**Freeze Limits** (in lots):
```typescript
NIFTY:      1800 lots
BANKNIFTY:  900 lots
FINNIFTY:   1800 lots
MIDCPNIFTY: 1800 lots
```

**Execution Flow**:
1. Place initial order
2. If REJECTED → return immediately
3. If COMPLETE → return success
4. If OPEN → retry loop (9 seconds max):
   - Check status every 500ms
   - Handle partial fills
   - Cancel unfilled and retry remaining quantity
5. On timeout → cancel and return partial/timeout status

**Return Statuses**:
- `SUCCESS` - Fully filled
- `SUCCESS_PARTIAL` - Partially filled
- `REJECTED` - Rejected by exchange
- `TIMEOUT` - Timeout with no/partial fills
- `FAILED` - Error during execution
- `CANCELLED` - Manually cancelled

**Example**:
```typescript
const result = await SmartOrderExecutor.execute({
  symbol: 'NIFTY12FEB2026CE24400',
  transactionType: TransactionType.BUY,
  quantity: 65,
  price: 112.50,
  orderType: 'LIMIT'
});
// Returns: {
//   status: 'SUCCESS',
//   orderId: 'AO123456',
//   filledQuantity: 65,
//   intendedQuantity: 65,
//   averagePrice: 112.45,
//   retries: 1,
//   executionTimeMs: 1200
// }
```

---

### 4. AngelOneLiveExecutor (`angel-one-live-executor.ts`)

**Purpose**: Broker-specific adapter for Angel One live trading.

**Key Methods**:
- `placeEntryOrder(leg, price?)` - Places entry (BUY) order
- `placeExitOrder(leg, price?)` - Places exit (SELL) order
- `fetchOrderStatus(orderId)` - Gets order status
- `fetchFillPrice(orderId)` - Gets fill price

**Safety Guard**:
- Requires `ENABLE_LIVE_TRADING=true` in environment
- Throws error if not enabled (prevents accidental live orders)

**Example**:
```typescript
const executor = new AngelOneLiveExecutor(credentials);

const orderId = await executor.placeEntryOrder(leg, 112.50);
const status = await executor.fetchOrderStatus(orderId);
const fillPrice = await executor.fetchFillPrice(orderId);
```

---

### 5. BrokerExecutionInterface (`broker-execution-interface.ts`)

**Purpose**: Defines interface for broker adapters.

**Interface**:
```typescript
interface BrokerExecutor {
  placeEntryOrder(leg, price?): Promise<string>
  placeExitOrder(leg, price?): Promise<string>
  fetchOrderStatus(orderId): Promise<OrderStatus>
  fetchFillPrice(orderId): Promise<number>
}
```

**Order Status**: `'SUCCESS' | 'FAILED'`

---

## Integration Workflow

```
TradingView Webhook
  ↓
Signal Parser (determines NIFTY/BANKNIFTY)
  ↓
ATMStrikeResolver (calculates strike & symbol)
  ↓
MarketDataFetcher (gets limit price)
  ↓
SmartOrderExecutor (executes with retry)
  ↓
AngelOneLiveExecutor (broker API calls)
```

---

## Configuration

### Environment Variables

```env
# Required for live trading
ENABLE_LIVE_TRADING=false

# Angel One credentials
ANGELONE_API_KEY=your_api_key
ANGELONE_SECRET_KEY=your_secret_key
ANGELONE_CLIENT_ID=your_client_id
```

### Constants (Configurable)

**market-data-fetcher.ts**:
- `TICK_COLLECTION_WINDOW_MS = 300` - Tick collection duration
- `NFO_TICK_SIZE = 0.05` - Options tick size

**smart-order-executor.ts**:
- `RETRY_TIMEOUT_MS = 9000` - Max retry duration
- `RETRY_INTERVAL_MS = 500` - Status check interval
- `FREEZE_LIMITS` - Per-underlying freeze limits

---

## TODO Items

### Market Data Fetcher
- [ ] Implement WebSocket subscription for tick collection
- [ ] Implement REST API for getCurrentLTP
- [ ] Add caching layer for LTP

### Smart Order Executor
- [ ] Implement Angel One SmartAPI order placement
- [ ] Implement order status API
- [ ] Implement order cancellation API
- [ ] Add order book tracking

### Testing
- [ ] Add unit tests for SmartOrderExecutor
- [ ] Add integration tests with mock broker
- [ ] Load testing for high-frequency scenarios

---

## Testing

### Run Unit Tests

```bash
npm test src/tests/execution/market-data-fetcher.test.ts
```

### Test Coverage

**MarketDataFetcher**: ✅ Fully tested
- Price selection (BUY/SELL)
- Tick size rounding
- Fallback LTP handling

**SmartOrderExecutor**: ⚠️ No tests yet
**ATMStrikeResolver**: ⚠️ No tests yet

---

## Behavior Notes

### Freeze Limits
Orders exceeding freeze limits are **rejected before placement** to prevent exchange rejections.

### Partial Fills
System automatically:
1. Detects partial fills
2. Cancels unfilled quantity
3. Retries remaining quantity
4. Returns partial success if timeout

### Tick Collection
- Collects ticks for 300ms
- Selects best price based on direction
- Falls back to single LTP if WebSocket unavailable

### Price Rounding
- **BUY orders**: Round UP (favors execution, slight premium)
- **SELL orders**: Round DOWN (favors execution, slight discount)

---

## File Locations

```
src/modules/execution/
├── atm-strike-resolver.ts
├── market-data-fetcher.ts
├── smart-order-executor.ts
├── angel-one-live-executor.ts
└── broker-execution-interface.ts

src/tests/execution/
└── market-data-fetcher.test.ts
```

---

**Status**: ✅ Files copied to SaaS-v1  
**Date**: February 6, 2026
