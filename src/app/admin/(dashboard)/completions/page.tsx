import { getCurrentUser } from "@/lib/actions/auth";
import { listAnsweredVisits, listVisitsToCheck } from "@/lib/actions/visits";
import { CheckVisits } from "./check-visits";
import { StaffVisits } from "./staff-visits";

export default async function CompletionsPage() {
  const user = await getCurrentUser();
  if (!user) return null;
  if (user.role === "admin" || user.role === "superadmin") return <StaffVisits />;

  const [waiting, answered] = await Promise.all([listVisitsToCheck(), listAnsweredVisits()]);
  return <CheckVisits visits={waiting.visits} total={waiting.total} answered={answered} />;
}
