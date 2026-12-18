import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/**
 * Setup self-check: open /api/health after deploying. Reports which required
 * settings are missing and whether the database has the expected tables/columns.
 * Never returns secret values.
 */
export async function GET() {
  const envNames = [
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
    "DATABASE_URL",
    "DIRECT_URL",
  ];
  const env = Object.fromEntries(envNames.map((n) => [n, Boolean(process.env[n])]));

  let database: { ok: boolean; problem?: string } = { ok: true };
  try {
    await prisma.profile.findFirst({ select: { id: true, businessName: true } });
    await prisma.monthlyAuction.findFirst({ select: { id: true } });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    database = {
      ok: false,
      problem: /does not exist|P2021|P2022/.test(msg)
        ? "Tables/columns missing: run `npx prisma db push` against the Supabase database."
        : /Can't reach|P1001|P1000|P1017|authentication|timed out/i.test(msg)
          ? "Cannot connect: check DATABASE_URL (use the Supabase pooled connection string and the right password)."
          : "Database query failed: check Vercel runtime logs.",
    };
  }

  const ok = Object.values(env).every(Boolean) && database.ok;
  return NextResponse.json({ ok, env, database }, { status: ok ? 200 : 503 });
}
