"use client";

import { Printer } from "lucide-react";
import { PrimaryButton } from "@/components/dashboard/merchant-ui";

export function PrintButton() {
  return (
    <PrimaryButton onClick={() => window.print()}>
      <Printer className="size-5" aria-hidden /> Print
    </PrimaryButton>
  );
}
