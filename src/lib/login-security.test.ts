import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import {
  applyFailedAttempt,
  assessTravelRisk,
  capUserAgent,
  checkLockout,
  clientIp,
  hashEmail,
  haversineKm,
  lockoutMessage,
  lockoutStatus,
  parseVercelGeo,
  previousLogin,
  recordLoginEvent,
  type GeoLocation,
  type LockoutState,
} from "./login-security";

const MIN = 60_000;
const t0 = new Date("2026-12-17T12:00:00Z");
const at = (ms: number) => new Date(t0.getTime() + ms);
const fails = (n: number, start: LockoutState | null = null, step = 0) => {
  let s = start;
  for (let i = 0; i < n; i++) s = applyFailedAttempt(s, at(i * step));
  return s;
};

describe("lockout", () => {
  it("allows the first four failures and locks on the fifth for 15 minutes", () => {
    for (let n = 1; n <= 4; n++) {
      const s = fails(n, null, MIN);
      expect(s?.failedCount).toBe(n);
      expect(lockoutStatus(s, at(n * MIN)).locked).toBe(false);
    }
    const s = fails(5);
    expect(s?.failedCount).toBe(5);
    expect(s?.lockedUntil?.toISOString()).toBe(at(15 * MIN).toISOString());
    expect(lockoutStatus(s, t0)).toEqual({ locked: true, retryAfterSeconds: 900 });
    expect(lockoutStatus(s, at(14 * MIN + 30_000))).toEqual({ locked: true, retryAfterSeconds: 30 });
  });

  it("does not extend or count while locked", () => {
    const s = fails(5)!;
    expect(applyFailedAttempt(s, at(5 * MIN))).toBe(s);
  });

  it("expires after 15 minutes and starts the count over", () => {
    const s = fails(5)!;
    expect(lockoutStatus(s, at(15 * MIN)).locked).toBe(false);
    const next = applyFailedAttempt(s, at(16 * MIN));
    expect(next).toEqual({ failedCount: 1, firstFailedAt: at(16 * MIN), lockedUntil: null });
  });

  it("restarts the count when failures fall outside the 15-minute window", () => {
    const s = fails(4)!;
    expect(applyFailedAttempt(s, at(15 * MIN))).toEqual({ failedCount: 1, firstFailedAt: at(15 * MIN), lockedUntil: null });
    // Still inside the window: the fifth locks.
    expect(lockoutStatus(applyFailedAttempt(s, at(14 * MIN)), at(14 * MIN)).locked).toBe(true);
  });

  it("is cleared by a successful sign-in or password reset (state removed)", () => {
    // The database deletes the row; the next failure starts at 1.
    expect(lockoutStatus(null, t0).locked).toBe(false);
    expect(applyFailedAttempt(null, t0)).toEqual({ failedCount: 1, firstFailedAt: t0, lockedUntil: null });
  });

  it("words the remaining time in whole minutes, at least 1", () => {
    expect(lockoutMessage(900)).toBe("Too many failed sign-in attempts. Try again in 15 minutes or reset your password.");
    expect(lockoutMessage(61)).toContain("2 minutes");
    expect(lockoutMessage(5)).toContain("in 1 minute or");
    expect(lockoutMessage(0)).toContain("in 1 minute or");
  });

  it("fails open when the lockout function errors or is missing", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const missing = { rpc: vi.fn().mockResolvedValue({ data: null, error: { code: "PGRST202", message: "not found" } }) };
    await expect(checkLockout(missing as never, "a", "b")).resolves.toEqual({ locked: false, retryAfterSeconds: 0 });
    const throws = { rpc: vi.fn().mockRejectedValue(new Error("network")) };
    await expect(checkLockout(throws as never, "a", "b")).resolves.toEqual({ locked: false, retryAfterSeconds: 0 });
    const locked = { rpc: vi.fn().mockResolvedValue({ data: { locked: true, retry_after_seconds: 120 }, error: null }) };
    await expect(checkLockout(locked as never, "a", "b")).resolves.toEqual({ locked: true, retryAfterSeconds: 120 });
    err.mockRestore();
  });
});

describe("hashing and request details", () => {
  it("hashes the trimmed, lowercased email as SHA-256 hex", () => {
    expect(hashEmail("  A@Example.com ")).toBe(hashEmail("a@example.com"));
    expect(hashEmail("a@example.com")).toMatch(/^[0-9a-f]{64}$/);
  });
  it("takes the first x-forwarded-for hop, then x-real-ip, then unknown", () => {
    const h = (m: Record<string, string>) => (n: string) => m[n] ?? null;
    expect(clientIp(h({ "x-forwarded-for": "203.0.113.7, 10.0.0.1", "x-real-ip": "1.1.1.1" }))).toBe("203.0.113.7");
    expect(clientIp(h({ "x-real-ip": "198.51.100.9" }))).toBe("198.51.100.9");
    expect(clientIp(h({}))).toBe("unknown");
  });
  it("caps the user agent", () => {
    expect(capUserAgent("x".repeat(2000))?.length).toBe(512);
    expect(capUserAgent(null)).toBeNull();
  });
});

const vancouver = { latitude: 49.2827, longitude: -123.1207 };
const toronto = { latitude: 43.6532, longitude: -79.3832 };
const london = { latitude: 51.5074, longitude: -0.1278 };

describe("haversineKm", () => {
  it("measures great-circle distance", () => {
    expect(haversineKm(vancouver, toronto)).toBeGreaterThan(3330);
    expect(haversineKm(vancouver, toronto)).toBeLessThan(3390);
    expect(haversineKm(vancouver, london)).toBeGreaterThan(7550);
    expect(haversineKm(vancouver, london)).toBeLessThan(7610);
    expect(haversineKm(vancouver, vancouver)).toBe(0);
  });
});

