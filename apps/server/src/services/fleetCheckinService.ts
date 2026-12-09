import type { FleetCheckinStatusDTO } from "@gomok/shared";
import { env } from "../env";
import { logger } from "../utils/logger";

const CHECKIN_TIMEOUT_MS = 8000;

/** What apps/fleet answers to POST /api/checkin (every field optional - treat it as untrusted). */
interface FleetCheckinResponse {
  subscriptionTier?: string | null;
  subscriptionStatus?: string | null;
  trialEndsAt?: string | null;
}

const status: FleetCheckinStatusDTO = {
  enabled: false,
  fleetApiUrl: null,
  lastAttemptAt: null,
  lastSuccessAt: null,
  lastError: null,
  subscriptionTier: null,
  subscriptionStatus: null,
  trialEndsAt: null,
};

let timer: NodeJS.Timeout | null = null;

async function checkinOnce(): Promise<void> {
  if (!env.fleetApiUrl || !env.fleetInstallId || !env.fleetApiKey) return;
  status.lastAttemptAt = new Date().toISOString();

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), CHECKIN_TIMEOUT_MS);
  try {
    const res = await fetch(`${env.fleetApiUrl}/api/checkin`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        installId: env.fleetInstallId,
        apiKey: env.fleetApiKey,
        appVersion: env.appVersion,
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Fleet checkin responded ${res.status}`);
    }
    const body = (await res.json()) as FleetCheckinResponse;
    status.lastSuccessAt = status.lastAttemptAt;
    status.lastError = null;
    status.subscriptionTier = body.subscriptionTier ?? status.subscriptionTier;
    status.subscriptionStatus = body.subscriptionStatus ?? status.subscriptionStatus;
    status.trialEndsAt = body.trialEndsAt ?? null;
    logger.info("Fleet checkin succeeded", {
      subscriptionTier: status.subscriptionTier,
      subscriptionStatus: status.subscriptionStatus,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    status.lastError = message;
    logger.warn("Fleet checkin failed - keeping last known status, will retry next interval", { error: message });
  } finally {
    clearTimeout(timeout);
  }
}

export const fleetCheckinService = {
  /**
   * Kicks off the background checkin interval. Safe to call unconditionally
   * at server startup - it's a no-op unless every FLEET_* env var is set.
   * Never awaited by, or able to delay, server startup or any request.
   */
  start(): void {
    if (!env.fleetApiUrl || !env.fleetInstallId || !env.fleetApiKey) {
      logger.info("Fleet checkin disabled (FLEET_API_URL not set) - this venue install is fully self-contained.");
      return;
    }
    status.enabled = true;
    status.fleetApiUrl = env.fleetApiUrl;

    const initial = setTimeout(() => {
      checkinOnce().catch(() => {});
    }, env.fleetCheckinInitialDelayMs);
    initial.unref();

    timer = setInterval(() => {
      checkinOnce().catch(() => {});
    }, env.fleetCheckinIntervalMs);
    timer.unref();

    logger.info("Fleet checkin enabled", {
      fleetApiUrl: env.fleetApiUrl,
      intervalMs: env.fleetCheckinIntervalMs,
    });
  },

  stop(): void {
    if (timer) clearInterval(timer);
    timer = null;
  },

  /** Synchronous, in-memory, never blocks - safe to call from any route. */
  getStatus(): FleetCheckinStatusDTO {
    return { ...status };
  },
};
