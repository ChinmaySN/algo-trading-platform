import { z } from 'zod';
import fs from 'fs';
import path from 'path';

/*
  Helper: if a `saas.json` file (Google OAuth client JSON) exists in the project root,
  load client_id / client_secret / redirect_uris into process.env so zod validation
  and the rest of the app can use them.

  Supported shapes: { web: { client_id, client_secret, redirect_uris } }
  or { installed: { ... } } or a flat object with `client_id`.
*/
function tryLoadSaasJson(): void {
  try {
    const p = path.resolve(process.cwd(), 'saas.json');
    if (!fs.existsSync(p)) return;

    const raw = fs.readFileSync(p, 'utf8');
    const json = JSON.parse(raw);
    const creds = (json.web || json.installed || json) as any;

    if (creds.client_id && !process.env.GOOGLE_CLIENT_ID) {
      process.env.GOOGLE_CLIENT_ID = creds.client_id;
    }

    if (creds.client_secret && !process.env.GOOGLE_CLIENT_SECRET) {
      process.env.GOOGLE_CLIENT_SECRET = creds.client_secret;
    }

    const redirectUris = creds.redirect_uris || creds.redirectUris || creds.redirectUri || creds.redirect_uri;
    if (Array.isArray(redirectUris) && redirectUris.length > 0 && !process.env.GOOGLE_CALLBACK_URL) {
      process.env.GOOGLE_CALLBACK_URL = redirectUris[0];
    }
  } catch (err) {
    // Silently ignore malformed saas.json — fall back to env vars.
  }
}

// Attempt to load `saas.json` before validating env
tryLoadSaasJson();

const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().positive().default(3000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  BROKER_ENCRYPTION_KEY: z
    .string()
    .min(32, 'BROKER_ENCRYPTION_KEY must be at least 32 characters for AES-256'),
  DEV_USER_ID: z.string().optional(),
  ANGELONE_API_KEY: z.string().optional(),
  ANGELONE_SECRET_KEY: z.string().optional(),
  ANGELONE_CLIENT_ID: z.string().optional(),
  ANGELONE_PASSWORD: z.string().optional(),
  ANGELONE_TOTP_SECRET: z.string().optional(),
  MARKET_FEED_URL: z.string().optional(),
  MARKET_FEED_API_KEY: z.string().optional(),
  MARKET_FEED_SECRET: z.string().optional(),
  ENABLE_LIVE_TRADING: z.enum(['true', 'false']).default('false'),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_CALLBACK_URL: z.string().url().optional(),
  FRONTEND_URL: z.string().url().default('http://localhost:3000'),
});

function validateEnv() {
  const result = envSchema.safeParse(process.env);

  if (!result.success) {
    const missingVars = result.error.issues
      .map((err: any) => `  - ${err.path.join('.')}: ${err.message}`)
      .join('\n');
    throw new Error(
      `Environment validation failed:\n${missingVars}\n\nPlease check your .env file or environment variables.`,
    );
  }

  return result.data;
}

export const env = validateEnv();

export const config = {
  port: env.PORT,
  nodeEnv: env.NODE_ENV,
  jwtSecret: env.JWT_SECRET,
  databaseUrl: env.DATABASE_URL,
  brokerEncryptionKey: env.BROKER_ENCRYPTION_KEY,
  angelOne: {
    apiKey: env.ANGELONE_API_KEY,
    secretKey: env.ANGELONE_SECRET_KEY,
    clientId: env.ANGELONE_CLIENT_ID,
    password: env.ANGELONE_PASSWORD,
    totpSecret: env.ANGELONE_TOTP_SECRET,
  },
  google: {
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
    callbackUrl: env.GOOGLE_CALLBACK_URL,
  },
  frontendUrl: env.FRONTEND_URL,
  enableLiveTrading: env.ENABLE_LIVE_TRADING === 'true',
  marketFeed: {
    url: process.env.MARKET_FEED_URL || 'https://api.marketfeed.example',
    apiKey: process.env.MARKET_FEED_API_KEY || 'c7uNFjAr',
    secret: process.env.MARKET_FEED_SECRET || '15a1c3fd-ad44-4c63-b1d9-b3fd371909d5',
  },
};
