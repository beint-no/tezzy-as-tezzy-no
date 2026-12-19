import { ReaiSiteClient } from "../reai/client/index.mjs";
import { verifyTurnstileToken } from "../reai/sdk/index.mjs";
import { renderCheckoutPage } from "./checkout-view.js";
import { storeContent } from "./store-content.js";
import { language, ui } from "./ui-copy.js";
import {
  renderCatalogFilters,
  renderCatalogTools,
} from "./catalog-filters.mjs";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const IDEMPOTENCY_KEY = /^[A-Za-z0-9._-]{8,128}$/;
const STATIC_ASSET_EXT =
  /\.(?:avif|css|ico|jpe?g|js|json|png|svg|txt|webp|woff2?|xml)$/i;
const ANALYTICS_KINDS = new Set([
  "page_view",
  "product_view",
  "add_to_cart",
  "remove_from_cart",
  "checkout_view",
]);
const INFORMATION_PAGES = {
  "/pages/about": "about",
  "/pages/contact": "contact",
  "/pages/shipping": "shipping",
  "/pages/faq": "faq",
  "/policies/returns": "returns",
  "/policies/privacy": "privacy",
  "/policies/terms": "terms",
};
const CACHE_FRESH_MS = 60_000;
const CACHE_SWR_MS = 300_000;
const CACHE_RETENTION_S = 86_400;
const CACHE_RETENTION_MS = 86_400_000;

const SECURITY_HEADERS = {
  "x-content-type-options": "nosniff",
  "content-security-policy":
    "default-src 'none'; style-src 'self'; font-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self' https: data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
};

function escapeHtml(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character],
  );
}

function escapeXml(value) {
  return escapeHtml(value).replaceAll("&#39;", "&apos;");
}

// A product on remote stock carries this sentence in its description
// ("Varen er på fjernlager. Lengre leveringstid kan forekomme.").
const remoteStockLine =
  /(<p>\s*(<em>)?\s*)?Varen er på fjernlager\.?(\s*Lengre leveringstid kan forekomme\.?)?(\s*(<\/em>)?\s*<\/p>)?/i;

function onRemoteStock(product) {
  return remoteStockLine.test(product.descriptionHtml || product.description || "");
}

// The product without the remote-stock sentence, which the stock badge shows.
// Search and share text without the internal remote-stock sentence.
// Text for the meta description and Google. An SEO text that is only the
// product name says nothing, so fall back to the start of the description.
function summaryText(product) {
  const seo = String(product.seoDescription || "").replace(remoteStockLine, "").trim();
  if (seo.length >= 50 && seo.toLowerCase() !== String(product.title || "").toLowerCase()) return seo;
  const text = String(product.description || "")
    .replace(remoteStockLine, "")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length <= 160) return text || seo;
  const cut = text.slice(0, 160);
  const sentence = cut.lastIndexOf(". ");
  return sentence >= 60 ? cut.slice(0, sentence + 1) : `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

function withoutRemoteStockLine(product) {
  return {
    ...product,
    descriptionHtml: product.descriptionHtml?.replace(remoteStockLine, ""),
    description: product.description?.replace(remoteStockLine, "").trim(),
  };
}

// A "Fullt produktnavn: …" paragraph in a description is shown apart, in
// small grey text under a line, so short titles can keep the full name.
const fullNameLine = /(?:<br\s*\/?>\s*)*<p>\s*(Fullt produktnavn|Full product name):\s*([^<]*)<\/p>/i;
function withFullNameNote(product) {
  if (!product.descriptionHtml) return product;
  return {
    ...product,
    descriptionHtml: product.descriptionHtml.replace(
      fullNameLine,
      (_, label, name) => `<p class="full-name"><span>${label}</span> ${name.trim()}</p>`,
    ),
  };
}

// "På lager", "På fjernlager" or "Utsolgt" above the description.
function stockBadge(product, soldOut, t) {
  if (soldOut) return "";
  const [kind, text] = onRemoteStock(product)
    ? ["remote", t.remoteStock]
    : ["in", t.inStock];
  return `<p class="stock-badge stock-${kind}"><span aria-hidden="true"></span>${escapeHtml(text)}</p>`;
}

// Delivery estimate and short reassurances under the stock badge.
// A plain e-mail link for questions, with the product name as the subject.
function askUs(product, store, t) {
  const email = (store.content || storeContent).contactEmail;
  if (!email) return "";
  const href = `mailto:${email}?subject=${encodeURIComponent(`${t.askUsSubject} ${product.title}`)}`;
  return `<p class="ask-us">${escapeHtml(t.askUsQuestion)} <a href="${escapeHtml(href)}">${escapeHtml(email)}</a></p>`;
}

// Remote-stock products are ordered from the supplier after the sale, so
// they get their own, longer estimate.
function handlingDaysFor(product, policy) {
  return onRemoteStock(product) ? policy?.remoteHandlingDays : policy?.handlingDays;
}

function productAssurances(product, soldOut, store, t) {
  const config = store.content || storeContent;
  const days = handlingDaysFor(product, config.offerPolicies);
  const label = onRemoteStock(product) ? t.shipsUsuallyWithin : t.shipsWithin;
  const delivery = Array.isArray(days)
    ? `<p class="delivery-estimate"><span aria-hidden="true">🚚</span> ${escapeHtml(label.replace("{days}", days[0] === days[1] ? String(days[0]) : `${days[0]}–${days[1]}`))}</p>`
    : "";
  const items = config[language(store.locale)]?.productAssurances || [];
  const list = items.length
    ? `<ul class="assurances">${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`
    : "";
  return { delivery, list };
}

function descriptionHtml(item) {
  if (item.descriptionHtml)
    return `<div class="rich-description">${item.descriptionHtml}</div>`;
  return item.description
    ? `<p class="lead">${escapeHtml(item.description)}</p>`
    : "";
}

function imageUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

function price(value, currency, locale) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "";
  try {
    const digits = Number.isInteger(amount) ? 0 : 2;
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

function productPrice(product, store) {
  const prices = (product.variants || [])
    .map((variant) => Number(variant.price))
    .filter(Number.isFinite);
  if (!prices.length) return "";
  const prefix = new Set(prices).size > 1 ? ui(store.locale).from : "";
  return `${prefix}${price(Math.min(...prices), store.currency, store.locale)}`;
}

function picture(
  product,
  {
    className = "",
    eager = false,
    sizes = "(max-width: 600px) 100vw, (max-width: 1024px) 50vw, 25vw",
    decorative = false,
  } = {},
) {
  const first = product.images?.[0];
  const src = imageUrl(first?.url);
  if (!src)
    return `<div class="image-placeholder ${className}" aria-hidden="true"><span>✳</span></div>`;
  const dimensions =
    Number.isFinite(first.width) && Number.isFinite(first.height)
      ? ` width="${first.width}" height="${first.height}"`
      : "";
  const renditions = (first.renditions || []).filter(
    (image) => imageUrl(image.url) && image.width > 0,
  );
  // Offer the original too, so large and high-density screens are not stuck
  // with a smaller copy than the merchant uploaded.
  const largest = Math.max(0, ...renditions.map((image) => image.width));
  if (renditions.length && Number.isFinite(first.width) && first.width > largest)
    renditions.push({ url: first.url, width: first.width });
  const responsive = renditions.length
    ? ` srcset="${renditions.map((image) => `${escapeHtml(imageUrl(image.url))} ${image.width}w`).join(", ")}" sizes="${escapeHtml(sizes)}"`
    : "";
  const loading = eager
    ? 'loading="eager" fetchpriority="high"'
    : 'loading="lazy" decoding="async"';
  return `<img class="${className}" src="${escapeHtml(src)}"${dimensions}${responsive} alt="${decorative ? "" : escapeHtml(first.alt || product.title)}"${decorative ? ' aria-hidden="true"' : ""} ${loading}>`;
}

// The first few bullet points of a product's description, shown on product
// cards in the catalog's list view (search results) for a quick overview.
// The description is sanitized HTML, so stripping its tags leaves safe text.
function keyPoints(product, max = 4) {
  const list = (product.descriptionHtml || "").match(/<ul[^>]*>([\s\S]*?)<\/ul>/i)?.[1] || "";
  const points = [...list.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)]
    .map((match) => match[1].replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .slice(0, max);
  return points.length
    ? `<ul class="card-points">${points.map((point) => `<li>${point}</li>`).join("")}</ul>`
    : "";
}

// Search results list phones and PCs first, then watches and the rest, and
// accessories last, so "iPhone 18 Pro" shows the phone above its cases.
const SEARCH_RANK = { mobil: 0, "data-pc": 0, tilbehor: 2 };
function searchRank(store, product) {
  const ranks = (store.collections || [])
    .filter((collection) =>
      (collection.products || []).some((entry) => entry.id === product.id),
    )
    .map((collection) => SEARCH_RANK[collection.handle] ?? 1);
  return ranks.length ? Math.min(...ranks) : 1;
}

// Compact product list for search suggestions, the empty cart, recently
// viewed and the not-found page. Variant texts stay separate so a search for
// colour and size only matches when one variant has both.
function searchIndex(store) {
  return {
    currency: store.currency,
    locale: store.locale,
    products: (store.products || []).map((product) => {
      const variants = product.variants || [];
      const prices = variants.map((variant) => Number(variant.price)).filter(Number.isFinite);
      const image = product.images?.[0];
      const small = image?.renditions?.find((rendition) => rendition.width >= 300)?.url || image?.url;
      return {
        handle: product.handle,
        title: product.title,
        brand: product.brand || "",
        price: prices.length ? Math.min(...prices) : null,
        from: new Set(prices).size > 1,
        image: imageUrl(small),
        rank: searchRank(store, product),
        text: [product.title, product.brand, product.modelName, product.productType].filter(Boolean).join(" ").toLowerCase(),
        variants: variants.map((variant) => [variant.sku, ...(variant.options || []).map((option) => option.value)].filter(Boolean).join(" ").toLowerCase()),
      };
    }),
  };
}

// Colour dots on product cards for products sold in two or more colours.
// Each dot is a button carrying that colour's photo and first variant for
// sale; store.js swaps the card photo on hover (mouse) or tap (touch).
// The colours themselves live in styles.css ([data-swatch="..."]), since the
// security policy allows no inline styles. A two-tone name ("Sølv/grønn")
// gets one dot with both halves.
function imageSources(image) {
  const src = imageUrl(image?.url);
  if (!src) return null;
  const renditions = (image.renditions || []).filter((item) => imageUrl(item.url) && item.width > 0);
  const largest = Math.max(0, ...renditions.map((item) => item.width));
  if (renditions.length && Number.isFinite(image.width) && image.width > largest)
    renditions.push({ url: image.url, width: image.width });
  return {
    src,
    srcset: renditions.map((item) => `${imageUrl(item.url)} ${item.width}w`).join(", "),
  };
}

function colourDots(product, t) {
  const colours = new Map();
  const variants = product.variants || [];
  // Leave out colours where every variant is sold out, unless all are.
  const forSale = variants.some((variant) => !variant.outOfStock);
  for (const variant of variants) {
    if (forSale && variant.outOfStock) continue;
    const value = (variant.options || []).find((option) => COLOUR_OPTION.test(option.name || ""))?.value;
    if (value && !colours.has(value)) colours.set(value, variant);
  }
  if (colours.size < 2) return "";
  const entries = [...colours];
  const shown = entries.slice(0, 5);
  const dot = ([colour, variant]) => {
    const parts = colour.split("/").map((part) => normaliseColour(part)).filter(Boolean);
    const index = colourImageIndex(product.images || [], variant);
    const image = index >= 0 ? imageSources(product.images[index]) : null;
    return `<button type="button" class="colour-dot" data-swatch="${escapeHtml(parts[0] || "")}"${parts[1] ? ` data-swatch-2="${escapeHtml(parts[1])}"` : ""} data-variant="${escapeHtml(variant.id)}"${image ? ` data-image-src="${escapeHtml(image.src)}"${image.srcset ? ` data-image-srcset="${escapeHtml(image.srcset)}"` : ""}` : ""} aria-pressed="false" aria-label="${escapeHtml(colour)}" title="${escapeHtml(colour)}"></button>`;
  };
  const more = entries.length > shown.length ? `<span class="colour-more" aria-hidden="true">+${entries.length - shown.length}</span>` : "";
  return `<div class="colour-dots" role="group" aria-label="${escapeHtml(t.colours)}">${shown.map(dot).join("")}${more}</div>`;
}

// Order products went on sale (0 = newest) and whether one is still new,
// from productsAdded in store-content.js.
function addedRank(store, product) {
  const list = (store.content || storeContent).productsAdded || [];
  const index = list.findIndex(([handle]) => handle === product.handle);
  return index < 0 ? list.length : index;
}
function isNewProduct(store, product, now = Date.now()) {
  const config = store.content || storeContent;
  const date = (config.productsAdded || []).find(([handle]) => handle === product.handle)?.[1];
  const days = Number(config.newBadgeDays) || 0;
  const time = date ? Date.parse(`${date}T00:00:00Z`) : NaN;
  return Number.isFinite(time) && days > 0 && now - time < days * 86400000;
}

// Product cards are two to a row on phones and four on wide screens, so ask
// for photos at that width instead of the full screen width.
const CARD_IMAGE_SIZES = "(max-width: 600px) 50vw, (max-width: 1024px) 33vw, 300px";

function card(product, store) {
  const href = `/products/${encodeURIComponent(product.handle)}`;
  const t = ui(store.locale);
  const variants = product.variants || [];
  const action =
    variants.length === 1
      ? `<form data-add-to-cart>
        <input type="hidden" name="variantId" value="${escapeHtml(variants[0].id)}">
        <input type="hidden" name="quantity" value="1">
        <button class="button" type="submit"${variants[0].outOfStock ? " disabled" : ""}>${variants[0].outOfStock ? t.outOfStock : t.addToCart}</button>
        <p data-add-message role="status"></p>
      </form>`
      : variants.length > 1
        ? variants.every((variant) => variant.outOfStock)
          ? `<button class="button" disabled>${t.outOfStock}</button>`
          : `<a class="button" href="${href}">${t.chooseVariant}</a>`
        : "";
  const cheapest = variants.reduce(
    (a, b) => (Number(a.price) <= Number(b.price) ? a : b),
    variants[0],
  );
  const onSale = Number(cheapest?.compareAtPrice) > Number(cheapest?.price);
  const reference = onSale
    ? ` <s class="reference-price">${escapeHtml(price(cheapest.compareAtPrice, store.currency, store.locale))}</s>`
    : "";
  // "Spar 600 kr" over the price when the cheapest variant has a before price.
  const save = onSale
    ? `<span class="save-tag">${escapeHtml(t.save)} ${escapeHtml(price(Number(cheapest.compareAtPrice) - Number(cheapest.price), store.currency, store.locale))}</span>`
    : "";
  const soldOut = variants.length > 0 && variants.every((variant) => variant.outOfStock);
  const stock = soldOut
    ? `<p class="card-stock is-out">${escapeHtml(t.outOfStock)}</p>`
    : `<p class="card-stock${onRemoteStock(product) ? " is-remote" : ""}"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><path d="M2.5 8.5 6.3 12 13.5 4.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>${escapeHtml(onRemoteStock(product) ? t.remoteStock : t.inStock)}</p>`;
  // The next product photo (another colour or angle) shows on hover. It is
  // decorative: the link and the first photo already name the product.
  const second = product.images?.[1];
  const hoverImage =
    imageUrl(second?.url) && imageUrl(product.images?.[0]?.url)
      ? picture({ ...product, images: [second] }, { className: "product-image-hover", decorative: true, sizes: CARD_IMAGE_SIZES })
      : "";
  const fresh = isNewProduct(store, product);
  return `<article class="product-card" data-product-id="${escapeHtml(product.id)}" data-search-rank="${searchRank(store, product)}" data-added-rank="${addedRank(store, product)}">
    <a class="product-image${hoverImage ? " has-hover-image" : ""}" href="${href}" aria-label="${escapeHtml(product.title)}">${fresh ? `<span class="new-badge">${escapeHtml(t.newBadge)}</span>` : ""}${picture(product, { sizes: CARD_IMAGE_SIZES })}${hoverImage}</a>
    <div class="product-meta"><h3><a href="${href}">${escapeHtml(product.title)}</a></h3></div>
    ${colourDots(product, t)}
    ${keyPoints(product, 3) || `<ul class="card-points"></ul>`}
    <div class="card-price">${save}<span class="price-tag" data-product-price>${escapeHtml(productPrice(product, store))}${reference}</span></div>
    ${stock}
    <div class="product-actions">${action || `<a class="text-link" href="${href}">${t.viewProduct} <span aria-hidden="true">↗</span></a>`}</div>
  </article>`;
}

