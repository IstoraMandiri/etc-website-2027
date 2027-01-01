import { getStore } from "@netlify/blobs";
import type { Context } from "@netlify/types";
import { dayAnalytics, productionSiteId } from "../../src/traffic/analytics";
import { handleExport } from "../../src/traffic/export";
import { NOT_FOUND_STORE } from "../../src/traffic/not-found";

export default async (request: Request, _context: Context) => {
  const token = process.env.NETLIFY_ANALYTICS_TOKEN;
  const siteId = process.env.NETLIFY_ANALYTICS_SITE_ID ?? productionSiteId;
  return handleExport(request, {
    secret: process.env.NEOCLASSIC_EXPORT_SECRET,
    store: getStore(NOT_FOUND_STORE),
    analytics: token && siteId ? (day) => dayAnalytics({ siteId, token, day }) : undefined,
  });
};

export const config = {
  path: "/export",
};
