import { randomBytes } from 'crypto';

/**
 * Length of the strategy token in bytes
 * 32 bytes = 256 bits of entropy
 */
const TOKEN_BYTES = 32;

/**
 * Generates a cryptographically secure, non-guessable strategy token
 * Returns a URL-safe base64 string (no +, /, or =)
 *
 * @returns Secure random token string
 */
export function generateStrategyToken(): string {
  const buffer = randomBytes(TOKEN_BYTES);

  // Convert to URL-safe base64 (replace + with -, / with _, remove =)
  return buffer
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
}

/**
 * Validates that a token has the correct format
 * (URL-safe base64, expected length)
 *
 * @param token Token to validate
 * @returns true if valid format
 */
export function isValidTokenFormat(token: string): boolean {
  // URL-safe base64 pattern: letters, numbers, -, _
  const pattern = /^[A-Za-z0-9_-]+$/;

  // Expected length: 32 bytes in base64 = 43 chars (without padding)
  const expectedLength = Math.ceil((TOKEN_BYTES * 8) / 6);

  return pattern.test(token) && token.length === expectedLength;
}
