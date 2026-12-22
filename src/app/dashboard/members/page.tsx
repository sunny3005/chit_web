import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/supabase/user";
import { prisma } from "@/lib/prisma";
import { MembersClient } from "./members-client";

export default async function MembersPage() {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  const members = await prisma.member.findMany({
    where: { ownerId: user.id },
    orderBy: { createdAt: "desc" },
  });

  return (
    <MembersClient
      members={members.map((m) => ({
        id: m.id,
        name: m.name,
        phone: m.phone,
        email: m.email,
        address: m.address,
        notes: m.notes,
      }))}
    />
  );
}
