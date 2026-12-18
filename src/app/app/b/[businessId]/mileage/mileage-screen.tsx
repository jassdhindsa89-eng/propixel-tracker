"use client";
import { useState } from "react";
import type { TripAllowance } from "@/lib/cra-mileage";
import type { MileageTrip } from "@/lib/mileage";
import { BusinessUse } from "./business-use";
import { Logbook } from "./logbook";
import { TripForm } from "./trip-form";

export function MileageScreen({
  businessId, today, year, businessProvince, kind, totalKm, clients, trips, allowances,
}: {
  businessId: string;
  today: string;
  year: string;
  businessProvince: string;
  kind: string;
  totalKm: number;
  clients: { id: string; name: string }[];
  trips: MileageTrip[];
  allowances: TripAllowance[];
}) {
  const [editing, setEditing] = useState<MileageTrip | null>(null);
  const clientNames = Object.fromEntries(clients.map((c) => [c.id, c.name]));
  return (
    <div className="space-y-6">
      <TripForm
        key={editing?.id ?? "new"}
        businessId={businessId}
        today={today}
        year={year}
        businessProvince={businessProvince}
        clients={clients}
        trips={trips}
        editing={editing}
        onCancel={() => setEditing(null)}
      />
      <BusinessUse businessKm={totalKm} kind={kind} />
      <Logbook
        businessId={businessId}
        year={year}
        trips={trips}
        allowances={allowances}
        clientNames={clientNames}
        editingId={editing?.id ?? null}
        onEdit={setEditing}
      />
    </div>
  );
}
