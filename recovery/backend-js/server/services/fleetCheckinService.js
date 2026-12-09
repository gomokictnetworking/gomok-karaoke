var require_fleetCheckinService = __commonJS({
  "../server/dist/services/fleetCheckinService.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.fleetCheckinService = void 0;
    var env_12 = require_env();
    var logger_12 = require_logger();
    var CHECKIN_TIMEOUT_MS = 8e3;
    var status = {
      enabled: false,
      fleetApiUrl: null,
      lastAttemptAt: null,
      lastSuccessAt: null,
      lastError: null,
      subscriptionTier: null,
      subscriptionStatus: null,
      trialEndsAt: null
    };
    var timer = null;
    async function checkinOnce() {
      if (!env_12.env.fleetApiUrl || !env_12.env.fleetInstallId || !env_12.env.fleetApiKey)
        return;
      status.lastAttemptAt = (/* @__PURE__ */ new Date()).toISOString();
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), CHECKIN_TIMEOUT_MS);
      try {
        const res = await fetch(`${env_12.env.fleetApiUrl}/api/checkin`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            installId: env_12.env.fleetInstallId,
            apiKey: env_12.env.fleetApiKey,
            appVersion: env_12.env.appVersion
          }),
          signal: controller.signal
        });
        if (!res.ok) {
          throw new Error(`Fleet checkin responded ${res.status}`);
        }
        const body = await res.json();
        status.lastSuccessAt = status.lastAttemptAt;
        status.lastError = null;
        status.subscriptionTier = body.subscriptionTier ?? status.subscriptionTier;
        status.subscriptionStatus = body.subscriptionStatus ?? status.subscriptionStatus;
        status.trialEndsAt = body.trialEndsAt ?? null;
        logger_12.logger.info("Fleet checkin succeeded", {
          subscriptionTier: status.subscriptionTier,
          subscriptionStatus: status.subscriptionStatus
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        status.lastError = message;
        logger_12.logger.warn("Fleet checkin failed - keeping last known status, will retry next interval", { error: message });
      } finally {
        clearTimeout(timeout);
      }
    }
    exports2.fleetCheckinService = {
      /**
       * Kicks off the background checkin interval. Safe to call unconditionally
       * at server startup - it's a no-op unless every FLEET_* env var is set.
       * Never awaited by, or able to delay, server startup or any request.
       */
      start() {
        if (!env_12.env.fleetApiUrl || !env_12.env.fleetInstallId || !env_12.env.fleetApiKey) {
          logger_12.logger.info("Fleet checkin disabled (FLEET_API_URL not set) - this venue install is fully self-contained.");
          return;
        }
        status.enabled = true;
        status.fleetApiUrl = env_12.env.fleetApiUrl;
        const initial = setTimeout(() => {
          checkinOnce().catch(() => {
          });
        }, env_12.env.fleetCheckinInitialDelayMs);
        initial.unref();
        timer = setInterval(() => {
          checkinOnce().catch(() => {
          });
        }, env_12.env.fleetCheckinIntervalMs);
        timer.unref();
        logger_12.logger.info("Fleet checkin enabled", {
          fleetApiUrl: env_12.env.fleetApiUrl,
          intervalMs: env_12.env.fleetCheckinIntervalMs
        });
      },
      stop() {
        if (timer)
          clearInterval(timer);
        timer = null;
      },
      /** Synchronous, in-memory, never blocks - safe to call from any route. */
      getStatus() {
        return { ...status };
      }
    };
  }
});

