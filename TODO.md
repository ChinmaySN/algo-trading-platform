# Database Infrastructure Correction - TODO

## Status: IN PROGRESS

### Steps to Complete:

- [x] 1. Update src/infra/db/prisma.ts
  - [x] Remove PrismaPg and pg Pool imports
  - [x] Remove poolInstance variable
  - [x] Simplify getPrismaClient() to use new PrismaClient() directly
  - [x] Remove pool ending logic from disconnectDb()

- [x] 2. Update prisma/schema.prisma
  - [x] Add url = env("DATABASE_URL") to datasource block

- [x] 3. Update package.json
  - [x] Remove @prisma/adapter-pg dependency
  - [x] Remove pg dependency
  - [x] Downgrade Prisma to v5.22.0 for stable native PostgreSQL support

- [x] 4. Run commands
  - [x] npm install (removed 76 packages including pg and @prisma/adapter-pg)
  - [x] npm run prisma:generate (generated Prisma Client v5.22.0)
  - [x] npm test (all 13 tests passed, 7 DB tests skipped as expected)

### Verification:
- [x] No imports of pg or @prisma/adapter-pg remain
- [x] PrismaClient is created with new PrismaClient() only
- [x] Tests pass (13 passed, 7 skipped)
- [x] DB tests skip when DB unavailable (7 tests skipped as expected)
- [x] No $queryRaw errors in logs
- [x] Graceful shutdown still works (disconnectDb removes pool cleanup)

---
Created: $(date)

