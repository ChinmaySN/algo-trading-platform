/**
 * Options Calculator Module
 * Handles ATM strike calculation, expiry selection, and option chain logic for NIFTY/BANKNIFTY
 */

export interface OptionDetails {
  tradingSymbol: string;  // e.g., "NIFTY2550626300CE"
  symbolToken: string;     // Angel One symbol token
  strikePrice: number;     // e.g., 26300
  expiry: string;          // e.g., "05JAN26"
  optionType: 'CE' | 'PE'; // Call or Put
  underlyingPrice: number; // Current spot price
  lotSize: number;         // Lot size for the option (e.g., 65 for NIFTY)
}

export interface ExpiryInfo {
  date: Date;
  formatted: string; // Format: "DDMMMYY" e.g., "05JAN26"
  daysToExpiry: number;
}

/**
 * Calculate ATM (At The Money) strike price
 * Rounds to nearest strike based on underlying price
 */
export function calculateATMStrike(spotPrice: number, strikeInterval: number = 50): number {
  // For NIFTY: strike interval is 50
  // For BANKNIFTY: strike interval is 100
  return Math.round(spotPrice / strikeInterval) * strikeInterval;
}

/**
 * Get next weekly expiry for NIFTY
 * Dynamically fetches from contract master to get actual expiry dates
 */
