import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

/*
 * Sign-in security: a temporary lockout after repeated failed sign-ins, and an
 * impossible-travel / new-country check after the password is accepted.
 *
 * The database (supabase/migrations/20261224000000_auth_login_security.sql)
 * holds the authoritative, atomic lockout state. The pure functions here
 * mirror its rules so they can be unit tested and explained in one place.
 *
 * Every database call fails open: if the functions are missing (migration not
 * applied yet) or the database errors, sign-in carries on as before.
 */

// Lockout -------------------------------------------------------------------

export const LOCKOUT_MAX_FAILURES = 5;
export const LOCKOUT_WINDOW_MS = 15 * 60_000;
export const LOCKOUT_DURATION_MS = 15 * 60_000;

export type LockoutState = { failedCount: number; firstFailedAt: Date; lockedUntil: Date | null };
export type LockoutStatus = { locked: boolean; retryAfterSeconds: number };

const UNLOCKED: LockoutStatus = { locked: false, retryAfterSeconds: 0 };

export function lockoutStatus(state: LockoutState | null, now: Date): LockoutStatus {
  if (!state?.lockedUntil || state.lockedUntil.getTime() <= now.getTime()) return UNLOCKED;
  return { locked: true, retryAfterSeconds: Math.max(1, Math.ceil((state.lockedUntil.getTime() - now.getTime()) / 1000)) };
}

/** The state after one more failed sign-in. Mirrors public.record_login_failure. */
export function applyFailedAttempt(state: LockoutState | null, now: Date): LockoutState {
  if (state && lockoutStatus(state, now).locked) return state;
  const restart =
    !state ||
    state.lockedUntil !== null ||
    state.failedCount === 0 ||
    state.firstFailedAt.getTime() <= now.getTime() - LOCKOUT_WINDOW_MS;
  const next: LockoutState = restart
    ? { failedCount: 1, firstFailedAt: now, lockedUntil: null }
    : { ...state, failedCount: Math.min(state.failedCount + 1, LOCKOUT_MAX_FAILURES) };
  if (next.failedCount >= LOCKOUT_MAX_FAILURES) next.lockedUntil = new Date(now.getTime() + LOCKOUT_DURATION_MS);
  return next;
}

export function lockoutMessage(retryAfterSeconds: number): string {
  const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
  return `Too many failed sign-in attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"} or reset your password.`;
}

export const SIGN_IN_RATE_LIMITED_MESSAGE = "Too many attempts. Please wait a moment and try again.";
export const IMPOSSIBLE_TRAVEL_MESSAGE =
  "Sign-in blocked: unusual location change detected. Check your email or try again later.";

// Hashing and request details -----------------------------------------------

export const sha256Hex = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");

/** Must match the SQL in clear_login_lockout and record_login_event. */
export const hashEmail = (email: string) => sha256Hex(email.trim().toLowerCase());
export const hashIp = (ip: string) => sha256Hex(ip);

export const UNKNOWN_IP = "unknown";

type HeaderGetter = (name: string) => string | null | undefined;

/** First hop of x-forwarded-for, else x-real-ip, else "unknown". */
export function clientIp(get: HeaderGetter): string {
  const first = get("x-forwarded-for")?.split(",")[0]?.trim();
  if (first) return first.slice(0, 64);
  const real = get("x-real-ip")?.trim();
  return real ? real.slice(0, 64) : UNKNOWN_IP;
}

export const USER_AGENT_MAX = 512;
export const capUserAgent = (ua: string | null | undefined) => (ua ? ua.slice(0, USER_AGENT_MAX) : null);

// Geo -----------------------------------------------------------------------

export type GeoLocation = {
  country: string;
  region: string | null;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
};

function decodeHeader(v: string | null | undefined, max: number): string | null {
  if (!v) return null;
  let out = v;
  try {
    out = decodeURIComponent(v);
  } catch {
    // Malformed percent-encoding: keep the raw value.
  }
  out = out.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max);
  return out || null;
}

function coordinate(v: string | null | undefined, limit: number): number | null {
  if (!v || !/^\s*-?\d+(\.\d+)?\s*$/.test(v)) return null;
  const n = Number(v);
  return Number.isFinite(n) && Math.abs(n) <= limit ? n : null;
}

/**
 * Location from Vercel's geo headers. Null when there is no country header
 * (local development, or not on Vercel); the caller then skips enforcement.
 */
export function parseVercelGeo(get: HeaderGetter): GeoLocation | null {
  const country = decodeHeader(get("x-vercel-ip-country"), 8)?.toUpperCase();
  if (!country) return null;
  let latitude = coordinate(get("x-vercel-ip-latitude"), 90);
  let longitude = coordinate(get("x-vercel-ip-longitude"), 180);
  if (latitude === null || longitude === null) latitude = longitude = null;
  return {
    country,
    region: decodeHeader(get("x-vercel-ip-country-region"), 64),
    city: decodeHeader(get("x-vercel-ip-city"), 128),
    latitude,
    longitude,
  };
}

export function locationLabel(loc: Pick<GeoLocation, "city" | "region" | "country">): string {
  return [loc.city, loc.region, loc.country].filter(Boolean).join(", ") || "an unknown location";
}

const EARTH_RADIUS_KM = 6371;

