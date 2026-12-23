import { Suspense } from "react";
import type { Metadata } from "next";
import { PleaseWait, PrimaryLink, SecondaryLink } from "@/components/dashboard/merchant-ui";
import { listMerchantBusinesses } from "@/lib/actions/travelChallenges";
import { CreateStampCard } from "./create-stamp-card";

export const metadata: Metadata = { title: "Make a stamp card" };

export default async function NewStampCardPage() {
  const businesses = await listMerchantBusinesses();
  const shops = businesses.filter((b) => b.verification_status === "approved");

  if (shops.length === 0) {
    const hasShop = businesses.length > 0;
    return (
      <div className="mx-auto w-full max-w-lg space-y-6">
        <div className="space-y-2">
          <h1 className="text-2xl leading-tight font-bold text-white sm:text-3xl">
            {hasShop ? "Your shop is not approved yet." : "Add your shop first."}
          </h1>
          <p className="text-base text-zinc-300">
            {hasShop
              ? "You can make a stamp card after we approve your shop."
              : "After we approve your shop, you can make a stamp card."}
          </p>
        </div>
        <div className="space-y-3">
          <PrimaryLink href="/admin/business">{hasShop ? "See my shop" : "Add my shop"}</PrimaryLink>
          <SecondaryLink href="/admin">Go to Home</SecondaryLink>
        </div>
      </div>
    );
  }

  return (
    <Suspense fallback={<PleaseWait />}>
      <CreateStampCard shops={shops.map(({ id, name, city }) => ({ id, name, city }))} />
    </Suspense>
  );
}
