"use client";

import { useEffect, useState } from "react";
import { tryAction } from "@/components/dashboard/merchant-ui";
import { listApprovedVisits } from "@/lib/actions/visits";

const load = () => tryAction(listApprovedVisits);

function when(iso: string) {
  return new Date(iso).toLocaleString("en-PH", {
    timeZone: "Asia/Manila",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/**
 * Finds a customer by name. Once a visit is approved, the traveler's app says
 * "Claimed" and hides the code, even if the prize was not given yet.
 */
export function ApprovedVisits() {
  const [name, setName] = useState("");
  const [loaded, setLoaded] = useState<Awaited<ReturnType<typeof load>> | null>(null);

  useEffect(() => {
    let open = true;
    load().then((r) => open && setLoaded(r));
    return () => {
      open = false;
    };
  }, []);

  const visits = loaded && "visits" in loaded ? loaded.visits : [];
  const wanted = name.trim().toLowerCase();
  const matches = wanted ? visits.filter((v) => v.traveler?.toLowerCase().includes(wanted)) : visits;
  // Keep the first screen short; a name finds the rest.
  const listed = wanted ? matches : matches.slice(0, 20);

  return (
    <section aria-label="Approved visits" className="space-y-4 rounded-[2rem] bg-[#F1F3F5] p-6 text-lg">
      <div className="space-y-2">
        <h2 className="text-2xl leading-tight font-bold">Find the customer&apos;s name</h2>
        <p>After a visit is approved, the customer&apos;s phone says Claimed and shows no code.</p>
      </div>
      <p className="rounded-2xl bg-[#2A0709] px-5 py-3 font-semibold text-white">
        Some of these prizes were already given. Ask the customer and your staff before you give one.
      </p>

      <div role="status">
        {!loaded && <p>Loading. Please wait…</p>}
        {loaded && "error" in loaded && <p>{loaded.error}</p>}
        {loaded && "visits" in loaded && loaded.visits.length === 0 && <p>No approved visits yet.</p>}
      </div>

      {loaded && "error" in loaded && (
        <button
          type="button"
          onClick={() => {
            setLoaded(null);
            load().then(setLoaded);
          }}
          className="min-h-14 w-full rounded-2xl border-2 border-[#0B0B0B] px-4 font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#0B0B0B]!"
        >
          Try again
        </button>
      )}

      {loaded && "visits" in loaded && loaded.visits.length > 0 && (
        <>
          <div className="space-y-2">
            <label htmlFor="customer-name" className="font-semibold">
              Customer&apos;s name
            </label>
            <input
              id="customer-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="off"
              className="h-14 w-full rounded-2xl border-2 border-[#525B65] bg-white px-4 text-[#0B0B0B] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#0B0B0B]!"
            />
          </div>
          <p role="status">
            {wanted && matches.length === 0
              ? "No approved visit has this name."
              : listed.length < matches.length
                ? `This list shows the newest ${listed.length}. Type a name to find older ones.`
                : ""}
          </p>
          <ul className="divide-y divide-[#525B65]">
            {listed.map((v) => (
              <li key={v.id} className="space-y-1 py-4 [overflow-wrap:anywhere]">
                <p className="text-2xl leading-tight font-bold">{v.traveler ?? "No name"}</p>
                <p className="font-semibold">Prize: {v.prize ?? "None"}</p>
                <p>Visited: {v.place}</p>
                {v.answeredAt && <p>Approved: {when(v.answeredAt)}</p>}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
