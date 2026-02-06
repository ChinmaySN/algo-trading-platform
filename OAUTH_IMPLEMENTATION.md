# OAuth Implementation Guide

## Overview
This project now supports both email/password authentication and Google OAuth authentication. Users can register and log in using either method.

## Features

### Email/Password Authentication
- **Registration**: Users can create accounts with email and password
- **Login**: Users can authenticate with their credentials
- **Password Security**: Passwords are hashed using bcrypt with 10 salt rounds
- **Validation**: Email format and password strength validation

### Google OAuth Authentication
- **OAuth 2.0 Flow**: Complete Google OAuth implementation
- **Automatic Account Linking**: If a user signs in with Google and an account with that email already exists, it links the accounts
- **User Profile**: Fetches verified email from Google profile
- **Secure Token Exchange**: Uses googleapis library for secure token handling

## API Endpoints

### POST /auth/register
Register a new user with email and password.

**Request Body:**
```json
{
  "email": "user@example.com",
  "password": "password123"
}
```

**Response (201):**
```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "id": "uuid",
    "email": "user@example.com",
    "createdAt": "2024-01-01T00:00:00.000Z"
  }
}
```

**Errors:**
- `400`: Validation failed
- `409`: User already exists
- `500`: Internal server error

### POST /auth/login
Authenticate with email and password.

**Request Body:**
```json
{
  "email": "user@example.com",
  "password": "password123"
}
```

**Response (200):**
```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "id": "uuid",
    "email": "user@example.com",
    "createdAt": "2024-01-01T00:00:00.000Z"
  }
}
```

**Errors:**
- `400`: Validation failed
- `401`: Invalid credentials
- `500`: Internal server error

### GET /auth/google
Initiates the Google OAuth flow. Redirects the user to Google's consent page.

**Response:**
- Redirects to Google OAuth consent page

**Errors:**
- `503`: Google OAuth not configured (missing environment variables)

### GET /auth/google/callback
Handles the OAuth callback from Google.

**Query Parameters:**
- `code`: Authorization code from Google
- `error`: Error message if authorization failed

**Response (200):**
```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "id": "uuid",
    "email": "user@example.com",
    "provider": "GOOGLE",
    "createdAt": "2024-01-01T00:00:00.000Z"
  }
}
```

**Errors:**
- `400`: Authorization code missing or OAuth authorization failed
- `400`: Email not verified with Google
- `500`: Internal server error

## Environment Configuration

Add the following environment variables to your `.env` file:

```env
# Existing variables
DATABASE_URL=postgresql://user:password@host:5432/database
JWT_SECRET=your-super-secret-jwt-key-at-least-32-characters-long
BROKER_ENCRYPTION_KEY=your-encryption-key-at-least-32-chars

# Google OAuth Configuration (Required for Google Sign-In)
GOOGLE_CLIENT_ID=your-google-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-google-client-secret
GOOGLE_CALLBACK_URL=http://localhost:3000/auth/google/callback
```

## Setting Up Google OAuth

### 1. Create Google Cloud Project
1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project or select an existing one
3. Enable the Google+ API

### 2. Create OAuth 2.0 Credentials
1. Navigate to **APIs & Services** > **Credentials**
2. Click **Create Credentials** > **OAuth client ID**
3. Select **Web application**
4. Add authorized redirect URIs:
   - Development: `http://localhost:3000/auth/google/callback`
   - Production: `https://yourdomain.com/auth/google/callback`
5. Save and copy the **Client ID** and **Client Secret**

### 3. Configure Consent Screen
1. Navigate to **OAuth consent screen**
2. Fill in the required information
3. Add scopes:
   - `userinfo.email`
   - `userinfo.profile`
4. Add test users if in development

## Database Schema

The User model supports both authentication methods:

```prisma
enum AuthProvider {
  EMAIL
  GOOGLE
}

model User {
  id             String          @id @default(uuid())
  email          String          @unique
  passwordHash   String?         // Optional for OAuth users
  provider       AuthProvider    @default(EMAIL)
  googleId       String?         @unique
  createdAt      DateTime        @default(now())
  brokerAccounts BrokerAccount[]
  strategies     Strategy[]

  @@map("users")
}
```

## Implementation Details

### Files Modified/Created

1. **prisma/schema.prisma**
   - Added `AuthProvider` enum
   - Made `passwordHash` optional
   - Added `provider` and `googleId` fields to User model

2. **src/config/env.ts**
   - Added Google OAuth environment variables
   - Added configuration object for Google credentials

3. **src/modules/auth/oauth.service.ts** (New)
   - Google OAuth URL generation
   - Token exchange and user info retrieval

4. **src/modules/user/user.repository.ts**
   - Updated `CreateUserData` interface to support OAuth
   - Added `findByGoogleId()` function
   - Added `findOrCreateByGoogleId()` function for OAuth flow

5. **src/modules/auth/auth.routes.ts**
   - Added `/auth/google` endpoint
   - Added `/auth/google/callback` endpoint
   - Imported OAuth service functions

## Security Considerations

1. **Password Storage**: Passwords are hashed using bcrypt with 10 salt rounds
2. **JWT Tokens**: Stateless authentication with configurable secret
3. **Email Verification**: Google OAuth only accepts verified email addresses
4. **HTTPS Required**: In production, always use HTTPS for OAuth callbacks
5. **Environment Variables**: Never commit sensitive credentials to version control

## Testing the Implementation

### Test Email/Password Registration
```bash
curl -X POST http://localhost:3000/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"password123"}'
```

### Test Email/Password Login
```bash
curl -X POST http://localhost:3000/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"password123"}'
```

### Test Google OAuth
1. Navigate to `http://localhost:3000/auth/google` in your browser
2. Sign in with your Google account
3. After successful authentication, you'll be redirected back with a JWT token

## Frontend Integration Example

```javascript
// Email/Password Registration
async function register(email, password) {
  const response = await fetch('/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  const { token, user } = await response.json();
  localStorage.setItem('token', token);
  return user;
}

// Email/Password Login
async function login(email, password) {
  const response = await fetch('/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  const { token, user } = await response.json();
  localStorage.setItem('token', token);
  return user;
}

// Google OAuth Login
function loginWithGoogle() {
  // Redirect to Google OAuth
  window.location.href = '/auth/google';
}

// In your callback page, extract token from response
// You might want to modify the callback to redirect to a frontend page
// with the token in the URL or use a popup window approach
```

## Account Linking Strategy

When a user signs in with Google:
1. Check if a user with that Google ID exists → Use that account
2. If not, check if a user with that email exists → Link the Google account
3. If neither exist → Create a new account

This allows users to seamlessly switch between authentication methods.

## Production Considerations

1. **Redirect URL**: Update `GOOGLE_CALLBACK_URL` to your production domain
2. **HTTPS**: Ensure all OAuth flows use HTTPS
3. **Frontend Integration**: Modify the callback to redirect to your frontend with the token
4. **Error Handling**: Implement proper error pages for OAuth failures
5. **Token Storage**: Consider using httpOnly cookies instead of localStorage for better security
6. **Session Management**: Implement token refresh mechanism for long-lived sessions

## Troubleshooting

### "Google OAuth not configured" error
- Ensure `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set in `.env`
- Verify the environment variables are loaded correctly

### "Email not verified with Google" error
- The user's Google email must be verified
- Check the OAuth consent screen configuration

### "redirect_uri_mismatch" error from Google
- Verify the callback URL in Google Cloud Console matches `GOOGLE_CALLBACK_URL`
- Ensure the protocol (http/https) matches exactly

### Database connection issues
- Run `npx prisma migrate dev` to apply migrations
- Verify `DATABASE_URL` is correct
