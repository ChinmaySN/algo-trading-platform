# Algo Execution SaaS

A full-stack algorithmic trading platform that executes trades based on TradingView webhooks with risk management, broker integration, and comprehensive testing.

## Features

- 🔐 **Authentication**: Email/Password and Google OAuth
- 📊 **Strategy Management**: Create and manage trading strategies with risk parameters
- 🤝 **Broker Integration**: Angel One API integration with mock broker for testing
- 📈 **Position Tracking**: Real-time position monitoring and management
- ⚡ **Webhook Signals**: TradingView webhook integration (LE/LX/SE/SX signals)
- 🛡️ **Risk Management**: Stop-loss and target management with capital controls
- 🔄 **Retry Logic**: Automatic retry on broker API failures
- ✅ **Comprehensive Testing**: 14 end-to-end tests covering all trading scenarios
- 🎯 **Market Hours Validation**: Ensures trades only during market hours

## Tech Stack

### Backend
- **Runtime**: Node.js with TypeScript
- **Framework**: Fastify
- **Database**: PostgreSQL (Supabase)
- **ORM**: Prisma
- **Authentication**: JWT + bcrypt
- **Testing**: Vitest

### Frontend
- **Framework**: Next.js 16 (App Router)
- **UI**: React 19, Tailwind CSS
- **State Management**: React Hooks
- **Authentication**: JWT tokens in localStorage

## Prerequisites

- Node.js 18+ 
- npm or yarn
- PostgreSQL database (or Supabase account)
- Google OAuth credentials (optional, for OAuth login)
- Angel One broker account (optional, for live trading)

## Installation

### 1. Clone the Repository

```bash
git clone https://github.com/ChinmaySN/willitwork.git
cd willitwork
git checkout backend
```

### 2. Install Backend Dependencies

```bash
npm install
```

### 3. Install Frontend Dependencies

```bash
cd frontend
npm install
cd ..
```

### 4. Environment Setup

Create a `.env` file in the root directory:

```env
# Database
DATABASE_URL="postgresql://user:password@host:5432/database"

# JWT Secret
JWT_SECRET="your-super-secret-jwt-key-change-this"

# Encryption Key (32 characters for AES-256)
ENCRYPTION_KEY="your-32-character-encryption-key"

# Google OAuth (Optional)
GOOGLE_CLIENT_ID="your-google-client-id.apps.googleusercontent.com"
GOOGLE_CLIENT_SECRET="your-google-client-secret"

# Angel One Broker API (Optional)
ANGEL_ONE_API_KEY="your-angel-one-api-key"
```

Create a `.env.local` file in the `frontend` directory:

```env
NEXT_PUBLIC_API_URL=http://localhost:3000
NEXT_PUBLIC_GOOGLE_CLIENT_ID="your-google-client-id.apps.googleusercontent.com"
```

### 5. Database Setup

Run Prisma migrations to create database tables:

```bash
npx prisma migrate dev
```

Generate Prisma client:

```bash
npx prisma generate
```

### 6. Create Development User (Optional)

```bash
psql $DATABASE_URL -f create-dev-user.sql
```

Or manually create a user in your database.

## Running the Application

### Backend Server

```bash
npm run dev
```

Backend will run on `http://localhost:3000`

### Frontend Server

```bash
cd frontend
npm run dev
```

Frontend will run on `http://localhost:3001`

## Testing

### Run All Tests

```bash
npm test
```

### Run Tests in Watch Mode

```bash
npm run test:watch
```

### Run Tests with Coverage

```bash
npm run test:coverage
```

### Test Coverage

The test suite includes 14 comprehensive end-to-end tests:

- ✅ Signal handling (LE/LX/SE/SX) with idempotency checks
- ✅ Error handling and retry logic
- ✅ State machine transitions (ERROR → STOPPED → RUNNING)
- ✅ Market simulation (price ticks, gaps, spikes)
- ✅ Risk calculations (SL/Target for LONG/SHORT positions)
- ✅ Market hours validation
- ✅ Position tracking and closing

All tests use a mock broker to ensure safe execution without real money.

## Usage

### 1. Sign Up / Login

Navigate to `http://localhost:3001/auth/login` and create an account or sign in.

### 2. Add Broker Account

1. Go to "Broker Accounts" in the navigation
2. Click "Add Broker Account"
3. Select broker (Angel One or Mock)
4. Enter broker credentials
5. Save account

### 3. Create Strategy

1. Go to "Strategies" in the navigation
2. Click "Create Strategy"
3. Configure strategy parameters:
   - Name and description
   - Trading symbol (e.g., NIFTY, BANKNIFTY)
   - Exchange (NSE/NFO/BSE/MCX)
   - Capital allocation
   - Quantity per trade
   - Stop-loss percentage
   - Target percentage
   - Max daily trades
4. Link broker account
5. Save strategy

### 4. TradingView Webhook Setup

1. Get your strategy webhook URL from the strategy details page
2. In TradingView, create an alert
3. Set webhook URL to: `http://localhost:3000/api/webhook`
4. In the alert message, use:
   ```json
   {
     "strategyToken": "your-strategy-token-here",
     "signal": "{{strategy.order.action}}"
   }
   ```
