# ChitsManager

Chit-fund management for organisers: members, chits, monthly auctions, payments, passbooks, PDF/Excel
exports. Next.js 15 + Supabase Auth + Prisma/Postgres. Ships to Google Play as a PWA/TWA.

**Auth flow:** register (name, email, phone) -> 6-digit code emailed -> choose password -> dashboard.
Login with email + password. *Forgot password*: email -> code -> new password -> login. Account page:
edit profile, change password, delete account.

**Auction maths** (`src/lib/chits/calculation.ts`, all rounded to paise):
commission = chit x %; net (winner receives) = chit - bid; dividend = bid - commission;
dividend/member = dividend / members; payable = chit / members - dividend/member.

See `docs/PLAY_STORE_RELEASE.md` for deployment and Play Store steps and `ARCHITECTURE.md` for design.
