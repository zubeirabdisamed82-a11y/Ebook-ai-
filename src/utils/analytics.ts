interface AnalyticsConfig {
  enabled: boolean;
  key: string | null;
  host: string | null;
}

interface PostHogWindow extends Window {
  posthog?: {
    init: (key: string, opts: { api_host: string; autocapture?: boolean }) => void;
    capture: (event: string, properties?: Record<string, unknown>) => void;
    identify: (distinctId: string, traits?: Record<string, unknown>) => void;
  };
}

let initializedKey: string | null = null;
let analyticsActive = false;

/**
 * Initializes PostHog ONLY when flags.posthog is true and key + host are provided.
 * When disabled, does not load any script and track()/identify() are silent no-ops.
 */
export function initAnalytics(config: AnalyticsConfig): void {
  if (!config.enabled || !config.key || !config.host || typeof window === 'undefined') {
    analyticsActive = false;
    return;
  }

  analyticsActive = true;
  if (initializedKey === config.key) return;
  initializedKey = config.key;

  const w = window as PostHogWindow;
  if (w.posthog) {
    w.posthog.init(config.key, { api_host: config.host });
    return;
  }

  const scriptId = 'ebook-ai-posthog-sdk';
  if (document.getElementById(scriptId)) return;

  const script = document.createElement('script');
  script.id = scriptId;
  script.async = true;
  script.src = `${config.host.replace(/\/$/, '')}/static/array.js`;
  script.onload = () => {
    try {
      w.posthog?.init(config.key!, { api_host: config.host! });
    } catch {
      // Never throw from analytics
    }
  };
  script.onerror = () => {
    analyticsActive = false;
  };
  document.head.appendChild(script);
}

export function track(event: string, properties?: Record<string, unknown>): void {
  if (!analyticsActive || typeof window === 'undefined') return;
  try {
    (window as PostHogWindow).posthog?.capture(event, properties);
  } catch {
    // No-op on failure
  }
}

export function identify(userId: string, traits?: Record<string, unknown>): void {
  if (!analyticsActive || typeof window === 'undefined' || !userId) return;
  try {
    (window as PostHogWindow).posthog?.identify(userId, traits);
  } catch {
    // No-op on failure
  }
}