describe("assessTravelRisk", () => {
  const geo = (country: string, p: { latitude: number; longitude: number } | null, city = "X"): GeoLocation => ({
    country, region: null, city, latitude: p?.latitude ?? null, longitude: p?.longitude ?? null,
  });
  const prevVancouver = { country: "CA", ...vancouver, createdAt: t0 };

  it("blocks Vancouver to London in an hour", () => {
    const r = assessTravelRisk({ previous: prevVancouver, current: geo("GB", london), now: at(60 * MIN) });
    expect(r.outcome).toBe("blocked_impossible_travel");
    expect(r.speedKmh).toBeGreaterThan(7000);
  });
  it("flags but allows Vancouver to London after 12 hours as a new country", () => {
    const r = assessTravelRisk({ previous: prevVancouver, current: geo("GB", london), now: at(12 * 60 * MIN) });
    expect(r.outcome).toBe("new_country");
    expect(r.speedKmh).toBeLessThan(900);
  });
  it("allows under 500 km even when fast", () => {
    const seattle = { latitude: 47.6062, longitude: -122.3321 };
    const r = assessTravelRisk({ previous: prevVancouver, current: geo("CA", seattle), now: at(1 * MIN) });
    expect(r.outcome).toBe("allowed");
    expect(r.distanceKm).toBeLessThan(500);
  });
  it("blocks a far sign-in at the same instant (elapsed 0)", () => {
    const r = assessTravelRisk({ previous: prevVancouver, current: geo("CA", toronto), now: t0 });
    expect(r.outcome).toBe("blocked_impossible_travel");
    expect(r.speedKmh).toBe(Infinity);
  });
  it("allows when there is no previous sign-in", () => {
    expect(assessTravelRisk({ previous: null, current: geo("GB", london), now: t0 }).outcome).toBe("allowed");
  });
  it("allows when the geo headers are missing", () => {
    expect(assessTravelRisk({ previous: prevVancouver, current: null, now: t0 })).toEqual({ outcome: "allowed", distanceKm: null, speedKmh: null });
  });
  it("still flags a new country without coordinates", () => {
    expect(assessTravelRisk({ previous: prevVancouver, current: geo("US", null), now: at(MIN) }).outcome).toBe("new_country");
  });
  it("allows same country, long-but-reachable travel", () => {
    expect(assessTravelRisk({ previous: prevVancouver, current: geo("CA", toronto), now: at(6 * 60 * MIN) }).outcome).toBe("allowed");
  });
});

describe("parseVercelGeo", () => {
  const h = (m: Record<string, string>) => (n: string) => m[n] ?? null;
  it("reads and URL-decodes the headers", () => {
    expect(parseVercelGeo(h({
      "x-vercel-ip-country": "CA",
      "x-vercel-ip-country-region": "BC",
      "x-vercel-ip-city": "New%20Westminster",
      "x-vercel-ip-latitude": "49.2057",
      "x-vercel-ip-longitude": "-122.911",
    }))).toEqual({ country: "CA", region: "BC", city: "New Westminster", latitude: 49.2057, longitude: -122.911 });
    expect(parseVercelGeo(h({ "x-vercel-ip-country": "CA", "x-vercel-ip-city": "Montr%C3%A9al" }))?.city).toBe("Montréal");
  });
  it("keeps a malformed city as written", () => {
    expect(parseVercelGeo(h({ "x-vercel-ip-country": "CA", "x-vercel-ip-city": "Bad%E0%A4" }))?.city).toBe("Bad%E0%A4");
  });
  it("drops invalid or out-of-range coordinates", () => {
    for (const [lat, lon] of [["abc", "10"], ["95", "10"], ["10", "181"], ["", "10"], ["NaN", "1"], ["1e3", "1"]]) {
      const g = parseVercelGeo(h({ "x-vercel-ip-country": "CA", "x-vercel-ip-latitude": lat!, "x-vercel-ip-longitude": lon! }));
      expect(g?.latitude).toBeNull();
      expect(g?.longitude).toBeNull();
    }
  });
  it("returns null without a country header", () => {
    expect(parseVercelGeo(h({ "x-vercel-ip-city": "Vancouver", "x-vercel-ip-latitude": "49" }))).toBeNull();
  });
});

describe("database wrappers", () => {
  it("reads the previous sign-in and fails open", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const ok = { rpc: vi.fn().mockResolvedValue({ data: [{ country: "CA", latitude: 49, longitude: -123, created_at: t0.toISOString() }], error: null }) };
    await expect(previousLogin(ok as never)).resolves.toEqual({ country: "CA", latitude: 49, longitude: -123, createdAt: t0 });
    const none = { rpc: vi.fn().mockResolvedValue({ data: [], error: null }) };
    await expect(previousLogin(none as never)).resolves.toBeNull();
    const broken = { rpc: vi.fn().mockResolvedValue({ data: null, error: { code: "42883", message: "missing" } }) };
    await expect(previousLogin(broken as never)).resolves.toBeNull();
    err.mockRestore();
  });
  it("sends no infinite speeds and a capped user agent", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: null });
    await recordLoginEvent({ rpc } as never, {
      ipHash: "h", outcome: "blocked_impossible_travel", location: null, distanceKm: 3360, speedKmh: Infinity, userAgent: "u".repeat(900),
    });
    const args = rpc.mock.calls[0]![1];
    expect(args.p_speed_kmh).toBeNull();
    expect(args.p_distance_km).toBe(3360);
    expect(args.p_user_agent).toHaveLength(512);
  });
});
