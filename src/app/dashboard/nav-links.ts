import { LayoutGrid, Wallet, Users, UserCircle } from "lucide-react";

export const NAV_LINKS = [
  { href: "/dashboard", label: "Overview", icon: LayoutGrid },
  { href: "/dashboard/chits", label: "Chits", icon: Wallet },
  { href: "/dashboard/members", label: "Members", icon: Users },
  { href: "/dashboard/account", label: "Account", icon: UserCircle },
] as const;
