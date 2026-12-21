import Fastify from "fastify";
import fastifyCookie from "@fastify/cookie";
import fastifyCors from "@fastify/cors";
import fastifyRateLimit from "@fastify/rate-limit";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import { PrismaClient } from "@prisma/client";
import { createAuthGuards } from "./auth/guards.js";
import { registerAuthRoutes } from "./auth/routes.js";
import { createAuthService } from "./auth/service.js";
import { loadConfig, type AppConfig } from "./config.js";
import { AppError, errorBody } from "./http/errors.js";
import { registerRosterRoutes } from "./roster.js";
import { registerLeaveRoutes } from "./leave.js";
import { registerAttendanceRoutes } from "./attendance.js";
import { registerSheetRoutes } from "./sheets.js";
import { registerDutyChangeRoutes } from "./duty-changes.js";

export type AppOptions = {
  prisma?: PrismaClient;
  config?: AppConfig;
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

function isFastifyError(error: unknown): error is { code?: string; statusCode?: number } {
  return typeof error === "object" && error !== null;
}

export function buildApp(options: AppOptions = {}) {
  const config = options.config ?? loadConfig();
  const app = Fastify({
    logger: config.nodeEnv === "test"
      ? false
      : {
          redact: {
            paths: [
              "req.headers.authorization",
              "req.headers.cookie",
              "res.headers['set-cookie']",
            ],
            censor: "[redacted]",
          },
        },
    trustProxy: config.trustProxy,
  });
  const ownsPrismaClient = options.prisma === undefined;
  const prisma = options.prisma ?? new PrismaClient();

  void app.register(fastifyCookie);

  void app.register(fastifyRateLimit, {
    global: false,
    errorResponseBuilder: () => {
      const error = new Error("Too many requests. Please try again later.") as Error & {
        statusCode?: number;
        code?: string;
      };
      error.statusCode = 429;
      error.code = "RATE_LIMITED";
      return error;
    },
  });

  void app.register(fastifyCors, {
    origin: (origin, callback) => {
      if (!origin) {
        callback(null, true);
        return;
      }
      callback(null, config.corsOrigins.includes(origin));
    },
    methods: ["GET", "POST", "PATCH", "DELETE", "PUT", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-CSRF-Token"],
    credentials: true,
    maxAge: 86_400,
  });

  app.setErrorHandler((error, _request, reply) => {
    if (isFastifyValidationError(error)) {
      return reply.code(400).send(errorBody("VALIDATION_ERROR", "The request is not valid.",
        error.validation.map((issue) => {
          const missingProperty = typeof issue.params?.missingProperty === "string"
            ? issue.params.missingProperty
            : undefined;
          const path = [issue.instancePath, missingProperty].filter(Boolean).join("/") || "request";
          return {
            path,
            message: issue.message ?? "Invalid value.",
          };
        })));
    }

    if (error instanceof AppError) {
      return reply.code(error.statusCode).send(errorBody(error.code, error.message, error.details));
    }

    if (isFastifyError(error)) {
      if (error.code === "RATE_LIMITED") {
        return reply.code(429).send(errorBody("RATE_LIMITED", "Too many requests. Please try again later."));
      }
      if (error.code === "FST_ERR_CTP_INVALID_MEDIA_TYPE") {
        return reply.code(415).send(errorBody("UNSUPPORTED_MEDIA_TYPE", "The request must use application/json."));
      }
      if (error.code === "FST_ERR_CTP_INVALID_JSON_BODY") {
        return reply.code(400).send(errorBody("VALIDATION_ERROR", "The request is not valid."));
      }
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
      components: {
        securitySchemes: {
          bearerAuth: {
            type: "http",
            scheme: "bearer",
            bearerFormat: "JWT",
          },
          refreshCookie: {
            type: "apiKey",
            in: "cookie",
            name: config.auth.cookieName,
          },
        },
      },
    },
  });

  if (config.docsEnabled) {
    void app.register(swaggerUi, {
      routePrefix: "/docs",
    });
  }

  const authService = createAuthService(prisma, config);
  const authGuards = createAuthGuards(authService);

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

  void app.register(async (api) => {
    registerAuthRoutes(api, authService, authGuards);
    registerRosterRoutes(api, prisma, authGuards);
    registerLeaveRoutes(api, prisma, authGuards);
    registerAttendanceRoutes(api, prisma, authGuards);
    registerSheetRoutes(api, prisma, authGuards);
    registerDutyChangeRoutes(api, prisma, authGuards, config.swapDetection);
  });

  if (ownsPrismaClient) {
    app.addHook("onClose", async () => {
      await prisma.$disconnect();
    });
  }

  return app;
}
