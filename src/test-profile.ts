import 'dotenv/config';
import { AngelOneBroker } from './modules/broker/angel-one-broker';

/**
 * Test script to debug Angel One getUserProfile response
 */
async function testGetUserProfile() {
  console.log('🔧 Testing Angel One getUserProfile...\n');

  const broker = new AngelOneBroker();

  try {
    // Authenticate first
    console.log('📝 Authenticating...');
    await broker.authenticate();
    console.log('✅ Authentication successful\n');

    // Get user profile
    console.log('📝 Fetching user profile...');
    const profile = await broker.getUserProfile();
    console.log('✅ Profile fetched successfully:');
    console.log(JSON.stringify(profile, null, 2));

  } catch (error) {
    console.error('❌ Error:', error instanceof Error ? error.message : 'Unknown error');
    console.error('\nFull error:', error);
    process.exit(1);
  }
}

// Run test
testGetUserProfile();