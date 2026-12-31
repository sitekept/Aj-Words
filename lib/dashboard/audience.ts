// Google Analytics Data API (v1beta), REST: the requests of the « Audience »
// part of /tableau and the reading of their answers. Pure: the page does the
// fetching.

import { SENT_NAMES } from "../track.ts";
import { lastDays } from "./days.ts";
import type { DayValue } from "./overview.ts";

export const ANALYTICS_SCOPE = "https://www.googleapis.com/auth/analytics.readonly";
export const AUDIENCE_DAYS = 28;

const API = "https://analyticsdata.googleapis.com/v1beta/properties";

/** The numeric id of a property, « properties/123 » accepted; null otherwise. */
export const parsePropertyId = (value: string): string | null =>
  value.trim().match(/^(?:properties\/)?(\d{5,15})$/)?.[1] ?? null;

export const batchUrl = (propertyId: string): string => `${API}/${propertyId}:batchRunReports`;
export const realtimeUrl = (propertyId: string): string => `${API}/${propertyId}:runRealtimeReport`;

const RANGE = { startDate: `${AUDIENCE_DAYS - 1}daysAgo`, endDate: "today", name: "current" };
const PREVIOUS = {
  startDate: `${2 * AUDIENCE_DAYS - 1}daysAgo`,
  endDate: `${AUDIENCE_DAYS}daysAgo`,
  name: "previous"
};
const byUsers = [{ metric: { metricName: "activeUsers" }, desc: true }];

/** One call for the five reports: five is the API's limit per batch. */
export const audienceRequest = () => ({
  requests: [
    {
      dateRanges: [RANGE, PREVIOUS],
      metrics: [
        { name: "activeUsers" },
        { name: "newUsers" },
        { name: "sessions" },
        { name: "averageSessionDuration" }
      ]
    },
    {
      dateRanges: [RANGE],
      dimensions: [{ name: "date" }],
      metrics: [{ name: "activeUsers" }],
      limit: String(AUDIENCE_DAYS + 2)
    },
    {
      dateRanges: [RANGE],
      dimensions: [{ name: "countryId" }],
      metrics: [{ name: "activeUsers" }],
      orderBys: byUsers,
      limit: "6"
    },
    {
      dateRanges: [RANGE],
      dimensions: [{ name: "deviceCategory" }],
      metrics: [{ name: "activeUsers" }],
      orderBys: byUsers,
      limit: "6"
    },
    {
      dateRanges: [RANGE],
      dimensions: [{ name: "eventName" }],
      metrics: [{ name: "eventCount" }],
      dimensionFilter: {
        filter: { fieldName: "eventName", inListFilter: { values: Object.values(SENT_NAMES) } }
      },
      orderBys: [{ metric: { metricName: "eventCount" }, desc: true }]
    }
  ]
});

export const realtimeRequest = () => ({ metrics: [{ name: "activeUsers" }] });

export interface AudienceTotals {
  visitors: number;
  newVisitors: number;
  visits: number;
  /** Mean length of a visit. */
  seconds: number;
}

export interface Audience {
  current: AudienceTotals;
  previous: AudienceTotals;
  byDay: DayValue[];
  countries: Array<{ id: string; value: number }>;
  devices: Array<{ id: string; value: number }>;
  events: Array<{ id: string; value: number }>;
}

interface Row {
  dimensions: string[];
  metrics: number[];
}

type Raw = Record<string, unknown>;
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const field = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null ? (value as Raw)[key] : undefined;

/** The API leaves `rows` out when there is nothing to report. */
const rowsOf = (report: unknown): Row[] =>
  list(field(report, "rows")).map((row) => ({
    dimensions: list(field(row, "dimensionValues")).map((cell) => String(field(cell, "value") ?? "")),
    metrics: list(field(row, "metricValues")).map((cell) => {
      const value = Number(field(cell, "value"));
      return Number.isFinite(value) ? value : 0;
    })
  }));

const pairs = (report: unknown) =>
  rowsOf(report).map(({ dimensions, metrics }) => ({ id: dimensions[0] ?? "", value: metrics[0] ?? 0 }));

export const readAudience = (answer: unknown, today: string): Audience => {
  const reports = list(field(answer, "reports"));
  const totals = rowsOf(reports[0]);
  // With two periods, the API adds the period's name as the last dimension.
  const totalsOf = (name: string): AudienceTotals => {
    const metrics = totals.find(({ dimensions }) => dimensions.at(-1) === name)?.metrics ?? [];
    return {
      visitors: metrics[0] ?? 0,
      newVisitors: metrics[1] ?? 0,
      visits: metrics[2] ?? 0,
      seconds: Math.round(metrics[3] ?? 0)
    };
  };
  // Days come as YYYYMMDD, and a day without anyone does not come at all.
  const perDay = new Map(pairs(reports[1]).map(({ id, value }) => [id, value]));

  return {
    current: totalsOf("current"),
    previous: totalsOf("previous"),
    byDay: lastDays(today, AUDIENCE_DAYS).map((day) => ({
      day,
      value: perDay.get(day.replaceAll("-", "")) ?? 0
    })),
    countries: pairs(reports[2]),
    devices: pairs(reports[3]),
    events: pairs(reports[4])
  };
};

export const readRealtime = (answer: unknown): number => rowsOf(answer)[0]?.metrics[0] ?? 0;