5. Signal types:
   - `LE` - Long Entry (Buy)
   - `LX` - Long Exit (Sell to close Long)
   - `SE` - Short Entry (Sell)
   - `SX` - Short Exit (Buy to cover Short)

### 5. Monitor Positions

- View active positions in "Positions" page
- See P&L, entry price, current price
- Manual close option available
- Automatic SL/Target execution

## API Endpoints

### Authentication
- `POST /api/auth/register` - Register new user
- `POST /api/auth/login` - Login user
- `POST /api/auth/google` - Google OAuth login

### Strategies
- `GET /api/strategies` - Get all strategies
- `POST /api/strategies` - Create new strategy
- `PUT /api/strategies/:id` - Update strategy
- `DELETE /api/strategies/:id` - Delete strategy
- `PATCH /api/strategies/:id/toggle` - Start/Stop strategy

### Broker Accounts
- `GET /api/broker-accounts` - Get all broker accounts
- `POST /api/broker-accounts` - Add broker account
- `PUT /api/broker-accounts/:id` - Update broker account
- `DELETE /api/broker-accounts/:id` - Delete broker account

### Webhooks
- `POST /api/webhook` - Receive TradingView signals

### Health
- `GET /api/health` - Health check

## Project Structure

```
.
├── src/
│   ├── app.ts                          # Fastify app setup
│   ├── index.ts                        # Entry point
│   ├── config/
│   │   └── env.ts                      # Environment configuration
│   ├── infra/
│   │   ├── crypto/
│   │   │   └── encryption.ts           # Encryption utilities
│   │   └── db/
│   │       └── prisma.ts               # Prisma client
│   ├── modules/
│   │   ├── auth/
│   │   │   ├── auth.routes.ts          # Auth endpoints
│   │   │   └── password.ts             # Password hashing
│   │   ├── broker/
│   │   │   ├── angel-one-broker.ts     # Angel One integration
│   │   │   ├── broker-account.repository.ts
│   │   │   ├── broker-account.routes.ts
│   │   │   ├── broker-client.interface.ts
│   │   │   └── mock-broker.ts          # Mock broker for testing
│   │   ├── execution/
│   │   │   ├── order-executor.ts       # Order execution logic
│   │   │   ├── position.repository.ts
│   │   │   ├── retry-policy.ts         # Retry logic
│   │   │   └── risk-config.ts          # Risk management
│   │   ├── strategy/
│   │   │   ├── strategy-state-machine.ts
│   │   │   ├── strategy-token.ts
│   │   │   ├── strategy.repository.ts
│   │   │   └── strategy.routes.ts
│   │   ├── user/
│   │   │   └── user.repository.ts
│   │   └── webhook/
│   │       ├── market-hours.ts         # Market hours validation
│   │       ├── position-tracker.ts     # Position monitoring
│   │       ├── signal-mapping.ts       # Signal interpretation
│   │       └── webhook.routes.ts
│   ├── plugins/
│   │   ├── auth.ts                     # JWT authentication
│   │   └── error-handler.ts            # Error handling
│   ├── routes/
│   │   └── health.ts                   # Health check
│   └── tests/
│       ├── trading-simulation.test.ts  # Comprehensive E2E tests
│       └── *.test.ts                   # Unit tests
├── frontend/
│   └── src/
│       └── app/
│           ├── layout.tsx              # Root layout
│           ├── page.tsx                # Home page
│           ├── auth/
│           │   ├── layout.tsx          # Auth layout
│           │   ├── login/
│           │   ├── register/
│           │   └── callback/
│           ├── strategies/
│           ├── broker-accounts/
│           ├── positions/
│           └── orders/
├── prisma/
│   └── schema.prisma                   # Database schema
├── package.json
├── tsconfig.json
└── vitest.config.ts                    # Test configuration
```

## Database Schema

- **User**: User accounts with authentication
- **BrokerAccount**: Broker API credentials (encrypted)
- **Strategy**: Trading strategies with risk parameters
- **Position**: Active trading positions
- **Order**: Order history

## Security Features

- 🔐 Password hashing with bcrypt
- 🔑 JWT token authentication
- 🔒 AES-256 encryption for broker credentials
- 🛡️ Input validation and sanitization
- 🚫 Rate limiting (TODO)
- 🔍 SQL injection prevention (Prisma ORM)

## Deployment

See [DEPLOYMENT.md](DEPLOYMENT.md) for deployment instructions to Render.com.

## Development

### Code Style

- TypeScript strict mode enabled
- ESLint configuration included
- Follow existing code patterns

### Debugging

- Backend logs available in console
- Frontend uses React DevTools
- Database queries visible in Prisma Studio: `npx prisma studio`

### Adding a New Broker

1. Implement `BrokerClient` interface in `src/modules/broker/`
2. Add broker type to Prisma schema
3. Update broker account creation logic
4. Add tests for the new broker

## Troubleshooting

### Database Connection Issues

```bash
# Check database connection
npx prisma db pull

# Reset database (⚠️ destroys all data)
npx prisma migrate reset
```

