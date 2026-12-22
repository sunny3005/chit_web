"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { prisma } from "@/lib/prisma";
import type { ActionResult } from "@/lib/auth/actions";
import { phoneSchema } from "@/lib/auth/schemas";

const memberSchema = z.object({
  name: z.string().trim().min(2, "Name is required"),
  phone: phoneSchema,
  email: z
    .string()
    .trim()
    .email("Enter a valid email")
    .optional()
    .or(z.literal("")),
  address: z.string().trim().optional().or(z.literal("")),
  notes: z.string().trim().optional().or(z.literal("")),
});

async function requireUserId(): Promise<string> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    throw new Error("Not authenticated");
  }
  return user.id;
}

export async function createMember(input: {
  name: string;
  phone: string;
  email?: string;
  address?: string;
  notes?: string;
}): Promise<ActionResult> {
  const parsed = memberSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0].message };
  }
  const ownerId = await requireUserId();
  const { name, phone, email, address, notes } = parsed.data;

  const existing = await prisma.member.findFirst({
    where: { ownerId, OR: [{ phone }, { name }] },
  });
  if (existing) {
    return { error: "A member with this name or phone already exists." };
  }

  await prisma.member.create({
    data: {
      ownerId,
      name,
      phone,
      email: email || null,
      address: address || null,
      notes: notes || null,
    },
  });

  revalidatePath("/dashboard/members");
  return { success: true };
}

export async function updateMember(
  id: string,
  input: {
    name: string;
    phone: string;
    email?: string;
    address?: string;
    notes?: string;
  }
): Promise<ActionResult> {
  const parsed = memberSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0].message };
  }
  const ownerId = await requireUserId();
  const { name, phone, email, address, notes } = parsed.data;

  const member = await prisma.member.findFirst({ where: { id, ownerId } });
  if (!member) {
    return { error: "Member not found." };
  }

  const conflict = await prisma.member.findFirst({
    where: { ownerId, id: { not: id }, OR: [{ phone }, { name }] },
  });
  if (conflict) {
    return { error: "Another member with this name or phone already exists." };
  }

  await prisma.member.update({
    where: { id },
    data: {
      name,
      phone,
      email: email || null,
      address: address || null,
      notes: notes || null,
    },
  });

  revalidatePath("/dashboard/members");
  return { success: true };
}

export async function deleteMember(id: string): Promise<ActionResult> {
  const ownerId = await requireUserId();

  const member = await prisma.member.findFirst({
    where: { id, ownerId },
    include: { chitMembers: { include: { chit: { select: { name: true } } } } },
  });
  if (!member) {
    return { error: "Member not found." };
  }
  if (member.chitMembers.length > 0) {
    const names = member.chitMembers.map((cm) => cm.chit.name).join(", ");
    return {
      error: `${member.name} is part of ${names}. Remove them from the chit first.`,
    };
  }

  await prisma.member.delete({ where: { id } });

  revalidatePath("/dashboard/members");
  return { success: true };
}

export type ImportResult =
  | { error: string }
  | { success: true; added: number; alreadyExisted: number; invalid: number };

/**
 * Bulk-add members picked from the phone's contacts (or a .vcf file).
 * Phones are normalised; contacts whose phone already exists are skipped; a
 * name that is already taken by a different person gets the last 4 digits of
 * the phone appended so nobody is silently lost.
 */
export async function importMembers(
  input: { name: string; phone: string }[]
): Promise<ImportResult> {
  try {
    if (!Array.isArray(input) || input.length === 0) {
      return { error: "No contacts were selected." };
    }
    if (input.length > 300) {
      return { error: "Please import at most 300 contacts at a time." };
    }
    const ownerId = await requireUserId();

    let invalid = 0;
    const seenPhones = new Set<string>();
    const candidates: { name: string; phone: string }[] = [];
    for (const c of input) {
      const phone = phoneSchema.safeParse(String(c.phone ?? ""));
      if (!phone.success || seenPhones.has(phone.data)) {
        if (!phone.success) invalid++;
        continue;
      }
      seenPhones.add(phone.data);
      const name = String(c.name ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
      candidates.push({ name: name.length >= 2 ? name : phone.data, phone: phone.data });
    }

    const existing = await prisma.member.findMany({
      where: { ownerId },
      select: { name: true, phone: true },
    });
    const usedPhones = new Set(existing.map((m) => m.phone));
    const usedNames = new Set(existing.map((m) => m.name.toLowerCase()));

    const toCreate: { ownerId: string; name: string; phone: string }[] = [];
    let alreadyExisted = 0;
    for (const c of candidates) {
      if (usedPhones.has(c.phone)) {
        alreadyExisted++;
        continue;
      }
      let name = c.name;
      if (usedNames.has(name.toLowerCase())) {
        name = `${name} (${c.phone.slice(-4)})`;
        if (usedNames.has(name.toLowerCase())) {
          alreadyExisted++;
          continue;
        }
      }
      usedNames.add(name.toLowerCase());
      usedPhones.add(c.phone);
      toCreate.push({ ownerId, name, phone: c.phone });
    }

    if (toCreate.length > 0) {
      await prisma.member.createMany({ data: toCreate, skipDuplicates: true });
    }
    revalidatePath("/dashboard/members");
    return { success: true, added: toCreate.length, alreadyExisted, invalid };
  } catch (e) {
    console.error("[members:import]", e);
    return { error: "Could not import contacts. Please try again." };
  }
}
