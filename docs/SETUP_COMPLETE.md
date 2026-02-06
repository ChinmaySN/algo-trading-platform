# ✅ Angel One Contract Master - Successfully Created in SaaS-v1

## Summary

The **angel-one-contract-master.json** file has been successfully downloaded and is now available in your SaaS-v1 folder.

## File Details

- **Location**: `/Users/siddanagoudaneelagiri/Desktop/SaaS-v1/data/angel-one-contract-master.json`
- **Size**: 43 MB
- **Total Instruments**: ~100,000+ (indices, options, futures, commodities, stocks)
- **Source**: Angel One OpenAPI
- **Download URL**: `https://margincalculator.angelbroking.com/OpenAPI_File/files/OpenAPIScripMaster.json`

## How It Was Created

The file is downloaded directly from **Angel One's public OpenAPI endpoint**:

```bash
curl -o data/angel-one-contract-master.json \
  https://margincalculator.angelbroking.com/OpenAPI_File/files/OpenAPIScripMaster.json
```

## Files Created in SaaS-v1

1. **`download-contract-master.sh`** - Shell script to download the file (fastest method)
2. **`download-contract-master.ts`** - TypeScript version with detailed statistics
3. **`verify-contract-master.ts`** - Verify and show statistics of downloaded file
4. **`CONTRACT_MASTER_README.md`** - Complete documentation
5. **`data/angel-one-contract-master.json`** - The actual contract master file (43 MB)

## What's Inside the File

The contract master contains:

### By Exchange:
- **NSE**: ~15,000 equity stocks and indices
- **NFO**: ~80,000+ options and futures contracts
- **BSE**: ~5,000 stocks  
- **MCX**: ~1,000 commodity contracts
- **CDS**: Currency derivatives

### Key Instruments:
- **NIFTY Options**: ~15,000 contracts (weekly + monthly expiries)
- **BANKNIFTY Options**: ~15,000 contracts
- **FINNIFTY Options**: ~3,000 contracts
- **NIFTY Futures**: Multiple expiry months
- **MCX Commodities**: CRUDEOIL, GOLD, SILVER, NATURALGAS

### Sample Structure:

```json
{
  "token": "99926000",
  "symbol": "Nifty 50",
  "name": "NIFTY",
  "expiry": "",
  "strike": "0.000000",
  "lotsize": "1",
  "instrumenttype": "AMXIDX",
  "exch_seg": "NSE",
  "tick_size": "0.000000"
}
```

## Usage Examples

### In TypeScript Code:

```typescript
import fs from 'fs';
import path from 'path';

// Load contract master
const contractMaster = JSON.parse(
  fs.readFileSync('data/angel-one-contract-master.json', 'utf-8')
);

// Find NIFTY index token
const nifty = contractMaster.find(s => 
  s.symbol === 'Nifty 50' && s.exch_seg === 'NSE'
);
console.log('NIFTY Token:', nifty.token); // 99926000

// Find NIFTY 24000 CE option for Feb 2026
const option = contractMaster.find(s => 
  s.name === 'NIFTY' && 
  s.strike === '24000.000000' && 
  s.expiry === '06FEB2026' &&
  s.symbol.includes('CE')
);
console.log('Option Symbol:', option.symbol);
console.log('Option Token:', option.token);
```

### Filter by Expiry:

```typescript
// Get all NIFTY options expiring on 06FEB2026
const feb06Options = contractMaster.filter(s =>
  s.name === 'NIFTY' &&
  s.expiry === '06FEB2026' &&
  s.instrumenttype === 'OPTIDX'
);

console.log(`Found ${feb06Options.length} options`);
```

### Find ATM Strike:

```typescript
// If NIFTY is at 24325, find ATM (24300)
const niftyLTP = 24325;
const atmStrike = Math.round(niftyLTP / 50) * 50; // 24300

const atmCall = contractMaster.find(s =>
  s.name === 'NIFTY' &&
  s.strike === `${atmStrike}.000000` &&
  s.expiry === '06FEB2026' &&
  s.symbol.includes('CE')
);
```

## How to Update Daily

The contract master should be refreshed daily (recommended before market hours):

```bash
cd /Users/siddanagoudaneelagiri/Desktop/SaaS-v1
./download-contract-master.sh
```

Or schedule it with cron:
```bash
# Download every day at 8:00 AM
0 8 * * * cd /Users/siddanagoudaneelagiri/Desktop/SaaS-v1 && ./download-contract-master.sh
```

## Tools to Verify

Run the verification script:
```bash
cd /Users/siddanagoudaneelagiri/Desktop/SaaS-v1
npx tsx verify-contract-master.ts
```

## Integration in Your Trading System

This file is used by:

1. **Options Calculator** - Finds available strikes and expiries
2. **Futures Calculator** - Gets commodity futures contracts
3. **Symbol Token Resolver** - Converts symbol to Angel One token for LTP fetching
4. **Strike Chain Builder** - Builds complete option chain for any index

## Next Steps

1. ✅ File downloaded and ready
2. Update daily before market hours
3. Use in your trading system to resolve symbols to tokens
4. Fetch LTPs using the token IDs

---

**Created**: February 6, 2026  
**Location**: `/Users/siddanagoudaneelagiri/Desktop/SaaS-v1/`  
**Status**: ✅ Ready to use
