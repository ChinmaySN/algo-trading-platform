/**
 * Market hours configuration for different exchanges
 */
interface MarketHours {
  openHour: number; // 24-hour format
  openMinute: number;
  closeHour: number;
  closeMinute: number;
  timezone: string;
}

/**
 * NSE (National Stock Exchange of India) market hours
 * 9:15 AM - 3:30 PM IST
 */
const NSE_HOURS: MarketHours = {
  openHour: 9,
  openMinute: 15,
  closeHour: 15,
  closeMinute: 30,
  timezone: 'Asia/Kolkata',
};

/**
 * MCX (Multi Commodity Exchange of India) market hours
 * Commodities trade extended hours compared to equity — many contracts trade into the evening
 * Using typical MCX electronic trading window: 09:00 - 23:30 IST
 */
const MCX_HOURS: MarketHours = {
  openHour: 9,
  openMinute: 0,
  closeHour: 23,
  closeMinute: 30,
  timezone: 'Asia/Kolkata',
};

/**
 * Get market hours for an exchange
 *
 * @param exchange Exchange name
 * @returns Market hours configuration
 */
export function getMarketHours(exchange: string): MarketHours {
  const upperExchange = exchange.toUpperCase();

  if (upperExchange === 'NSE') {
    return NSE_HOURS;
  }

  if (upperExchange === 'MCX') {
    return MCX_HOURS;
  }

  // Default to NSE hours for now
  return NSE_HOURS;
}

/**
 * Check if current time is within market hours
 *
 * @param exchange Exchange name
 * @param now Optional date to check (defaults to current time)
 * @returns true if within market hours
 */
export function isMarketOpen(exchange: string, now: Date = new Date()): boolean {
  const hours = getMarketHours(exchange);

  // Get current time in IST
  // Note: This is a simplified check. In production, use a proper timezone library
  const istOffset = 5.5 * 60; // IST is UTC+5:30
  const utcTime = now.getTime();
  const istTime = new Date(utcTime + istOffset * 60 * 1000);

  // Use UTC getters on the IST-shifted date so the returned values represent IST
  const currentHour = istTime.getUTCHours();
  const currentMinute = istTime.getUTCMinutes();
  const currentDay = istTime.getUTCDay(); // 0 = Sunday, 6 = Saturday

  // Check if it's a weekend
  if (currentDay === 0 || currentDay === 6) {
    return false;
  }

  // Convert to minutes for easier comparison
  const currentTimeInMinutes = currentHour * 60 + currentMinute;
  const openTimeInMinutes = hours.openHour * 60 + hours.openMinute;
  const closeTimeInMinutes = hours.closeHour * 60 + hours.closeMinute;

  return (
    currentTimeInMinutes >= openTimeInMinutes &&
    currentTimeInMinutes <= closeTimeInMinutes
  );
}

/**
 * Get market status string for logging
 *
 * @param exchange Exchange name
 * @param now Optional date to check
 * @returns Human-readable market status
 */
export function getMarketStatus(exchange: string, now: Date = new Date()): string {
  const hours = getMarketHours(exchange);
  const open = isMarketOpen(exchange, now);

  if (open) {
    return 'OPEN';
  }

  const istOffset = 5.5 * 60;
  const utcTime = now.getTime();
  const istTime = new Date(utcTime + istOffset * 60 * 1000);
  const currentDay = istTime.getUTCDay();

  if (currentDay === 0 || currentDay === 6) {
    return 'CLOSED (Weekend)';
  }

  return `CLOSED (Market hours: ${hours.openHour}:${String(hours.openMinute).padStart(2, '0')} - ${hours.closeHour}:${String(hours.closeMinute).padStart(2, '0')} IST)`;
}
