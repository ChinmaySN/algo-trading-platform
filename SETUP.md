# Quick Setup Guide

Follow these steps to set up the project on any machine:

## 1. Clone the Repository

```bash
git clone https://github.com/ChinmaySN/willitwork.git
cd willitwork
```

## 2. Backend Setup

```bash
# Install dependencies
npm install

# Configure environment
cp .env.example .env
# Edit .env with your actual credentials

# Setup database
npm run prisma:generate
npm run prisma:migrate

# Start backend server
npm run dev
```

Backend runs on: **http://localhost:3000**

## 3. Frontend Setup

```bash
# Navigate to frontend
cd frontend

# Install dependencies
npm install

# Configure environment
cp .env.local.example .env.local
# Edit .env.local if needed (default should work)

# Start frontend server
npm run dev
```

Frontend runs on: **http://localhost:3001**

## 4. Verify Setup

1. **Backend Health Check**: Visit http://localhost:3000/health
2. **Frontend**: Visit http://localhost:3001
3. **Authentication**: Try registering a new account or using Google OAuth

## Required Environment Variables

### Backend (.env)
- `DATABASE_URL` - PostgreSQL connection string
- `JWT_SECRET` - Random secret for JWT signing
- `ENCRYPTION_KEY` - 32-character key for encryption
- `GOOGLE_CLIENT_ID` - Google OAuth client ID
- `GOOGLE_CLIENT_SECRET` - Google OAuth secret
- `GOOGLE_REDIRECT_URI` - OAuth callback URL
- `FRONTEND_URL` - Frontend application URL

### Frontend (.env.local)
- `NEXT_PUBLIC_API_URL` - Backend API URL (default: http://localhost:3000)

## Running Both Servers

You can use two terminal windows:

**Terminal 1 (Backend):**
```bash
cd /path/to/willitwork
npm run dev
```

**Terminal 2 (Frontend):**
```bash
cd /path/to/willitwork/frontend
npm run dev
```

Or use the provided commands from the Untitled-1 file.

## Troubleshooting

### Port Already in Use
If you get port conflicts, kill existing processes:
```bash
# macOS/Linux
lsof -ti:3000 | xargs kill -9
lsof -ti:3001 | xargs kill -9
```

### Database Connection Issues
- Ensure PostgreSQL is accessible
- Check DATABASE_URL format
- For Supabase: Verify database is active

### TailwindCSS Issues
If you encounter CSS module resolution errors:
```bash
cd frontend
rm -rf .next node_modules
npm install
npm run dev
```

The fix is already in `next.config.ts` with proper `resolveAlias` configuration.

## Next Steps

1. Set up your Google OAuth credentials at [Google Cloud Console](https://console.cloud.google.com/)
2. Configure your database on [Supabase](https://supabase.com/) or use local PostgreSQL
3. Update environment variables with your actual credentials
4. Start building your trading strategies!

For detailed information, see [README.md](README.md).
