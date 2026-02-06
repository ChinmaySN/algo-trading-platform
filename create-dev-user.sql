INSERT INTO users (id, email, "passwordHash", "createdAt") 
VALUES (
  'dev-user-00000000-0000-0000-0000-000000000001',
  'dev@example.com',
  '$2b$10$dummy.hash.for.development.only.xxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
  NOW()
) ON CONFLICT (id) DO NOTHING;
