import { Suspense } from "react";
import { listMerchantBusinesses } from "@/lib/actions/travelChallenges";
import { PleaseWait, PrimaryLink, StepScreen } from "@/components/dashboard/merchant-ui";
import { MakeQuest } from "./make-quest";

export default async function NewQuestPage() {
  const businesses = await listMerchantBusinesses();
  const approved = businesses.filter((b) => b.verification_status === "approved");
  if (approved.length === 0) return <NoShopYet statuses={businesses.map((b) => b.verification_status)} />;

  return (
    <Suspense fallback={<PleaseWait />}>
      <MakeQuest shops={approved.map(({ id, name, city }) => ({ id, name, city }))} />
    </Suspense>
  );
}

function NoShopYet({ statuses }: { statuses: string[] }) {
  if (statuses.length === 0) {
    return (
      <StepScreen
        question="Add your shop first."
        help="Travelers come to your shop for their prizes. After we approve your shop, you can make a quest."
        backHref="/admin/travel-challenges"
      >
        <PrimaryLink href="/admin/business">Add my shop</PrimaryLink>
      </StepScreen>
    );
  }
  if (statuses.includes("pending")) {
    return (
      <StepScreen
        question="We are checking your shop."
        help="You do not need to do anything now. After we approve your shop, you can make a quest."
        backHref="/admin/travel-challenges"
      >
        <PrimaryLink href="/admin">Go to Home</PrimaryLink>
      </StepScreen>
    );
  }
  return (
    <StepScreen
      question="Your shop is not approved yet."
      help="After we approve your shop, you can make a quest."
      backHref="/admin/travel-challenges"
    >
      <PrimaryLink href="/admin/business">See my shop</PrimaryLink>
    </StepScreen>
  );
}
