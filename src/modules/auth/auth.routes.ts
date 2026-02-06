import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { createUser, findByEmail, findOrCreateByGoogleId } from '../user/user.repository';
import { hashPassword, verifyPassword } from './password';
import { getGoogleAuthUrl, getGoogleUserInfo } from './oauth.service';
import { config } from '../../config/env';

// Validation schemas
const registerSchema = z.object({
  email: z.string().email('Invalid email format'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(100, 'Password must be at most 100 characters'),
});

const loginSchema = z.object({
  email: z.string().email('Invalid email format'),
  password: z.string().min(1, 'Password is required'),
});

type RegisterBody = z.infer<typeof registerSchema>;
type LoginBody = z.infer<typeof loginSchema>;

export async function authRoutes(fastify: FastifyInstance) {
  // POST /auth/register
  fastify.post<{ Body: RegisterBody }>(
    '/auth/register',
    async (request: FastifyRequest<{ Body: RegisterBody }>, reply: FastifyReply) => {
      try {
        // Validate input
        const validatedData = registerSchema.parse(request.body);

        // Check if user already exists
        const existingUser = await findByEmail(validatedData.email);
        if (existingUser) {
          return reply.status(409).send({
            error: 'User already exists',
          });
        }

        // Hash password
        const passwordHash = await hashPassword(validatedData.password);

        // Create user
        const user = await createUser({
          email: validatedData.email,
          passwordHash,
        });

        // Generate JWT token
        const token = fastify.jwt.sign({
          userId: user.id,
          email: user.email,
        });

        return reply.status(201).send({
          token,
          user: {
            id: user.id,
            email: user.email,
            createdAt: user.createdAt,
          },
        });
      } catch (error) {
        if (error instanceof z.ZodError) {
          return reply.status(400).send({
            error: 'Validation failed',
            details: error.issues.map((err) => ({
              field: err.path.join('.'),
              message: err.message,
            })),
          });
        }

        request.log.error({ err: error }, 'Registration error');
        return reply.status(500).send({
          error: 'Internal server error',
        });
      }
    },
  );

  // POST /auth/login
  fastify.post<{ Body: LoginBody }>(
    '/auth/login',
    async (request: FastifyRequest<{ Body: LoginBody }>, reply: FastifyReply) => {
      try {
        // Validate input
        const validatedData = loginSchema.parse(request.body);

        // Find user
        const user = await findByEmail(validatedData.email);
        if (!user) {
          return reply.status(401).send({
            error: 'Invalid credentials',
          });
        }

        // Verify password
        const isValidPassword = await verifyPassword(
          validatedData.password,
          user.passwordHash || '',
        );

        if (!isValidPassword || !user.passwordHash) {
          return reply.status(401).send({
            error: 'Invalid credentials',
          });
        }

        // Generate JWT token
        const token = fastify.jwt.sign({
          userId: user.id,
          email: user.email,
        });

        return reply.status(200).send({
          token,
          user: {
            id: user.id,
            email: user.email,
            createdAt: user.createdAt,
          },
        });
      } catch (error) {
        if (error instanceof z.ZodError) {
          return reply.status(400).send({
            error: 'Validation failed',
            details: error.issues.map((err) => ({
              field: err.path.join('.'),
              message: err.message,
            })),
          });
        }

        request.log.error({ err: error }, 'Login error');
        return reply.status(500).send({
          error: 'Internal server error',
        });
      }
    },
  );

  // GET /auth/google - Initiate Google OAuth flow
  fastify.get('/auth/google', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      if (!config.google.clientId || !config.google.clientSecret) {
        return reply.status(503).send({
          error: 'Google OAuth not configured',
        });
      }

      const authUrl = getGoogleAuthUrl();
      return reply.redirect(authUrl);
    } catch (error) {
      request.log.error({ err: error }, 'Google OAuth initiation error');
      return reply.status(500).send({
        error: 'Internal server error',
      });
    }
  });

  // GET /auth/google/callback - Handle Google OAuth callback
  fastify.get<{
    Querystring: { code?: string; error?: string };
  }>(
    '/auth/google/callback',
    async (
      request: FastifyRequest<{ Querystring: { code?: string; error?: string } }>,
      reply: FastifyReply,
    ) => {
      try {
        const { code, error } = request.query;

        if (error) {
          return reply.status(400).send({
            error: 'OAuth authorization failed',
            details: error,
          });
        }

        if (!code) {
          return reply.status(400).send({
            error: 'Authorization code is required',
          });
        }

        // Exchange code for user info
        const googleUser = await getGoogleUserInfo(code);

        if (!googleUser.verified_email) {
          return reply.status(400).send({
            error: 'Email not verified with Google',
          });
        }

        // Find or create user
        const user = await findOrCreateByGoogleId({
          googleId: googleUser.id,
          email: googleUser.email,
        });

        // Generate JWT token
        const token = fastify.jwt.sign({
          userId: user.id,
          email: user.email,
        });

        // Redirect to frontend callback with token and user data
        const frontendUrl = config.frontendUrl;
        const userDataEncoded = encodeURIComponent(JSON.stringify({
          id: user.id,
          email: user.email,
          provider: user.provider,
          createdAt: user.createdAt,
        }));
        
        const redirectUrl = `${frontendUrl}/auth/callback?token=${encodeURIComponent(token)}&user=${userDataEncoded}`;
        return reply.redirect(redirectUrl);
      } catch (error) {
        request.log.error({ err: error }, 'Google OAuth callback error');
        // Redirect to frontend with error
        const frontendUrl = config.frontendUrl;
        return reply.redirect(`${frontendUrl}/auth/login?error=${encodeURIComponent('Authentication failed')}`);
      }
    },
  );
}
