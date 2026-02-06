# Frontend Authentication Setup

## ✅ What's Implemented

Your frontend now has complete authentication pages with:

1. **Email/Password Login** - Traditional authentication
2. **Email/Password Registration** - Account creation
3. **Google OAuth** - Sign in with Google
4. **Magic Link (OTP)** - Passwordless authentication via Supabase

## 📁 Files Created

- `src/lib/supabase.ts` - Supabase client configuration
- `src/app/auth/login/page.tsx` - Login page (password + OTP)
- `src/app/auth/register/page.tsx` - Registration page
- `src/app/auth/callback/route.ts` - OAuth callback handler
- `.env.local.example` - Environment variables template

## 🚀 Quick Start

### 1. Start the Frontend

```bash
cd frontend
npm run dev
```

Visit: http://localhost:3001

### 2. Test Authentication

**Login Page:** http://localhost:3001/auth/login
**Register Page:** http://localhost:3001/auth/register

## 🔐 Authentication Methods

### Method 1: Email & Password (Ready to Use)

**Test it now:**
1. Go to http://localhost:3001/auth/register
2. Enter email and password
3. Click "Create Account"
4. Automatically logs you in and redirects to dashboard

**Features:**
- ✅ Password validation (min 8 characters)
- ✅ Confirm password matching
- ✅ JWT token stored in localStorage
- ✅ Backend API integration

### Method 2: Google OAuth (Ready to Use)

**Test it now:**
1. Go to http://localhost:3001/auth/login
2. Click "Sign in with Google"
3. Authenticate with Google
4. Redirected back with JWT token

**Backend handles:**
- OAuth flow
- Token exchange
- User creation/lookup
- JWT generation

### Method 3: Magic Link (OTP) - Requires Supabase Setup

**Setup Steps:**

#### A. Create Supabase Project

1. Go to https://supabase.com/
2. Click "Start your project" → Sign up/in
3. Create a new project
4. Wait for database to initialize

#### B. Get API Credentials

1. Go to Settings → API
2. Copy:
   - **Project URL** (e.g., https://xxx.supabase.co)
   - **anon/public key**

#### C. Configure Frontend

Update `frontend/.env.local`:

```env
NEXT_PUBLIC_API_URL=http://localhost:3000

# Supabase Configuration
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key-here
```

#### D. Enable Email Auth in Supabase

1. Go to Authentication → Providers
2. Enable "Email" provider
3. Configure email templates (optional)

#### E. Test Magic Link

1. Go to http://localhost:3001/auth/login
2. Click "Magic Link" tab
3. Enter your email
4. Click "Send Magic Link"
5. Check your email for the login link

## 🎨 UI Features

### Login Page
- Tab toggle between Password and Magic Link
- Email/Password form
- Google OAuth button
- Error and success messages
- Loading states
- Link to registration

### Register Page
- Email and password fields
- Password confirmation
- Password validation
- Google OAuth signup
- Link to login

### Design
- Modern gradient background
- Clean white cards
- Smooth transitions
- Responsive design
- Loading spinners
- Error handling

## 🔧 How It Works

### Password Authentication Flow

```
User enters credentials
    ↓
POST to /auth/login (backend)
    ↓
Backend validates credentials
    ↓
Returns JWT token + user info
    ↓
Store token in localStorage
    ↓
Redirect to dashboard
```

### Google OAuth Flow

```
User clicks "Sign in with Google"
    ↓
Redirect to backend /auth/google
    ↓
Backend redirects to Google
    ↓
User authenticates with Google
    ↓
Google redirects to /auth/google/callback
    ↓
Backend exchanges code for user info
    ↓
Backend creates/finds user
    ↓
Returns JWT token
    ↓
Store token and redirect
```

### Magic Link Flow

```
User enters email
    ↓
Supabase sends magic link email
    ↓
User clicks link in email
    ↓
Supabase validates and creates session
    ↓
Redirects to /auth/callback
    ↓
Frontend exchanges code for session
    ↓
Redirect to dashboard
```

## 📝 Using Authentication in Your App

### Check if User is Logged In

```tsx
'use client'

import { useEffect, useState } from 'react'

export default function ProtectedPage() {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    // Get token from localStorage
    const token = localStorage.getItem('token')
    const userData = localStorage.getItem('user')

    if (token && userData) {
      setUser(JSON.parse(userData))
    }
    setLoading(false)
  }, [])

  if (loading) return <div>Loading...</div>

  if (!user) {
    // Redirect to login
    window.location.href = '/auth/login'
    return null
  }

  return <div>Welcome, {user.email}!</div>
}
```

### Make Authenticated API Requests

```tsx
const makeAuthRequest = async () => {
  const token = localStorage.getItem('token')

  const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/protected`, {
    headers: {
      'Authorization': `Bearer ${token}`
    }
  })

  return response.json()
}
```

### Logout

```tsx
const handleLogout = () => {
  localStorage.removeItem('token')
  localStorage.removeItem('user')
  window.location.href = '/auth/login'
}
```

## 🎯 Next Steps

1. **Add Protected Routes**
   - Create auth middleware
   - Redirect unauthenticated users

2. **Add User Profile**
   - Show logged-in user info in header
   - Add logout button

3. **Improve Token Management**
   - Use httpOnly cookies (more secure)
   - Implement token refresh

4. **Add Loading States**
   - Show skeleton screens
   - Better UX during auth checks

## 🐛 Troubleshooting

### "Cannot find module '@/lib/supabase'"
Run: `npm install` in the frontend directory

### Magic Link Not Working
- Check Supabase credentials in `.env.local`
- Verify Email provider is enabled in Supabase
- Check spam folder for magic link email

### Google OAuth Not Working
- Verify backend server is running
- Check Google OAuth credentials in backend `.env`
- Ensure redirect URI matches in Google Console

### Backend Connection Issues
- Ensure backend server is running on port 3000
- Check `NEXT_PUBLIC_API_URL` in `.env.local`
- Verify CORS is enabled in backend

## 📚 Files Structure

```
frontend/
├── src/
│   ├── lib/
│   │   └── supabase.ts           # Supabase client
│   ├── app/
│   │   ├── auth/
│   │   │   ├── login/
│   │   │   │   └── page.tsx     # Login page
│   │   │   ├── register/
│   │   │   │   └── page.tsx     # Register page
│   │   │   └── callback/
│   │   │       └── route.ts     # OAuth callback
│   │   ├── layout.tsx            # Updated with Sign In link
│   │   └── page.tsx              # Dashboard
│   └── ...
├── .env.local                     # Environment variables
└── .env.local.example             # Template
```

## 🎉 You're All Set!

Your authentication system is fully functional. Users can now:
- ✅ Register with email/password
- ✅ Login with email/password
- ✅ Sign in with Google
- ✅ Use magic links (with Supabase setup)

Visit http://localhost:3001/auth/login to start testing!
