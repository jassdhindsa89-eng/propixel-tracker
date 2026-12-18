import { describe, expect, it } from "vitest";
import { distanceInputValue, normalizeTrip, parseMileage } from "./mileage";

const base = {
  trip_date: "2026-04-02",
  start_location: "Office",
  end_location: "Client",
  purpose: "Client visit",
  distance_km: "15.5",
  is_round_trip: "",
  odometer_start: "",
  odometer_end: "",
  vehicle_label: "",
  province_code: "BC",
  client_id: "",
  notes: "",
};

describe("parseMileage", () => {
  it("stores a one-way distance and blanks as null", () => {
    const r = parseMileage(base);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data).toMatchObject({
      distance_km: 15.5, is_round_trip: false, odometer_start: null, odometer_end: null,
      vehicle_label: null, client_id: null, notes: null, province_code: "BC",
    });
  });

  it("doubles a round trip entered as one-way kilometres", () => {
    const r = parseMileage({ ...base, is_round_trip: "true", distance_km: "15.5" });
    expect(r.ok && r.data.distance_km).toBe(31);
    expect(r.ok && r.data.is_round_trip).toBe(true);
  });

  it("computes distance from the odometer and ignores the distance box", () => {
    const r = parseMileage({ ...base, distance_km: "1", is_round_trip: "on", odometer_start: "1,000.0", odometer_end: "1040.5" });
    expect(r.ok && r.data).toMatchObject({ distance_km: 40.5, odometer_start: 1000, odometer_end: 1040.5, is_round_trip: true });
  });

  it("rejects a missing purpose, a bad province and a backwards odometer", () => {
    expect(parseMileage({ ...base, purpose: "  " }).ok).toBe(false);
    expect(parseMileage({ ...base, province_code: "XX" }).ok).toBe(false);
    const bad = parseMileage({ ...base, distance_km: "", odometer_start: "50", odometer_end: "40" });
    expect(bad.ok).toBe(false);
    if (bad.ok) return;
    expect(bad.fieldErrors.odometer_end).toBeTruthy();
  });
});

describe("editing a stored trip", () => {
  it("shows half the stored kilometres for a round trip that was not measured by odometer", () => {
    expect(distanceInputValue({ distance_km: 31, is_round_trip: true })).toBe("15.5");
    expect(distanceInputValue({ distance_km: 15.5, is_round_trip: false })).toBe("15.5");
  });

  it("reads numeric strings the way PostgREST returns them", () => {
    const t = normalizeTrip({
      id: "1", trip_date: "2026-04-02", start_location: "A", end_location: "B", purpose: "Visit",
      distance_km: "40.50", is_round_trip: false, odometer_start: "1000.0", odometer_end: "1040.5",
      vehicle_label: "", province_code: "YT", client_id: null, notes: null, created_at: "2026-04-02T00:00:00Z",
    });
    expect(t.distance_km).toBe(40.5);
    expect(t.odometer_start).toBe(1000);
    expect(t.vehicle_label).toBeNull();
    expect(t.province_code).toBe("YT");
  });
});
