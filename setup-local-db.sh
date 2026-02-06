#!/bin/bash
echo "Setting up local PostgreSQL database for development..."

# Check if PostgreSQL is installed
if ! command -v psql &> /dev/null; then
    echo "PostgreSQL not found. Installing via Homebrew..."
    brew install postgresql
    brew services start postgresql
fi

# Create database
createdb willitwork_dev 2>/dev/null || echo "Database already exists"

# Update .env file
if [ -f .env ]; then
    sed -i.bak 's|DATABASE_URL=.*|DATABASE_URL="postgresql://localhost:5432/willitwork_dev?schema=public"|' .env
    echo "Updated DATABASE_URL in .env"
else
    echo 'DATABASE_URL="postgresql://localhost:5432/willitwork_dev?schema=public"' > .env
    echo "Created .env file with DATABASE_URL"
fi

# Run migrations
npx prisma migrate dev --name init

echo "Local database setup complete!"
echo "Make sure PostgreSQL is running: brew services start postgresql"
