import { describe, expect, it } from "vitest";
import { calculateAuction, validateAuctionInput } from "@/lib/chits/calculation";
import { parseVcf } from "@/lib/members/contacts";
import { formatCurrency } from "@/lib/format";
import { normalizePhone, passwordSchema, phoneSchema, safeRedirect, emailSchema } from "@/lib/auth/schemas";

const base = { interestPercent: 0, chitAmount: 50000, totalMonths: 10, commissionPercent: 4, totalMembers: 10, auctionAmount: 3800 };

describe("calculateAuction", () => {
  it("matches the worked example in ARCHITECTURE.md", () => {
    const r = calculateAuction(base);
    expect(r.agentCommission).toBe(2000);
    expect(r.netAmount).toBe(46200);
    expect(r.dividend).toBe(1800);
    expect(r.dividendPerMember).toBe(180);
    expect(r.payablePerPerson).toBe(4820);
  });

  it("divides the installment by members, not months", () => {
    const r = calculateAuction({ ...base, totalMonths: 20, totalMembers: 10 });
    expect(r.payablePerPerson).toBe(4820);
  });

  it("zero dividend still yields the full installment (regression: used to show 0)", () => {
    const r = calculateAuction({ ...base, auctionAmount: 2000 });
    expect(r.dividend).toBe(0);
    expect(r.payablePerPerson).toBe(5000);
  });

  it("rounds to paise and totals reconcile", () => {
    const r = calculateAuction({ ...base, chitAmount: 100000, totalMembers: 30, totalMonths: 30, auctionAmount: 7000, commissionPercent: 5 });
    expect(r.agentCommission).toBe(5000);
    expect(r.dividendPerMember).toBe(66.67);
    expect(r.payablePerPerson).toBe(3266.66);
  });
});

describe("validateAuctionInput", () => {
  const ok = { chitAmount: 50000, commissionPercent: 4, auctionAmount: 3800, totalMembers: 10 };
  it("accepts a valid auction", () => expect(validateAuctionInput(ok).ok).toBe(true));
  it("rejects bid above chit amount", () => expect(validateAuctionInput({ ...ok, auctionAmount: 60000 }).ok).toBe(false));
  it("rejects bid below commission", () => expect(validateAuctionInput({ ...ok, auctionAmount: 1000 }).ok).toBe(false));
  it("rejects NaN", () => expect(validateAuctionInput({ ...ok, auctionAmount: NaN }).ok).toBe(false));
  it("rejects commission > 100", () => expect(validateAuctionInput({ ...ok, commissionPercent: 101 }).ok).toBe(false));
});

describe("auth schemas", () => {
  it("normalizes phone numbers", () => {
    expect(normalizePhone("+91 98765-43210")).toBe("9876543210");
    expect(normalizePhone("098765 43210")).toBe("9876543210");
    expect(normalizePhone("+1 415 555 0132")).toBe("+14155550132");
    expect(phoneSchema.safeParse("98765 43210").success).toBe(true);
    expect(phoneSchema.safeParse("12345").success).toBe(false);
    expect(phoneSchema.safeParse("abcdefghij").success).toBe(false);
  });
  it("enforces password rules", () => {
    expect(passwordSchema.safeParse("short1").success).toBe(false);
    expect(passwordSchema.safeParse("allletters").success).toBe(false);
    expect(passwordSchema.safeParse("12345678").success).toBe(false);
    expect(passwordSchema.safeParse("goodpass1").success).toBe(true);
  });
  it("lowercases emails", () => {
    expect(emailSchema.parse("  Jane@Example.COM ")).toBe("jane@example.com");
  });
  it("only allows same-site redirects", () => {
    expect(safeRedirect("/dashboard/chits")).toBe("/dashboard/chits");
    expect(safeRedirect("//evil.com")).toBe("/dashboard");
    expect(safeRedirect("https://evil.com")).toBe("/dashboard");
    expect(safeRedirect(null)).toBe("/dashboard");
  });
});

describe("formatCurrency", () => {
  it("shows paise only when present", () => {
    expect(formatCurrency(4820)).toBe("₹4,820");
    expect(formatCurrency("3266.66")).toBe("₹3,266.66");
    expect(formatCurrency("abc")).toBe("₹0");
  });
});

describe("parseVcf", () => {
  it("reads vCard 2.1/3.0 exports, folded lines and missing names", () => {
    const vcf = [
      "BEGIN:VCARD", "VERSION:3.0", "FN:Ravi Kumar", "TEL;TYPE=CELL:+91 98765 43210", "END:VCARD",
      "BEGIN:VCARD", "VERSION:2.1", "N:Devi;Lakshmi;;;", "TEL;CELL:98000 00002", "END:VCARD",
      "BEGIN:VCARD", "VERSION:3.0", "FN:No Phone", "END:VCARD",
      "BEGIN:VCARD", "VERSION:3.0", "FN:Folded", " Name", "TEL:9811111111", "END:VCARD",
    ].join("\r\n");
    expect(parseVcf(vcf)).toEqual([
      { name: "Ravi Kumar", phone: "+91 98765 43210" },
      { name: "Lakshmi Devi", phone: "98000 00002" },
      { name: "FoldedName", phone: "9811111111" },
    ]);
  });
});
