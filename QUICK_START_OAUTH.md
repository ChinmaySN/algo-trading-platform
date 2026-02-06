# Quick Start: Email/Password and Gmail OAuth

## What Was Implemented

✅ **Email/Password Authentication** (Already existed, kept working)
- Register with email and password
- Login with email and password
- Secure bcrypt password hashing

✅ **Gmail OAuth Authentication** (New)
- Sign in with Google
- Automatic account linking
- Verified email requirement

## Quick Setup

### 1. Install Dependencies (Already Done)
```bash
npm install @fastify/oauth2 googleapis
```

### 2. Configure Environment Variables
Add to your `.env` file:

```env
# Required for Google OAuth
GOOGLE_CLIENT_ID=your-client-id-here.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-client-secret-here
GOOGLE_CALLBACK_URL=http://localhost:3000/auth/google/callback
```

### 3. Get Google OAuth Credentials

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a project → Enable Google+ API
3. Create OAuth 2.0 credentials (Web application)
4. Add authorized redirect URI: `http://localhost:3000/auth/google/callback`
5. Copy Client ID and Client Secret to your `.env`

### 4. Run Migration (Already Done)
```bash
npx prisma migrate dev
```

## API Endpoints

### Email/Password
- `POST /auth/register` - Create account with email/password
- `POST /auth/login` - Login with credentials

### Google OAuth
- `GET /auth/google` - Initiate Google sign-in (redirects to Google)
- `GET /auth/google/callback` - OAuth callback (returns JWT token)

## Testing

### Test Email/Password
```bash
# Register
curl -X POST http://localhost:3000/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"password123"}'

# Login
curl -X POST http://localhost:3000/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"password123"}'
```

### Test Google OAuth
1. Navigate to `http://localhost:3000/auth/google` in your browser
2. Sign in with Google
3. You'll receive a JWT token in the response

## Files Modified

- ✅ `prisma/schema.prisma` - Added OAuth fields to User model
- ✅ `src/config/env.ts` - Added Google OAuth config
- ✅ `src/modules/auth/oauth.service.ts` - New OAuth service
- ✅ `src/modules/auth/auth.routes.ts` - Added OAuth endpoints
- ✅ `src/modules/user/user.repository.ts` - Added OAuth user functions
- ✅ `.env.example` - Added Google OAuth variables
- ✅ `OAUTH_IMPLEMENTATION.md` - Complete documentation

## Database Schema

```prisma
enum AuthProvider {
  EMAIL
  GOOGLE
}

model User {
  id             String       @id @default(uuid())
  email          String       @unique
  passwordHash   String?      // Optional for OAuth users
  provider       AuthProvider @default(EMAIL)
  googleId       String?      @unique
  createdAt      DateTime     @default(now())
  // ... other relations
}
```

## How It Works

1. **Email/Password**: Traditional authentication with bcrypt hashing
2. **Google OAuth**: 
   - User clicks "Sign in with Google"
   - Redirects to Google consent page
   - Google redirects back with code
   - Server exchanges code for user info
   - Creates or finds user, returns JWT

## Account Linking

When signing in with Google:
- If Google account exists → use it
- If email exists → link Google ID to existing account
- Otherwise → create new account

This allows users to switch between auth methods seamlessly!

## Need Help?

See `OAUTH_IMPLEMENTATION.md` for detailed documentation.
