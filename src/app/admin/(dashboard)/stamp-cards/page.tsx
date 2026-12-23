import { listStampCards } from "@/lib/actions/stampCards";
import { StampCardsView } from "./stamp-cards-view";

export default async function StampCardsPage() {
  return <StampCardsView cards={await listStampCards()} />;
}
