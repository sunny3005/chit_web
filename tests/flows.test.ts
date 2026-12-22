import { beforeAll, beforeEach, afterAll, describe, expect, it, vi } from "vitest";
import { createFakeClient, fake, fakeAdmin } from "./fake-supabase";

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => createFakeClient() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => fakeAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

import { prisma } from "@/lib/prisma";
import * as auth from "@/lib/auth/actions";
import * as members from "@/lib/members/actions";
import * as chits from "@/lib/chits/actions";

const ok = (r: unknown) => expect(r).toEqual(expect.objectContaining({ success: true }));
const err = (r: unknown, re?: RegExp) => {
  expect(r).toHaveProperty("error");
  if (re) expect((r as { error: string }).error).toMatch(re);
};

async function wipe() {
  await prisma.profile.deleteMany();
  fake.reset();
}

async function register(email: string, phone: string, name = "Test User", password = "secret123") {
  ok(await auth.signup({ fullName: name, email, phone }));
  ok(await auth.verifyEmailCode({ email, token: fake.lastCode(email) }));
  ok(await auth.setPassword({ password }));
  return fake.session!;
}

beforeAll(async () => {
  await prisma.$queryRaw`select 1`;
});
afterAll(async () => {
  await wipe();
  await prisma.$disconnect();
});
beforeEach(wipe);

describe("registration: email -> code -> set password -> login", () => {
  it("validates input before sending anything", async () => {
    err(await auth.signup({ fullName: "A", email: "x@y.com", phone: "9876543210" }), /Full name/);
    err(await auth.signup({ fullName: "Jane", email: "nope", phone: "9876543210" }), /email/i);
    err(await auth.signup({ fullName: "Jane", email: "j@x.com", phone: "123" }), /phone/i);
    expect(fake.sent).toHaveLength(0);
  });

  it("full happy path creates the profile only after the password is set", async () => {
    ok(await auth.signup({ fullName: "Jane Doe", email: "Jane@Example.com", phone: "+91 98765 43210" }));
    expect(fake.sent[0].email).toBe("jane@example.com");

    err(await auth.verifyEmailCode({ email: "jane@example.com", token: "000000" }), /invalid|expired/i);
    ok(await auth.verifyEmailCode({ email: "jane@example.com", token: fake.lastCode("jane@example.com") }));

    // Verified but password not chosen yet -> registration incomplete.
    expect(await auth.getRegistrationState()).toMatchObject({ signedIn: true, needsPassword: true });
    expect(await prisma.profile.count()).toBe(0);

    err(await auth.setPassword({ password: "short" }), /8 characters/);
    err(await auth.setPassword({ password: "allletters" }), /letter and one number/);
    ok(await auth.setPassword({ password: "secret123" }));

    expect(await auth.getRegistrationState()).toMatchObject({ signedIn: true, needsPassword: false });
    const profile = await prisma.profile.findFirstOrThrow();
    expect(profile).toMatchObject({ fullName: "Jane Doe", email: "jane@example.com", phone: "9876543210" });

    await auth.logout().catch((e) => expect(String(e)).toContain("REDIRECT:/login"));
    err(await auth.login({ email: "jane@example.com", password: "wrong" }), /Incorrect/);
    ok(await auth.login({ email: "JANE@example.com", password: "secret123" }));
  });

  it("blocks duplicate email / phone once registered", async () => {
    await register("a@x.com", "9876543210");
    err(await auth.signup({ fullName: "Other", email: "a@x.com", phone: "9123456780" }), /email already exists/);
    err(await auth.signup({ fullName: "Other", email: "b@x.com", phone: "98765-43210" }), /phone number already exists/);
  });

  it("lets a user who abandoned registration start over", async () => {
    ok(await auth.signup({ fullName: "Half Way", email: "half@x.com", phone: "9000000001" }));
    // never verified; sign up again and resend
    ok(await auth.signup({ fullName: "Half Way", email: "half@x.com", phone: "9000000001" }));
    ok(await auth.resendSignupCode({ email: "half@x.com" }));
    expect(fake.sent.length).toBe(3);
  });
});

