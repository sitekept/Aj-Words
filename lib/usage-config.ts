// Where the anonymous usage events go (lib/useUsageTracking.ts), or null when
// tracking is off. Pure apart from the build-time constant below, so it is
// testable under `node --test`.
//
// On only when all hold: the build is the Vercel production deployment
// (`NEXT_PUBLIC_ANALYTICS === "1"`, the same gate as lib/analytics.ts), and
// both `NEXT_PUBLIC_USAGE_URL` and `NEXT_PUBLIC_USAGE_KEY` are set. Dedicated
// variables on purpose: `NEXT_PUBLIC_SUPABASE_*` switch cloud sync on.

export interface UsageEndpoint {
  url: string;
  key: string;
}

export const usageEndpoint = (env: {
  analytics?: string;
  url?: string;
  key?: string;
}): UsageEndpoint | null => {
  if (env.analytics !== "1") {
    return null;
  }
  const key = env.key?.trim() ?? "";
  if (!env.url || !key) {
    return null;
  }
  try {
    const parsed = new URL(env.url);
    if (parsed.protocol !== "https:") {
      return null;
    }
    return { url: `${parsed.origin}/rest/v1/usage_events`, key };
  } catch {
    return null;
  }
};

// Literal member access, so Next inlines the values at build time.
export const USAGE_ENDPOINT = usageEndpoint({
  analytics: process.env.NEXT_PUBLIC_ANALYTICS,
  url: process.env.NEXT_PUBLIC_USAGE_URL,
  key: process.env.NEXT_PUBLIC_USAGE_KEY
});
