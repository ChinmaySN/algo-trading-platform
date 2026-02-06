# Angel One Contract Master Setup

## What is this file?

The **angel-one-contract-master.json** is a comprehensive JSON file containing ALL tradable instruments from Angel One broker, including:

- **NSE Indices**: NIFTY, BANKNIFTY, FINNIFTY
- **NFO Options**: All NIFTY/BANKNIFTY options with strikes and expiry dates
- **NFO Futures**: Index and stock futures
- **MCX Commodities**: CRUDEOIL, GOLD, SILVER, NATURALGAS
- **Equity stocks**: NSE and BSE listed stocks

## File Details

- **Source**: Angel One OpenAPI
- **URL**: https://margincalculator.angelbroking.com/OpenAPI_File/files/OpenAPIScripMaster.json
- **Size**: ~15-30 MB (contains 100,000+ instruments)
- **Format**: JSON array of instrument objects
- **Update Frequency**: Daily (recommended to download fresh copy daily)

## Sample Structure

```json
[
  {
    "token": "99926000",
    "symbol": "NIFTY",
    "name": "NIFTY",
    "expiry": "",
    "strike": "-1.000000",
    "lotsize": "75",
    "instrumenttype": "AMXIDX",
    "exch_seg": "NSE",
    "tick_size": "5.000000"
  },
  {
    "token": "43024",
    "symbol": "NIFTY06FEB2624000CE",
    "name": "NIFTY",
    "expiry": "06FEB2026",
    "strike": "24000.000000",
    "lotsize": "75",
    "instrumenttype": "OPTIDX",
    "exch_seg": "NFO",
    "tick_size": "5.000000"
  }
]
```

## How to Download

### Method 1: Using Shell Script (Recommended)
```bash
cd /Users/siddanagoudaneelagiri/Desktop/SaaS-v1
./download-contract-master.sh
```

### Method 2: Using TypeScript Script
```bash
cd /Users/siddanagoudaneelagiri/Desktop/SaaS-v1
npx tsx download-contract-master.ts
```

### Method 3: Direct curl command
```bash
cd /Users/siddanagoudaneelagiri/Desktop/SaaS-v1
mkdir -p data
curl -o data/angel-one-contract-master.json \
  https://margincalculator.angelbroking.com/OpenAPI_File/files/OpenAPIScripMaster.json
```

## Usage in Code

```typescript
import fs from 'fs';
import path from 'path';

// Load contract master
const contractMasterPath = path.join(process.cwd(), 'data', 'angel-one-contract-master.json');
const instruments = JSON.parse(fs.readFileSync(contractMasterPath, 'utf-8'));

// Find NIFTY index
const nifty = instruments.find(s => s.symbol === 'NIFTY' && s.exch_seg === 'NSE');
console.log('NIFTY Token:', nifty.token); // 99926000

// Find specific option
const option = instruments.find(s => 
  s.symbol === 'NIFTY06FEB2624000CE' && s.exch_seg === 'NFO'
);
console.log('Option Token:', option.token);
```

## Update Schedule

⚠️ **Important**: Download a fresh copy daily before market hours to get:
- Latest expiry dates
- New weekly options
- Updated lot sizes
- New listings

## File Location

Save to: `data/angel-one-contract-master.json`

This location is used by:
- `src/modules/execution/options-calculator.ts`
- `src/modules/execution/futures-calculator.ts`
- `src/modules/broker/angel-one-broker.ts`
