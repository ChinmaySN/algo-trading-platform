import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    // Run tests directly from source (no compilation needed)
    include: ['src/**/*.test.ts'],
    exclude: ['node_modules', 'dist', 'frontend'],
    env: {
      NODE_ENV: 'test',
      PORT: '3000',
      // Use actual Supabase database for tests
      DATABASE_URL: process.env.DATABASE_URL || 'postgresql://postgres:Chinmay%400990@db.clskcjfrawtwfnuhnkua.supabase.co:5432/postgres',
      JWT_SECRET: process.env.JWT_SECRET || 'test-secret-key-minimum-32-characters-long-for-security',
      ENCRYPTION_KEY: process.env.ENCRYPTION_KEY || 'test-broker-encryption-key-32-chars-min-for-aes256',
      GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID || 'test-google-client-id',
      GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET || 'test-google-secret',
      GOOGLE_REDIRECT_URI: process.env.GOOGLE_REDIRECT_URI || 'http://localhost:3000/auth/google/callback',
      FRONTEND_URL: process.env.FRONTEND_URL || 'http://localhost:3001',
    },
  },
});

