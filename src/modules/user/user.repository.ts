import { prisma } from '../../infra/db/prisma';
import { User } from '@prisma/client';

export interface CreateUserData {
  email: string;
  passwordHash?: string;
  provider?: 'EMAIL' | 'GOOGLE';
  googleId?: string;
}

/**
 * Create a new user
 */
export async function createUser(data: CreateUserData): Promise<User> {
  return prisma.user.create({
    data: {
      email: data.email,
      passwordHash: data.passwordHash || null,
      provider: data.provider || 'EMAIL',
      googleId: data.googleId || null,
    },
  } as any);
}

/**
 * Find a user by email
 */
export async function findByEmail(email: string): Promise<User | null> {
  return prisma.user.findUnique({
    where: { email },
  });
}

/**
 * Find a user by ID
 */
export async function findById(id: string): Promise<User | null> {
  return prisma.user.findUnique({
    where: { id },
  });
}

/**
 * Find a user by Google ID
 */
export async function findByGoogleId(googleId: string): Promise<User | null> {
  return prisma.user.findUnique({
    where: { googleId } as any,
  });
}

/**
 * Find or create a user by Google ID
 */
export async function findOrCreateByGoogleId(data: {
  googleId: string;
  email: string;
}): Promise<User> {
  const existingUser = await findByGoogleId(data.googleId);
  
  if (existingUser) {
    return existingUser;
  }

  // Check if user with this email already exists
  const emailUser = await findByEmail(data.email);
  if (emailUser) {
    // Update existing user with Google ID
    return prisma.user.update({
      where: { id: emailUser.id },
      data: {
        googleId: data.googleId,
        provider: 'GOOGLE',
      },
    } as any);
  }

  // Create new user
  return createUser({
    email: data.email,
    googleId: data.googleId,
    provider: 'GOOGLE',
  });
}
