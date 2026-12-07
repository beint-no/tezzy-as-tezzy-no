/**
 * Reusable Cloudflare Worker helpers for ReAI Site API storefronts:
 * - Bounded JSON body reader (`readBoundedJson`)
 * - Checkout line & analytics batch validators (`parseCheckoutLines`, `extractAttribution`, `sanitizeAnalyticsBatch`)
 * - Batched live variant availability loader (`loadVariantAvailability`, never cached)
 * - Tenant-isolated `caches.default` storefront/site loader (`createStorefrontLoader`) with ETag/304, SWR, and stale-if-error
 */

import { deriveCacheScope } from "./cache.mjs";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const ANALYTICS_KINDS = new Set([
  "page_view",
  "product_view",
  "add_to_cart",
  "remove_from_cart",
  "checkout_view",
]);

const ATTRIBUTION_FIELDS = /** @type {const} */ ([
  ["utmSource", 100],
  ["utmMedium", 100],
  ["utmCampaign", 150],
  ["utmContent", 150],
  ["utmTerm", 150],
  ["referrerHost", 253],
]);

/**
 * Unwrap a generated ReaiSiteClient response, throwing an Error with `.status` and `.response` on non-2xx.
 * @param {Promise<{ response: Response }> | { response: Response }} result
 * @returns {Promise<any>}
 */
export async function unwrapSiteDelivery(result) {
  const { response } = await result;
  if (!response.ok) {
    /** @type {Error & { status?: number, response?: Response }} */
    const error = new Error(`Site API returned ${response.status}`);
    error.status = response.status;
    error.response = response;
    throw error;
  }
  return response.json();
}

/**
 * Read and parse a JSON request body while enforcing a strict byte limit.
 * Returns `null` when the body is missing, exceeds `limit`, or is invalid JSON.
 * @param {Request} request
 * @param {number} [limit=16384]
 * @returns {Promise<any>}
 */
export async function readBoundedJson(request, limit = 16_384) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let raw = "";
  let bytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > limit) {
      await reader.cancel();
      return null;
    }
    raw += decoder.decode(value, { stream: true });
  }
  try {
    return JSON.parse(raw + decoder.decode());
  } catch {
    return null;
  }
}

/**
 * Validate and normalize checkout/cart lines (`[{ variantId, quantity }]`).
 * Returns `null` if invalid.
 * @param {any} body
 * @param {{ maxLines?: number, maxQuantity?: number }} [options]
 * @returns {Array<{ variantId: string, quantity: number }> | null}
 */
export function parseCheckoutLines(body, options = {}) {
  const maxLines = options.maxLines ?? 100;
  const maxQuantity = options.maxQuantity ?? 20;
  if (
    !body ||
    !Array.isArray(body.lines) ||
    body.lines.length < 1 ||
    body.lines.length > maxLines
  ) {
    return null;
  }
  /** @type {Array<{ variantId: string, quantity: number }>} */
  const lines = [];
  for (const line of body.lines) {
    const variantId = line?.variantId;
    const quantity = line?.quantity;
    if (
      typeof variantId !== "string" ||
      !UUID_RE.test(variantId) ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > maxQuantity
    ) {
      return null;
    }
    lines.push({ variantId, quantity });
  }
  return lines;
}

/**
 * @param {unknown} value
 * @param {number} maxLen
 */
function validOptionalString(value, maxLen) {
  return value == null || (typeof value === "string" && value.length <= maxLen);
}

/**
 * Extract trimmed, length-bounded UTM and referrer attribution fields from an object.
 * @param {any} obj
 * @returns {Record<string, string>}
 */
export function extractAttribution(obj) {
  if (!obj || typeof obj !== "object") return {};
  /** @type {Record<string, string>} */
  const out = {};
  for (const [key, maxLen] of ATTRIBUTION_FIELDS) {
    if (typeof obj[key] === "string") {
      const trimmed = obj[key].trim();
      if (trimmed && trimmed.length <= maxLen) out[key] = trimmed;
    }
  }
  return out;
}

/**
 * Validate and sanitize a storefront analytics event batch before forwarding to ReAI.
 * Returns `null` if any event is malformed.
 * @param {any} body
 * @returns {{ events: Array<Record<string, unknown>>, emailVisitTracking?: true } | null}
 */
