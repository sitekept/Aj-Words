"use client";

import { Analytics, type BeforeSendEvent } from "@vercel/analytics/next";
import { isAnalyticsEnabled, stripUrlForAnalytics } from "@/lib/analytics";

// Anonymous visitor counts for the maintainer (`npm run stats`). Sends page
// views only — never list content, progress or the exam choice — and strips
// the query string and fragment from the reported URL.
const beforeSend = (event: BeforeSendEvent): BeforeSendEvent => ({
  ...event,
  url: stripUrlForAnalytics(event.url)
});

export function WebAnalytics() {
  if (!isAnalyticsEnabled()) {
    return null;
  }

  return <Analytics mode="production" beforeSend={beforeSend} />;
}
