import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

/**
 * Serverless functions (Vercel) open many short-lived connections. When the URL
 * points at Supabase's connection pooler, make sure Prisma uses a few connections
 * per instance and disables prepared statements for transaction mode (port 6543),
 * otherwise requests fail with PrismaClientInitializationError ("max clients reached").
 */
export function withPoolerParams(raw: string | undefined): string | undefined {
  if (!raw) return raw;
  try {
    const url = new URL(raw);
    if (!url.hostname.includes("pooler.supabase.com")) return raw;
    if (!url.searchParams.has("connection_limit")) url.searchParams.set("connection_limit", "3");
    if (url.port === "6543" && !url.searchParams.has("pgbouncer")) {
      url.searchParams.set("pgbouncer", "true");
    }
    return url.toString();
  } catch {
    return raw;
  }
}

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({ datasourceUrl: withPoolerParams(process.env.DATABASE_URL) });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
