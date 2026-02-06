/**
 * Verify Contract Master Download
 * 
 * Quick script to verify the contract master file and show statistics
 */

import fs from 'fs';
import path from 'path';

const filePath = path.join(process.cwd(), 'data', 'angel-one-contract-master.json');

console.log('🔍 Verifying Contract Master...\n');

if (!fs.existsSync(filePath)) {
  console.error('❌ File not found:', filePath);
  console.log('\nRun: ./download-contract-master.sh');
  process.exit(1);
}

const stats = fs.statSync(filePath);
console.log(`📁 File: ${filePath}`);
console.log(`📊 Size: ${(stats.size / (1024 * 1024)).toFixed(2)} MB`);

try {
  const data = fs.readFileSync(filePath, 'utf-8');
  const instruments = JSON.parse(data);
  
  console.log(`✅ Valid JSON with ${instruments.length.toLocaleString()} instruments\n`);
  
  // Statistics
  const stats: any = {
    byExchange: {},
    byInstrumentType: {},
    niftyOptions: 0,
    bankniftyOptions: 0,
    niftyFutures: 0,
    mcxCommodities: 0,
  };
  
  instruments.forEach((inst: any) => {
    stats.byExchange[inst.exch_seg] = (stats.byExchange[inst.exch_seg] || 0) + 1;
    stats.byInstrumentType[inst.instrumenttype] = (stats.byInstrumentType[inst.instrumenttype] || 0) + 1;
    
    if (inst.name === 'NIFTY' && inst.exch_seg === 'NFO' && inst.instrumenttype === 'OPTIDX') {
      stats.niftyOptions++;
    }
    if (inst.name === 'BANKNIFTY' && inst.exch_seg === 'NFO' && inst.instrumenttype === 'OPTIDX') {
      stats.bankniftyOptions++;
    }
    if (inst.name === 'NIFTY' && inst.exch_seg === 'NFO' && inst.instrumenttype === 'FUTIDX') {
      stats.niftyFutures++;
    }
    if (inst.exch_seg === 'MCX') {
      stats.mcxCommodities++;
    }
  });
  
  console.log('📊 By Exchange:');
  Object.entries(stats.byExchange).forEach(([exchange, count]) => {
    console.log(`  ${exchange.padEnd(10)}: ${count.toLocaleString().padStart(7)} instruments`);
  });
  
  console.log('\n📈 Key Instruments:');
  console.log(`  NIFTY Options    : ${stats.niftyOptions.toLocaleString()} contracts`);
  console.log(`  BANKNIFTY Options: ${stats.bankniftyOptions.toLocaleString()} contracts`);
  console.log(`  NIFTY Futures    : ${stats.niftyFutures.toLocaleString()} contracts`);
  console.log(`  MCX Commodities  : ${stats.mcxCommodities.toLocaleString()} contracts`);
  
  // Sample instruments
  console.log('\n📝 Sample Instruments:\n');
  
  // NIFTY Index
  const niftyIndex = instruments.find((s: any) => s.symbol === 'NIFTY' && s.exch_seg === 'NSE');
  if (niftyIndex) {
    console.log('NIFTY Index:');
    console.log(JSON.stringify(niftyIndex, null, 2));
  }
  
  // NIFTY Option
  const niftyOption = instruments.find((s: any) => 
    s.name === 'NIFTY' && s.exch_seg === 'NFO' && s.instrumenttype === 'OPTIDX'
  );
  if (niftyOption) {
    console.log('\nSample NIFTY Option:');
    console.log(JSON.stringify(niftyOption, null, 2));
  }
  
  console.log('\n✨ Contract master verification complete!');
  
} catch (error) {
  console.error('❌ Error reading file:', error);
  process.exit(1);
}
