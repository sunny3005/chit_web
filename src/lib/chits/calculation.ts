export type CalculationInput = {
  interestPercent: number;
  chitAmount: number;
  totalMonths: number;
  commissionPercent: number;
  totalMembers: number;
  auctionAmount: number;
};

export type CalculationResult = CalculationInput & {
  agentCommission: number;
  netAmount: number;
  dividend: number;
  dividendPerMember: number;
  payablePerPerson: number;
};

/** Round to 2 decimals (paise) so stored values always add up to what is shown. */
export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Single source of truth for the monthly auction maths. Used by the server
 * action that persists the result; the UI only ever displays what the server
 * returns, so the two can never disagree.
 *
 *   agentCommission   = chitAmount * commission% / 100
 *   netAmount         = chitAmount - auctionAmount          (what the winner receives)
 *   dividend          = auctionAmount - agentCommission     (shared by all members)
 *   dividendPerMember = dividend / totalMembers
 *   payablePerPerson  = chitAmount / totalMembers - dividendPerMember
 */
export function calculateAuction(input: CalculationInput): CalculationResult {
  const { chitAmount, commissionPercent, totalMembers, auctionAmount } = input;

  const agentCommission = roundMoney((chitAmount * commissionPercent) / 100);
  const netAmount = roundMoney(chitAmount - auctionAmount);
  const dividend = roundMoney(auctionAmount - agentCommission);
  const dividendPerMember = roundMoney(dividend / totalMembers);
  const installment = roundMoney(chitAmount / totalMembers);
  const payablePerPerson = roundMoney(installment - dividendPerMember);

  return {
    ...input,
    agentCommission,
    netAmount,
    dividend,
    dividendPerMember,
    payablePerPerson,
  };
}

export type AuctionValidation = { ok: true } | { ok: false; error: string };

export function validateAuctionInput(input: {
  chitAmount: number;
  commissionPercent: number;
  auctionAmount: number;
  totalMembers: number;
}): AuctionValidation {
  const { chitAmount, commissionPercent, auctionAmount, totalMembers } = input;
  if (![chitAmount, commissionPercent, auctionAmount, totalMembers].every(Number.isFinite)) {
    return { ok: false, error: "Enter valid numbers for the auction." };
  }
  if (totalMembers < 1) {
    return { ok: false, error: "This chit has no members configured." };
  }
  if (commissionPercent < 0 || commissionPercent > 100) {
    return { ok: false, error: "Commission must be between 0% and 100%." };
  }
  if (auctionAmount < 0) {
    return { ok: false, error: "Auction amount cannot be negative." };
  }
  if (auctionAmount > chitAmount) {
    return { ok: false, error: "Auction amount cannot exceed the chit amount." };
  }
  const commission = (chitAmount * commissionPercent) / 100;
  if (auctionAmount < commission) {
    return {
      ok: false,
      error: `Auction amount (₹${auctionAmount}) must be at least the agent commission (₹${roundMoney(commission)}), otherwise members would owe more than their installment.`,
    };
  }
  return { ok: true };
}
