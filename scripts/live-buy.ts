#!/usr/bin/env ts-node

/**
 * Simple CLI to call backend's /orders/live-buy endpoint.
 * Usage:
 *   npx ts-node scripts/live-buy.ts --account <id> --mpin <mpin>
 *
 * WARNING: This will attempt to place a LIVE order using your broker credentials.
 * Only run this locally when you understand the risks.
 */

import fetch from 'node-fetch';
import yargs from 'yargs';
import { hideBin } from 'yargs/helpers';

const argv = yargs(hideBin(process.argv))
  .option('account', { type: 'string', demandOption: true, describe: 'Broker account id' })
  .option('mpin', { type: 'string', demandOption: true, describe: 'One-time MPIN for login' })
  .option('symbol', { type: 'string', default: 'NIFTY', describe: 'Symbol to buy (FNO/future code)' })
  .option('quantity', { type: 'number', default: 65, describe: 'Quantity to buy' })
  .option('host', { type: 'string', default: 'http://localhost:3001', describe: 'Backend host' })
  .argv;

async function main() {
  const body = {
    brokerAccountId: argv.account,
    symbol: argv.symbol,
    quantity: argv.quantity,
    mpin: argv.mpin,
    // Defaults imply market / intraday
  };

  console.log('Posting live buy request to', argv.host, 'body:', JSON.stringify(body));

  const res = await fetch(`${argv.host}/orders/live-buy`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const data = await res.text();
  console.log('Status:', res.status);
  console.log('Response:', data);
}

main().catch((e) => {
  console.error('Error:', e);
  process.exit(1);
});
