import { z } from "zod";

export type CookieSameSite = "lax" | "strict" | "none";
export type NodeEnvironment = "development" | "test" | "production";

export type AuthConfig = {
  accessTokenSecret: string;
  issuer: string;
  audience: string;
  accessTokenTtlSeconds: number;
  refreshTokenTtlDays: number;
  cookieName: string;
  cookieSecure: boolean;
  cookieSameSite: CookieSameSite;
  cookieDomain?: string;
  loginRateLimitMax: number;
  loginRateLimitWindowSeconds: number;
  scryptN: number;
  scryptR: number;
  scryptP: number;
};

export type SwapDetectionConfig = {
  enabled: boolean;
  requireSameDuty: boolean;
  requireDifferentDates: boolean;
};

export type AppConfig = {
  nodeEnv: NodeEnvironment;
  host: string;
  port: number;
  corsOrigins: string[];
  trustProxy: boolean;
  docsEnabled: boolean;
  auth: AuthConfig;
  swapDetection: SwapDetectionConfig;
};

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  HOST: z.string().default("0.0.0.0"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CORS_ORIGIN: z.string().default("http://localhost:3000"),
  TRUST_PROXY: z.string().optional(),
  DOCS_ENABLED: z.string().optional(),
  ACCESS_TOKEN_SECRET: z.string().min(32, "ACCESS_TOKEN_SECRET must be at least 32 characters."),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(1).max(86_400).default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  AUTH_ISSUER: z.string().min(1).default("mwo-api"),
  AUTH_AUDIENCE: z.string().min(1).default("mwo-web"),
  AUTH_REFRESH_COOKIE_NAME: z.string().min(1).default("mwo_refresh"),
  COOKIE_SECURE: z.string().optional(),
  COOKIE_SAME_SITE: z.enum(["lax", "strict", "none"]).default("lax"),
  COOKIE_DOMAIN: z.string().optional(),
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(10_000).default(10),
  LOGIN_RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().min(1).max(86_400).default(900),
  PASSWORD_SCRYPT_N: z.coerce.number().int().min(1024).max(1_048_576).default(32_768),
  PASSWORD_SCRYPT_R: z.coerce.number().int().min(1).max(32).default(8),
  PASSWORD_SCRYPT_P: z.coerce.number().int().min(1).max(16).default(1),
  SWAP_DETECTION_ENABLED: z.string().optional(),
  SWAP_DETECTION_REQUIRE_SAME_DUTY: z.string().optional(),
  SWAP_DETECTION_REQUIRE_DIFFERENT_DATES: z.string().optional(),
});

function parseBoolean(value: string | undefined, defaultValue: boolean, name: string): boolean {
  if (value === undefined || value.trim() === "") return defaultValue;
  const normalized = value.trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) return true;
  if (["0", "false", "no", "off"].includes(normalized)) return false;
  throw new Error(name + " must be true or false.");
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const normalizedEnv = Object.fromEntries(
    Object.entries(env).map(([key, value]) => [key, value === "" ? undefined : value]),
  ) as NodeJS.ProcessEnv;
  const parsed = envSchema.parse(normalizedEnv);
  const cookieSecure = parseBoolean(
    parsed.COOKIE_SECURE,
    parsed.NODE_ENV === "production",
    "COOKIE_SECURE",
  );

  if (parsed.COOKIE_SAME_SITE === "none" && !cookieSecure) {
    throw new Error("COOKIE_SAME_SITE=none requires COOKIE_SECURE=true.");
  }
  if (parsed.NODE_ENV === "production" && !cookieSecure) {
    throw new Error("COOKIE_SECURE must be true in production.");
  }
  if (parsed.NODE_ENV === "production" && parsed.PASSWORD_SCRYPT_N < 32_768) {
    throw new Error("PASSWORD_SCRYPT_N must be at least 32768 in production.");
  }

  return {
    nodeEnv: parsed.NODE_ENV,
    host: parsed.HOST,
    port: parsed.PORT,
    corsOrigins: parsed.CORS_ORIGIN.split(",").map((origin) => origin.trim()).filter(Boolean),
    trustProxy: parseBoolean(parsed.TRUST_PROXY, false, "TRUST_PROXY"),
    docsEnabled: parseBoolean(parsed.DOCS_ENABLED, true, "DOCS_ENABLED"),
    auth: {
      accessTokenSecret: parsed.ACCESS_TOKEN_SECRET,
      issuer: parsed.AUTH_ISSUER,
      audience: parsed.AUTH_AUDIENCE,
      accessTokenTtlSeconds: parsed.ACCESS_TOKEN_TTL_SECONDS,
      refreshTokenTtlDays: parsed.REFRESH_TOKEN_TTL_DAYS,
      cookieName: parsed.AUTH_REFRESH_COOKIE_NAME,
      cookieSecure,
      cookieSameSite: parsed.COOKIE_SAME_SITE,
      cookieDomain: parsed.COOKIE_DOMAIN,
      loginRateLimitMax: parsed.LOGIN_RATE_LIMIT_MAX,
      loginRateLimitWindowSeconds: parsed.LOGIN_RATE_LIMIT_WINDOW_SECONDS,
      scryptN: parsed.PASSWORD_SCRYPT_N,
      scryptR: parsed.PASSWORD_SCRYPT_R,
      scryptP: parsed.PASSWORD_SCRYPT_P,
    },
    swapDetection: {
      enabled: parseBoolean(parsed.SWAP_DETECTION_ENABLED, true, "SWAP_DETECTION_ENABLED"),
      requireSameDuty: parseBoolean(
        parsed.SWAP_DETECTION_REQUIRE_SAME_DUTY,
        true,
        "SWAP_DETECTION_REQUIRE_SAME_DUTY",
      ),
      requireDifferentDates: parseBoolean(
        parsed.SWAP_DETECTION_REQUIRE_DIFFERENT_DATES,
        true,
        "SWAP_DETECTION_REQUIRE_DIFFERENT_DATES",
      ),
    },
  };
}
