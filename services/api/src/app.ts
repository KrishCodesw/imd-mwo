import Fastify from "fastify";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import { PrismaClient } from "@prisma/client";
import { registerRosterRoutes } from "./roster.js";

export type AppOptions = {
  prisma?: PrismaClient;
};

export function buildApp(options: AppOptions = {}) {
  const app = Fastify({
    logger: process.env.NODE_ENV !== "test",
  });
  const ownsPrismaClient = options.prisma === undefined;
  const prisma = options.prisma ?? new PrismaClient();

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