// The category's colour (store-content categoryTones) as a " tone-…" class,
// or "" when the category has none.
function toneClass(store, handle) {
  const tone = (store.content || storeContent).categoryTones?.[handle];
  return /^[a-z-]+$/.test(tone || "") ? ` tone-${tone}` : "";
}

function newsletter(site, store) {
  const config = store.content || storeContent;
  if (config.newsletterEnabled === false || !site) return "";
  const t = ui(store.locale);
  return `<div class="footer-newsletter"><h2 id="newsletter-title">${t.newsletterTitle}</h2><p>${t.newsletterShort}</p><form data-newsletter aria-labelledby="newsletter-title"><label class="visually-hidden" for="newsletter-email">${t.email}</label><div class="newsletter-fields"><input id="newsletter-email" name="email" type="email" autocomplete="email" maxlength="254" required placeholder="${t.emailPlaceholder}"><button class="button" type="submit">${t.subscribe}</button></div><label class="newsletter-consent"><input type="checkbox" name="consent" required><span>${t.newsletterConsentShort} ${escapeHtml(site.name || config.legalName)}. <a href="/policies/privacy">${t.privacy}</a></span></label><label class="newsletter-trap" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label><p data-newsletter-status role="status"></p></form></div>`;
}

const socialIcons = {
  tiktok: {
    label: "TikTok",
    path: "M16.6 3c.3 2.2 1.7 3.8 4 4v3.1c-1.5.1-2.8-.4-4-1.2v6.3c0 3.6-2.6 5.8-5.6 5.8a5.6 5.6 0 0 1-1-11.1v3.2a2.5 2.5 0 1 0 1.8 2.4V3h4.8Z",
  },
  instagram: {
    label: "Instagram",
    path: "M7.5 2.5h9a5 5 0 0 1 5 5v9a5 5 0 0 1-5 5h-9a5 5 0 0 1-5-5v-9a5 5 0 0 1 5-5Zm0 2a3 3 0 0 0-3 3v9a3 3 0 0 0 3 3h9a3 3 0 0 0 3-3v-9a3 3 0 0 0-3-3h-9ZM12 7.3a4.7 4.7 0 1 1 0 9.4 4.7 4.7 0 0 1 0-9.4Zm0 2a2.7 2.7 0 1 0 0 5.4 2.7 2.7 0 0 0 0-5.4Zm5-3.1a1.1 1.1 0 1 1 0 2.2 1.1 1.1 0 0 1 0-2.2Z",
  },
  facebook: {
    label: "Facebook",
    path: "M13.5 21.5v-8h2.7l.4-3.2h-3.1V8.3c0-.9.3-1.5 1.6-1.5h1.6V4a22 22 0 0 0-2.4-.1c-2.4 0-4 1.4-4 4.1v2.3H7.6v3.2h2.7v8h3.2Z",
  },
};

// "Follow us" icon row in the footer, from store-content socialLinks.
function footerSocial(store) {
  const config = store.content || storeContent;
  const heading = config[language(store.locale)]?.social?.heading;
  const links = Object.entries(config.socialLinks || {})
    .filter(([name, url]) => socialIcons[name] && /^https:\/\//.test(url || ""))
    .map(([name, url]) => `<a class="social-icon" href="${escapeHtml(url)}" target="_blank" rel="noopener external" data-network="${name}" aria-label="${socialIcons[name].label}" title="${socialIcons[name].label}"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="${socialIcons[name].path}" fill="currentColor" fill-rule="evenodd"/></svg></a>`)
    .join("");
  if (!links || !heading) return "";
  return `<div class="footer-social"><h2>${escapeHtml(heading)}</h2><div class="footer-social-links">${links}</div></div>`;
}

function cartContents(store) {
  const t = ui(store.locale);
  return `<div data-cart-items><p>${t.loadingCart}</p></div><div class="cart-checkout-bar"><p data-cart-total class="cart-total"></p><button class="button" type="button" data-start-checkout disabled>${t.checkout}</button><p class="cart-note">${t.cartNote}</p></div><p data-checkout-error role="alert" tabindex="-1" hidden></p>`;
}

function defaultSiteMarket(site) {
  return (
    site?.markets?.find((entry) => entry.default) || site?.markets?.[0] || null
  );
}

function canonicalHref(site, store, pagePath, marketHandle, locale) {
  const origin = store?.origin;
  if (!origin) return "";
  const basePath = store?.basePath || "";
  const normalizedPath = pagePath || "/";
  const def = defaultSiteMarket(site);
  const isDefault =
    !def || (marketHandle === def.handle && locale === def.defaultLocale);
  if (isDefault || !marketHandle || !locale) {
    return `${origin}${basePath}${normalizedPath}`;
  }
  return `${origin}${basePath}${normalizedPath}?market=${encodeURIComponent(marketHandle)}&locale=${encodeURIComponent(locale)}`;
}

function alternateLinks(site, store, pagePath) {
  if (!store?.origin || !site?.markets?.length) return "";
  const pairs = [];
  const seenLocales = new Set();
  for (const market of site.markets) {
    for (const loc of market.locales || [market.defaultLocale]) {
      if (!loc || seenLocales.has(loc)) continue;
      seenLocales.add(loc);
      pairs.push({
        hreflang: loc,
        href: canonicalHref(site, store, pagePath, market.handle, loc),
      });
    }
  }
  if (pairs.length <= 1) return "";
  const def = defaultSiteMarket(site);
  const xDefault = canonicalHref(
    site,
    store,
    pagePath,
    def?.handle,
    def?.defaultLocale,
  );
  return [
    ...pairs.map(
      ({ hreflang, href }) =>
        `<link rel="alternate" hreflang="${escapeHtml(hreflang)}" href="${escapeHtml(href)}">`,
    ),
    `<link rel="alternate" hreflang="x-default" href="${escapeHtml(xDefault)}">`,
  ].join("\n  ");
}

function offerPolicyJsonLd(store, product) {
  const policy = (store.content || storeContent).offerPolicies;
  const handlingDays = handlingDaysFor(product, policy);
  if (!policy?.country) return {};
  const days = ([min, max]) => ({
    "@type": "QuantitativeValue",
    minValue: min,
    maxValue: max,
    unitCode: "DAY",
  });
  return {
    ...(Number.isFinite(policy.shippingRate)
      ? {
          shippingDetails: {
            "@type": "OfferShippingDetails",
            shippingRate: {
              "@type": "MonetaryAmount",
              value: policy.shippingRate,
              currency: store.currency,
            },
            shippingDestination: {
              "@type": "DefinedRegion",
              addressCountry: policy.country,
            },
            ...(handlingDays && policy.transitDays
              ? {
                  deliveryTime: {
                    "@type": "ShippingDeliveryTime",
                    handlingTime: days(handlingDays),
                    transitTime: days(policy.transitDays),
                  },
                }
              : {}),
          },
        }
      : {}),
    ...(Number.isFinite(policy.returnDays)
      ? {
          hasMerchantReturnPolicy: {
            "@type": "MerchantReturnPolicy",
            applicableCountry: policy.country,
            returnPolicyCategory:
              "https://schema.org/MerchantReturnFiniteReturnWindow",
            merchantReturnDays: policy.returnDays,
            returnMethod: "https://schema.org/ReturnByMail",
            returnFees: "https://schema.org/ReturnFeesCustomerResponsibility",
          },
        }
      : {}),
  };
}

// Google reads these: one Product, or for several variants a ProductGroup
// whose variants carry their own colour, size, image, price and stock.
// The product's main category (mobil, data/PC or tilbehør), for breadcrumbs.
function mainCollectionOf(store, product) {
  return (store.collections || []).find(
    (collection) =>
      collection.handle in SEARCH_RANK &&
      (collection.products || []).some((entry) => entry.id === product.id),
  );
}
const SIZE_OPTION = /^(lagring|lagringsplass|størrelse|storage|size|minne|kapasitet|capacity)$/i;
function productJsonLd(site, store, product, canonicalUrl) {
  const policies = offerPolicyJsonLd(store, product);
  const variants = product.variants || [];
  const images = (product.images || [])
    .map((image) => imageUrl(image.url))
    .filter(Boolean);
  const description = summaryText(product).replace(/<[^>]*>/g, "").trim();
  const brand = product.brand ? { brand: { "@type": "Brand", name: product.brand } } : {};
  const offerFor = (variant) => {
    const amount = Number(variant.price);
    if (!Number.isFinite(amount)) return null;
    const offerUrl = canonicalUrl
      ? `${canonicalUrl}${canonicalUrl.includes("?") ? "&" : "?"}variant=${encodeURIComponent(variant.id)}`
      : undefined;
    return {
      "@type": "Offer",
      price: amount,
      priceCurrency: store.currency,
      itemCondition: "https://schema.org/NewCondition",
      ...(variant.sku ? { sku: variant.sku } : {}),
      ...(offerUrl ? { url: offerUrl } : {}),
      ...(typeof variant.outOfStock === "boolean"
        ? {
            availability: variant.outOfStock
              ? "https://schema.org/OutOfStock"
              : "https://schema.org/InStock",
          }
        : {}),
      ...policies,
    };
  };
  const optionOf = (variant, pattern) =>
    (variant.options || []).find((option) => pattern.test(option.name || ""))?.value;
  let schema;
  if (variants.length > 1) {
    const hasColour = variants.some((variant) => optionOf(variant, COLOUR_OPTION));
    const hasSize = variants.some((variant) => optionOf(variant, SIZE_OPTION));
    const hasVariant = variants
      .map((variant) => {
        const offer = offerFor(variant);
        if (!offer) return null;
        const colour = optionOf(variant, COLOUR_OPTION);
        const size = optionOf(variant, SIZE_OPTION);
        const label = (variant.options || []).map((option) => option.value).filter(Boolean).join(", ");
        const imageIndex = colourImageIndex(product.images || [], variant);
        const image = imageUrl(product.images?.[imageIndex >= 0 ? imageIndex : 0]?.url);
        return {
          "@type": "Product",
          name: label ? `${product.title} – ${label}` : product.title,
          ...(description ? { description } : {}),
          ...(image ? { image } : {}),
          ...(variant.sku ? { sku: variant.sku } : {}),
          ...(colour ? { color: colour } : {}),
          ...(size ? { size } : {}),
          offers: offer,
        };
      })
      .filter(Boolean);
    schema = {
      "@context": "https://schema.org",
      "@type": "ProductGroup",
      name: product.title,
      productGroupID: product.handle || product.id,
      ...(canonicalUrl ? { url: canonicalUrl } : {}),
      ...(description ? { description } : {}),
      ...(images.length ? { image: images } : {}),
      ...brand,
      ...(hasColour || hasSize
        ? {
            variesBy: [
              ...(hasColour ? ["https://schema.org/color"] : []),
              ...(hasSize ? ["https://schema.org/size"] : []),
            ],
          }
        : {}),
      hasVariant,
    };
  } else {
    const offer = variants[0] ? offerFor(variants[0]) : null;
    schema = {
      "@context": "https://schema.org",
      "@type": "Product",
      name: product.title,
      ...(canonicalUrl ? { url: canonicalUrl } : {}),
      ...(description ? { description } : {}),
      ...(images.length ? { image: images } : {}),
      ...brand,
      ...(variants[0]?.sku ? { sku: variants[0].sku } : {}),
      ...(offer ? { offers: offer } : {}),
    };
  }
  const scripts = [schema];
  // Breadcrumb: home › main category (mobil, data/PC or tilbehør) › product.
  if (canonicalUrl) {
    const origin = new URL(canonicalUrl).origin;
    const main = mainCollectionOf(store, product);
    scripts.push({
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { name: store.name || site?.name || "Tezzy", item: `${origin}/` },
        ...(main
          ? [{ name: main.title, item: `${origin}/collections/${encodeURIComponent(main.handle)}` }]
          : []),
        { name: product.title, item: canonicalUrl },
      ].map((entry, index) => ({ "@type": "ListItem", position: index + 1, ...entry })),
    });
  }
  return scripts
    .map(
      (data) =>
        `<script type="application/ld+json">${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>`,
    )
    .join("");
}

