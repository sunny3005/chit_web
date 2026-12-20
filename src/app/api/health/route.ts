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

  // Non-secret description of the configured connection string (never the password).
  const describeUrl = (raw: string | undefined) => {
    if (!raw) return null;
    const mistakes: string[] = [];
    if (/[\[\]<>]/.test(raw)) mistakes.push("contains [ ] < > — replace the [YOUR-PASSWORD] placeholder completely");
    if (/^\s|\s$|["']/.test(raw)) mistakes.push("has spaces or quotes around it");
    try {
      const u = new URL(raw);
      if (u.hostname.includes("pooler.supabase.com") && !u.username.startsWith("postgres."))
        mistakes.push('username must be "postgres.<project-ref>" for the pooler');
      if (u.hostname.startsWith("db.") && u.hostname.endsWith(".supabase.co"))
        mistakes.push("uses the direct db.*.supabase.co host (IPv6 only, fails on Vercel): use the pooler host");
      return {
        host: u.hostname,
        port: u.port || "(default)",
        username: u.username,
        database: u.pathname.slice(1),
        params: Object.fromEntries(u.searchParams.entries()),
        mistakes,
      };
    } catch {
      return { unparseable: true, mistakes: [...mistakes, "is not a valid URL — a special character in the password probably needs URL-encoding (# -> %23, @ -> %40)"] };
    }
  };

  let database: { ok: boolean; problem?: string; detail?: string } = { ok: true };
  try {
    await prisma.profile.findFirst({ select: { id: true, businessName: true } });
    await prisma.monthlyAuction.findFirst({ select: { id: true } });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const secret = (() => {
      try {
        return decodeURIComponent(new URL(process.env.DATABASE_URL ?? "").password);
      } catch {
        return "";
      }
    })();
    const safe = (secret ? msg.split(secret).join("****") : msg)
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(-2)
      .join(" | ")
      .slice(0, 300);
    database = {
      ok: false,
      detail: safe,
      problem: /does not exist|P2021|P2022/.test(msg)
        ? "Tables/columns missing: run `npx prisma db push` against the Supabase database."
        : /Can't reach|P1001|P1000|P1017|authentication|timed out/i.test(msg)
          ? "Cannot connect: check DATABASE_URL (use the Supabase pooled connection string and the right password)."
          : "Database query failed: check Vercel runtime logs.",
    };
  }

  // Can the server reach Supabase Auth with the configured URL + anon key?
  let auth: { ok: boolean; problem?: string } = { ok: true };
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "" },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      auth = {
        ok: false,
        problem:
          res.status === 401 || res.status === 403
            ? "Supabase rejected the anon key: copy NEXT_PUBLIC_SUPABASE_ANON_KEY again from Supabase -> Settings -> API."
            : `Supabase Auth answered HTTP ${res.status}.`,
      };
    } else {
      const settings = (await res.json()) as { mailer_autoconfirm?: boolean; external?: { email?: boolean } };
      if (settings.external?.email === false) {
        auth = { ok: false, problem: "Email sign-in is turned off in Supabase -> Authentication -> Providers." };
      }
    }
  } catch {
    auth = {
      ok: false,
      problem: "Cannot reach Supabase Auth: check NEXT_PUBLIC_SUPABASE_URL (https://<project-ref>.supabase.co, no trailing path).",
    };
  }

  // Only SERVICE_ROLE_KEY is optional for sign-up (it is needed for "Delete account").
  const required = envNames.filter((n) => n !== "SUPABASE_SERVICE_ROLE_KEY");
  const ok = required.every((n) => env[n]) && database.ok && auth.ok;
  return NextResponse.json(
    { ok, env, database, auth, databaseUrl: describeUrl(process.env.DATABASE_URL), directUrl: describeUrl(process.env.DIRECT_URL) },
    { status: ok ? 200 : 503 }
  );
}
