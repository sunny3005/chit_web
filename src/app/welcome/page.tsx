import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";
import { WelcomeForm } from "./welcome-form";

export default async function WelcomePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const profile = await prisma.profile.findUnique({ where: { id: user.id } });
  if (!profile) redirect(`/verify-otp?email=${encodeURIComponent(user.email ?? "")}`);
  if (profile.businessName) redirect("/dashboard");

  return <WelcomeForm fullName={profile.fullName} />;
}