export async function getNextWeeklyExpiry(): Promise<ExpiryInfo> {
  const today = new Date();
  today.setHours(0, 0, 0, 0); // Reset to start of day
  
  try {
    // Load contract master
    const fs = await import('fs');
    const path = await import('path');
    const contractMasterPath = path.join(process.cwd(), 'data', 'angel-one-contract-master.json');
    
    if (!fs.existsSync(contractMasterPath)) {
      throw new Error('Contract master not found. Please download it first.');
    }
    
    const data = JSON.parse(fs.readFileSync(contractMasterPath, 'utf-8'));
    
    // Find all NIFTY NFO options
    const niftyOptions = data.filter((s: any) => s.name === 'NIFTY' && s.exch_seg === 'NFO');
    
    // Extract unique expiry dates
    const expiryStrings = [...new Set(niftyOptions.map((s: any) => s.expiry))] as string[];
    
    // Parse and filter future expiries
    const futureExpiries = expiryStrings
      .map(parseExpiryString)
      .filter(date => date >= today)
      .sort((a, b) => a.getTime() - b.getTime());
    
    if (futureExpiries.length === 0) {
      throw new Error('No future expiries found in contract master');
    }
    
    // Get nearest expiry
    const expiryDate = futureExpiries[0];
    const daysToExpiry = Math.ceil((expiryDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    
    return {
      date: expiryDate,
      formatted: formatExpiryDate(expiryDate),
      daysToExpiry,
    };
  } catch (error) {
    // Fallback: calculate next Thursday if contract master fails
    console.warn('Failed to load contract master, using Thursday fallback:', error);
    const dayOfWeek = today.getDay();
    const daysUntilThursday = dayOfWeek <= 4 ? 4 - dayOfWeek : 11 - dayOfWeek;
    const expiryDate = new Date(today);
    expiryDate.setDate(today.getDate() + daysUntilThursday);
    
    return {
      date: expiryDate,
      formatted: formatExpiryDate(expiryDate),
      daysToExpiry: daysUntilThursday,
    };
  }
}

/**
 * Parse expiry string from contract master (e.g., "06JAN2026")
 */
function parseExpiryString(expiryStr: string): Date {
  const monthMap: Record<string, number> = {
    JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5,
    JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11
  };
  
  const day = parseInt(expiryStr.substring(0, 2));
  const month = monthMap[expiryStr.substring(2, 5)];
  const year = parseInt(expiryStr.substring(5, 9));
  
  return new Date(year, month, day);
}

/**
 * Get monthly expiry for NIFTY (last Thursday of the month)
 */
export function getMonthlyExpiry(): ExpiryInfo {
  const today = new Date();
  const year = today.getFullYear();
  const month = today.getMonth();
  
  // Get last day of current month
  const lastDayOfMonth = new Date(year, month + 1, 0);
  
  // Find last Thursday
  let lastThursday = lastDayOfMonth;
  while (lastThursday.getDay() !== 4) {
    lastThursday.setDate(lastThursday.getDate() - 1);
  }
  
  // If last Thursday has passed, get next month's last Thursday
  if (lastThursday < today) {
    const nextMonth = new Date(year, month + 2, 0);
    lastThursday = nextMonth;
    while (lastThursday.getDay() !== 4) {
      lastThursday.setDate(lastThursday.getDate() - 1);
    }
  }
  
  const daysToExpiry = Math.ceil((lastThursday.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  
  return {
    date: lastThursday,
    formatted: formatExpiryDate(lastThursday),
    daysToExpiry,
  };
}

/**
 * Format expiry date to Angel One format: DDMMMYY
 * Example: 05JAN26
 */
function formatExpiryDate(date: Date): string {
  const day = date.getDate().toString().padStart(2, '0');
  const monthNames = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 
                      'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const month = monthNames[date.getMonth()];
  const year = date.getFullYear().toString().slice(-2);
  
  return `${day}${month}${year}`;
}

/**
 * Build NIFTY option trading symbol
 * Format: NIFTY[EXPIRY][STRIKE][CE/PE]
 * Example: NIFTY06JAN2626300CE (NIFTY 06-Jan-2026 26300 CE)
 */
export function buildNiftyOptionSymbol(
  strikePrice: number,
  expiry: ExpiryInfo,
  optionType: 'CE' | 'PE'
): string {
  // Format: NIFTYDDMMMYYSTRIKECE/PE
  // Example: NIFTY06JAN2626300CE (DD-MMM-YY format)
  const day = expiry.formatted.slice(0, 2);
  const month = expiry.formatted.slice(2, 5); // JAN, FEB, etc.
  const year = expiry.date.getFullYear().toString().slice(-2);
  
  // Angel One format for weekly: NIFTY[DD][MMM][YY][STRIKE][CE/PE]
  return `NIFTY${day}${month}${year}${strikePrice}${optionType}`;
}

/**
 * Build BANKNIFTY option trading symbol
 */
export function buildBankNiftyOptionSymbol(
  strikePrice: number,
  expiry: ExpiryInfo,
  optionType: 'CE' | 'PE'
): string {
  // Format: BANKNIFTYDDMMMYYSTRIKECE/PE (same DD-MMM-YY format)
  const day = expiry.formatted.slice(0, 2);
  const month = expiry.formatted.slice(2, 5);
  const year = expiry.date.getFullYear().toString().slice(-2);
  
  return `BANKNIFTY${day}${month}${year}${strikePrice}${optionType}`;
}

/**
 * Determine option type based on signal direction
 * - Long Entry (LE) → Buy Call (CE)
 * - Short Entry (SE) → Buy Put (PE)
 */
export function getOptionTypeForSignal(signal: 'LE' | 'LX' | 'SE' | 'SX'): 'CE' | 'PE' | null {
  if (signal === 'LE') return 'CE'; // Long Entry → Call
  if (signal === 'SE') return 'PE'; // Short Entry → Put
  return null; // Exit signals don't need option type
}

/**
 * Get strike interval based on underlying
 */
export function getStrikeInterval(underlying: 'NIFTY' | 'BANKNIFTY'): number {
  return underlying === 'NIFTY' ? 50 : 100;
}

/**
 * Get monthly expiry for MCX commodities from contract master
 */
export async function getMCXMonthlyExpiry(underlying: string): Promise<ExpiryInfo> {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  
  try {
    const fs = await import('fs');
    const path = await import('path');
    const contractMasterPath = path.join(process.cwd(), 'data', 'angel-one-contract-master.json');
    
    if (!fs.existsSync(contractMasterPath)) {
      throw new Error('Contract master not found');
    }
    
    const data = JSON.parse(fs.readFileSync(contractMasterPath, 'utf-8'));
    
    // Find MCX commodity options
    const commodityOptions = data.filter((s: any) => 
      s.name === underlying && 
      s.exch_seg === 'MCX' && 
      s.instrumenttype === 'OPTFUT'
    );
    
    if (commodityOptions.length === 0) {
      throw new Error(`No MCX options found for ${underlying}`);
    }
    
    // Extract unique expiry dates
    const expiryStrings = [...new Set(commodityOptions.map((s: any) => s.expiry))] as string[];
    
    // Parse and filter future expiries
    const futureExpiries = expiryStrings
      .map(parseExpiryString)
      .filter(date => date >= today)
      .sort((a, b) => a.getTime() - b.getTime());
    
    if (futureExpiries.length === 0) {
      throw new Error(`No future expiries found for ${underlying}`);
    }
    
    const expiryDate = futureExpiries[0];
    const daysToExpiry = Math.ceil((expiryDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    
    return {
      date: expiryDate,
      formatted: formatExpiryDate(expiryDate),
      daysToExpiry,
    };
  } catch (error) {
    throw new Error(`Failed to get MCX expiry for ${underlying}: ${error}`);
  }
}

/**
 * Build MCX commodity option trading symbol
 * Format: CRUDEOILDDMMMYYSTRIKECE/PE
 * Example: CRUDEOIL14JAN266150CE
 */
export function buildMCXOptionSymbol(
  underlying: string,
  strikePrice: number,
  expiry: ExpiryInfo,
  optionType: 'CE' | 'PE'
): string {
  const day = expiry.formatted.slice(0, 2);
  const month = expiry.formatted.slice(2, 5);
  const year = expiry.date.getFullYear().toString().slice(-2);
  
  return `${underlying}${day}${month}${year}${strikePrice}${optionType}`;
}

/**
 * Calculate option details for NIFTY/BANKNIFTY/MCX commodities
 */
export async function calculateOptionDetails(
  underlying: string,
  spotPrice: number,
  signal: 'LE' | 'LX' | 'SE' | 'SX',
  expiryType: 'weekly' | 'monthly' = 'weekly'
): Promise<OptionDetails | null> {
  // Exit signals don't need option calculation
  if (signal === 'LX' || signal === 'SX') {
    return null;
  }
  
  const upperUnderlying = underlying.toUpperCase();
  
  // Determine if MCX commodity or equity index
  const isMCXCommodity = ['CRUDEOIL', 'CRUDEOILM'].includes(upperUnderlying);
  
  // Get strike interval
  let strikeInterval: number;
  let lotSize: number;
  
  if (isMCXCommodity) {
    strikeInterval = 100; // MCX commodities use 100 strike interval
    lotSize = upperUnderlying === 'CRUDEOIL' ? 100 : 10;
  } else if (upperUnderlying === 'NIFTY') {
    strikeInterval = 50;
    lotSize = 65;
  } else if (upperUnderlying === 'BANKNIFTY') {
    strikeInterval = 100;
    lotSize = 30;
  } else {
    throw new Error(`Unsupported underlying: ${underlying}`);
  }
  
  // Calculate ATM strike
  const atmStrike = calculateATMStrike(spotPrice, strikeInterval);
  
  // Get expiry
  let expiry: ExpiryInfo;
  if (isMCXCommodity) {
    expiry = await getMCXMonthlyExpiry(upperUnderlying);
  } else {
    expiry = expiryType === 'weekly' ? await getNextWeeklyExpiry() : getMonthlyExpiry();
  }
  
  // Determine option type (CE/PE)
  const optionType = getOptionTypeForSignal(signal);
  if (!optionType) return null;
  
  // Build trading symbol
  let tradingSymbol: string;
  if (isMCXCommodity) {
    tradingSymbol = buildMCXOptionSymbol(upperUnderlying, atmStrike, expiry, optionType);
  } else if (upperUnderlying === 'NIFTY') {
    tradingSymbol = buildNiftyOptionSymbol(atmStrike, expiry, optionType);
  } else {
    tradingSymbol = buildBankNiftyOptionSymbol(atmStrike, expiry, optionType);
  }
  
  return {
    tradingSymbol,
    symbolToken: await getSymbolToken(tradingSymbol),
    strikePrice: atmStrike,
    expiry: expiry.formatted,
    optionType,
    underlyingPrice: spotPrice,
    lotSize,
  };
}

/**
 * Get symbol token from contract master
 * DISABLED: Contract master file is MCX only, missing NFO (NIFTY/BANKNIFTY) options
 * Symbol token will be resolved via Angel One SDK/REST API instead
 */
async function getSymbolToken(tradingSymbol: string): Promise<string> {
  // Return empty string - let broker API handle symbol resolution
  return '';
}
