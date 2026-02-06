/**
 * Futures Calculator Module
 * Handles MCX commodity futures resolution (CRUDEOIL)
 */

export interface FuturesDetails {
  tradingSymbol: string;   // e.g., "CRUDEOIL19JAN26FUT"
  symbolToken: string;     // Angel One symbol token
  expiry: string;          // e.g., "19JAN26"
  underlyingPrice: number; // Current futures price
  lotSize: number;         // Lot size (100 for CRUDEOIL, 10 for CRUDEOILM)
  tickSize: number;        // Tick size (10.0 for CRUDEOIL)
  exchange: string;        // Always "MCX" for commodities
}

export interface FuturesExpiryInfo {
  date: Date;
  formatted: string; // Format: "DDMMMYY" e.g., "19JAN26"
  daysToExpiry: number;
}

/**
 * Get next monthly expiry for MCX commodity futures
 * Reads from contract master to find nearest valid expiry
 */
export async function getNextMonthlyExpiry(underlying: string = 'CRUDEOIL'): Promise<FuturesExpiryInfo> {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  
  try {
    // Load contract master
    const fs = await import('fs');
    const path = await import('path');
    const contractMasterPath = path.join(process.cwd(), 'data', 'angel-one-contract-master.json');
    
    if (!fs.existsSync(contractMasterPath)) {
      throw new Error('Contract master not found. Please download it first.');
    }
    
    const data = JSON.parse(fs.readFileSync(contractMasterPath, 'utf-8'));
    
    // Find all MCX futures for the underlying
    const mcxFutures = data.filter((s: any) => 
      s.name === underlying && 
      s.exch_seg === 'MCX' && 
      s.instrumenttype === 'FUTCOM'
    );
    
    if (mcxFutures.length === 0) {
      throw new Error(`No MCX futures found for ${underlying}`);
    }
    
    // Extract unique expiry dates
    const expiryStrings = [...new Set(mcxFutures.map((s: any) => s.expiry).filter((e: string) => e))];
    
    // Parse and filter future expiries
    const futureExpiries = expiryStrings
      .map((expiryStr) => parseFuturesExpiryString(expiryStr as string))
      .filter((expiry): expiry is Date => expiry !== null && expiry >= today)
      .sort((a, b) => a.getTime() - b.getTime());
    
    if (futureExpiries.length === 0) {
      throw new Error(`No valid future expiries found for ${underlying}`);
    }
    
    // Get the nearest expiry
    const nextExpiry = futureExpiries[0];
    const daysToExpiry = Math.ceil((nextExpiry.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    
    // Format as DDMMMYY
    const day = nextExpiry.getDate().toString().padStart(2, '0');
    const monthNames = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
    const month = monthNames[nextExpiry.getMonth()];
    const year = nextExpiry.getFullYear().toString().slice(-2);
    const formatted = `${day}${month}${year}`;
    
    console.log(`📅 Next ${underlying} futures expiry: ${formatted} (${daysToExpiry} days)`);
    
    return {
      date: nextExpiry,
      formatted,
      daysToExpiry,
    };
  } catch (error) {
    console.error('Error loading MCX futures expiries:', error);
    // Fallback to manual calculation (should not happen in production)
    throw error;
  }
}

/**
 * Parse futures expiry string from contract master
 * Format: "19JAN2026" -> Date object
 */
function parseFuturesExpiryString(expiryStr: string): Date | null {
  if (!expiryStr || expiryStr.length === 0) return null;
  
  try {
    // Format: "19JAN2026"
    const day = parseInt(expiryStr.substring(0, 2), 10);
    const monthStr = expiryStr.substring(2, 5);
    const year = parseInt(expiryStr.substring(5), 10);
    
    const monthMap: Record<string, number> = {
      JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5,
      JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11,
    };
    
    const month = monthMap[monthStr];
    if (month === undefined) return null;
    
    return new Date(year, month, day);
  } catch {
    return null;
  }
}

/**
 * Build MCX futures trading symbol
 * Format: CRUDEOIL19JAN26FUT
 */
function buildFuturesSymbol(underlying: string, expiry: FuturesExpiryInfo): string {
  return `${underlying}${expiry.formatted}FUT`;
}

/**
 * Get lot size for commodity
 */
export function getLotSize(underlying: string): number {
  const lotSizes: Record<string, number> = {
    CRUDEOIL: 100,
    CRUDEOILM: 10,
    NATURALGAS: 1250,
    GOLD: 100,
    SILVER: 30,
  };
  
  return lotSizes[underlying] || 100; // Default to 100
}

/**
 * Get tick size for commodity
 */
function getTickSize(underlying: string): number {
  const tickSizes: Record<string, number> = {
    CRUDEOIL: 10.0,
    CRUDEOILM: 5.0,
    NATURALGAS: 0.10,
    GOLD: 1.0,
    SILVER: 1.0,
  };
  
  return tickSizes[underlying] || 10.0; // Default to 10.0
}

/**
 * Calculate commodity futures details
 * Main entry point for MCX futures trading
 */
export async function calculateFuturesDetails(
  underlying: string,
  currentPrice: number,
): Promise<FuturesDetails> {
  console.log(`\n🔮 Calculating MCX Futures Details`);
  console.log(`   Underlying: ${underlying}`);
  console.log(`   Current Price: ${currentPrice}`);
  
  // Get next monthly expiry
  const expiry = await getNextMonthlyExpiry(underlying);
  
  // Build trading symbol
  const tradingSymbol = buildFuturesSymbol(underlying, expiry);
  
  // Get lot size and tick size
  const lotSize = getLotSize(underlying);
  const tickSize = getTickSize(underlying);
  
  console.log(`✅ Futures Details:`);
  console.log(`   Trading Symbol: ${tradingSymbol}`);
  console.log(`   Expiry: ${expiry.formatted} (${expiry.daysToExpiry} days)`);
  console.log(`   Lot Size: ${lotSize}`);
  console.log(`   Tick Size: ${tickSize}`);
  
  // Look up symbol token from contract master
  const symbolToken = await getSymbolToken(tradingSymbol);
  
  return {
    tradingSymbol,
    symbolToken,
    expiry: expiry.formatted,
    underlyingPrice: currentPrice,
    lotSize,
    tickSize,
    exchange: 'MCX',
  };
}

/**
 * Get symbol token from contract master
 */
async function getSymbolToken(tradingSymbol: string): Promise<string> {
  try {
    const fs = await import('fs');
    const path = await import('path');
    const contractMasterPath = path.join(process.cwd(), 'data', 'angel-one-contract-master.json');
    
    const data = JSON.parse(fs.readFileSync(contractMasterPath, 'utf-8'));
    
    const contract = data.find((s: any) => s.symbol === tradingSymbol && s.exch_seg === 'MCX');
    
    if (!contract) {
      console.warn(`⚠️  Symbol token not found for ${tradingSymbol} in contract master`);
      return ''; // Will be looked up by broker at order time
    }
    
    console.log(`🎯 Found symbol token: ${contract.token}`);
    return contract.token;
  } catch (error) {
    console.error('Error looking up symbol token:', error);
    return '';
  }
}
