const { PrismaClient } = require('@prisma/client');

async function testConnection() {
  const prisma = new PrismaClient();
  
  try {
    console.log('🔄 Testing database connection...');
    await prisma.$connect();
    console.log('✅ Database connection successful!');
    
    // Test a simple query
    const result = await prisma.$queryRaw`SELECT 1 as test`;
    console.log('✅ Database query successful:', result);
    
    console.log('🎉 Your database is ready! You can now run the application.');
  } catch (error) {
    console.error('❌ Database connection failed:', error.message);
    console.log('\n💡 If you see "Can\'t reach database server", your Supabase database is paused.');
    console.log('   Go to https://supabase.com/dashboard and resume your project.');
  } finally {
    await prisma.$disconnect();
  }
}

testConnection();
