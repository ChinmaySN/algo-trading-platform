/**
 * Retry policy for broker operations
 * Implements exactly one retry on failure
 */

export interface RetryResult<T> {
  success: boolean;
  result?: T;
  error?: string;
  attempts: number;
  retriedAfterFailure: boolean;
}

/**
 * Execute an async operation with exactly one retry on failure
 * 
 * @param operation - Async function to execute
 * @param operationName - Name for logging
 * @returns RetryResult with success status and attempt count
 */
export async function executeWithRetry<T>(
  operation: () => Promise<T>,
  operationName: string,
): Promise<RetryResult<T>> {
  let attempts = 0;
  let lastError: string | undefined;
  let retriedAfterFailure = false;

  // First attempt
  attempts++;
  try {
    const result = await operation();
    return {
      success: true,
      result,
      attempts,
      retriedAfterFailure,
    };
  } catch (error) {
    lastError = error instanceof Error ? error.message : `${operationName} failed`;
    // First attempt failed, will retry
  }

  // Retry exactly once
  attempts++;
  retriedAfterFailure = true;
  try {
    const result = await operation();
    return {
      success: true,
      result,
      attempts,
      retriedAfterFailure,
    };
  } catch (error) {
    lastError = error instanceof Error ? error.message : `${operationName} failed after retry`;
  }

  // Both attempts failed - unrecoverable
  return {
    success: false,
    error: lastError,
    attempts,
    retriedAfterFailure,
  };
}

/**
 * Check if an error is recoverable (worth retrying)
 * Currently all errors are considered potentially recoverable
 * In production, this would check for network errors, timeouts, etc.
 */
export function isRecoverableError(): boolean {
  // For now, treat all errors as potentially recoverable
  // Future: check for specific error types (network, timeout, etc.)
  return true;
}