describe("forgot password flow", () => {
  it("does not reveal whether an email is registered", async () => {
    ok(await auth.requestPasswordReset({ email: "ghost@x.com" }));
    expect(fake.sent).toHaveLength(0);
    err(await auth.requestPasswordReset({ email: "bad" }), /email/i);
  });

  it("emails a code, sets a new password, kills the session and the old password", async () => {
    await register("r@x.com", "9000000002", "Reset Me", "oldpass123");
    await auth.logout().catch(() => {});

    ok(await auth.requestPasswordReset({ email: "r@x.com" }));
    err(await auth.verifyEmailCode({ email: "r@x.com", token: "123456" }));
    ok(await auth.verifyEmailCode({ email: "r@x.com", token: fake.lastCode("r@x.com") }));

    err(await auth.resetPassword({ password: "weak" }));
    err(await auth.resetPassword({ password: "oldpass123" }), /different/);
    ok(await auth.resetPassword({ password: "newpass456" }));

    expect(fake.session).toBeNull(); // must log in again
    err(await auth.login({ email: "r@x.com", password: "oldpass123" }));
    ok(await auth.login({ email: "r@x.com", password: "newpass456" }));
    expect(await prisma.profile.count()).toBe(1); // reset never duplicates the profile
  });

  it("reset without a verified code is refused", async () => {
    err(await auth.resetPassword({ password: "newpass456" }), /expired/);
  });
});

describe("onboarding and per-login data separation", () => {
  it("asks for name + chit name once, validates, and keeps each login's data private", async () => {
    await register("one@x.com", "9000000020", "Org One");
    expect((await prisma.profile.findFirstOrThrow()).businessName).toBeNull();
    err(await auth.completeOnboarding({ fullName: "O", businessName: "Sri Lakshmi Chits" }), /name/i);
    err(await auth.completeOnboarding({ fullName: "Org One", businessName: "A" }), /chit name/i);
    ok(await auth.completeOnboarding({ fullName: "Org One", businessName: "  Sri Lakshmi Chits " }));
    expect((await prisma.profile.findFirstOrThrow()).businessName).toBe("Sri Lakshmi Chits");
    ok(await members.createMember({ name: "Shared Name", phone: "9444444444" }));

    await auth.logout().catch(() => {});
    await register("two@x.com", "9000000021", "Org Two");
    ok(await auth.completeOnboarding({ fullName: "Org Two", businessName: "Balaji Chit Fund" }));
    // Same member name/phone is allowed for a different organiser, and sees none of org one's data.
    ok(await members.createMember({ name: "Shared Name", phone: "9444444444" }));
    const two = await prisma.profile.findFirstOrThrow({ where: { email: "two@x.com" } });
    expect(await prisma.member.count({ where: { ownerId: two.id } })).toBe(1);
    expect(await prisma.member.count()).toBe(2);
    ok(await auth.updateProfileDetails({ fullName: "Org Two", phone: "9000000021", businessName: "Balaji Chits" }));
    expect((await prisma.profile.findUniqueOrThrow({ where: { id: two.id } })).businessName).toBe("Balaji Chits");
  });
});

describe("account management", () => {
  it("changes password only with the correct current one", async () => {
    await register("c@x.com", "9000000003", "Chg", "firstpass1");
    err(await auth.changePassword({ currentPassword: "nope", newPassword: "secondpass2" }), /current password/);
    ok(await auth.changePassword({ currentPassword: "firstpass1", newPassword: "secondpass2" }));
    ok(await auth.login({ email: "c@x.com", password: "secondpass2" }));
  });

  it("updates profile and rejects someone else's phone", async () => {
    await register("p1@x.com", "9000000004");
    await auth.logout().catch(() => {});
    await register("p2@x.com", "9000000005");
    err(await auth.updateProfileDetails({ fullName: "Z Z", phone: "9000000004" }), /already uses/);
    ok(await auth.updateProfileDetails({ fullName: "New Name", phone: "9000000006" }));
  });

  it("deletes the account and every record it owns", async () => {
    const id = await register("d@x.com", "9000000007", "Del", "delpass123");
    ok(await members.createMember({ name: "Mem One", phone: "9111111111" }));
    err(await auth.deleteAccount({ password: "wrong" }), /incorrect/);
    ok(await auth.deleteAccount({ password: "delpass123" }));
    expect(await prisma.profile.count()).toBe(0);
    expect(await prisma.member.count()).toBe(0);
    expect(fake.users.has(id)).toBe(false);
  });
});

