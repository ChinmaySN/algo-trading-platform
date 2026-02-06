import { FastifyError, FastifyReply, FastifyRequest } from 'fastify';

export const errorHandler = async (
  error: FastifyError,
  request: FastifyRequest,
  reply: FastifyReply,
) => {
  // Log the error using Fastify's logger
  request.log.error(
    {
      err: error,
      url: request.url,
      method: request.method,
    },
    'Request error',
  );

  // Send safe error response to client
  const statusCode = error.statusCode || 500;

  reply.status(statusCode).send({
    error: error.statusCode ? error.message : 'Internal Server Error',
    statusCode,
  });
};
