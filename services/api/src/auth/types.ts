import type { Prisma } from "@prisma/client";

export type AuthUser = {
  id: string;
  email: string;
  name: string | null;
  role: string;
  permissions: string[];
  staffId: string | null;
};

export type AuthContext = {
  user: AuthUser;
  sessionId: string;
};

export type UserWithRole = Prisma.UserGetPayload<{
  include: {
    role: {
      include: {
        permissions: {
          include: {
            permission: true;
          };
        };
      };
    };
  };
}>;

export const authUserInclude = {
  role: {
    include: {
      permissions: {
        include: {
          permission: true,
        },
      },
    },
  },
} as const;

export function toAuthUser(user: UserWithRole): AuthUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role.key,
    permissions: user.role.permissions
      .map((entry) => entry.permission.key)
      .sort((left, right) => left.localeCompare(right)),
    staffId: user.staffId,
  };
}

export function toAuthUserJson(user: AuthUser) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    permissions: user.permissions,
    staff_id: user.staffId,
  };
}

declare module "fastify" {
  interface FastifyRequest {
    auth?: AuthContext;
  }
}