export function sanitizeAnalyticsBatch(body) {
  if (
    !body ||
    !Array.isArray(body.events) ||
    body.events.length < 1 ||
    body.events.length > 25
  ) {
    return null;
  }
  /** @type {Array<Record<string, unknown>>} */
  const events = [];
  for (const event of body.events) {
    if (
      !event ||
      typeof event.id !== "string" ||
      !UUID_RE.test(event.id) ||
      typeof event.sessionId !== "string" ||
      !UUID_RE.test(event.sessionId) ||
      !ANALYTICS_KINDS.has(event.kind) ||
      typeof event.path !== "string" ||
      !event.path.startsWith("/") ||
      event.path.length > 500 ||
      event.path.includes("?") ||
      event.path.includes("#")
    ) {
      return null;
    }
    if (
      event.productId != null &&
      (typeof event.productId !== "string" || !UUID_RE.test(event.productId))
    ) {
      return null;
    }
    if (
      event.variantId != null &&
      (typeof event.variantId !== "string" || !UUID_RE.test(event.variantId))
    ) {
      return null;
    }
    if (
      event.campaignRecipient != null &&
      (typeof event.campaignRecipient !== "string" ||
        !UUID_RE.test(event.campaignRecipient))
    ) {
      return null;
    }
    if (
      !validOptionalString(event.utmSource, 100) ||
      !validOptionalString(event.utmMedium, 100) ||
      !validOptionalString(event.utmCampaign, 150) ||
      !validOptionalString(event.utmContent, 150) ||
      !validOptionalString(event.utmTerm, 150) ||
      !validOptionalString(event.referrerHost, 253)
    ) {
      return null;
    }
    if (
      event.quantity != null &&
      (!Number.isInteger(event.quantity) ||
        event.quantity < 1 ||
        event.quantity > 100)
    ) {
      return null;
    }
    events.push({
      id: event.id,
      sessionId: event.sessionId,
      kind: event.kind,
      path: event.path,
      ...(event.productId ? { productId: event.productId } : {}),
      ...(event.variantId ? { variantId: event.variantId } : {}),
      ...(event.campaignRecipient
        ? { campaignRecipient: event.campaignRecipient }
        : {}),
      ...extractAttribution(event),
      ...(event.quantity != null ? { quantity: event.quantity } : {}),
    });
  }
  return {
    events,
    ...(body.emailVisitTracking === true ? { emailVisitTracking: true } : {}),
  };
}

/**
 * Fetch live variant availability in batches of 100 (never cached), setting `variant.outOfStock`
 * on each variant in `products` and returning `{ entries }` (or `{ entries: null }` on failure).
 * @param {{ availabilities: (ids: string[], context?: Record<string, string>) => Promise<{ response: Response }> }} client
 * @param {Array<{ variants?: Array<{ id: string, outOfStock?: boolean }> }>} products
 * @param {Record<string, string>} [context]
 * @returns {Promise<{ entries: Array<[string, string]> | null }>}
 */
export async function loadVariantAvailability(client, products, context) {
  const ids = [
    ...new Set(
      (products || []).flatMap((product) =>
        (product.variants || []).map((variant) => variant.id),
      ),
    ),
  ];
  if (!ids.length) return { entries: [] };
  /** @type {string[][]} */
  const batches = [];
  for (let start = 0; start < ids.length; start += 100) {
    batches.push(ids.slice(start, start + 100));
  }
  try {
    const results = await Promise.all(
      batches.map((batch) =>
        unwrapSiteDelivery(client.availabilities(batch, context)),
      ),
    );
    /** @type {Map<string, string>} */
    const availability = new Map();
    for (const batch of results) {
      for (const variant of batch.variants || []) {
        availability.set(variant.variantId, variant.status);
      }
    }
    for (const product of products || []) {
      for (const variant of product.variants || []) {
        variant.outOfStock = availability.get(variant.id) !== "AVAILABLE";
      }
    }
    return {
      entries: ids.map((id) => [id, availability.get(id) || "OUT_OF_STOCK"]),
    };
  } catch (error) {
    console.error("Availability check failed", error);
    return { entries: null };
  }
}

/**
 * Create a tenant-isolated Cloudflare edge cache loader for Site metadata and Storefront snapshots.
 * Supports ETag / 304 revalidation, SWR via `ctx.waitUntil`, stale-if-error, and `structuredClone` isolation.
 *
 * @param {{
 *   client: {
 *     site: () => Promise<{ response: Response }>,
 *     storefront: (context: { market: string, locale: string }, etag?: string | null) => Promise<{ response: Response }>,
 *   },
 *   origin: string,
 *   apiBaseUrl: string,
 *   credential: string,
 *   cache?: Cache,
 *   version?: string,
 *   freshMs?: number,
 *   swrMs?: number,
 *   retentionSeconds?: number,
 * }} options
 */
