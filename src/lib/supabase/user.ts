import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";

/**
 * The signed-in user for the current request, resolved ONCE per request
 * (React `cache`) and without a network round-trip when the project uses
 * asymmetric JWT signing keys (`getClaims` verifies the token signature locally).
 * Mutations still call `auth.getUser()` in the server actions.
 */
export const getCurrentUser = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;
  return { id: claims.sub, email: (claims.email as string | undefined) ?? null };
});

/** Profile for the current user, shared between layout and page in one request. */
export const getCurrentProfile = cache(async () => {
  const user = await getCurrentUser();
  if (!user) return null;
  return prisma.profile.findUnique({ where: { id: user.id } });
});
