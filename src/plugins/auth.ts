import { FastifyRequest, FastifyReply } from 'fastify';

// Note: avoid augmenting FastifyRequest here to prevent duplicate declaration conflicts.

/**
 * Authentication middleware
 * Verifies JWT token and attaches user to request
 */
export async function authenticate(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  try {
    // Verify JWT token - this will throw if invalid
    const decoded = await request.jwtVerify<{
      userId: string;
      email: string;
    }>();

    // Attach user to request (use any cast to avoid global augmentation issues)
    (request as any).user = {
      userId: decoded.userId,
      email: decoded.email,
    };
  } catch {
    return reply.status(401).send({
      error: 'Unauthorized',
      message: 'Invalid or missing authentication token',
    });
  }
}
