import { redirect } from "next/navigation";
import { getCurrentUser, getCurrentProfile } from "@/lib/supabase/user";
import { WelcomeForm } from "./welcome-form";

export default async function WelcomePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const profile = await getCurrentProfile();
  if (!profile) redirect(`/verify-otp?email=${encodeURIComponent(user.email ?? "")}`);
  if (profile.businessName) redirect("/dashboard");

  return <WelcomeForm fullName={profile.fullName} />;
}
