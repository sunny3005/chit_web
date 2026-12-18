import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";
import { AccountClient } from "./account-client";

export default async function AccountPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const profile = await prisma.profile.findUnique({ where: { id: user.id } });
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