### Port Already in Use

```bash
# Kill process on port 3000 (backend)
lsof -ti:3000 | xargs kill -9

# Kill process on port 3001 (frontend)
lsof -ti:3001 | xargs kill -9
```

### Frontend Not Loading

1. Clear browser cache and localStorage
2. Check backend is running on port 3000
3. Verify NEXT_PUBLIC_API_URL in frontend/.env.local

## Contributing

1. Fork the repository
2. Create a feature branch: `git checkout -b feature-name`
3. Make your changes
4. Run tests: `npm test`
5. Commit changes: `git commit -m "Description"`
6. Push to branch: `git push origin feature-name`
7. Submit a pull request

## License

MIT License - see LICENSE file for details

## Support

For issues and questions:
- Create an issue on GitHub
- Email: csneelagiri2020@gmail.com

## Acknowledgments

- TradingView for webhook integration
- Angel One for broker API
- Fastify and Next.js teams for excellent frameworks
```

## 🔑 Authentication

The platform supports two authentication methods:

### 1. Email/Password Authentication

**Register:**
```bash
curl -X POST http://localhost:3000/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"user@example.com","password":"securePassword123"}'
```

**Login:**
```bash
curl -X POST http://localhost:3000/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"user@example.com","password":"securePassword123"}'
```

### 2. Google OAuth

1. Visit: `http://localhost:3000/auth/google`
2. Authorize with Google
3. Get redirected to frontend with token

## 📊 API Endpoints

### Health Check
- `GET /health` - Server health status

### Authentication
- `POST /auth/register` - Register new user
- `POST /auth/login` - Login with email/password
- `GET /auth/google` - Initiate Google OAuth
- `GET /auth/google/callback` - OAuth callback

### Broker Accounts
- `POST /broker-accounts` - Connect broker account
- `GET /broker-accounts` - List user's broker accounts
- `GET /broker-accounts/:id/holdings` - Get holdings

### Strategies
- `POST /strategies` - Create trading strategy
- `GET /strategies` - List user's strategies
- `GET /strategies/:id` - Get strategy details
- `PATCH /strategies/:id/state` - Update strategy state

### Webhooks
- `POST /webhook/signal` - Receive trading signals

## 🛠️ Development Commands

### Backend

```bash
npm run dev          # Start development server with hot reload
npm run build        # Build for production
npm start            # Start production server
npm test             # Run tests
npm run lint         # Lint code
npm run prisma:generate  # Generate Prisma client
npm run prisma:migrate   # Run database migrations
```

### Frontend

```bash
npm run dev          # Start development server
npm run build        # Build for production
npm start            # Start production server
npm run lint         # Lint code
```

## 🔐 Environment Variables Reference

### Backend (.env)

| Variable | Description | Required |
|----------|-------------|----------|
| `DATABASE_URL` | PostgreSQL connection string | Yes |
| `JWT_SECRET` | Secret for JWT token signing | Yes |
| `ENCRYPTION_KEY` | 32-char key for AES-256 encryption | Yes |
| `GOOGLE_CLIENT_ID` | Google OAuth client ID | Yes |
| `GOOGLE_CLIENT_SECRET` | Google OAuth client secret | Yes |
| `GOOGLE_REDIRECT_URI` | OAuth callback URL | Yes |
| `FRONTEND_URL` | Frontend application URL | Yes |

### Frontend (.env.local)

| Variable | Description | Required |
|----------|-------------|----------|
| `NEXT_PUBLIC_API_URL` | Backend API URL | Yes |

## 🚢 Deployment

### Backend Deployment (Render)

See [DEPLOYMENT.md](DEPLOYMENT.md) for detailed instructions.

### Frontend Deployment (Vercel)

```bash
cd frontend
vercel
```

Set environment variables in Vercel dashboard.

## 📝 Google OAuth Setup

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project or select existing
3. Enable Google+ API
4. Create OAuth 2.0 credentials
5. Add authorized redirect URIs:
   - Development: `http://localhost:3000/auth/google/callback`
   - Production: `https://your-domain.com/auth/google/callback`
6. Copy Client ID and Client Secret to `.env`

## 🔧 Troubleshooting

### TailwindCSS Resolution Error

If you see `Can't resolve 'tailwindcss'` error in frontend:

The fix is already applied in `next.config.ts` with explicit resolve alias. If issues persist:

```bash
cd frontend
rm -rf .next node_modules
npm install
npm run dev
```

### Database Connection Issues

- Ensure PostgreSQL is running
- Check `DATABASE_URL` format
- For Supabase: Verify database isn't in sleep mode

### Port Conflicts

If port 3000 or 3001 is already in use:

```bash
# Backend
PORT=3002 npm run dev

# Frontend
npx next dev --port 3002
```

## 📄 License

ISC

## 👥 Contributing

1. Fork the repository
2. Create a feature branch: `git checkout -b feature/amazing-feature`
3. Commit changes: `git commit -m 'Add amazing feature'`
4. Push to branch: `git push origin feature/amazing-feature`
5. Open a Pull Request

## 📧 Support

For issues and questions, please open an issue on GitHub.
