import { redirect } from "next/navigation";

// ponytail: accounts live in Wealth → Accounts; keeps old bookmarks working.
export default function AccountsPage() {
  redirect("/investments?view=accounts");
}
