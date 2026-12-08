import Fastify from "fastify";
import fastifyCors from "@fastify/cors";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import { PrismaClient } from "@prisma/client";
import { registerRosterRoutes } from "./roster.js";

export type AppOptions = {
  prisma?: PrismaClient;
};

type FastifyValidationIssue = {
  instancePath: string;
  params?: Record<string, unknown>;
  message?: string;
};

type FastifyValidationError = {
  validation: FastifyValidationIssue[];
};

function isFastifyValidationError(error: unknown): error is FastifyValidationError {
  return typeof error === "object"
    && error !== null
    && "validation" in error
    && Array.isArray(error.validation);
}

export function buildApp(options: AppOptions = {}) {
  const app = Fastify({
    logger: process.env.NODE_ENV !== "test",
  });
  const ownsPrismaClient = options.prisma === undefined;
  const prisma = options.prisma ?? new PrismaClient();

  void app.register(fastifyCors, {
    origin: process.env.CORS_ORIGIN ?? "http://localhost:3000",
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type"],
    credentials: false,
  });

  app.setErrorHandler((error, _request, reply) => {
    if (isFastifyValidationError(error)) {
      return reply.code(400).send({
        error: {
          code: "VALIDATION_ERROR",
          message: "The request is not valid.",
          details: error.validation.map((issue) => {
            const missingProperty = typeof issue.params?.missingProperty === "string"
              ? issue.params.missingProperty
              : undefined;
            const path = [issue.instancePath, missingProperty].filter(Boolean).join("/") || "request";
            return {
              path,
              message: issue.message ?? "Invalid value.",
            };
          }),
        },
      });
    }

    throw error;
  });

  void app.register(swagger, {
    openapi: {
      info: {
        title: "MWO Duty Roster API",
        description: "API for the MWO Mumbai duty roster system.",
        version: "0.1.0",
      },
    },
  });

  void app.register(swaggerUi, {
    routePrefix: "/docs",
  });

  app.get(
    "/health",
    {
      schema: {
        tags: ["Health"],
        summary: "Check API liveness",
        response: {
          200: {
            type: "object",
            required: ["status"],
            properties: {
              status: { type: "string", const: "ok" },
            },
          },
        },
      },
    },
    async () => ({ status: "ok" as const }),
  );

  registerRosterRoutes(app, prisma);

  if (ownsPrismaClient) {
    app.addHook("onClose", async () => {
      await prisma.$disconnect();
    });
  }

  return app;
}
