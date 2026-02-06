import { BrokerAccount, Broker } from '@prisma/client';
import { prisma } from '../../infra/db/prisma';
import { encrypt, decrypt } from '../../infra/crypto/encryption';
import { AngelOneBroker } from './angel-one-broker';

/**
 * Credentials for creating a broker account
 * These will be encrypted before storage
 */
export interface BrokerCredentials {
  clientId: string;
  apiKey: string;
  apiSecret?: string; // optional: API secret may not be required for profile fetch
  totpSeed: string;
  mpin?: string; // optional: numeric MPIN provided by user; not persisted
}

/**
 * Decrypted broker credentials
 * Returned when fetching account details
 */
export interface DecryptedBrokerAccount extends Omit<BrokerAccount, 'apiKeyEncrypted' | 'apiSecretEncrypted' | 'totpSeedEncrypted' | 'mpinEncrypted'> {
  apiKey: string;
  apiSecret: string;
  totpSeed: string;
  mpin?: string;
}

/**
 * Create or update a broker account with encrypted credentials
 * If an account already exists for this user-broker combination, it will be updated
 */
export async function createBrokerAccount(
  userId: string,
  broker: Broker,
  credentials: BrokerCredentials,
): Promise<BrokerAccount> {
  // Encrypt all sensitive credentials (use empty string when not provided)
  const apiKeyEncrypted = encrypt(credentials.apiKey);
  const apiSecretEncrypted = encrypt(credentials.apiSecret ?? '');
  const totpSeedEncrypted = encrypt(credentials.totpSeed);
  const mpinEncrypted = credentials.mpin ? encrypt(credentials.mpin) : null;

  // Fetch account holder name from broker API
  let accountHolderName = 'Unknown';
  try {
    if (broker === 'ANGEL_ONE') {
      // Use user-provided MPIN for authentication if available; do NOT persist MPIN.
      const authPassword = credentials.mpin && credentials.mpin.match(/^\d{3,6}$/)
        ? credentials.mpin
        : undefined;

      console.log('🔍 Attempting to fetch account holder name from Angel One...');
      console.log('📋 Using credentials:', {
        apiKey: credentials.apiKey.substring(0, 8) + '...',
        clientId: credentials.clientId,
        hasMPIN: !!authPassword,
        hasTotpSecret: !!credentials.totpSeed,
      });

      if (!authPassword) {
        console.log('ℹ️ Skipping profile fetch because no MPIN supplied. Provide MPIN to fetch account holder name.');
      } else {
        const brokerClient = new AngelOneBroker({
          apiKey: credentials.apiKey,
          clientId: credentials.clientId,
          password: authPassword,
          totpSecret: credentials.totpSeed,
        });

        console.log('🔐 Authenticating with Angel One using MPIN...');
        const profile = await brokerClient.getUserProfile();
        accountHolderName = profile.name;
        console.log('✅ Successfully fetched account holder name:', accountHolderName);
      }
    }
  } catch (error) {
    console.error('❌ Failed to fetch account holder name:', error);
    console.error('❌ Error details:', error instanceof Error ? error.message : error);
    // Continue with 'Unknown' as fallback
  }

  return prisma.brokerAccount.upsert({
    where: {
      userId_broker: {
        userId,
        broker,
      },
    },
    update: {
      clientId: credentials.clientId,
      accountHolderName,
      apiKeyEncrypted,
      apiSecretEncrypted,
      totpSeedEncrypted,
      mpinEncrypted,
    },
    create: {
      userId,
      broker,
      clientId: credentials.clientId,
      accountHolderName,
      apiKeyEncrypted,
      apiSecretEncrypted,
      totpSeedEncrypted,
      mpinEncrypted,
    },
  });
}

/**
 * Find broker account by ID
 * Returns encrypted credentials (use getDecryptedBrokerAccount for decrypted)
 */
export async function findBrokerAccountById(id: string): Promise<BrokerAccount | null> {
  return prisma.brokerAccount.findUnique({
    where: { id },
  });
}

/**
 * Find broker account by user and broker type
 */
export async function findBrokerAccountByUserAndBroker(
  userId: string,
  broker: Broker,
): Promise<BrokerAccount | null> {
  return prisma.brokerAccount.findUnique({
    where: {
      userId_broker: {
        userId,
        broker,
      },
    },
  });
}

/**
 * Get all broker accounts for a user
 */
export async function findBrokerAccountsByUserId(userId: string): Promise<BrokerAccount[]> {
  return prisma.brokerAccount.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
  });
}

/**
 * Get decrypted broker account credentials
 * Only use this when actually needed for broker operations
 */
export async function getDecryptedBrokerAccount(
  id: string,
): Promise<DecryptedBrokerAccount | null> {
  const account = await findBrokerAccountById(id);
  if (!account) {
    return null;
  }

  return {
    id: account.id,
    userId: account.userId,
    broker: account.broker,
    clientId: account.clientId,
    accountHolderName: account.accountHolderName,
    apiKey: decrypt(account.apiKeyEncrypted),
    apiSecret: decrypt(account.apiSecretEncrypted),
    totpSeed: decrypt(account.totpSeedEncrypted),
    mpin: account.mpinEncrypted ? decrypt(account.mpinEncrypted) : undefined,
    createdAt: account.createdAt,
  };
}

/**
 * Delete a broker account
 */
export async function deleteBrokerAccount(id: string): Promise<void> {
  await prisma.brokerAccount.delete({
    where: { id },
  });
}