export function haversineKm(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLon = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const IMPOSSIBLE_TRAVEL_MIN_KM = 500;
export const IMPOSSIBLE_TRAVEL_MAX_KMH = 900;

export type PreviousLogin = {
  country: string | null;
  latitude: number | null;
  longitude: number | null;
  createdAt: Date;
};

export type TravelOutcome = "allowed" | "new_country" | "blocked_impossible_travel";
export type TravelAssessment = { outcome: TravelOutcome; distanceKm: number | null; speedKmh: number | null };

/**
 * Compares this sign-in with the user's last successful one. Blocks when the
 * two are more than 500 km apart and getting between them would need more
 * than 900 km/h. A different country that is reachable is flagged, not blocked.
 */
export function assessTravelRisk(input: {
  previous: PreviousLogin | null;
  current: GeoLocation | null;
  now: Date;
}): TravelAssessment {
  const { previous, current, now } = input;
  if (!current || !previous) return { outcome: "allowed", distanceKm: null, speedKmh: null };

  let distanceKm: number | null = null;
  let speedKmh: number | null = null;
  if (previous.latitude !== null && previous.longitude !== null && current.latitude !== null && current.longitude !== null) {
    distanceKm = haversineKm(
      { latitude: previous.latitude, longitude: previous.longitude },
      { latitude: current.latitude, longitude: current.longitude },
    );
    const hours = (now.getTime() - previous.createdAt.getTime()) / 3_600_000;
    speedKmh = hours <= 0 ? Infinity : distanceKm / hours;
    if (distanceKm > IMPOSSIBLE_TRAVEL_MIN_KM && speedKmh > IMPOSSIBLE_TRAVEL_MAX_KMH) {
      return { outcome: "blocked_impossible_travel", distanceKm, speedKmh };
    }
  }

  const newCountry = Boolean(previous.country) && previous.country!.toUpperCase() !== current.country.toUpperCase();
  return { outcome: newCountry ? "new_country" : "allowed", distanceKm, speedKmh };
}

// Database calls (all fail open) ---------------------------------------------

type Rpc = Pick<SupabaseClient, "rpc">;

function toStatus(data: unknown): LockoutStatus {
  const d = data as { locked?: unknown; retry_after_seconds?: unknown } | null;
  if (!d || d.locked !== true) return UNLOCKED;
  const secs = Number(d.retry_after_seconds);
  return { locked: true, retryAfterSeconds: Number.isFinite(secs) && secs > 0 ? secs : LOCKOUT_DURATION_MS / 1000 };
}

/** `client` must be an anon client (no user session): the function is granted to anon only. */
export async function checkLockout(client: Rpc, emailHash: string, ipHash: string): Promise<LockoutStatus> {
  try {
    const { data, error } = await client.rpc("login_lockout_status", { p_email_hash: emailHash, p_ip_hash: ipHash });
    if (error) {
      console.error("Lockout check failed; allowing sign-in", error.code, error.message);
      return UNLOCKED;
    }
    return toStatus(data);
  } catch (err) {
    console.error("Lockout check failed; allowing sign-in", err);
    return UNLOCKED;
  }
}

export async function recordFailedSignIn(client: Rpc, emailHash: string, ipHash: string): Promise<void> {
  try {
    const { error } = await client.rpc("record_login_failure", { p_email_hash: emailHash, p_ip_hash: ipHash });
    if (error) console.error("Could not record failed sign-in", error.code, error.message);
  } catch (err) {
    console.error("Could not record failed sign-in", err);
  }
}

/** Clears the signed-in user's own lockout. The email comes from their JWT. */
export async function clearLockout(client: Rpc): Promise<void> {
  try {
    const { error } = await client.rpc("clear_login_lockout");
    if (error) console.error("Could not clear sign-in lockout", error.code, error.message);
  } catch (err) {
    console.error("Could not clear sign-in lockout", err);
  }
}

/** The user's most recent successful sign-in, or null (also when the lookup fails). */
export async function previousLogin(client: Rpc): Promise<PreviousLogin | null> {
  try {
    const { data, error } = await client.rpc("previous_login_location");
    if (error) {
      console.error("Could not read previous sign-in", error.code, error.message);
      return null;
    }
    const row = (Array.isArray(data) ? data[0] : data) as
      | { country: string | null; latitude: number | null; longitude: number | null; created_at: string }
      | undefined
      | null;
    if (!row?.created_at) return null;
    const createdAt = new Date(row.created_at);
    if (Number.isNaN(createdAt.getTime())) return null;
    return { country: row.country, latitude: row.latitude, longitude: row.longitude, createdAt };
  } catch (err) {
    console.error("Could not read previous sign-in", err);
    return null;
  }
}

const finiteOrNull = (n: number | null) => (n !== null && Number.isFinite(n) ? n : null);

export async function recordLoginEvent(
  client: Rpc,
  event: { ipHash: string; outcome: TravelOutcome; location: GeoLocation | null; distanceKm: number | null; speedKmh: number | null; userAgent: string | null },
): Promise<void> {
  try {
    const { error } = await client.rpc("record_login_event", {
      p_ip_hash: event.ipHash,
      p_outcome: event.outcome,
      p_country: event.location?.country ?? null,
      p_region: event.location?.region ?? null,
      p_city: event.location?.city ?? null,
      p_latitude: event.location?.latitude ?? null,
      p_longitude: event.location?.longitude ?? null,
      p_distance_km: finiteOrNull(event.distanceKm),
      p_speed_kmh: finiteOrNull(event.speedKmh),
      p_user_agent: capUserAgent(event.userAgent),
    });
    if (error) console.error("Could not record sign-in event", error.code, error.message);
  } catch (err) {
    console.error("Could not record sign-in event", err);
  }
}