function page(site, store, title, body, status = 200, options = {}) {
  const {
    cacheable = true,
    ogType = "website",
    ogImage = null,
    jsonLd = "",
    includeCatalogFilters = false,
    includeCatalogContext = false,
    tone = "",
  } = options;
  const config = store.content || storeContent;
  const resolvedLocale = store?.locale || "nb";
  const t = ui(resolvedLocale);
  const content = config[language(resolvedLocale)];
  const name = site?.name || config.legalName || "Storefront";
  const legalName = config.legalName || name;
  const menuCollections = (store?.collections || [])
    .map(
      (collection) =>
        `<a href="/collections/${encodeURIComponent(collection.handle)}">${escapeHtml(collection.title)}</a>`,
    )
    .join("");
  const contact = config.contactEmail
    ? `<a href="mailto:${escapeHtml(config.contactEmail)}">${escapeHtml(config.contactEmail)}</a>`
    : `<a href="/pages/contact">${t.contact}</a>`;
  const wordmark = config.logo?.src
    ? `<a class="wordmark wordmark-logo" href="/"><img src="${escapeHtml(config.logo.src)}" alt="${escapeHtml(name)}" width="${Number(config.logo.width) || 160}" height="${Number(config.logo.height) || 80}"></a>`
    : `<a class="wordmark" href="/"><img src="/storefront-mark.svg" alt="" width="38" height="38">${escapeHtml(name)}</a>`;
  const markets = site?.markets || [];
  const contextHref = (href) => {
    const target = new URL(
      href.replaceAll("&amp;", "&"),
      "https://store.invalid",
    );
    if (store.basePath) target.pathname = store.basePath + target.pathname;
    if (STATIC_ASSET_EXT.test(target.pathname))
      return escapeHtml(target.pathname);
    if (store.marketHandle && !target.searchParams.has("market"))
      target.searchParams.set("market", store.marketHandle);
    if (store.locale && !target.searchParams.has("locale"))
      target.searchParams.set("locale", store.locale);
    return escapeHtml(target.pathname + target.search + target.hash);
  };
  const languages = markets.flatMap((market) =>
    (market.locales || [market.defaultLocale]).map(
      (locale) =>
        `<a data-language-link href="${escapeHtml(`${store.pagePath || "/"}?market=${encodeURIComponent(market.handle)}&locale=${encodeURIComponent(locale)}`)}"${market.handle === store.marketHandle && locale === store.locale ? ' aria-current="true"' : ""}>${escapeHtml(locale.toUpperCase())} · ${escapeHtml(market.name || market.handle)} · ${escapeHtml(market.currency)}</a>`,
    ),
  );
  const languageMenu =
    languages.length > 1
      ? `<details class="language-menu"><summary>${escapeHtml(String(store.locale).toUpperCase())} · ${escapeHtml(store.currency)}</summary><div>${languages.join("")}</div></details>`
      : "";
  const description = store.metaDescription || `${t.meta} ${name}.`;
  const pageTitle = `${title} · ${name}`;
  const canonical =
    status === 200 && cacheable
      ? canonicalHref(
          site,
          store,
          store.pagePath || "/",
          store.marketHandle,
          store.locale,
        )
      : "";
  const alternates =
    status === 200 && cacheable
      ? alternateLinks(site, store, store.pagePath || "/")
      : "";
  const resolvedOgImage =
    ogImage ||
    (store?.origin
      ? `${store.origin}${store.basePath || ""}/og-image.jpg`
      : null);
  const seoHead = [
    canonical ? `<link rel="canonical" href="${escapeHtml(canonical)}">` : "",
    alternates,
    status === 200
      ? `<meta property="og:type" content="${escapeHtml(ogType)}">`
      : "",
    status === 200
      ? `<meta property="og:site_name" content="${escapeHtml(name)}">`
      : "",
    status === 200
      ? `<meta property="og:title" content="${escapeHtml(pageTitle)}">`
      : "",
    status === 200
      ? `<meta property="og:description" content="${escapeHtml(description)}">`
      : "",
    canonical
      ? `<meta property="og:url" content="${escapeHtml(canonical)}">`
      : "",
    status === 200 && resolvedOgImage
      ? `<meta property="og:image" content="${escapeHtml(resolvedOgImage)}">`
      : "",
    // The default share image is a known 1200×630 JPG; giving its size lets
    // Facebook and Messenger show it the first time a link is shared.
    status === 200 && resolvedOgImage && !ogImage
      ? `<meta property="og:image:type" content="image/jpeg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="${escapeHtml(name)}">`
      : "",
    status === 200 && store?.locale
      ? `<meta property="og:locale" content="${escapeHtml(String(store.locale).replace("-", "_"))}">`
      : "",
    status === 200 && resolvedOgImage
      ? `<meta name="twitter:card" content="summary_large_image">`
      : "",
    jsonLd,
  ]
    .filter(Boolean)
    .join("\n  ");
  const scripts = [
    `<script src="/store.js" type="module"></script>`,
    includeCatalogContext || includeCatalogFilters
      ? `<script src="/assets/catalog-context.js" type="module"></script>`
      : "",
    includeCatalogFilters
      ? `<script src="/assets/catalog-filters.js" type="module"></script>`
      : "",
  ]
    .filter(Boolean)
    .join("");
  const document = `<!doctype html>
<html lang="${escapeHtml(resolvedLocale)}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="${escapeHtml(description)}">${(store.content || storeContent).googleSiteVerification ? `
  <meta name="google-site-verification" content="${escapeHtml((store.content || storeContent).googleSiteVerification)}">` : ""}
  <meta name="theme-color" content="#ffffff">
  <title>${escapeHtml(pageTitle)}</title>
  ${seoHead}
  <link rel="icon" href="/storefront-mark.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/styles.css">
</head>
<body${tone ? ` class="${escapeHtml(tone.trim())}"` : ""} data-store-base="${escapeHtml(store.basePath || "")}" data-store-market="${escapeHtml(store.marketHandle || "")}" data-store-locale="${escapeHtml(store.locale || "")}">
  <a class="skip-link" href="#main">${t.skip}</a>
  <div class="announcement">${escapeHtml(content.tagline)}</div>
  <header class="site-header shell">
    <div class="header-start"><button type="button" class="menu-button" data-open-menu aria-haspopup="dialog" aria-controls="site-menu" aria-expanded="false"><span class="menu-icon" aria-hidden="true"><span></span><span></span><span></span></span><span>${t.menu}</span></button>${wordmark}</div><form class="header-search" action="/collections/all" method="get" role="search"><label class="visually-hidden" for="header-search-input">${t.searchLabel}</label><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="m20 20-4-4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><input id="header-search-input" type="search" name="q" placeholder="${t.searchPlaceholder}" autocomplete="off" enterkeyhint="search"><button type="submit">${t.searchButton}</button></form><div class="header-actions">${campaignLink(store)}${languageMenu}<a class="cart-link" data-open-cart href="/cart" aria-haspopup="dialog"><svg class="cart-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M3 4h2.2l2.1 10.2a1.5 1.5 0 0 0 1.5 1.2h8.6a1.5 1.5 0 0 0 1.5-1.1L20.5 8H6.1" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="9.5" cy="19.5" r="1.5" fill="currentColor"/><circle cx="17" cy="19.5" r="1.5" fill="currentColor"/></svg><span class="cart-label">${t.cart}</span> <span data-cart-count>0</span></a></div>
  </header>
  <main id="main">${body}</main>
  <footer class="site-footer"><div class="shell footer-grid">
    <div class="footer-brand">${wordmark}<p>${escapeHtml(content.aboutIntro)}</p>${footerSocial(store)}${newsletter(site, store)}</div>
    <details class="footer-links"><summary><h2>${t.help}</h2></summary><div><a href="/pages/contact">${t.contact}</a><a href="/pages/shipping">${t.shipping}</a><a href="/pages/faq">${t.faq}</a><a href="/policies/returns">${t.returns}</a>${config.withdrawalFormUrl ? `<a href="${escapeHtml(config.withdrawalFormUrl)}" download>${t.withdrawalForm}</a>` : ""}</div></details>
    <details class="footer-links"><summary><h2>${t.about}</h2></summary><div><a href="/pages/about">${t.ourStory}</a>${contact}<a href="/policies/privacy">${t.privacy}</a><a href="/policies/terms">${t.terms}</a></div></details>
  </div>${paymentBadges(config, t)}${deliveryBadges(config, t)}<div class="shell footer-bottom"><span>© ${new Date().getUTCFullYear()} ${escapeHtml(legalName)}${config.organizationNumber && !Array.isArray(config.companyDetailsPages) ? ` · ${escapeHtml(config.organizationNumber)}` : ""}</span><span>${t.poweredBy} <a href="https://reai.no" rel="external">ReAI</a></span></div></footer>
  <dialog class="menu-panel" id="site-menu" data-menu-dialog aria-labelledby="site-menu-title"><div class="menu-panel-inner"><div class="menu-panel-head"><h2 id="site-menu-title">${t.menu}</h2><button type="button" data-close-menu aria-label="${t.closeMenu}">×</button></div><nav aria-labelledby="site-menu-title">${store?.campaign ? `<a class="menu-campaign" href="/collections/${encodeURIComponent(store.campaign.handle)}"><span class="campaign-dot" aria-hidden="true"></span>${escapeHtml(store.campaign.title)}</a>` : ""}<a class="menu-link" href="/collections/all">${t.allProducts}</a><details class="menu-accordion" name="site-menu-section" open><summary>${t.collections}</summary><div>${menuCollections}<a href="/collections">${t.allCollections}</a></div></details><details class="menu-accordion" name="site-menu-section"><summary>${t.help}</summary><div><a href="/pages/contact">${t.contact}</a><a href="/pages/shipping">${t.shipping}</a><a href="/policies/returns">${t.returns}</a><a href="/pages/faq">${t.faq}</a><a href="/policies/terms">${t.terms}</a></div></details><a class="menu-link" href="/pages/about">${t.ourStory}</a></nav></div></dialog>
  ${site && store.pagePath !== "/cart" ? `<dialog class="cart-drawer" data-cart-dialog aria-labelledby="cart-drawer-title"><div class="drawer-heading"><h2 id="cart-drawer-title">${t.yourCart}</h2><button type="button" data-close-cart aria-label="${t.close}">×</button></div>${cartContents(store)}</dialog>` : ""}
  ${scripts}
</body>
</html>`;
  return new Response(
    document.replace(/(href|src)="(\/[^\"]*)"/g, (_match, attr, href) =>
      attr === "src"
        ? `src="${escapeHtml((store.basePath || "") + href)}"`
        : `href="${contextHref(href)}"`,
    ),
    {
      status,
      headers: {
        ...SECURITY_HEADERS,
        "content-type": "text/html; charset=utf-8",
        "content-language": resolvedLocale,
        "cache-control":
          status === 200 && cacheable
            ? "public, max-age=60, stale-while-revalidate=300"
            : "no-store",
      },
    },
  );
}

