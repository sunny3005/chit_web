import { redirect } from "next/navigation";
import { getCurrentUser, getCurrentProfile } from "@/lib/supabase/user";
import { AccountClient } from "./account-client";

export default async function AccountPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const profile = await getCurrentProfile();
  if (!profile) redirect("/verify-otp");

  return (
    <AccountClient
      fullName={profile.fullName}
      email={profile.email}
      phone={profile.phone}
      businessName={profile.businessName ?? ""}
    />
  );
}
