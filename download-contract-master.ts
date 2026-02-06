/**
 * Download Angel One Contract Master
 * 
 * This script downloads the complete instrument master from Angel One
 * and saves it to data/angel-one-contract-master.json
 * 
 * The contract master contains all tradable instruments including:
 * - NSE Indices (NIFTY, BANKNIFTY)
 * - NFO Options & Futures
 * - MCX Commodities
 * - BSE, MCX symbols
 * 
 * URL: https://margincalculator.angelbroking.com/OpenAPI_File/files/OpenAPIScripMaster.json
 */

import https from 'https';
import fs from 'fs';
import path from 'path';

const CONTRACT_MASTER_URL = 'https://margincalculator.angelbroking.com/OpenAPI_File/files/OpenAPIScripMaster.json';
const OUTPUT_DIR = path.join(process.cwd(), 'data');
const OUTPUT_FILE = path.join(OUTPUT_DIR, 'angel-one-contract-master.json');

console.log('📥 Downloading Angel One Contract Master...');
console.log(`URL: ${CONTRACT_MASTER_URL}`);
console.log(`Output: ${OUTPUT_FILE}\n`);

https.get(CONTRACT_MASTER_URL, (res) => {
  if (res.statusCode !== 200) {
    console.error(`❌ Failed to download: HTTP ${res.statusCode}`);
    process.exit(1);
  }

  let data = '';
  let totalBytes = 0;

  res.on('data', (chunk) => {
    data += chunk;
    totalBytes += chunk.length;
    // Show progress
    if (totalBytes % (1024 * 1024) === 0) {
      console.log(`Downloaded ${(totalBytes / (1024 * 1024)).toFixed(1)} MB...`);
    }
  });

  res.on('end', () => {
    try {
      console.log(`\n✅ Downloaded ${(totalBytes / (1024 * 1024)).toFixed(2)} MB`);
      
      // Parse JSON to validate
      console.log('🔍 Validating JSON...');
      const instruments = JSON.parse(data);
      console.log(`✅ Valid JSON with ${instruments.length.toLocaleString()} instruments`);

      // Create data directory if it doesn't exist
      if (!fs.existsSync(OUTPUT_DIR)) {
        fs.mkdirSync(OUTPUT_DIR, { recursive: true });
        console.log(`📁 Created directory: ${OUTPUT_DIR}`);
      }

      // Write to file
      console.log('💾 Saving to file...');
      fs.writeFileSync(OUTPUT_FILE, data, 'utf-8');
      console.log(`✅ Saved to: ${OUTPUT_FILE}`);

      // Show sample statistics
      console.log('\n📊 Statistics:');
      const byExchange = instruments.reduce((acc: any, inst: any) => {
        acc[inst.exch_seg] = (acc[inst.exch_seg] || 0) + 1;
        return acc;
      }, {});

      Object.entries(byExchange).forEach(([exchange, count]) => {
        console.log(`  ${exchange}: ${count.toLocaleString()} instruments`);
      });

      // Show sample NIFTY options
      const niftyOptions = instruments.filter((s: any) => 
        s.name === 'NIFTY' && s.exch_seg === 'NFO' && s.instrumenttype === 'OPTIDX'
      );
      console.log(`\n📈 NIFTY Options: ${niftyOptions.length.toLocaleString()}`);

      // Show sample BANKNIFTY options
      const bnfOptions = instruments.filter((s: any) => 
        s.name === 'BANKNIFTY' && s.exch_seg === 'NFO' && s.instrumenttype === 'OPTIDX'
      );
      console.log(`📈 BANKNIFTY Options: ${bnfOptions.length.toLocaleString()}`);

      console.log('\n✨ Contract master download complete!');
      console.log(`File size: ${(fs.statSync(OUTPUT_FILE).size / (1024 * 1024)).toFixed(2)} MB`);
      
    } catch (error) {
      console.error('❌ Error processing data:', error);
      process.exit(1);
    }
  });

  res.on('error', (error) => {
    console.error('❌ Download error:', error);
    process.exit(1);
  });
});