function home(site, store) {
  const config = store.content || storeContent;
  const t = ui(store.locale);
  const content = config[language(store.locale)];
  const collectionLinks = (store.collections || [])
    .slice(0, 4)
    .map((collection, index) => collectionTile(collection, index, store))
    .join("");
  const products = frontPageMix(store, 9);
  const heroOnly = config.heroCollections || [];
  const featured = heroProduct(store, config.heroSkipCollections || [], heroOnly);
  const featuredTone = heroOnly.map((handle) => toneClass(store, handle)).find(Boolean) || "";
  const featuredCard = featured
    ? `<a class="intro-showcase${featuredTone}" href="/products/${encodeURIComponent(featured.handle)}" aria-label="${escapeHtml(featured.title)}">
        <div class="intro-showcase-media">${picture(featured, { eager: true, sizes: "(max-width: 900px) 80vw, 360px" })}</div>
        <div class="intro-showcase-meta"><span>${escapeHtml(featured.brand || site?.name || "Tezzy")}</span><strong>${escapeHtml(featured.title)}</strong><span class="price-tag intro-price">${escapeHtml(productPrice(featured, store))}</span></div>
      </a>`
    : "";
  const brandLinks = content.brandLinks;
  const brands = brandLinks?.brands?.length
    ? `<section class="shell brand-section" aria-labelledby="brand-heading"><h2 id="brand-heading">${escapeHtml(brandLinks.heading)}</h2><ul class="brand-list">${brandLinks.brands
        .map(
          (brand) =>
            `<li><a href="/collections/${encodeURIComponent(brandLinks.collection)}?q=${encodeURIComponent(brand)}">${escapeHtml(brand)}</a></li>`,
        )
        .join("")}</ul></section>`
    : "";
  const isEn = language(store.locale) === "en";
  return page(
    site,
    store,
    t.homeTitle,
    `
    <section class="shell intro">
      <div class="intro-card${featuredCard ? " has-showcase" : ""}">
        <div class="intro-copy">
          ${content.heroEyebrow ? `<span class="eyebrow intro-eyebrow">${escapeHtml(content.heroEyebrow)}</span>` : ""}
          <h1>${escapeHtml(content.heroTitle)}</h1>
          <p>${escapeHtml(content.heroDescription)}</p>
          <div class="intro-actions">
            <a class="button" href="/collections/all">${t.allProducts} <span aria-hidden="true">→</span></a>
            ${brandLinks?.collection ? `<a class="button button-secondary" href="/collections/${encodeURIComponent(brandLinks.collection)}">${isEn ? "Browse phones" : "Se mobiler"}</a>` : ""}
          </div>
        </div>
        ${featuredCard}
      </div>
    </section>
    ${campaignSection(store)}
    <section class="shell value-strip" aria-label="${isEn ? "Store highlights" : "Fordeler"}">
      <div><strong>${isEn ? "Delivery across Norway" : "Levering over hele Norge"}</strong><span>${isEn ? "Shipping options shown at checkout" : "Fraktalternativer og pris vises i kassen"}</span></div>
      <div><strong>${isEn ? "Norwegian customer support" : "Norsk kundeservice"}</strong><a href="/pages/contact">${escapeHtml(config.contactEmail || t.contact)}</a></div>
      <div><strong>${isEn ? "Simple returns" : "Enkel retur"}</strong><a href="/policies/returns">${isEn ? "Read our returns guide" : "Les mer om retur og angrerett"}</a></div>
    </section>
    ${brands}
    ${collectionLinks ? `<section class="shell collection-section"><div class="section-heading"><h2>${t.exploreCollections}</h2><a class="text-link" href="/collections">${t.collections} ↗</a></div><div class="collection-grid">${collectionLinks}</div></section>` : ""}
    <section class="shell product-section" id="products"><div class="section-heading"><h2>${t.ourProducts}</h2><a class="text-link" href="/collections/all">${t.allProducts} ↗</a></div>
      ${products.length ? `<div class="product-grid">${products.map((product) => card(product, store)).join("")}</div>` : `<p class="empty-state">${t.emptyProducts}</p>`}
    </section>`,
  );
}

const hasImage = (product) => Boolean(imageUrl(product.images?.[0]?.url));

