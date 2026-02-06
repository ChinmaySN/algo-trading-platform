# 🚀 Deployment Guide

## Backend: Render.com (Free)

### 1. Push Code to GitHub
```bash
cd /Users/siddanagoudaneelagiri/Desktop/SaaS
git init
git add .
git commit -m "Initial commit - Trading SaaS backend"
# Create a new repo on GitHub, then:
git remote add origin YOUR_GITHUB_REPO_URL
git push -u origin main
```

### 2. Deploy to Render.com
1. Go to https://render.com and sign up (free)
2. Click "New +" → "Web Service"
3. Connect your GitHub account
4. Select your repository
5. Fill in:
   - **Name**: `algo-trading-backend`
   - **Runtime**: Node
   - **Build Command**: `npm install && npm run build`
   - **Start Command**: `npm start`
   - **Plan**: Free

### 3. Add Environment Variables
In Render dashboard, go to **Environment** and add:

```
NODE_ENV=production
PORT=3000
DATABASE_URL=postgresql://postgres:Chinmay%400990@db.clskcjfrawtwfnuhnkua.supabase.co:5432/postgres
JWT_SECRET=your-super-secret-jwt-key-at-least-32-characters-long-change-me
BROKER_ENCRYPTION_KEY=your-encryption-key-32-chars-minimum-change-this-now
ANGELONE_API_KEY=RGaxmcNq
ANGELONE_SECRET_KEY=eff84d7c-00b0-499d-91c9-5b78dc50d17e
ANGELONE_CLIENT_ID=MNJM1152
ANGELONE_PASSWORD=2009
ANGELONE_TOTP_SECRET=ZZZN3XMOXEFSPCTMJZURIPNK6I
```

4. Click "Deploy"
5. Wait ~5 minutes
6. Your backend URL: `https://algo-trading-backend.onrender.com`

---

## Frontend: Vercel (Free)

### 1. Push Frontend to GitHub
```bash
cd /Users/siddanagoudaneelagiri/Desktop/frontend
git init
git add .
git commit -m "Initial commit - Trading SaaS frontend"
# Create a new repo on GitHub, then:
git remote add origin YOUR_FRONTEND_GITHUB_REPO_URL
git push -u origin main
```

### 2. Deploy to Vercel
1. Go to https://vercel.com and sign up (free)
2. Click "Add New" → "Project"
3. Import your frontend repository
4. Framework preset: **Next.js** (auto-detected)
5. Add environment variable:
   - **Key**: `NEXT_PUBLIC_API_URL`
   - **Value**: `https://algo-trading-backend.onrender.com` (your Render URL)
6. Click "Deploy"
7. Done! Your frontend URL: `https://your-project.vercel.app`

---

## Alternative Free Backend Options:

### Railway.app
- Even easier than Render
- Better free tier ($5 credit/month)
- Steps: Connect GitHub → Deploy → Add env vars
- URL: https://railway.app

### Fly.io
- Good free tier (3 VMs free)
- More technical setup
- URL: https://fly.io

---

## After Deployment:

### Update CORS in Backend
Add your Vercel frontend URL to allowed origins in `src/app.ts`:
```typescript
fastify.register(cors, {
  origin: ['https://your-project.vercel.app', 'http://localhost:3001']
});
```

### Test Everything:
1. Open your Vercel frontend URL
2. Try linking Angel One account
3. Create a strategy
4. Test webhook from TradingView

---

## 💡 Pro Tips:

1. **Free Tier Limitations:**
   - Render: Sleeps after 15 min inactivity (first request takes ~30s to wake)
   - Vercel: No sleep, instant response
   - Solution: Use UptimeRobot to ping your backend every 5 min (keeps it awake)

2. **Environment Variables:**
   - Never commit `.env` to GitHub
   - Add `.env` to `.gitignore` (already done)
   - Set all variables in Render/Vercel dashboard

3. **Database:**
   - Your Supabase is already set up ✅
   - No changes needed, works from anywhere

---

## Need Help?
If you get stuck, let me know at which step!