describe("chit workflow with real database", () => {
  async function setup() {
    const owner = await register("o@x.com", "9000000010", "Owner");
    const ids: string[] = [];
    for (let i = 0; i < 10; i++) {
      ok(await members.createMember({ name: `Member ${i + 1}`, phone: `90000001${String(i).padStart(2, "0")}` }));
    }
    for (const m of await prisma.member.findMany({ where: { ownerId: owner }, orderBy: { name: "asc" } })) ids.push(m.id);
    ok(await chits.createChit({ name: "Gold 50k", totalAmount: 50000, numberOfMonths: 10, numberOfMembers: 10, startMonth: 11, startYear: 2026, memberIds: ids }));
    const chit = await prisma.chit.findFirstOrThrow({
      where: { ownerId: owner },
      include: { monthlyAuctions: { orderBy: { monthIndex: "asc" } }, chitMembers: { include: { member: true }, orderBy: { member: { name: "asc" } } } },
    });
    return { owner, chit, ids };
  }

  it("members: normalizes phones and rejects duplicates", async () => {
    await register("m@x.com", "9000000011");
    ok(await members.createMember({ name: "Ravi", phone: "98765 43210" }));
    err(await members.createMember({ name: "Ravi", phone: "9999999999" }), /already exists/);
    err(await members.createMember({ name: "Other", phone: "+91-98765-43210" }), /already exists/);
    err(await members.createMember({ name: "Short", phone: "12" }), /phone/i);
  });

  it("imports contacts in bulk: normalises, de-duplicates, never loses same-name people", async () => {
    await register("imp@x.com", "9000000030");
    ok(await members.createMember({ name: "Ravi", phone: "9876543210" }));
    const r = await members.importMembers([
      { name: "Ravi", phone: "+91 98765 43210" }, // same number as existing -> skipped
      { name: "Ravi", phone: "9000011111" }, // same name, different person -> kept as "Ravi (1111)"
      { name: "Lakshmi", phone: "09000022222" },
      { name: "Lakshmi", phone: "9000022222" }, // duplicate inside the batch
      { name: "", phone: "9000033333" }, // no name -> phone becomes the name
      { name: "Bad", phone: "123" }, // invalid
    ]);
    expect(r).toEqual({ success: true, added: 3, alreadyExisted: 1, invalid: 1 });
    const names = (await prisma.member.findMany({ orderBy: { name: "asc" } })).map((m) => m.name);
    expect(names).toEqual(["9000033333", "Lakshmi", "Ravi", "Ravi (1111)"]);
    // importing the same list again changes nothing
    expect(await members.importMembers([{ name: "Lakshmi", phone: "9000022222" }])).toMatchObject({ added: 0, alreadyExisted: 1 });
    err(await members.importMembers([]), /No contacts/);
  });

  it("creates a chit with month labels crossing the year boundary", async () => {
    const { chit } = await setup();
    expect(chit.monthlyAuctions.map((m) => m.monthLabel).slice(0, 3)).toEqual(["November 2026", "December 2026", "January 2027"]);
    expect(chit).toMatchObject({ endMonth: 8, endYear: 2027 });
    expect(chit.chitMembers).toHaveLength(10);
  });

  it("records an auction with the documented numbers and returns what it stored", async () => {
    const { chit } = await setup();
    const a = chit.monthlyAuctions[0];
    err(await chits.recordAuctionResult(a.id, { commissionPercent: 4, auctionAmount: 60000 }), /exceed/);
    err(await chits.recordAuctionResult(a.id, { commissionPercent: 4, auctionAmount: 1000 }), /at least the agent commission/);
    const res = await chits.recordAuctionResult(a.id, { commissionPercent: 4, auctionAmount: 3800 });
    ok(res);
    if (!("calculation" in res)) throw new Error("no calc");
    expect(res.calculation).toMatchObject({ agentCommission: "2000", netAmount: "46200", dividend: "1800", dividendPerMember: "180", payablePerPerson: "4820" });
    const stored = await prisma.monthlyCalculation.findUniqueOrThrow({ where: { monthlyAuctionId: a.id } });
    expect(stored.payablePerPerson.toString()).toBe("4820");
    expect((await prisma.monthlyAuction.findUniqueOrThrow({ where: { id: a.id } })).status).toBe("AUCTION_DONE");
  });

  it("winner rules: one win per member, swapping releases the old winner, completion needs a winner", async () => {
    const { chit } = await setup();
    const [m1, m2, m3] = chit.monthlyAuctions;
    const [c1, c2] = chit.chitMembers;

    err(await chits.setAuctionWinner(m1.id, c1.id), /Record the auction result/);
    ok(await chits.recordAuctionResult(m1.id, { commissionPercent: 4, auctionAmount: 3800 }));
    err(await chits.markAuctionCompleted(m1.id), /winner/);

    ok(await chits.setAuctionWinner(m1.id, c1.id));
    ok(await chits.setAuctionWinner(m1.id, c2.id)); // swap
    const after = await prisma.chitMember.findMany({ where: { id: { in: [c1.id, c2.id] } } });
    expect(after.find((c) => c.id === c1.id)).toMatchObject({ prized: false, prizedMonth: null });
    expect(after.find((c) => c.id === c2.id)).toMatchObject({ prized: true, prizedMonth: 1 });

    ok(await chits.markAuctionCompleted(m1.id));
    err(await chits.recordAuctionResult(m1.id, { commissionPercent: 4, auctionAmount: 4000 }), /Reopen/);

    ok(await chits.recordAuctionResult(m2.id, { commissionPercent: 4, auctionAmount: 3800 }));
    err(await chits.setAuctionWinner(m2.id, c2.id), /already won/);

    ok(await chits.reopenAuction(m1.id));
    ok(await chits.recordAuctionResult(m1.id, { commissionPercent: 4, auctionAmount: 4000 }));

    ok(await chits.recordAuctionResult(m3.id, { commissionPercent: 4, auctionAmount: 3800 }));
    ok(await chits.clearAuctionWinner(m1.id));
    expect((await prisma.chitMember.findUniqueOrThrow({ where: { id: c2.id } })).prized).toBe(false);
  });

  it("member list edits never destroy payment or prize history", async () => {
    const { chit, ids } = await setup();
    const a = chit.monthlyAuctions[0];
    const [c1, c2, c3] = chit.chitMembers;
    ok(await chits.recordAuctionResult(a.id, { commissionPercent: 4, auctionAmount: 3800 }));
    ok(await chits.saveMemberPayment(a.id, c1.id, { amountPaid: 4820 }));
    ok(await chits.setAuctionWinner(a.id, c2.id));

    // c1 has paid, c2 is prized -> cannot be removed
    err(await chits.updateChitMembers(chit.id, ids.filter((id) => id !== c1.memberId)), /recorded payments/);
    err(await chits.updateChitMembers(chit.id, ids.filter((id) => id !== c2.memberId)), /already won/);
    expect(await prisma.memberPayment.count()).toBe(1);

    // c3 has no history -> removable; everyone else keeps their records
    ok(await chits.updateChitMembers(chit.id, ids.filter((id) => id !== c3.memberId)));
    expect(await prisma.chitMember.count({ where: { chitId: chit.id } })).toBe(9);
    expect(await prisma.memberPayment.count()).toBe(1);
    expect((await prisma.chitMember.findUniqueOrThrow({ where: { id: c2.id } })).prized).toBe(true);

    // capacity cap
    const extra = await prisma.member.create({ data: { ownerId: chit.ownerId, name: "Extra", phone: "9222222222" } });
    err(await chits.updateChitMembers(chit.id, [...ids, extra.id]), /only allows 10/);
  });

  it("cannot delete a member who belongs to a chit", async () => {
    const { chit, ids } = await setup();
    err(await members.deleteMember(ids[0]), /Remove them from the chit first/);
    const spare = await prisma.member.create({ data: { ownerId: chit.ownerId, name: "Spare", phone: "9333333333" } });
    ok(await members.deleteMember(spare.id));
  });

  it("chit amount is frozen after the first auction; months can still grow", async () => {
    const { chit } = await setup();
    const details = { name: "Gold 50k", totalAmount: 60000, numberOfMonths: 10, startMonth: 11, startYear: 2026 };
    ok(await chits.updateChitDetails(chit.id, details)); // fine before any auction
    ok(await chits.updateChitDetails(chit.id, { ...details, totalAmount: 50000 }));
    ok(await chits.recordAuctionResult(chit.monthlyAuctions[0].id, { commissionPercent: 4, auctionAmount: 3800 }));
    err(await chits.updateChitDetails(chit.id, details), /can't be changed/);
    ok(await chits.updateChitDetails(chit.id, { ...details, totalAmount: 50000, numberOfMonths: 12 }));
    expect(await prisma.monthlyAuction.count({ where: { chitId: chit.id } })).toBe(12);
  });

  it("isolates tenants: another organiser cannot read or change my records", async () => {
    const { chit } = await setup();
    const a = chit.monthlyAuctions[0];
    await auth.logout().catch(() => {});
    await register("evil@x.com", "9000000099", "Evil");
    err(await chits.recordAuctionResult(a.id, { commissionPercent: 4, auctionAmount: 3800 }), /not found/i);
    err(await chits.deleteChit(chit.id), /not found/i);
    err(await chits.updateChitMembers(chit.id, []), /not found/i);
    expect(await prisma.chit.count()).toBe(1);
  });

  it("deleting a chit cascades to its auctions and payments", async () => {
    const { chit } = await setup();
    ok(await chits.recordAuctionResult(chit.monthlyAuctions[0].id, { commissionPercent: 4, auctionAmount: 3800 }));
    ok(await chits.saveMemberPayment(chit.monthlyAuctions[0].id, chit.chitMembers[0].id, { amountPaid: 100 }));
    err(await chits.saveMemberPayment(chit.monthlyAuctions[0].id, chit.chitMembers[0].id, { amountPaid: -5 }), /negative/);
    ok(await chits.deleteChit(chit.id));
    expect(await prisma.monthlyAuction.count()).toBe(0);
    expect(await prisma.memberPayment.count()).toBe(0);
    expect(await prisma.member.count()).toBe(10); // members survive
  });
});