function shuffled(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// A different product with a picture on each render (pages are cached for a
// minute), skipping the listed collections when anything else is available.
function heroProduct(store, skipHandles, onlyHandles = []) {
  const only = new Set(
    (store.collections || [])
      .filter((collection) => onlyHandles.includes(collection.handle))
      .flatMap((collection) => (collection.products || []).map((entry) => entry.id)),
  );
  const skipped = new Set(
    (store.collections || [])
      .filter((collection) => skipHandles.includes(collection.handle))
      .flatMap((collection) => (collection.products || []).map((entry) => entry.id)),
  );
  const pictured = (store.products || []).filter(
    (product) => hasImage(product) && !/demo/i.test(product.title || ""),
  );
  const preferred = pictured.filter(
    (product) => !skipped.has(product.id) && (!only.size || only.has(product.id)),
  );
  const pool = preferred.length ? preferred : pictured;
  return pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
}

// Larger editions share their pictures with the base model (iPhone 18 Pro and
// Pro Max), so the home page shows only one product per model family.
const modelFamily = (product) =>
  (product.title || "")
    .trim()
    .toLowerCase()
    .replace(/\s*(\+|\s(max|plus))$/, "");

// Takes products in turn from each collection, so the home page shows a mix of
// categories instead of whatever was added last. Order changes on each render.
function frontPageMix(store, limit) {
  const queues = shuffled(store.collections || []).map((collection) =>
    shuffled(resolveCollectionProducts(store, collection).filter(hasImage)),
  );
  const picked = [];
  const seen = new Set();
  const families = new Set();
  const take = (product) => {
    if (seen.has(product.id) || families.has(modelFamily(product))) return false;
    seen.add(product.id);
    families.add(modelFamily(product));
    picked.push(product);
    return true;
  };
  while (picked.length < limit && queues.some((queue) => queue.length)) {
    for (const queue of queues) {
      while (queue.length && !take(queue.shift()));
      if (picked.length >= limit) break;
    }
  }
  // Products outside any collection fill the remaining places.
  for (const product of shuffled(store.products || [])) {
    if (picked.length >= limit) break;
    take(product);
  }
  return picked;
}

function collectionImage(collection, store) {
  const own = imageUrl(collection.imageUrl);
  if (own) return { src: own, fromProduct: false };
  // store-content tileProducts can pick which product pictures the tile.
  const chosen = (store.content || storeContent).tileProducts?.[collection.handle];
  const entries = collection.products || [];
  const ordered = chosen
    ? [...entries.filter((entry) => entry.handle === chosen), ...entries.filter((entry) => entry.handle !== chosen)]
    : entries;
  for (const { handle } of ordered) {
    const product = (store.products || []).find((item) => item.handle === handle);
    const src = imageUrl(product?.images?.[0]?.url);
    if (src) return { src, fromProduct: true };
  }
  return null;
}

function collectionTile(collection, index, store) {
  const image = collectionImage(collection, store);
  const imageClass = image
    ? image.fromProduct
      ? " has-product-image"
      : " has-image"
    : "";
  return `<a class="collection-tile collection-tile-${(index % 3) + 1}${imageClass}${toneClass(store, collection.handle)}" href="/collections/${encodeURIComponent(collection.handle)}">
    ${image ? `<img src="${escapeHtml(image.src)}" alt="" width="800" height="600" loading="lazy" decoding="async">` : ""}<strong>${escapeHtml(collection.title)}</strong><span aria-hidden="true">↗</span>
  </a>`;
}

function collectionsPage(site, store) {
  const t = ui(store.locale);
  const collections = store.collections || [];
  return page(
    site,
    store,
    t.collections,
    `<section class="shell inner-page">
    <a class="breadcrumb" href="/">${t.backStore}</a><span class="eyebrow">${t.collectionEyebrow}</span><h1>${t.collections}</h1>
    ${collections.length ? `<div class="collection-grid">${collections.map((collection, index) => collectionTile(collection, index, store)).join("")}</div>` : `<p class="empty-state">${t.noCollections}</p>`}
    <a class="text-link browse-all-link" href="/collections/all">${t.allProducts} ↗</a>
  </section>`,
  );
}

// Moves the campaign collection out of store.collections so it never shows in
// the normal category lists, and exposes it as store.campaign while it has
// products that are in the catalog.
function splitCampaign(store) {
  const handle = (store.content || storeContent).campaignCollection;
  if (!handle) return store;
  const all = store.collections || [];
  const campaign = all.find((collection) => collection.handle === handle);
  store.collections = all.filter((collection) => collection !== campaign);
  store.campaign =
    campaign && resolveCollectionProducts(store, campaign).length
      ? campaign
      : null;
  return store;
}

function campaignLink(store) {
  const campaign = store?.campaign;
  return campaign
    ? `<a class="campaign-link" href="/collections/${encodeURIComponent(campaign.handle)}"><span class="campaign-dot" aria-hidden="true"></span>${escapeHtml(campaign.title)}</a>`
    : "";
}

const PAYMENT_LOGOS = { vipps: "vipps", visa: "visa", mastercard: "mc", "apple pay": "applepay", "google pay": "googlepay" };
function paymentLogo(name) {
  const key = PAYMENT_LOGOS[String(name).toLowerCase()];
  return key ? `<img class="payment-logo" src="https://checkoutshopper-live.cdn.adyen.com/checkoutshopper/images/logos/${key}.svg" alt="" width="34" height="22" loading="lazy" decoding="async">` : "";
}

// Carrier logos carry their own name, so the image alt text is the label.
// Methods without a logo (pickup) get a small pin icon and their name.
function deliveryBadges(config, t) {
  const methods = Array.isArray(config.deliveryMethods) ? config.deliveryMethods : [];
  if (!methods.length) return "";
  const pin = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"><path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z" fill="currentColor"/></svg>';
  const badges = methods
    .map((method) =>
      method.logo
        ? `<li class="payment-badge delivery-badge"><img class="delivery-logo delivery-${escapeHtml(method.name.toLowerCase().replace(/[^a-z]+/g, "-"))}" src="${escapeHtml(method.logo)}" alt="${escapeHtml(method.name)}" width="${Number(method.width) || ""}" height="${Number(method.height) || ""}" loading="lazy" decoding="async"></li>`
        : `<li class="payment-badge delivery-badge delivery-pickup">${pin}${escapeHtml(method.name)}</li>`,
    )
    .join("");
  return `<div class="shell footer-payments footer-delivery"><span>${t.deliveryWith}</span><ul aria-label="${t.deliveryWith}">${badges}</ul></div>`;
}

function paymentBadges(config, t) {
  const methods = Array.isArray(config.paymentMethods) ? config.paymentMethods : [];
  if (!methods.length) return "";
  const badges = methods
    .map((name) => `<li class="payment-badge payment-${escapeHtml(name.toLowerCase().replace(/[^a-z]+/g, "-"))}">${escapeHtml(name)}${paymentLogo(name)}</li>`)
    .join("");
  return `<div class="shell footer-payments"><span>${t.securePayment}</span><ul aria-label="${t.securePayment}">${badges}</ul></div>`;
}

function campaignSection(store) {
  const campaign = store.campaign;
  if (!campaign) return "";
  const t = ui(store.locale);
  const href = `/collections/${encodeURIComponent(campaign.handle)}`;
  const products = resolveCollectionProducts(store, campaign);
  return `<section class="shell campaign-section" aria-labelledby="campaign-heading">
      <div class="campaign-heading"><div><span class="campaign-eyebrow">${escapeHtml(campaign.title)}</span><h2 id="campaign-heading">${campaign.description ? escapeHtml(campaign.description) : escapeHtml(t.campaignHeading)}</h2></div><a class="campaign-all" href="${href}">${escapeHtml(t.campaignSeeAll)} <span aria-hidden="true">→</span></a></div>
      <div class="campaign-row">${products.map((product) => card(product, store)).join("")}</div>
    </section>`;
}

function resolveCollectionProducts(store, collection) {
  const byId = new Map(
    (store.products || []).map((product) => [product.id, product]),
  );
  return (collection.products || []).flatMap((entry) => {
    const full = byId.get(entry.id);
    return full ? [full] : [];
  });
}

function allProductsPage(site, store, availability = null) {
  const t = ui(store.locale);
  const products = store.products || [];
  return page(
    site,
    store,
    t.allProducts,
    `<section class="shell inner-page">
    <a class="breadcrumb" href="/collections">← ${t.collections}</a><span class="eyebrow">${t.productsEyebrow}</span><h1>${t.allProducts}</h1>
    ${catalogGrid(products, store, availability)}
  </section>`,
    200,
    { includeCatalogFilters: true },
  );
}

// Extra box under a category's heading, from store-content categoryNotes.
function categoryNote(store, handle) {
  const note = (store.content || storeContent)[language(store.locale)]?.categoryNotes?.[handle];
  if (!note?.text) return "";
  const link = note.link && /^\/[^/]/.test(note.link) && note.linkText
    ? `<a class="button" href="${escapeHtml(note.link)}">${escapeHtml(note.linkText)} <span aria-hidden="true">→</span></a>`
    : "";
  return `<aside class="category-note">${note.heading ? `<h2>${escapeHtml(note.heading)}</h2>` : ""}<p>${escapeHtml(note.text)}</p>${link}</aside>`;
}

function collectionPage(site, store, collection, products, availability = null) {
  const t = ui(store.locale);
  store.metaDescription = collection.seoDescription || collection.description;
  return page(
    site,
    store,
    collection.seoTitle || collection.title,
    `<section class="shell inner-page">
    <a class="breadcrumb" href="/collections">← ${t.collections}</a>
    <header class="category-hero"><span class="eyebrow">${t.collection}</span>
    <h1>${escapeHtml(collection.title)}</h1>${descriptionHtml(collection)}</header>
    ${categoryNote(store, collection.handle)}
    ${catalogGrid(products, store, availability)}
  </section>`,
    200,
    {
      includeCatalogFilters: true,
      ogImage: imageUrl(collection.imageUrl),
      tone: toneClass(store, collection.handle),
    },
  );
}

function catalogGrid(products, store, availability = null) {
  const locale = language(store.locale);
  if (!products.length)
    return `<p class="empty-state">${ui(store.locale).emptyProducts}</p>`;
  return `<div class="catalog-layout" data-catalog><aside>${renderCatalogFilters(products, store, locale, { explain: false, availability })}</aside><div>${renderCatalogTools(products, locale)}<div class="product-grid">${products.map((product) => card(product, store)).join("")}</div><p data-catalog-empty hidden></p></div></div>`;
}

// Matches a variant's colour option to a product image by its alt text or
// file name, so choosing a colour shows that colour's photo.
const COLOUR_OPTION = /^(farge|colou?r)$/i;
function normaliseColour(value) {
  return String(value || "")
    .toLowerCase()
    .replaceAll("ø", "o")
    .replaceAll("æ", "ae")
    .replaceAll("å", "a")
    .normalize("NFD")
    .replace(/[^a-z0-9]/g, "");
}
function colourImageIndex(images, variant) {
  const colour = variant?.options?.find((option) =>
    COLOUR_OPTION.test(option.name || ""),
  )?.value;
  const wanted = normaliseColour(colour);
  if (!wanted) return -1;
  return images.findIndex((image) =>
    normaliseColour(
      `${image.alt || ""} ${String(image.url || "").split("/").pop()}`,
    ).includes(wanted),
  );
}

// A small photo for a cart line: the photo matching the variant's colour,
// otherwise the product's first photo. Uses the smallest copy that is still
// sharp at twice the 64 px thumbnail size.
function cartImage(product, variant) {
  const images = (product.images || []).filter((image) => imageUrl(image.url));
  if (!images.length) return null;
  const index = colourImageIndex(images, variant);
  const image = images[index >= 0 ? index : 0];
  const small = (image.renditions || [])
    .filter((copy) => imageUrl(copy.url) && copy.width >= 128)
    .sort((a, b) => a.width - b.width)[0];
  return { url: imageUrl((small || image).url), alt: image.alt || product.title };
}

// The most specific category a product belongs to (the one with the fewest
// products), with the other products in it, for the product page.
function productCategory(store, product) {
  const matches = (store.collections || [])
    .filter((collection) =>
      (collection.products || []).some((entry) => entry.id === product.id),
    )
    .map((collection) => ({
      collection,
      products: resolveCollectionProducts(store, collection).filter(
        (item) => item.id !== product.id,
      ),
    }))
    .filter((match) => match.products.length)
    .sort(
      (a, b) =>
        (a.collection.products || []).length -
        (b.collection.products || []).length,
    );
  return matches[0] || null;
}

// Device models a product is for, normalised ("iphone 18 pro max"). An
// accessory lists them in a "Modell"/"Model" option ("iPhone 18 Pro / 17 Pro");
// otherwise the title is the model, without storage size.
function productModels(product) {
  const values = new Set();
  for (const variant of product.variants || []) {
    for (const option of variant.options || []) {
      if (/^(modell|model)$/i.test(option.name || "")) values.add(option.value || "");
    }
  }
  const sources = values.size ? [...values] : [product.title || ""];
  const models = new Set();
  for (const source of sources) {
    const parts = source.split("/").map((part) => part.trim()).filter(Boolean);
    const first = parts[0] || "";
    const brand = first.split(/\s+/)[0] || "";
    const series = first.match(/^(.*?\d+[a-z]*)\b/i)?.[1] || brand;
    for (const part of parts) {
      // "17 Pro" borrows the brand, "Pro Max" borrows brand and number.
      let full = part;
      if (part !== first && !part.toLowerCase().startsWith(`${brand.toLowerCase()} `)) {
        full = /^\d/.test(part) ? `${brand} ${part}` : `${series} ${part}`;
      }
      const key = full
        .toLowerCase()
        .replace(/\b\d+\s*(gb|tb)\b/g, "")
        .replace(/\s+/g, " ")
        .trim();
      if (/\d/.test(key)) models.add(key);
    }
  }
  return models;
}

// Products for the same device model in another category, such as the
// phone and its cases. Empty when nothing matches.
function matchingProducts(store, product) {
  const models = productModels(product);
  if (!models.size) return [];
  const own = new Set(
    (store.collections || [])
      .filter((collection) => (collection.products || []).some((entry) => entry.id === product.id))
      .map((collection) => collection.handle),
  );
  const byModel = (store.products || []).filter((other) => {
    if (other.id === product.id) return false;
    const shared = (store.collections || []).some(
      (collection) => own.has(collection.handle) && (collection.products || []).some((entry) => entry.id === other.id),
    );
    if (shared) return false;
    for (const model of productModels(other)) if (models.has(model)) return true;
    return false;
  });
  return [...byModel, ...phoneAccessories(store, product, byModel)].slice(0, 8);
}

// Products in the "mobil" collection count as phones.
function isPhone(store, product) {
  const phones = (store.collections || []).find((collection) => collection.handle === "mobil");
  return Boolean(phones && (phones.products || []).some((entry) => entry.id === product.id));
}

// Phones also get the chargers, cables and power banks that work with any
// USB-C phone. Model-specific items (cases, Lightning) only come via the
// model match above, and wireless/MagSafe chargers only go with iPhones.
function phoneAccessories(store, product, already) {
  const byHandle = (handle) => (store.collections || []).find((collection) => collection.handle === handle);
  const phones = byHandle("mobil");
  const accessories = byHandle("tilbehor");
  if (!phones || !accessories) return [];
  if (!(phones.products || []).some((entry) => entry.id === product.id)) return [];
  const iphone = /iphone/i.test(product.title || "");
  const taken = new Set(already.map((item) => item.id));
  // Same-brand chargers first, e.g. Samsung chargers on Samsung phones.
  const brand = (product.brand || (product.title || "").split(" ")[0]).toLowerCase();
  const sameBrand = (item) => Number((item.brand || item.title || "").toLowerCase().startsWith(brand));
  return resolveCollectionProducts(store, accessories).filter((item) => {
    const title = item.title || "";
    if (item.id === product.id || taken.has(item.id)) return false;
    if (/iphone|lightning|deksel|hub/i.test(title)) return false;
    if (!iphone && /maggo|magsafe|trådløs/i.test(title)) return false;
    return true;
  }).sort((a, b) => sameBrand(b) - sameBrand(a));
}

function productPage(site, store, product, requestedVariant) {
  const config = store.content || storeContent;
  const t = ui(store.locale);
  const variants = product.variants || [];
  const soldOut = variants.every((variant) => variant.outOfStock);
  const selected =
    variants.find(
      (variant) => variant.id === requestedVariant && !variant.outOfStock,
    ) ||
    variants.find((variant) => !variant.outOfStock) ||
    variants[0];
  const galleryImages = (product.images || []).slice(0, 8);
  const category = productCategory(store, product);
  const related = category
    ? category.products.slice(0, 12)
    : (store.products || []).filter((p) => p.id !== product.id).slice(0, 4);
  const matches = matchingProducts(store, product);
  const mainCollection = mainCollectionOf(store, product);
  const matchSection = matches.length
    ? `<section class="product-section"><div class="section-heading"><h2>${isPhone(store, product) ? t.accessoriesThatFit : t.fitsWith}</h2></div><div class="product-grid product-row">${matches.map((p) => card(p, store)).join("")}</div></section>`
    : "";
  const relatedSection = related.length
    ? `<section class="product-section"><div class="section-heading"><h2>${category ? escapeHtml(t.moreFromCategory.replace("{name}", category.collection.title)) : t.moreProducts}</h2>${category ? `<a class="text-link" href="/collections/${encodeURIComponent(category.collection.handle)}">${t.viewCategory} ↗</a>` : ""}</div><div class="product-grid product-row">${related.map((p) => card(p, store)).join("")}</div></section>`
    : "";
  const initialImage = Math.max(colourImageIndex(galleryImages, selected), 0);
  // One row of clickable boxes per option (colour, size, ...). The select
  // below stays the source of truth and the fallback without JavaScript.
  const optionNames = [
    ...new Set(
      variants.flatMap((variant) =>
        (variant.options || []).map((option) => option.name),
      ),
    ),
  ];
  const optionValue = (variant, name) =>
    variant?.options?.find((option) => option.name === name)?.value ?? "";
  // Shown even when there is only one choice, so every product looks alike.
  const pickers =
    variants.length && optionNames.length
      ? `<div class="option-pickers" data-option-pickers hidden>${optionNames
          .map((name, index) => {
            const values = [
              ...new Set(
                variants
                  .map((variant) => optionValue(variant, name))
                  .filter(Boolean),
              ),
            ];
            const current = optionValue(selected, name);
            return `<fieldset class="option-picker"><legend>${escapeHtml(name)}: <span data-option-current>${escapeHtml(current)}</span></legend><div class="option-values">${values
              .map(
                (value) =>
                  `<label class="option-value"><input type="radio" name="option-${index}" value="${escapeHtml(value)}"${value === current ? " checked" : ""}${soldOut ? " disabled" : ""}><span>${escapeHtml(value)}</span></label>`,
              )
              .join("")}</div></fieldset>`;
          })
          .join("")}</div>`
      : "";
  const options = variants
    .map((variant) => {
      const label =
        variant.options
          ?.map((option) => `${option.name}: ${option.value}`)
          .join(" · ") || t.standard;
      return `<option value="${escapeHtml(variant.id)}" data-price="${escapeHtml(price(variant.price, store.currency, store.locale))}" data-reference="${Number(variant.compareAtPrice) > Number(variant.price) ? escapeHtml(price(variant.compareAtPrice, store.currency, store.locale)) : ""}" data-sku="${escapeHtml(variant.sku || "")}" data-out-of-stock="${Boolean(variant.outOfStock)}" data-values="${escapeHtml(JSON.stringify(optionNames.map((name) => optionValue(variant, name))))}"${galleryImages.length > 1 && colourImageIndex(galleryImages, variant) >= 0 ? ` data-image-index="${colourImageIndex(galleryImages, variant)}"` : ""}${variant.id === selected?.id ? " selected" : ""}${variant.outOfStock ? " disabled" : ""}>${escapeHtml(label)} · ${escapeHtml(price(variant.price, store.currency, store.locale))}${variant.outOfStock ? ` · ${t.outOfStock}` : ""}</option>`;
    })
    .join("");
  const unavailable = variants.filter((variant) => variant.outOfStock);
  const notification =
    config.stockNotificationsEnabled && unavailable.length
      ? `<form data-stock-signup class="stock-signup"><h2>${t.stockSignupTitle}</h2><label>${t.options}<select name="variantId">${unavailable.map((variant) => `<option value="${escapeHtml(variant.id)}">${escapeHtml(variant.options.map((o) => `${o.name}: ${o.value}`).join(" · ") || t.standard)}</option>`).join("")}</select></label><label>${t.email}<input name="email" type="email" autocomplete="email" maxlength="254" required></label><label class="newsletter-consent"><input name="consent" type="checkbox" required><span>${t.stockConsent}</span></label><a class="text-link" href="/policies/privacy">${t.privacy}</a><button class="button" type="submit">${t.notifyMe}</button><p data-newsletter-status role="status"></p></form>`
      : "";
  store.metaDescription = summaryText(product) || undefined;
  const canonical = canonicalHref(
    site,
    store,
    store.pagePath,
    store.marketHandle,
    store.locale,
  );
  return page(
    site,
    store,
    product.seoTitle || product.title,
    `<section class="shell inner-page" data-analytics-product-id="${escapeHtml(product.id)}">
    <nav class="product-navigation" aria-label="${escapeHtml(t.breadcrumb)}"><ol class="breadcrumbs"><li><a href="/">${escapeHtml(store.name || site?.name || "Tezzy")}</a></li>${mainCollection ? `<li><a href="/collections/${encodeURIComponent(mainCollection.handle)}">${escapeHtml(mainCollection.title)}</a></li>` : `<li><a href="/collections/all">${escapeHtml(t.allProducts)}</a></li>`}<li aria-current="page">${escapeHtml(product.title)}</li></ol><a class="breadcrumb" data-catalog-return hidden>${String(store.locale).startsWith("en") ? "← Back to results" : "← Tilbake til resultatlisten"}</a></nav>
    <div class="product-detail"><div><div class="detail-image" data-gallery-main>${picture({ ...product, images: galleryImages.length ? [galleryImages[initialImage]] : product.images }, { eager: true, sizes: "(max-width: 900px) 100vw, 50vw" })}</div>${
      galleryImages.length > 1
        ? `<div class="product-thumbnails" role="group" aria-label="${t.images}">${galleryImages
            .map(
              (image, index) =>
                `<button type="button" data-gallery-image aria-label="${t.image} ${index + 1}" aria-pressed="${index === initialImage}">${picture({ ...product, images: [image] }, { eager: false, sizes: "96px" })}</button>`,
            )
            .join("")}</div>`
        : ""
    }</div>
      <div class="detail-copy"><span class="eyebrow">${escapeHtml(product.brand || site.name)}</span>
        <h1>${escapeHtml(product.title)}</h1><p class="detail-price" data-variant-price>${escapeHtml(price(selected?.price, store.currency, store.locale))}${Number(selected?.compareAtPrice) > Number(selected?.price) ? ` <s>${escapeHtml(price(selected.compareAtPrice, store.currency, store.locale))}</s>` : ""}</p><p class="variant-sku" data-variant-sku>${selected?.sku ? `SKU: ${escapeHtml(selected.sku)}` : ""}</p>
        ${
          options
            ? `<form data-add-to-cart>${pickers}<div class="variant-select" data-variant-select-wrap><label for="variant">${t.options}</label><select id="variant" name="variantId" required${soldOut ? " disabled" : ""}>${options}</select></div>
          <input type="hidden" name="quantity" value="1">
          <button class="button" type="submit" data-add-button data-label-add="${escapeHtml(t.addToCart)}" data-label-out="${escapeHtml(t.outOfStock)}"${soldOut || selected?.outOfStock ? " disabled" : ""}>${soldOut || selected?.outOfStock ? t.outOfStock : t.addToCart}</button><p data-add-message role="status"></p></form>
          <div class="sticky-buy" data-sticky-buy hidden><div><span class="sticky-buy-title">${escapeHtml(product.title)}</span><strong data-sticky-price>${escapeHtml(price(selected?.price, store.currency, store.locale))}</strong></div><button class="button" type="button" data-sticky-add${soldOut || selected?.outOfStock ? " disabled" : ""}>${soldOut || selected?.outOfStock ? t.outOfStock : t.addToCart}</button></div>`
            : ""
        }${notification}
        <div data-availability${soldOut || selected?.outOfStock ? " hidden" : ""}>${stockBadge(product, soldOut, t)}${productAssurances(product, soldOut, store, t).delivery}</div>${productAssurances(product, soldOut, store, t).list}${askUs(product, store, t)}
        ${descriptionHtml(withFullNameNote(withoutRemoteStockLine(product)))}
      </div>
    </div>${matchSection}${relatedSection}
  </section>`,
    200,
    {
      ogType: "product",
      ogImage: imageUrl(product.images?.[0]?.url),
      jsonLd: productJsonLd(site, store, product, canonical),
      includeCatalogContext: true,
    },
  );
}

function cartPage(site, store) {
  const t = ui(store.locale);
  return page(
    site,
    store,
    t.cart,
    `<section class="shell inner-page"><a class="breadcrumb" href="/collections/all">${t.continueShopping}</a>
    <h1 class="cart-page-title">${t.yourCart}</h1>${cartContents(store)}</section>`,
    200,
    { cacheable: false },
  );
}

function completePage(site, store) {
  const t = ui(store.locale);
  return page(
    site,
    store,
    t.orderComplete,
    `<section class="shell inner-page" data-checkout-complete>
    <span class="eyebrow">${t.thankYou}</span><h1>${t.orderCompleteHeading}</h1>
    <p class="lead">${t.orderCompleteText}</p>
    <a class="button" href="/collections/all">${t.continueToStore}</a><a class="text-link" href="/cart">${t.viewCart}</a></section><section class="shell product-section"><div class="section-heading"><h2>${t.moreProducts}</h2></div><div class="product-grid">${store.products
      .slice(0, 4)
      .map((product) => card(product, store))
      .join("")}</div></section>`,
    200,
    { cacheable: false },
  );
}

function informationPage(site, store, slug) {
  const config = store.content || storeContent;
  const t = ui(store.locale);
  const key = INFORMATION_PAGES[slug];
  const content = config[language(store.locale)].pages[key];
  if (!content) return null;
  const siteName = site?.name || config.legalName || "Storefront";
  const contact = config.contactEmail
    ? `<a href="mailto:${escapeHtml(config.contactEmail)}">${escapeHtml(config.contactEmail)}</a>`
    : t.fallbackContact;
  const phone = config.contactPhone
    ? `<a href="tel:${escapeHtml(config.contactPhone.replaceAll(" ", ""))}">${escapeHtml(config.contactPhone)}</a>`
    : "";
  const renderText = (value) =>
    escapeHtml(value)
      .replaceAll("{name}", escapeHtml(siteName))
      .replaceAll("{contact}", contact)
      .replaceAll("{phone}", phone);
  const showDetails =
    !Array.isArray(config.companyDetailsPages) ||
    config.companyDetailsPages.includes(key);
  const details = (showDetails ? [
    config.legalName &&
      `<p><strong>${t.business}:</strong> ${escapeHtml(config.legalName)}</p>`,
    config.organizationNumber &&
      `<p><strong>${t.organizationNumber}:</strong> ${escapeHtml(config.organizationNumber)}</p>`,
    config.address &&
      `<p><strong>${t.address}:</strong> ${escapeHtml(config.address)}</p>`,
  ] : [])
    .filter(Boolean)
    .join("");
  // Blank lines separate paragraphs; "### " starts a subheading and lines
  // starting with "- " form a bullet list.
  const renderBlocks = (body) =>
    String(body)
      .split(/\n\s*\n/)
      .map((block) => block.trim())
      .filter(Boolean)
      .map((block) => {
        if (block.startsWith("### ")) return `<h3>${renderText(block.slice(4))}</h3>`;
        const lines = block.split("\n").map((line) => line.trim());
        if (lines.every((line) => line.startsWith("- ")))
          return `<ul>${lines.map((line) => `<li>${renderText(line.slice(2))}</li>`).join("")}</ul>`;
        return `<p>${renderText(block)}</p>`;
      })
      .join("");
  const sections = content.sections
    .map(
      ([heading, body]) =>
        `${heading ? `<h2>${renderText(heading)}</h2>` : ""}${renderBlocks(body)}`,
    )
    .join("");
  const links =
    (key === "returns" || key === "terms") && config.withdrawalFormUrl
      ? `<div class="inline-links"><a href="${escapeHtml(config.withdrawalFormUrl)}" download>${t.withdrawalForm} ↗</a>${key === "terms" ? `<a href="/policies/privacy">${t.privacy} ↗</a>` : `<a href="/policies/terms">${t.terms} ↗</a>`}</div>`
      : key === "contact"
      ? `<div class="inline-links"><a href="/pages/shipping">${t.shipping} ↗</a><a href="/policies/returns">${t.returns} ↗</a></div>`
      : "";
  return page(
    site,
    store,
    content.title,
    `<section class="shell editorial-page"><a class="breadcrumb" href="/">${t.backStore}</a><div class="editorial-heading">${content.eyebrow ? `<span class="eyebrow">${escapeHtml(content.eyebrow)}</span>` : ""}<h1>${content.heading ? renderText(content.heading) : escapeHtml(content.title)}</h1>${content.lead ? `<p class="lead">${escapeHtml(content.lead)}</p>` : ""}</div><div class="editorial-body">${sections}${details}${links}</div></section>`,
  );
}

function sitemapXml(site, store) {
  const paths = [
    "/",
    "/collections",
    "/collections/all",
    ...(store.collections || []).map(
      (collection) => `/collections/${encodeURIComponent(collection.handle)}`,
    ),
    ...(store.products || []).map(
      (product) => `/products/${encodeURIComponent(product.handle)}`,
    ),
    ...Object.keys(INFORMATION_PAGES),
  ];
  const urls = paths
    .map((pathname) => {
      const loc = canonicalHref(
        site,
        store,
        pathname,
        store.marketHandle,
        store.locale,
      );
      return `  <url><loc>${escapeXml(loc)}</loc></url>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

async function delivery(result) {
  const { response } = await result;
  if (!response.ok) {
    const error = new Error(`Site API returned ${response.status}`);
    error.status = response.status;
    error.response = response;
    throw error;
  }
  return response.json();
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...SECURITY_HEADERS,
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

function checkoutLines(body) {
  if (
    !body ||
    !Array.isArray(body.lines) ||
    body.lines.length < 1 ||
    body.lines.length > 100
  )
    return null;
  const lines = body.lines.map((line) => ({
    variantId: line?.variantId,
    quantity: line?.quantity,
  }));
  if (
    lines.some(
      (line) =>
        typeof line.variantId !== "string" ||
        !UUID.test(line.variantId) ||
        !Number.isInteger(line.quantity) ||
        line.quantity < 1 ||
        line.quantity > 20,
    )
  )
    return null;
  return lines;
}

// First-touch traffic source for ReAI's channel reports: an external
// referring domain and standard UTM values. Invalid values are dropped, not
// rejected, so a malformed campaign link never loses the visit itself.
const UTM_FIELDS = [
  "utmSource",
  "utmMedium",
  "utmCampaign",
  "utmId",
  "utmContent",
  "utmTerm",
];
const UTM_VALUE = /^[\p{L}\p{N} ._+-]{1,100}$/u;
const REFERRER_HOST =
  /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

function visitAttribution(source) {
  if (!source || typeof source !== "object") return {};
  const result = {};
  if (
    typeof source.referrerHost === "string" &&
    REFERRER_HOST.test(source.referrerHost)
  )
    result.referrerHost = source.referrerHost;
  for (const field of UTM_FIELDS) {
    const value = source[field];
    if (typeof value === "string" && UTM_VALUE.test(value))
      result[field] = value;
  }
  return result;
}

function sanitizeAnalyticsBatch(body) {
  if (
    !body ||
    !Array.isArray(body.events) ||
    body.events.length < 1 ||
    body.events.length > 25
  )
    return null;
  const events = [];
  for (const event of body.events) {
    if (
      !event ||
      typeof event.id !== "string" ||
      !UUID.test(event.id) ||
      typeof event.sessionId !== "string" ||
      !UUID.test(event.sessionId) ||
      !ANALYTICS_KINDS.has(event.kind) ||
      typeof event.path !== "string" ||
      !event.path.startsWith("/") ||
      event.path.length > 256 ||
      event.path.includes("?") ||
      event.path.includes("#")
    )
      return null;
    if (
      event.productId != null &&
      (typeof event.productId !== "string" || !UUID.test(event.productId))
    )
      return null;
    if (
      event.variantId != null &&
      (typeof event.variantId !== "string" || !UUID.test(event.variantId))
    )
      return null;
    if (
      event.campaignRecipient != null &&
      (typeof event.campaignRecipient !== "string" ||
        !UUID.test(event.campaignRecipient))
    )
      return null;
    if (
      event.quantity != null &&
      (!Number.isInteger(event.quantity) ||
        event.quantity < 1 ||
        event.quantity > 100)
    )
      return null;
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
      ...(event.quantity != null ? { quantity: event.quantity } : {}),
      ...(event.kind === "page_view" ? visitAttribution(event) : {}),
    });
  }
  return {
    events,
    ...(body.emailVisitTracking === true ? { emailVisitTracking: true } : {}),
  };
}

async function boundedJson(request, limit = 16_384) {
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

function routeHandle(pathname, segment) {
  const match = pathname.match(new RegExp(`^/${segment}/([^/]+)/?$`));
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return null;
  }
}

// Tezzy only sells in Norwegian, so pages rendered before the store is
// loaded (404, maintenance) use Norwegian unless a locale is asked for.
function inferredLocale(request, url) {
  return url.searchParams.get("locale") || "nb";
}

function notFoundBody(t, store) {
  const picks = store
    ? frontPageMix(store, 4)
    : [];
  return `<section class="shell inner-page not-found"><span class="eyebrow">404</span><h1>${t.notFoundHeading}</h1><p>${t.notFoundText}</p><form class="not-found-search" action="/collections/all" method="get" role="search"><label class="visually-hidden" for="not-found-search">${t.searchPlaceholder}</label><input id="not-found-search" type="search" name="q" placeholder="${t.searchPlaceholder}" enterkeyhint="search"><button class="button" type="submit">${t.searchButton}</button></form><div class="not-found-links"><a class="button button-secondary" href="/collections/all">${t.allProducts}</a><a class="button button-secondary" href="/collections">${t.collections}</a></div></section>${picks.length ? `<section class="shell product-section"><div class="section-heading"><h2>${t.ourProducts}</h2></div><div class="product-grid">${picks.map((product) => card(product, store)).join("")}</div></section>` : ""}`;
}

function isKnownGetRoute(pathname) {
  if (
    [
      "/",
      "/sitemap.xml",
      "/catalog.json",
      "/search-index.json",
      "/reai/availabilities",
      "/collections",
      "/collections/",
      "/collections/all",
      "/collections/all/",
      "/cart",
      "/cart/",
      "/checkout/complete",
      "/checkout/complete/",
    ].includes(pathname)
  )
    return true;
  if (INFORMATION_PAGES[pathname.replace(/\/$/, "")]) return true;
  if (routeHandle(pathname, "collections") !== null) return true;
  if (routeHandle(pathname, "products") !== null) return true;
  return false;
}

function cacheStore() {
  return typeof caches !== "undefined" && caches?.default
    ? caches.default
    : null;
}

async function readCacheEntry(cacheKey) {
  const store = cacheStore();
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

async function writeCacheEntry(cacheKey, data, etag = null) {
  const store = cacheStore();
  if (!store) return;
  try {
    await store.put(
      new Request(cacheKey),
      new Response(JSON.stringify(data), {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": `public, max-age=${CACHE_RETENTION_S}`,
          "X-ReAI-Cached-At": String(Date.now()),
          ...(etag ? { ETag: etag } : {}),
        },
      }),
    );
  } catch (error) {
    console.error("Cache write failed", error);
  }
}

async function siteCachePrefix(origin, apiUrl, credential) {
  const scope = new TextEncoder().encode(JSON.stringify([origin, apiUrl, credential]));
  const digest = await crypto.subtle.digest("SHA-256", scope);
  return `https://reai-site-cache.invalid/${new Uint8Array(digest).toHex()}`;
}

async function getCachedSite(client, cachePrefix, ctx) {
  const cacheKey = `${cachePrefix}/site`;
  const cached = await readCacheEntry(cacheKey);
  const refresh = async () => {
    const site = await delivery(client.site());
    await writeCacheEntry(cacheKey, site);
    return site;
  };
  if (cached) {
    const age = Date.now() - cached.cachedAt;
    if (age <= CACHE_FRESH_MS) return structuredClone(cached.data);
    if (age <= CACHE_FRESH_MS + CACHE_SWR_MS && ctx?.waitUntil) {
      ctx.waitUntil(refresh().catch(console.error));
      return structuredClone(cached.data);
    }
    try {
      return await refresh();
    } catch (error) {
      if (age <= CACHE_RETENTION_MS) {
        console.error("Site refresh failed, serving stale cache", error);
        return structuredClone(cached.data);
      }
      throw error;
    }
  }
  return refresh();
}

async function getCachedStorefront(client, cachePrefix, context, ctx) {
  const cacheKey = `${cachePrefix}/storefront/${encodeURIComponent(context.market)}/${encodeURIComponent(context.locale)}`;
  const cached = await readCacheEntry(cacheKey);
  const refresh = async () => {
    const result = await client.storefront(context, cached?.etag || null);
    const { response } = result;
    if (response.status === 304 && cached) {
      await writeCacheEntry(cacheKey, cached.data, cached.etag);
      return structuredClone(cached.data);
    }
    if (!response.ok) {
      const error = new Error(`Site API returned ${response.status}`);
      error.status = response.status;
      error.response = response;
      throw error;
    }
    const data = await response.json();
    await writeCacheEntry(cacheKey, data, response.headers.get("ETag"));
    return structuredClone(data);
  };
  if (cached) {
    const age = Date.now() - cached.cachedAt;
    if (age <= CACHE_FRESH_MS) return structuredClone(cached.data);
    if (age <= CACHE_FRESH_MS + CACHE_SWR_MS && ctx?.waitUntil) {
      ctx.waitUntil(refresh().catch(console.error));
      return structuredClone(cached.data);
    }
    try {
      return await refresh();
    } catch (error) {
      if (age <= CACHE_RETENTION_MS) {
        console.error("Storefront refresh failed, serving stale cache", error);
        return structuredClone(cached.data);
      }
      throw error;
    }
  }
  return refresh();
}

async function loadAvailability(client, products, context) {
  const ids = [
    ...new Set(
      (products || []).flatMap((product) =>
        (product.variants || []).map((variant) => variant.id),
      ),
    ),
  ];
  if (!ids.length) return { entries: [] };
  const batches = [];
  for (let start = 0; start < ids.length; start += 100) {
    batches.push(ids.slice(start, start + 100));
  }
  try {
    const results = await Promise.all(
      batches.map((batch) => delivery(client.availabilities(batch, context))),
    );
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

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (
      url.protocol === "http:" &&
      !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    ) {
      url.protocol = "https:";
      return Response.redirect(url.href, 308);
    }
    const response = await handle(request, env, url, ctx);
    const headers = new Headers(response.headers);
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      if (!headers.has(name)) headers.set(name, value);
    }
    if (url.protocol === "https:")
      headers.set("strict-transport-security", "max-age=31536000");
    if (
      url.hostname.endsWith(".workers.dev") ||
      /^\/cart\/?$/.test(url.pathname) ||
      url.pathname === "/checkout" ||
      url.pathname.startsWith("/checkout/") ||
      response.status !== 200
    ) {
      headers.set("x-robots-tag", "noindex, nofollow");
    }
    return new Response(request.method === "HEAD" ? null : response.body, {
      status: response.status,
      headers,
    });
  },
};

function checkoutDisabled(env) {
  return (
    String(env.CHECKOUT_ENABLED || "").trim().toLowerCase() === "false" ||
    String(env.STOREFRONT_CHECKOUT_ENABLED || "").trim().toLowerCase() === "false"
  );
}

// Hide mailbox delivery for valuable orders: Bring may leave the parcel
// outside the door, and the shop carries the risk until the customer has it.
// If the order value cannot be read, mailbox delivery is hidden too.
function withoutMailboxForValuableOrders(payload, checkout) {
  const limit = storeContent.offerPolicies?.mailboxMaxSubtotal;
  if (!Number.isFinite(limit) || !Array.isArray(payload?.options)) return payload;
  const subtotal = Number(checkout?.subtotal);
  if (Number.isFinite(subtotal) && subtotal <= limit) return payload;
  return {
    ...payload,
    // The live API sends "MAILBOX"; the admin API "mailbox". Compare case-free.
    options: payload.options.filter(
      (option) => String(option?.deliveryMethod || "").toLowerCase() !== "mailbox",
    ),
  };
}

async function handleMerchantCheckout(request, env, url, basePath) {
  const api = url.pathname.match(
    /^\/reai\/checkout\/([a-f0-9]{32})(?:\/(delivery-options|prepare-payment|change-country|address-suggestions))?$/,
  );
  const isCheckoutPage = /^\/checkout\/?$/.test(url.pathname);
  const isCompletePage =
    /^\/checkout\/complete\/?$/.test(url.pathname) && url.searchParams.has("checkout");
  const isPage = isCheckoutPage || isCompletePage;
  if (!api && !isPage) return null;

  const headers = new Headers({
    ...SECURITY_HEADERS,
    "cache-control": "no-store",
    "x-robots-tag": "noindex, nofollow",
    "referrer-policy": "no-referrer",
  });
  const privateJson = (body, status = 200) => {
    const h = new Headers(headers);
    h.set("content-type", "application/json; charset=utf-8");
    return new Response(JSON.stringify(body), { status, headers: h });
  };

  const id = api?.[1] || url.searchParams.get("checkout");
  if (!id || !/^[a-f0-9]{32}$/.test(id)) {
    return isPage
      ? Response.redirect(new URL(`${basePath}/cart`, url.origin).href, 303)
      : privateJson({ error: "Checkout not found." }, 404);
  }
  if (!env.REAI_API_BASE_URL || !env.REAI_SITE_CREDENTIAL) {
    return privateJson({ error: "Store is not configured" }, 503);
  }

  try {
    const baseUrl = new URL(env.REAI_API_BASE_URL);
    if (!["http:", "https:"].includes(baseUrl.protocol)) {
      throw new Error("Invalid API URL");
    }
    const client = new ReaiSiteClient({
      baseUrl: baseUrl.href,
      token: env.REAI_SITE_CREDENTIAL,
      timeoutMs: 15_000,
    });

    let result;
    if (["GET", "HEAD"].includes(request.method) && !api?.[2]) {
      result = await client.checkoutDetails(id);
    } else if (api?.[2] === "address-suggestions" && request.method === "GET") {
      if (request.headers.get("Sec-Fetch-Site") === "cross-site") {
        return privateJson({ error: "Invalid request origin." }, 403);
      }
      const query = url.searchParams.get("query") || "";
      if (query.length > 254) {
        return privateJson({ error: "Address query too long." }, 400);
      }
      result = await client.checkoutAddressSuggestions(
        id,
        query,
        url.searchParams.get("countryCode") || "NO",
      );
    } else if (api && ["PATCH", "POST"].includes(request.method)) {
      if (checkoutDisabled(env)) {
        return privateJson({ error: "Checkout is not enabled" }, 403);
      }
      if (
        request.headers.get("Origin") !== url.origin ||
        request.headers.get("Sec-Fetch-Site") === "cross-site"
      ) {
        return privateJson({ error: "Invalid request origin." }, 403);
      }
      const body = await boundedJson(request, 8_192);
      if (!body || typeof body !== "object") {
        return privateJson({ error: "Invalid JSON." }, 400);
      }
      if (request.method === "PATCH" && !api[2]) {
        result = await client.updateCheckout(id, body);
      } else if (request.method === "POST" && api[2] === "delivery-options") {
        const [optionsResult, checkout] = await Promise.all([
          client.checkoutDeliveryOptions(id, body),
          client
            .checkoutDetails(id)
            .then((details) => (details.response.ok ? details.json() : null))
            .catch(() => null),
        ]);
        if (optionsResult.response.ok) {
          return privateJson(
            withoutMailboxForValuableOrders(await optionsResult.json(), checkout),
          );
        }
        result = optionsResult;
      } else if (request.method === "POST" && api[2] === "change-country") {
        const rawKey = request.headers.get("Idempotency-Key");
        if (rawKey !== null && !IDEMPOTENCY_KEY.test(rawKey)) {
          return privateJson({ error: "Invalid Idempotency-Key" }, 400);
        }
        result = await client.changeCheckoutCountry(
          id,
          body,
          rawKey || crypto.randomUUID(),
        );
      } else if (request.method === "POST" && api[2] === "prepare-payment") {
        result = await client.prepareCheckoutPayment(id, body);
      } else {
        return privateJson({ error: "Method not allowed." }, 405);
      }
    } else {
      return privateJson({ error: "Method not allowed." }, 405);
    }

    const upstream = result.response;
    if (!upstream.ok) {
      headers.set(
        "content-type",
        upstream.headers.get("content-type") || "application/json; charset=utf-8",
      );
      return new Response(request.method === "HEAD" ? null : upstream.body, {
        status: upstream.status,
        headers,
      });
    }

    const details = await upstream.json();
    if (!isPage) {
      headers.set("content-type", "application/json; charset=utf-8");
      return new Response(
        request.method === "HEAD" ? null : JSON.stringify(details),
        { status: upstream.status, headers },
      );
    }

    headers.set("content-type", "text/html; charset=utf-8");
    return new Response(
      request.method === "HEAD"
        ? null
        : renderCheckoutPage(details, { completed: isCompletePage, basePath }),
      { headers },
    );
  } catch (error) {
    console.error("Merchant checkout request failed", error);
    return isPage
      ? new Response("Kassen er midlertidig utilgjengelig. Prøv igjen om et øyeblikk.", {
          status: 503,
          headers: { ...Object.fromEntries(headers), "content-type": "text/plain; charset=utf-8" },
        })
      : privateJson({ error: "Checkout is temporarily unavailable." }, 503);
  }
}

async function handle(request, env, url, ctx) {
  const config = env.STOREFRONT_CONTENT || storeContent;
  const basePath = env.STOREFRONT_BASE_PATH || "";
  if (
    request.method !== "GET" &&
    request.method !== "HEAD" &&
    request.method !== "POST" &&
    request.method !== "PATCH"
  )
    return new Response("Method not allowed", {
      status: 405,
      headers: { ...SECURITY_HEADERS, "cache-control": "no-store" },
    });
  if (
    url.pathname.startsWith("/assets/") ||
    [
      "/styles.css",
      "/store.js",
      "/checkout.css",
      "/checkout.js",
      "/storefront-mark.svg",
      "/storefront-hero.avif",
      "/og-image.jpg",
      "/tezzy-logo.avif",
      "/angrerettskjema.pdf",
    ].includes(url.pathname)
  )
    return env.ASSETS.fetch(request);
  const merchantCheckoutResponse = await handleMerchantCheckout(request, env, url, basePath);
  if (merchantCheckoutResponse) return merchantCheckoutResponse;
  if (request.method === "PATCH")
    return json({ error: "Method not allowed" }, 405);
  if (request.method !== "POST" && url.pathname === "/health") {
    return json({
      ok: true,
      configured: Boolean(env.REAI_API_BASE_URL && env.REAI_SITE_CREDENTIAL),
    });
  }
  if (request.method !== "POST" && url.pathname === "/robots.txt") {
    const disallowAll = url.hostname.endsWith(".workers.dev");
    return new Response(
      disallowAll
        ? "User-agent: *\nDisallow: /\n"
        : `User-agent: *\nAllow: /\nDisallow: /cart\nDisallow: /checkout\nDisallow: /checkout/\nDisallow: /reai/\nDisallow: /catalog.json\nDisallow: /search-index.json\nSitemap: ${url.origin}${basePath}/sitemap.xml\n`,
      {
        headers: {
          ...SECURITY_HEADERS,
          "content-type": "text/plain; charset=utf-8",
          "cache-control": disallowAll ? "no-store" : "public, max-age=3600",
          ...(disallowAll ? { "x-robots-tag": "noindex, nofollow" } : {}),
        },
      },
    );
  }
  if (request.method === "POST") {
    if (
      ![
        "/checkout/start",
        "/newsletter/subscribe",
        "/stock/subscribe",
        "/reai/cart-quote",
        "/reai/analytics",
      ].includes(url.pathname)
    )
      return json({ error: "Method not allowed" }, 405);
    if (request.headers.get("Origin") !== url.origin)
      return json({ error: "Invalid origin" }, 403);
    if (!request.headers.get("Content-Type")?.startsWith("application/json"))
      return json({ error: "Expected JSON" }, 415);
    if (
      url.pathname === "/checkout/start" &&
      String(env.CHECKOUT_ENABLED || "").trim().toLowerCase() === "false"
    )
      return json({ error: "Checkout is not enabled" }, 403);
    if (
      url.pathname === "/reai/analytics" &&
      (url.hostname.endsWith(".workers.dev") ||
        env.STOREFRONT_ANALYTICS_ENABLED === "false" ||
        env.STOREFRONT_SIGNUP_ENABLED === "false" ||
        !env.REAI_API_BASE_URL ||
        !env.REAI_SITE_CREDENTIAL)
    ) {
      return new Response(null, {
        status: 204,
        headers: { ...SECURITY_HEADERS, "cache-control": "no-store" },
      });
    }
  } else if (!isKnownGetRoute(url.pathname)) {
    const locale = inferredLocale(request, url);
    const t = ui(locale);
    return page(
      null,
      {
        locale,
        basePath,
        origin: url.origin,
        content: config,
        pagePath: url.pathname,
      },
      t.notFound,
      notFoundBody(t),
      404,
      { cacheable: false },
    );
  }

  const infoSlug = url.pathname.replace(/\/$/, "");
  const isInfoRoute = request.method !== "POST" && Boolean(INFORMATION_PAGES[infoSlug]);

  if (!env.REAI_API_BASE_URL || !env.REAI_SITE_CREDENTIAL) {
    if (
      request.method === "POST" ||
      ["/catalog.json", "/search-index.json", "/reai/availabilities"].includes(url.pathname)
    )
      return json({ error: "Store is not configured" }, 503);
    if (url.pathname === "/sitemap.xml")
      return new Response("Store is not configured", {
        status: 503,
        headers: {
          ...SECURITY_HEADERS,
          "content-type": "text/plain; charset=utf-8",
          "cache-control": "no-store",
        },
      });
    const locale = inferredLocale(request, url);
    if (isInfoRoute) {
      return informationPage(
        { name: config.legalName || "Storefront", markets: [] },
        {
          locale,
          basePath,
          origin: url.origin,
          content: config,
          pagePath: infoSlug,
          collections: [],
        },
        infoSlug,
      );
    }
    const t = ui(locale);
    return page(
      null,
      {
        locale,
        basePath,
        origin: url.origin,
        content: config,
        pagePath: url.pathname,
      },
      t.comingSoon,
      `<section class="shell inner-page"><span class="eyebrow">${t.comingSoon}</span><h1>${t.setupHeading}</h1><p class="lead">${t.setupText}</p></section>`,
      503,
      { cacheable: false },
    );
  }

  let resolvedLocale = inferredLocale(request, url);
  try {
    const baseUrl = new URL(env.REAI_API_BASE_URL);
    if (!["http:", "https:"].includes(baseUrl.protocol))
      throw new Error("Invalid API URL");
    const client = new ReaiSiteClient({
      baseUrl: baseUrl.href,
      token: env.REAI_SITE_CREDENTIAL,
      timeoutMs: 15_000,
    });
    if (url.pathname === "/reai/analytics") {
      const body = await boundedJson(request, 8_192);
      const batch = sanitizeAnalyticsBatch(body);
      if (!batch) return json({ error: "Invalid analytics events" }, 400);
      try {
        await client.recordAnalyticsEvents({
          ...batch,
          origin: url.origin,
        });
      } catch (error) {
        console.error("Analytics forwarding failed", error);
      }
      return new Response(null, {
        status: 204,
        headers: { ...SECURITY_HEADERS, "cache-control": "no-store" },
      });
    }
    if (["/newsletter/subscribe", "/stock/subscribe"].includes(url.pathname)) {
      if (request.method !== "POST")
        return json({ error: "Method not allowed" }, 405);
      const stock = url.pathname === "/stock/subscribe";
      if (
        stock
          ? !config.stockNotificationsEnabled
          : config.newsletterEnabled === false
      )
        return json({ error: "Signup unavailable" }, 404);
      if (env.STOREFRONT_SIGNUP_ENABLED === "false")
        return json({ error: "Signup unavailable in preview" }, 503);
      const body = await boundedJson(request, 2048);
      if (
        typeof body?.email !== "string" ||
        body.email.length > 254 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim()) ||
        body.consent !== true ||
        (body.name != null &&
          (typeof body.name !== "string" || body.name.length > 75)) ||
        (body.locale != null &&
          (typeof body.locale !== "string" || body.locale.length > 35)) ||
        (stock && !UUID.test(body.variantId))
      )
        return json(
          { error: "Valid email and explicit consent required" },
          400,
        );
      if (body.website) return json({ accepted: true });
      if (env.TURNSTILE_SECRET_KEY) {
        const verified = await verifyTurnstileToken({
          token: body?.turnstileToken,
          secret: env.TURNSTILE_SECRET_KEY,
          remoteIp: request.headers.get("CF-Connecting-IP"),
          expectedHostname: url.hostname,
          expectedAction: stock ? "stock_subscribe" : "newsletter",
        });
        if (!verified.ok) return json({ error: "Signup verification failed" }, 403);
      }
      const input = {
        email: body.email.trim(),
        consent: true,
        ...(body.name?.trim() ? { name: body.name.trim() } : {}),
        ...(body.locale ? { locale: body.locale } : {}),
        ...(env.TURNSTILE_SECRET_KEY ? { humanVerified: true } : {}),
      };
      const result = await (stock
        ? client.subscribeStock({ ...input, variantId: body.variantId })
        : client.subscribeNewsletter(input));
      if (!result.response.ok)
        return json(
          { error: "Signup is temporarily unavailable" },
          result.response.status === 400 ? 400 : 503,
        );
      return json({ accepted: true });
    }

    const cachePrefix = await siteCachePrefix(url.origin, baseUrl.href, env.REAI_SITE_CREDENTIAL);
    if (isInfoRoute) {
      try {
        const site = await getCachedSite(client, cachePrefix, ctx);
        const market =
          site.markets?.find(
            (entry) => entry.handle === url.searchParams.get("market"),
          ) || defaultSiteMarket(site);
        if (market) {
          const context = {
            market: market.handle,
            locale: (market.locales || [market.defaultLocale]).includes(
              url.searchParams.get("locale"),
            )
              ? url.searchParams.get("locale")
              : market.defaultLocale,
          };
          resolvedLocale = context.locale;
          const store = await getCachedStorefront(
            client,
            cachePrefix,
            context,
            ctx,
          ).catch((error) => {
            console.error(
              "Storefront load failed for information page",
              error,
            );
            return {
              locale: context.locale,
              currency: market.currency || "",
              collections: [],
              products: [],
            };
          });
          store.content = config;
          store.pagePath = infoSlug;
          store.basePath = basePath;
          store.origin = url.origin;
          store.marketHandle = context.market;
          store.locale = store.locale || context.locale;
          splitCampaign(store);
          return informationPage(site, store, infoSlug);
        }
      } catch (error) {
        console.error(
          "Site lookup failed for information page, rendering fallback",
          error,
        );
      }
      return informationPage(
        { name: config.legalName || "Storefront", markets: [] },
        {
          locale: resolvedLocale,
          basePath,
          origin: url.origin,
          content: config,
          pagePath: infoSlug,
          collections: [],
        },
        infoSlug,
      );
    }

    const site = await getCachedSite(client, cachePrefix, ctx);
    const market =
      site.markets?.find(
        (entry) => entry.handle === url.searchParams.get("market"),
      ) || defaultSiteMarket(site);
    if (!market) throw new Error("No Site market configured");
    const context = {
      market: market.handle,
      locale: (market.locales || [market.defaultLocale]).includes(
        url.searchParams.get("locale"),
      )
        ? url.searchParams.get("locale")
        : market.defaultLocale,
    };
    resolvedLocale = context.locale;

    if (url.pathname === "/reai/availabilities") {
      const ids = (url.searchParams.get("resource") || "").split(",");
      if (ids.length > 100 || ids.some((id) => !UUID.test(id)))
        return json({ error: "Invalid variants" }, 400);
      return json(await delivery(client.availabilities(ids, context)));
    }
    if (url.pathname === "/reai/cart-quote") {
      const body = await boundedJson(request);
      const lines = checkoutLines(body);
      if (!lines) return json({ error: "Invalid cart" }, 400);
      const [quoteResult, snapshot] = await Promise.all([
        client.cartQuote({ lines }, context),
        getCachedStorefront(client, cachePrefix, context, ctx).catch((error) => {
          console.error("Storefront lookup failed during cart quote", error);
          return null;
        }),
      ]);
      const items = {};
      if (snapshot?.products) {
        const wanted = new Set(lines.map((line) => line.variantId));
        for (const product of snapshot.products) {
          for (const variant of product.variants || []) {
            if (wanted.has(variant.id)) {
              items[variant.id] = {
                title: product.title,
                handle: product.handle,
                options: variant.options || [],
                image: cartImage(product, variant),
              };
            }
          }
        }
      }
      if (!quoteResult.response.ok) {
        const details = await quoteResult.response.json().catch(() => ({}));
        return json(
          {
            error: details.detail || "Cart could not be quoted",
            code: details.code,
            stockIssues: details.stockIssues,
            items,
          },
          [400, 404, 409].includes(quoteResult.response.status)
            ? quoteResult.response.status
            : 502,
        );
      }
      const quote = await quoteResult.json();
      return json({ ...quote, items });
    }
    if (url.pathname === "/checkout/start") {
      if (request.method !== "POST")
        return json({ error: "Method not allowed" }, 405);
      if (env.STOREFRONT_CHECKOUT_ENABLED === "false")
        return json({ error: "Checkout unavailable in preview" }, 503);
      const rawKey = request.headers.get("Idempotency-Key");
      if (rawKey !== null && !IDEMPOTENCY_KEY.test(rawKey))
        return json({ error: "Invalid Idempotency-Key" }, 400);
      const idempotencyKey = rawKey || crypto.randomUUID();
      const body = await boundedJson(request);
      const lines = checkoutLines(body);
      if (!lines) return json({ error: "Invalid cart" }, 400);
      // Sent by the browser only after statistics consent.
      const analytics = body.analytics;
      const checkoutAnalytics =
        analytics &&
        typeof analytics.sessionId === "string" &&
        UUID.test(analytics.sessionId)
          ? {
              analyticsSessionId: analytics.sessionId,
              ...visitAttribution(analytics),
            }
          : {};
      const returnTarget = new URL(`${basePath}/checkout/complete`, url.origin);
      const def = defaultSiteMarket(site);
      const preserveContext =
        url.searchParams.has("market") ||
        url.searchParams.has("locale") ||
        (def &&
          (context.market !== def.handle ||
            context.locale !== def.defaultLocale));
      if (preserveContext) {
        returnTarget.searchParams.set("market", context.market);
        returnTarget.searchParams.set("locale", context.locale);
      }
      const merchantCheckoutUrl = new URL(`${basePath}/checkout`, url.origin).href;
      try {
        const session = await delivery(
          client.createCheckoutSession(
            {
              lines,
              returnUrl: returnTarget.href,
              merchantCheckoutUrl,
              ...checkoutAnalytics,
            },
            context,
            idempotencyKey,
          ),
        );
        const destination = new URL(session.checkoutUrl);
        const validMerchant =
          destination.origin === url.origin &&
          destination.pathname === `${basePath}/checkout` &&
          /^[a-f0-9]{32}$/.test(destination.searchParams.get("checkout") || "");
        const validHosted =
          destination.origin === baseUrl.origin &&
          destination.protocol === baseUrl.protocol &&
          /^\/checkout\/session\/[^/]+$/.test(destination.pathname);
        if (!validMerchant && !validHosted)
          throw new Error("Invalid checkout destination");
        return json({ checkoutUrl: destination.href });
      } catch (error) {
        console.error("Checkout session creation failed", error);
        if (error.response) {
          const details = await error.response.json().catch(() => ({}));
          return json(
            {
              error: details.detail || "Checkout could not be started",
              code: details.code,
              stockIssues: details.stockIssues,
            },
            error.status,
          );
        }
        return json({ error: "Checkout is temporarily unavailable" }, 502);
      }
    }

    const store = await getCachedStorefront(client, cachePrefix, context, ctx);
    store.content = config;
    store.pagePath = url.pathname;
    store.basePath = basePath;
    store.origin = url.origin;
    store.marketHandle = context.market;
    store.locale = store.locale || context.locale;
    splitCampaign(store);

    if (url.pathname === "/sitemap.xml") {
      return new Response(sitemapXml(site, store), {
        headers: {
          ...SECURITY_HEADERS,
          "content-type": "application/xml; charset=utf-8",
          "cache-control": "public, max-age=300, stale-while-revalidate=3600",
        },
      });
    }
    if (url.pathname === "/search-index.json") {
      return new Response(JSON.stringify(searchIndex(store)), {
        headers: {
          ...SECURITY_HEADERS,
          "content-type": "application/json; charset=utf-8",
          "cache-control": "public, max-age=300, stale-while-revalidate=3600",
        },
      });
    }
    if (url.pathname === "/catalog.json") {
      await loadAvailability(client, store.products || [], context);
      return json({
        products: store.products,
        currency: store.currency,
        locale: store.locale,
      });
    }
    if (url.pathname === "/") {
      await loadAvailability(
        client,
        store.products || [],
        context,
      );
      return home(site, store);
    }
    if (/^\/collections\/?$/.test(url.pathname))
      return collectionsPage(site, store);
    if (/^\/collections\/all\/?$/.test(url.pathname)) {
      const { entries } = await loadAvailability(
        client,
        store.products || [],
        context,
      );
      return allProductsPage(site, store, entries);
    }
    if (/^\/cart\/?$/.test(url.pathname)) return cartPage(site, store);
    if (/^\/checkout\/complete\/?$/.test(url.pathname)) {
      await loadAvailability(
        client,
        (store.products || []).slice(0, 4),
        context,
      );
      return completePage(site, store);
    }
    const collectionHandle = routeHandle(url.pathname, "collections");
    if (collectionHandle !== null) {
      const collection =
        store.collections?.find((entry) => entry.handle === collectionHandle) ||
        (store.campaign?.handle === collectionHandle ? store.campaign : null);
      if (collection) {
        const products = resolveCollectionProducts(store, collection);
        const { entries } = await loadAvailability(client, products, context);
        return collectionPage(site, store, collection, products, entries);
      }
    }
    const productHandle = routeHandle(url.pathname, "products");
    if (productHandle !== null) {
      const product = store.products?.find(
        (entry) => entry.handle === productHandle,
      );
      if (product) {
        const related = (store.products || [])
          .filter((entry) => entry.id !== product.id)
          .slice(0, 4);
        await loadAvailability(
          client,
          [product, ...related, ...matchingProducts(store, product)],
          context,
        );
        return productPage(
          site,
          store,
          product,
          url.searchParams.get("variant"),
        );
      }
    }
    const t = ui(store.locale);
    return page(
      site,
      store,
      t.notFound,
      notFoundBody(t, store),
      404,
      { cacheable: false },
    );
  } catch (error) {
    console.error("Storefront request failed", error);
    if (
      [
        "/checkout/start",
        "/newsletter/subscribe",
        "/stock/subscribe",
        "/reai/availabilities",
        "/reai/cart-quote",
        "/reai/analytics",
        "/catalog.json",
        "/search-index.json",
      ].includes(url.pathname)
    )
      return json({ error: "Service is temporarily unavailable" }, 502);
    if (url.pathname === "/sitemap.xml")
      return new Response("Service is temporarily unavailable", {
        status: 502,
        headers: {
          ...SECURITY_HEADERS,
          "content-type": "text/plain; charset=utf-8",
          "cache-control": "no-store",
        },
      });
    const t = ui(resolvedLocale);
    return page(
      null,
      {
        locale: resolvedLocale,
        basePath,
        origin: url.origin,
        content: config,
        pagePath: url.pathname,
      },
      t.temporarilyUnavailable,
      `<section class="shell inner-page"><span class="eyebrow">${t.tryAgain}</span><h1>${t.unavailableHeading}</h1><p class="lead">${t.unavailableText}</p></section>`,
      502,
      { cacheable: false },
    );
  }
}
