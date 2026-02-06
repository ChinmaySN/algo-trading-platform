import { prisma } from '../src/infra/db/prisma';

async function main() {
  const accounts = await prisma.brokerAccount.findMany();
  console.log('Broker Accounts:');
  accounts.forEach(a => {
    console.log(`  ID: ${a.id}`);
    console.log(`  ClientId: ${a.clientId}`);
    console.log(`  Broker: ${a.broker}`);
    console.log(`  AccountHolderName: ${a.accountHolderName}`);
    console.log('---');
  });
  process.exit(0);
}

main().catch(e => {
  console.error('Error:', e);
  process.exit(1);
});
