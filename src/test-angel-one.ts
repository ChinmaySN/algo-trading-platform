import 'dotenv/config';
import { AngelOneBroker } from './modules/broker/angel-one-broker';
import { OrderSide, OrderType, ProductType } from './modules/broker/broker-client.interface';

/**
 * Test script to verify Angel One API connection
 */
async function testAngelOneConnection() {
  console.log('🔧 Testing Angel One API connection...\n');

  const broker = new AngelOneBroker();

  try {
    // Test 1: Authentication
    console.log('📝 Test 1: Authentication');
    await broker.authenticate();
    console.log('✅ Authentication successful');
    console.log(`   Auth Token: ${broker.getAuthToken()?.substring(0, 20)}...`);
    console.log(`   Connected: ${broker.isConnected()}\n`);

    // Test 2: Get Positions
    console.log('📝 Test 2: Fetching positions');
    const positions = await broker.getPositions();
    console.log(`✅ Fetched ${positions.length} positions`);
    if (positions.length > 0) {
      console.log('   Positions:', JSON.stringify(positions, null, 2));
    } else {
      console.log('   No open positions\n');
    }

    // Test 3: Place a test order (COMMENTED OUT FOR SAFETY)
    /*
    console.log('📝 Test 3: Placing test order');
    const orderResult = await broker.placeOrder({
      symbol: 'RELIANCE',
      quantity: 1,
      side: OrderSide.BUY,
      orderType: OrderType.MARKET,
      productType: ProductType.INTRADAY,
    });
    console.log('✅ Order placed:', orderResult);
    
    // Cancel immediately
    if (orderResult.orderId) {
      await broker.cancelOrder(orderResult.orderId);
      console.log('✅ Order cancelled\n');
    }
    */

    // Test 3: Get User Profile
    console.log('📝 Test 3: Fetching user profile');
    const profile = await broker.getUserProfile();
    console.log(`✅ Profile fetched: ${profile.name} (${profile.clientId})`);
    console.log('   Full profile:', profile);

    console.log('✨ All tests passed! Angel One integration is working.\n');
  } catch (error) {
    console.error('❌ Error:', error instanceof Error ? error.message : 'Unknown error');
    console.error('\nFull error:', error);
    process.exit(1);
  }
}

// Run tests
testAngelOneConnection();
