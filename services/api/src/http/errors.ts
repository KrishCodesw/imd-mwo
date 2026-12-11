import type { FastifyReply } from "fastify";
import type { ZodIssue } from "zod";

export type ErrorDetail = {
  path: string;
  message: string;
};

export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: ErrorDetail[];

  constructor(statusCode: number, code: string, message: string, details?: ErrorDetail[]) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function errorBody(code: string, message: string, details?: ErrorDetail[]) {
  return {
    error: {
      code,
      message,
      ...(details && details.length > 0 ? { details } : {}),
    },
  };
}

export function sendError(
  reply: FastifyReply,
  statusCode: number,
  code: string,
  message: string,
  details?: ErrorDetail[],
) {
  return reply.code(statusCode).send(errorBody(code, message, details));
}

export function sendValidationError(reply: FastifyReply, issues: ZodIssue[]) {
  return sendError(
    reply,
    400,
    "VALIDATION_ERROR",
    "The request is not valid.",
    issues.map((issue) => ({
      path: issue.path.join(".") || "request",
      message: issue.message,
    })),
  );
}

export function sendUnauthorized(reply: FastifyReply, code: string, message: string) {
  return reply
    .header("WWW-Authenticate", "Bearer")
    .code(401)
    .send(errorBody(code, message));
}