export function createStorefrontLoader(options) {
  const freshMs = options.freshMs ?? 60_000;
  const swrMs = options.swrMs ?? 300_000;
  const retentionSeconds = options.retentionSeconds ?? 86_400;
  const retentionMs = retentionSeconds * 1000;

  /** @type {Promise<string> | null} */
  let prefixPromise = null;

  function getPrefix() {
    if (!prefixPromise) {
      prefixPromise = deriveCacheScope({
        origin: options.origin,
        apiBaseUrl: options.apiBaseUrl,
        credential: options.credential,
        version: options.version ?? "v1",
      }).then((hex) => `https://reai-site-cache.invalid/${hex}`);
    }
    return prefixPromise;
  }

  function getCache() {
    if (options.cache) return options.cache;
    const cacheStorage = /** @type {{ default?: Cache } | undefined} */ (
      /** @type {unknown} */ (typeof caches !== "undefined" ? caches : undefined)
    );
    return cacheStorage?.default ?? null;
  }

  /** @param {string} cacheKey */
  async function readEntry(cacheKey) {
    const store = getCache();
    if (!store) return null;
    try {
      const cached = await store.match(new Request(cacheKey));
      if (!cached) return null;
      return {
        data: await cached.json(),
        etag: cached.headers.get("ETag"),
        cachedAt: Number(cached.headers.get("X-ReAI-Cached-At")) || 0,
      };
    } catch (error) {
      console.error("Cache read failed", error);
      return null;
    }
  }

  /**
   * @param {string} cacheKey
   * @param {unknown} data
   * @param {string | null} [etag]
   */
  async function writeEntry(cacheKey, data, etag = null) {
    const store = getCache();
    if (!store) return;
    try {
      await store.put(
        new Request(cacheKey),
        new Response(JSON.stringify(data), {
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": `public, max-age=${retentionSeconds}`,
            "X-ReAI-Cached-At": String(Date.now()),
            ...(etag ? { ETag: etag } : {}),
          },
        }),
      );
    } catch (error) {
      console.error("Cache write failed", error);
    }
  }

  /**
   * @param {{ waitUntil?: (promise: Promise<unknown>) => void }} [ctx]
   */
  async function getSite(ctx) {
    const cacheKey = `${await getPrefix()}/site`;
    const cached = await readEntry(cacheKey);
    const refresh = async () => {
      const site = await unwrapSiteDelivery(options.client.site());
      await writeEntry(cacheKey, site);
      return site;
    };
    if (cached) {
      const age = Date.now() - cached.cachedAt;
      if (age < freshMs) return structuredClone(cached.data);
      if (age <= freshMs + swrMs && ctx?.waitUntil) {
        ctx.waitUntil(refresh().catch(console.error));
        return structuredClone(cached.data);
      }
      try {
        return await refresh();
      } catch (error) {
        if (age <= retentionMs) {
          console.error("Site refresh failed, serving stale cache", error);
          return structuredClone(cached.data);
        }
        throw error;
      }
    }
    return refresh();
  }

  /**
   * @param {{ market: string, locale: string }} context
   * @param {{ waitUntil?: (promise: Promise<unknown>) => void }} [ctx]
   */
  async function getStorefront(context, ctx) {
    const cacheKey = `${await getPrefix()}/storefront/${encodeURIComponent(context.market)}/${encodeURIComponent(context.locale)}`;
    const cached = await readEntry(cacheKey);
    const refresh = async () => {
      const result = await options.client.storefront(
        context,
        cached?.etag || null,
      );
      const { response } = result;
      if (response.status === 304 && cached) {
        await writeEntry(cacheKey, cached.data, cached.etag);
        return structuredClone(cached.data);
      }
      if (!response.ok) {
        /** @type {Error & { status?: number, response?: Response }} */
        const error = new Error(`Site API returned ${response.status}`);
        error.status = response.status;
        error.response = response;
        throw error;
      }
      const data = await response.json();
      await writeEntry(cacheKey, data, response.headers.get("ETag"));
      return structuredClone(data);
    };
    if (cached) {
      const age = Date.now() - cached.cachedAt;
      if (age < freshMs) return structuredClone(cached.data);
      if (age <= freshMs + swrMs && ctx?.waitUntil) {
        ctx.waitUntil(refresh().catch(console.error));
        return structuredClone(cached.data);
      }
      try {
        return await refresh();
      } catch (error) {
        if (age <= retentionMs) {
          console.error("Storefront refresh failed, serving stale cache", error);
          return structuredClone(cached.data);
        }
        throw error;
      }
    }
    return refresh();
  }

  return { getSite, getStorefront };
}
