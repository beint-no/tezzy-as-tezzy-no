import {
  quantityControl,
  undoControl,
  rememberCartFocus,
  restoreCartFocus,
} from "./assets/cart-controls.js";
const CART_KEY = "reai-storefront-cart-v1";
const CHECKOUT_KEY = "reai-storefront-checkout-key-v1";
const SESSION_KEY = "reai-storefront-session-v1";
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const nb = /^(?:nb|nn|no)(?:-|$)/i.test(document.documentElement.lang);
const text = nb
  ? {
      outOfStock: "Utsolgt",
      stockLimit: (n) => `Bare ${n} kan kjøpes. Reduser antallet.`,
      stockMax: (n) => `Bare ${n} kan kjøpes.`,
      added: "Lagt i handlekurven.",
      saveError: "Nettleseren kunne ikke lagre handlekurven.",
      empty: "Handlekurven er tom.",
      unavailable: "Utilgjengelig produkt",
      removeToContinue: "Fjern produktet for å fortsette",
      quantity: "Antall for",
      remove: "Fjern",
      total: "Sum",
      loading: "Laster handlekurven…",
      cartError: "Handlekurven kunne ikke lastes. Prøv igjen.",
      retry: "Prøv igjen",
      checkout: "Gå til kassen",
      opening: "Åpner kassen…",
      checkoutError: "Kunne ikke starte kassen.",
      signingUp: "Sender påmelding…",
      signupSuccess: "Påmeldingen er mottatt.",
      signupError: "Påmelding er midlertidig utilgjengelig. Prøv igjen senere.",
      subscribe: "Meld meg på",
      photos: "Produktbilder",
      close: "Lukk",
      clearSearch: "Tøm søket",
      enlargePhoto: "Forstørr bildet",
      previousPhoto: "Forrige bilde",
      nextPhoto: "Neste bilde",
      share: "Del",
      linkCopied: "Lenke kopiert",
      copyFromAddressBar: "Kopier lenken fra adressefeltet",
      consentTitle: "Statistikk",
      consentText:
        "Vi vil gjerne se hvilke sider og produkter som blir besøkt, så vi kan gjøre butikken bedre. Da lagrer vi en tilfeldig ID i nettleseren din til du lukker den. Vi bruker ingenting til reklame, og handlekurven virker uansett hva du velger.",
      consentLink: "Les mer om personvern",
      consentAccept: "Godta statistikk",
      consentDecline: "Bare nødvendige",
      consentSettings: "Personvernvalg",
      from: "Fra",
      seeAllResults: (q) => `Se alle treff for «${q}»`,
      noResults: "Ingen treff. Prøv et annet ord.",
      searchSuggestions: "Søkeforslag",
      recentlyViewed: "Nylig sett",
      popular: "Utvalgte produkter",
      browseAll: "Se alle produkter",
    }
  : {
      outOfStock: "Out of stock",
      stockLimit: (n) => `Only ${n} can be purchased. Reduce the quantity.`,
      stockMax: (n) => `Only ${n} can be purchased.`,
      added: "Added to cart.",
      saveError: "Your browser could not save the cart.",
      empty: "Your cart is empty.",
      unavailable: "Unavailable product",
      removeToContinue: "Remove this item to continue",
      quantity: "Quantity for",
      remove: "Remove",
      total: "Total",
      loading: "Loading cart…",
      cartError: "The cart could not be loaded. Please try again.",
      retry: "Try again",
      checkout: "Continue to checkout",
      opening: "Opening checkout…",
      checkoutError: "Checkout could not be started.",
      signingUp: "Submitting…",
      signupSuccess: "Your signup has been received.",
      signupError: "Signup is temporarily unavailable. Please try again later.",
      subscribe: "Subscribe",
      photos: "Product photos",
      close: "Close",
      clearSearch: "Clear search",
      enlargePhoto: "Enlarge photo",
      previousPhoto: "Previous photo",
      nextPhoto: "Next photo",
      share: "Share",
      linkCopied: "Link copied",
      copyFromAddressBar: "Copy the link from the address bar",
      consentTitle: "Statistics",
      consentText:
        "We'd like to see which pages and products are visited so we can improve the store. To do that, we store a random ID in your browser until you close it. Nothing is used for advertising, and your cart works whatever you choose.",
      consentLink: "Read more about privacy",
      consentAccept: "Accept statistics",
      consentDecline: "Only necessary",
      consentSettings: "Privacy choices",
      from: "From",
      seeAllResults: (q) => `See all results for “${q}”`,
      noResults: "No results. Try another word.",
      searchSuggestions: "Search suggestions",
      recentlyViewed: "Recently viewed",
      popular: "Featured products",
      browseAll: "Browse all products",
    };
const context = new URLSearchParams();
for (const key of ["market", "locale"]) {
  const value =
    document.body.dataset[key === "market" ? "storeMarket" : "storeLocale"];
  if (value) context.set(key, value);
}
// Keep market and language when searching from the header.
for (const form of document.querySelectorAll(".header-search")) {
  for (const [name, value] of context) {
    form.append(Object.assign(document.createElement("input"), { type: "hidden", name, value }));
  }
}
const route = (path) =>
  `${document.body.dataset.storeBase || ""}${path}${context.size ? "?" + context : ""}`;
const money = (amount, formatContext) => {
  const digits = Number.isInteger(Number(amount)) ? 0 : 2;
  return new Intl.NumberFormat(formatContext.locale, {
    style: "currency",
    currency: formatContext.currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amount);
};

function analyticsSessionId() {
  try {
    const existing = sessionStorage.getItem(SESSION_KEY);
    if (existing && UUID.test(existing)) return existing;
    const created = crypto.randomUUID();
    sessionStorage.setItem(SESSION_KEY, created);
    return created;
  } catch {
    return null;
  }
}

// Statistics run only after the visitor agrees (ekomloven: the session ID is
// not strictly necessary). Events seen before a choice wait in memory and are
// sent on "accept" or dropped on "decline".
const CONSENT_KEY = "tezzy-analytics-consent-v1";
const analyticsAvailable =
  navigator.doNotTrack !== "1" && !location.hostname.endsWith(".workers.dev");
let consentFallback = null;
let pendingEvents = [];
let consentBanner = null;

// Where this visit came from: standard UTM values in the landing URL and an
// external referring domain (hostname only). Own pages and payment providers
// returning from checkout are not a source. Kept for the visit only after
// consent, so checkout can be credited to the same channel.
const SOURCE_KEY = "tezzy-visit-source-v1";
const UTM_PARAMS = [
  ["utm_source", "utmSource"],
  ["utm_medium", "utmMedium"],
  ["utm_campaign", "utmCampaign"],
  ["utm_id", "utmId"],
  ["utm_content", "utmContent"],
  ["utm_term", "utmTerm"],
];
const UTM_VALUE = /^[\p{L}\p{N} ._+-]{1,100}$/u;
const NOT_A_SOURCE =
  /(^|\.)(tezzy\.no|reai\.no|adyen\.com|adyenpayments\.com|vipps\.no|klarna\.com|klarna\.no)$/i;

function readLandingSource() {
  const source = {};
  const params = new URLSearchParams(location.search);
  for (const [param, field] of UTM_PARAMS) {
    const value = params.get(param)?.trim().toLowerCase();
    if (value && UTM_VALUE.test(value)) source[field] = value;
  }
  try {
    const host = document.referrer
      ? new URL(document.referrer).hostname.toLowerCase()
      : "";
    if (host && host !== location.hostname && !NOT_A_SOURCE.test(host))
      source.referrerHost = host.replace(/^www\./, "");
  } catch {
    // Unreadable referrer: no source.
  }
  return Object.keys(source).length ? source : null;
}
const landingSource = readLandingSource();

function storedSource() {
  try {
    const stored = JSON.parse(sessionStorage.getItem(SOURCE_KEY) || "null");
    return stored && typeof stored === "object" ? stored : null;
  } catch {
    return null;
  }
}

function rememberLandingSource() {
  if (!landingSource || storedSource()) return;
  try {
    sessionStorage.setItem(SOURCE_KEY, JSON.stringify(landingSource));
  } catch {
    // Storage blocked: checkout simply goes without a source.
  }
}

// Sent with checkout so ReAI can link the order to this visit and its source.
function checkoutAnalytics() {
  if (!analyticsAvailable || analyticsConsent() !== "granted") return undefined;
  const sessionId = analyticsSessionId();
  if (!sessionId) return undefined;
  return { sessionId, ...(storedSource() || landingSource || {}) };
}

function analyticsConsent() {
  try {
    const stored = localStorage.getItem(CONSENT_KEY);
    if (stored === "granted" || stored === "denied") return stored;
  } catch {
    // Storage blocked: remember the choice for this page only.
  }
  return consentFallback;
}

function sendEvent(partial) {
  const sessionId = analyticsSessionId();
  if (!sessionId) return;
  const event = { id: crypto.randomUUID(), sessionId, ...partial };
  fetch(route("/reai/analytics"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ events: [event] }),
    keepalive: true,
  }).catch(() => {});
}

function setAnalyticsConsent(value) {
  consentFallback = value;
  try {
    localStorage.setItem(CONSENT_KEY, value);
  } catch {
    // Keep the in-memory choice.
  }
  const queued = pendingEvents;
  pendingEvents = [];
  if (value === "granted") {
    rememberLandingSource();
    queued.forEach(sendEvent);
  } else {
    try {
      sessionStorage.removeItem(SESSION_KEY);
      sessionStorage.removeItem(SOURCE_KEY);
    } catch {
      // Nothing stored.
    }
  }
  if (consentBanner) consentBanner.hidden = true;
}

function showConsentBanner() {
  if (!analyticsAvailable) return;
  if (!consentBanner) {
    const banner = document.createElement("section");
    banner.className = "consent-banner";
    banner.setAttribute("aria-label", text.consentTitle);
    const message = document.createElement("p");
    const title = document.createElement("strong");
    title.textContent = text.consentTitle;
    const link = document.createElement("a");
    link.href = route("/policies/privacy");
    link.textContent = text.consentLink;
    message.append(title, " ", text.consentText, " ", link);
    const actions = document.createElement("div");
    actions.className = "consent-actions";
    const choice = (label, value, extraClass) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `button${extraClass}`;
      button.textContent = label;
      button.addEventListener("click", () => setAnalyticsConsent(value));
      return button;
    };
    actions.append(
      choice(text.consentDecline, "denied", " button-secondary"),
      choice(text.consentAccept, "granted", ""),
    );
    banner.append(message, actions);
    document.body.append(banner);
    consentBanner = banner;
  }
  consentBanner.hidden = false;
}

function trackEvent(kind, extra = {}) {
  if (!analyticsAvailable) return;
  const event = { kind, path: location.pathname || "/", ...extra };
  const consent = analyticsConsent();
  if (consent === "granted") sendEvent(event);
  else if (consent === null && pendingEvents.length < 25) pendingEvents.push(event);
}

if (analyticsAvailable) {
  const consentAtLoad = analyticsConsent();
  if (consentAtLoad === null) showConsentBanner();
  else if (consentAtLoad === "granted") rememberLandingSource();
  const footerBottom = document.querySelector(".footer-bottom > span");
  if (footerBottom) {
    const settings = document.createElement("button");
    settings.type = "button";
    settings.className = "consent-settings";
    settings.textContent = text.consentSettings;
    settings.addEventListener("click", showConsentBanner);
    footerBottom.append(" · ", settings);
  }
}

function checkoutIdempotencyKey() {
  try {
    const existing = sessionStorage.getItem(CHECKOUT_KEY);
    if (existing && UUID.test(existing)) return existing;
    const created = crypto.randomUUID();
    sessionStorage.setItem(CHECKOUT_KEY, created);
    return created;
  } catch {
    return crypto.randomUUID();
  }
}

function clearCheckoutKey() {
  try {
    sessionStorage.removeItem(CHECKOUT_KEY);
  } catch {
    // Ignore storage restriction errors.
  }
}

function readCart() {
  try {
    const value = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
    const rows = new Map();
    if (Array.isArray(value))
      for (const item of value) {
        if (
          UUID.test(item?.variantId) &&
          Number.isInteger(item.quantity) &&
          item.quantity > 0 &&
          item.quantity <= 20
        )
          rows.set(item.variantId, {
            variantId: item.variantId,
            quantity: Math.min(
              20,
              (rows.get(item.variantId)?.quantity || 0) + item.quantity,
            ),
          });
      }
    return [...rows.values()];
  } catch {
    return [];
  }
}
function saveCart(cart) {
  localStorage.setItem(CART_KEY, JSON.stringify(cart));
  clearCheckoutKey();
  updateCount(cart);
}
function updateCount(cart = readCart()) {
  document
    .querySelectorAll("[data-cart-count]")
    .forEach(
      (node) =>
        (node.textContent = String(
          cart.reduce((sum, item) => sum + item.quantity, 0),
        )),
    );
}
updateCount();

const productPageNode = document.querySelector("[data-analytics-product-id]");
const pageProductId = productPageNode?.dataset.analyticsProductId;
// ReAI reads the traffic source from page views, so a visit that lands on a
// product page from a campaign or another site also records a page view.
if (pageProductId && UUID.test(pageProductId)) {
  if (landingSource) trackEvent("page_view", landingSource);
  trackEvent("product_view", { productId: pageProductId });
} else trackEvent("page_view", landingSource || {});

const menuDialog = document.querySelector("[data-menu-dialog]");
const menuButton = document.querySelector("[data-open-menu]");
menuButton?.addEventListener("click", () => {
  if (menuDialog && !menuDialog.open) menuDialog.showModal();
  menuButton.setAttribute("aria-expanded", "true");
});
menuDialog?.addEventListener("close", () =>
  menuButton?.setAttribute("aria-expanded", "false"),
);
document
  .querySelector("[data-close-menu]")
  ?.addEventListener("click", () => menuDialog.close());
// Clicking the dimmed area outside the panel closes the menu.
menuDialog?.addEventListener("click", (event) => {
  if (event.target === menuDialog) menuDialog.close();
});

const dialog = document.querySelector("[data-cart-dialog]");
let opener;
// Adding to the cart keeps the shopper on the page: the button briefly says
// it worked and the cart count in the header goes up.
function confirmAdded(button) {
  const buttons = [button];
  if (button.matches("[data-add-button]")) buttons.push(document.querySelector("[data-sticky-add]"));
  for (const target of buttons.filter(Boolean)) {
    if (!target.dataset.labelBefore) target.dataset.labelBefore = target.textContent;
    target.textContent = `✓ ${text.added.replace(/.$/, "")}`;
    clearTimeout(target.addedTimer);
    target.addedTimer = setTimeout(() => {
      if (!target.disabled) target.textContent = target.dataset.labelBefore;
      delete target.dataset.labelBefore;
    }, 2000);
  }
  document.querySelectorAll(".cart-link").forEach((link) => {
    link.classList.remove("cart-bump");
    void link.offsetWidth;
    link.classList.add("cart-bump");
  });
}

async function openCart(source) {
  if (!dialog) {
    location.assign(route("/cart"));
    return;
  }
  opener = source;
  if (!dialog.open) dialog.showModal();
  await loadCart();
}
document.querySelectorAll("[data-open-cart]").forEach((link) =>
  link.addEventListener("click", (event) => {
    if (
      !dialog ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    openCart(link);
  }),
);
document
  .querySelector("[data-close-cart]")
  ?.addEventListener("click", () => dialog.close());
dialog?.addEventListener("close", () => opener?.focus());
dialog?.addEventListener("click", (event) => {
  const box = dialog.getBoundingClientRect();
  if (
    event.target === dialog &&
    (event.clientX < box.left ||
      event.clientX > box.right ||
      event.clientY < box.top ||
      event.clientY > box.bottom)
  )
    dialog.close();
});
document.querySelectorAll("[data-add-to-cart]").forEach((form) =>
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    const selected = form.elements.variantId.selectedOptions?.[0];
    if (button.disabled || selected?.dataset.outOfStock === "true") return;
    const variantId = form.elements.variantId.value,
      quantity = Number(form.elements.quantity.value);
    if (
      !UUID.test(variantId) ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > 20
    )
      return;
    const cart = readCart(),
      existing = cart.find((item) => item.variantId === variantId);
    if (existing)
      existing.quantity = Math.min(existing.quantity + quantity, 20);
    else cart.push({ variantId, quantity });
    const message = form.querySelector("[data-add-message]");
    try {
      saveCart(cart);
      trackEvent("add_to_cart", { variantId, quantity });
      message.textContent = text.added;
      message.classList.add("visually-hidden");
      confirmAdded(button);
    } catch {
      message.classList.remove("visually-hidden");
      message.textContent = text.saveError;
    }
  }),
);
const variantSelect = document.querySelector("#variant");
variantSelect?.addEventListener("change", () => {
  const option = variantSelect.selectedOptions[0];
  const price = document.querySelector("[data-variant-price]");
  price.textContent = option.dataset.price;
  if (option.dataset.reference) {
    const strike = document.createElement("s");
    strike.textContent = option.dataset.reference;
    price.append(" ", strike);
  }
  document.querySelector("[data-variant-sku]").textContent = option.dataset.sku
    ? `SKU: ${option.dataset.sku}`
    : "";
  // Stock status, delivery time and the buy buttons follow the chosen variant.
  const unavailable = option.dataset.outOfStock === "true";
  const availability = document.querySelector("[data-availability]");
  if (availability) availability.hidden = unavailable;
  const addButton = document.querySelector("[data-add-button]");
  if (addButton) {
    const label = unavailable ? addButton.dataset.labelOut : addButton.dataset.labelAdd;
    for (const button of [addButton, document.querySelector("[data-sticky-add]")]) {
      if (!button) continue;
      button.disabled = unavailable;
      button.textContent = label;
    }
  }
  const stickyPrice = document.querySelector("[data-sticky-price]");
  if (stickyPrice) stickyPrice.textContent = option.dataset.price;
});
// On phones, keep price and buy button at the bottom once the real button
// has scrolled out of view above.
const stickyBuy = document.querySelector("[data-sticky-buy]");
const mainAddButton = document.querySelector("[data-add-button]");
if (stickyBuy && mainAddButton && "IntersectionObserver" in window) {
  new IntersectionObserver(([entry]) => {
    stickyBuy.hidden = entry.isIntersecting || entry.boundingClientRect.top > 0;
  }).observe(mainAddButton);
  stickyBuy.querySelector("[data-sticky-add]")?.addEventListener("click", () => mainAddButton.click());
}
const galleryButtons = [...document.querySelectorAll("[data-gallery-image]")];
// Set by the photo carousel below when the product has several photos.
let galleryCarousel = null;
const showGalleryImage = (button) => {
  if (galleryCarousel) return galleryCarousel(button);
  const image = button?.querySelector("img");
  if (!image) return;
  const main = document.querySelector("[data-gallery-main]");
  const large = image.cloneNode();
  // The thumbnail asks for a 96px copy; the main image needs its own size.
  const mainSizes = main.querySelector("img")?.getAttribute("sizes");
  if (mainSizes) large.setAttribute("sizes", mainSizes);
  large.setAttribute("loading", "eager");
  main.replaceChildren(large);
  galleryButtons.forEach((item) =>
    item.setAttribute("aria-pressed", String(item === button)),
  );
};
galleryButtons.forEach((button) =>
  button.addEventListener("click", () => showGalleryImage(button)),
);
// Show the photo that matches the chosen colour, when the store has one.
variantSelect?.addEventListener("change", () => {
  const index = variantSelect.selectedOptions[0]?.dataset.imageIndex;
  if (index !== undefined) showGalleryImage(galleryButtons[Number(index)]);
});
// Tap the main product photo to see it full screen. Tap the photo again to
// zoom in and pan; arrows, swipes and the keyboard move between photos.
const galleryMain = document.querySelector("[data-gallery-main]");
if (galleryMain && galleryMain.querySelector("img")) {
  const largestSource = (image) => {
    const candidates = (image.getAttribute("srcset") || "")
      .split(",")
      .map((entry) => entry.trim().split(/\s+/))
      .filter(([url, width]) => url && /^\d+w$/.test(width || ""))
      .map(([url, width]) => ({ url, width: parseInt(width, 10) }));
    candidates.sort((a, b) => b.width - a.width);
    return candidates[0]?.url || image.currentSrc || image.src;
  };
  const photos = () => {
    const thumbs = galleryButtons.map((button) => button.querySelector("img")).filter(Boolean);
    return thumbs.length ? thumbs : [galleryMain.querySelector("img")];
  };
  const dialog = document.createElement("dialog");
  dialog.className = "lightbox";
  dialog.setAttribute("aria-label", text.photos);
  const element = (tag, className, attributes = {}, content = "") => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    node.textContent = content;
    return node;
  };
  const closeButton = element("button", "lightbox-close", { type: "button", "aria-label": text.close }, "×");
  const stage = element("div", "lightbox-stage");
  const large = element("img", "", { alt: "" });
  stage.append(large);
  const stepButtons = [
    element("button", "lightbox-nav lightbox-prev", { type: "button", "aria-label": text.previousPhoto, "data-lightbox-step": "-1" }, "‹"),
    element("button", "lightbox-nav lightbox-next", { type: "button", "aria-label": text.nextPhoto, "data-lightbox-step": "1" }, "›"),
  ];
  const counter = element("p", "lightbox-count");
  dialog.append(closeButton, stage, ...stepButtons, counter);
  document.body.append(dialog);
  let current = 0;
  const show = (index) => {
    const list = photos();
    current = (index + list.length) % list.length;
    const source = list[current];
    stage.classList.remove("zoomed");
    large.src = largestSource(source);
    large.alt = source.alt || "";
    counter.textContent = list.length > 1 ? `${current + 1} / ${list.length}` : "";
    stepButtons.forEach((button) => (button.hidden = list.length < 2));
  };
  const open = () => {
    const pressed = galleryButtons.findIndex((button) => button.getAttribute("aria-pressed") === "true");
    show(Math.max(pressed, 0));
    dialog.showModal();
  };
  galleryMain.classList.add("zoomable");
  galleryMain.tabIndex = 0;
  galleryMain.setAttribute("role", "button");
  galleryMain.setAttribute("aria-label", text.enlargePhoto);
  galleryMain.addEventListener("click", open);
  galleryMain.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      open();
    }
  });
  closeButton.addEventListener("click", () => dialog.close());
  stepButtons.forEach((button) =>
    button.addEventListener("click", () => show(current + Number(button.dataset.lightboxStep))),
  );
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog || event.target === stage) dialog.close();
  });
  large.addEventListener("click", (event) => {
    const zoomed = stage.classList.toggle("zoomed");
    if (zoomed) {
      const box = large.getBoundingClientRect();
      const x = (event.clientX - box.left) / box.width;
      const y = (event.clientY - box.top) / box.height;
      requestAnimationFrame(() => {
        stage.scrollLeft = x * stage.scrollWidth - stage.clientWidth / 2;
        stage.scrollTop = y * stage.scrollHeight - stage.clientHeight / 2;
      });
    }
  });
  dialog.addEventListener("keydown", (event) => {
    if (event.key === "ArrowLeft") show(current - 1);
    if (event.key === "ArrowRight") show(current + 1);
  });
  let touchStart = null;
  stage.addEventListener("touchstart", (event) => {
    touchStart = event.touches.length === 1 ? event.touches[0].clientX : null;
  }, { passive: true });
  stage.addEventListener("touchend", (event) => {
    if (touchStart === null || stage.classList.contains("zoomed")) return;
    const distance = event.changedTouches[0].clientX - touchStart;
    if (Math.abs(distance) > 50) show(current + (distance < 0 ? 1 : -1));
    touchStart = null;
  });
}
// Clickable option boxes. Choosing a value selects the variant that keeps as
// many of the other choices as possible, preferring variants in stock.
const optionPickers = document.querySelector("[data-option-pickers]");
if (optionPickers && variantSelect) {
  const variantOptions = [...variantSelect.options];
  const valuesOf = (option) => {
    try {
      return JSON.parse(option?.dataset.values || "[]");
    } catch {
      return [];
    }
  };
  const fieldsets = [...optionPickers.querySelectorAll("fieldset")];
  const syncPickers = () => {
    const current = valuesOf(variantSelect.selectedOptions[0]);
    fieldsets.forEach((fieldset, index) => {
      fieldset.querySelector("[data-option-current]").textContent =
        current[index] ?? "";
      fieldset.querySelectorAll("input").forEach((input) => {
        input.checked = input.value === current[index];
        const match = variantOptions.find((option) =>
          valuesOf(option).every((value, other) =>
            other === index ? value === input.value : value === current[other],
          ),
        );
        const unavailable = !match || match.dataset.outOfStock === "true";
        input.closest("label").classList.toggle("is-unavailable", unavailable);
        // Tell screen readers too, not only with the crossed-out look.
        input.setAttribute(
          "aria-label",
          unavailable
            ? `${input.value} (${document.documentElement.lang.startsWith("en") ? "not available with your other choices" : "finnes ikke med de andre valgene dine"})`
            : input.value,
        );
      });
    });
  };
  optionPickers.addEventListener("change", (event) => {
    const index = fieldsets.indexOf(event.target.closest("fieldset"));
    const wanted = fieldsets.map(
      (fieldset) => fieldset.querySelector("input:checked")?.value ?? "",
    );
    const score = (option) =>
      valuesOf(option).filter((value, other) => value === wanted[other])
        .length + (option.dataset.outOfStock === "true" ? 0 : 0.5);
    const best = variantOptions
      .filter((option) => valuesOf(option)[index] === wanted[index])
      .sort((a, b) => score(b) - score(a))[0];
    if (best) {
      variantSelect.value = best.value;
      variantSelect.dispatchEvent(new Event("change"));
    }
  });
  variantSelect.addEventListener("change", syncPickers);
  optionPickers.hidden = false;
  document.querySelector("[data-variant-select-wrap]").hidden = true;
  syncPickers();
}
const cartRoot = document.querySelector("[data-cart-items]");
const checkoutButton = document.querySelector("[data-start-checkout]");
const checkoutError = document.querySelector("[data-checkout-error]");
const cartTotal = document.querySelector("[data-cart-total]");
let catalog = null,
  quote = null,
  stockIssues = new Map(),
  // The most of each variant that can be bought, learned from the stock
  // check, so + stops there instead of failing afterwards.
  stockLimits = new Map(),
  loading = null,
  starting = false,
  removed = null,
  requoteAgain = false;
function report(message) {
  checkoutError.textContent = message;
  checkoutError.hidden = false;
}
function mutate(cart) {
  try {
    saveCart(cart);
    stockIssues.clear();
    checkoutError.hidden = true;
  } catch {
    report(text.saveError);
  }
  if (!cart.length) {
    quote = null;
    renderCart();
  } else {
    // Show the new amounts straight away from the prices we already have,
    // then confirm them with ReAI in the background.
    if (quote || catalog) renderCart();
    loadCart();
  }
}

function buildVariantLookup() {
  if (quote) {
    const map = new Map();
    const wanted = new Map(readCart().map((i) => [i.variantId, i.quantity]));
    // The quote's totals only count once it covers exactly this cart.
    let current = wanted.size === (quote.lines || []).length;
    for (const line of quote.lines || []) {
      const meta = quote.items?.[line.variantId];
      const same = wanted.get(line.variantId) === Number(line.quantity);
      if (!same) current = false;
      map.set(line.variantId, {
        title: meta?.title || text.unavailable,
        handle: meta?.handle || null,
        options: meta?.options || [],
        image: meta?.image?.url || null,
        lineTotal: same ? Number(line.total) : NaN,
        unitPrice: Number(line.unitPrice),
        outOfStock: false,
      });
    }
    return {
      formatContext: { locale: quote.locale, currency: quote.currency },
      variants: map,
      authoritativeTotal: current ? Number(quote.total) : null,
    };
  }
  if (catalog) {
    const map = new Map(
      catalog.products.flatMap((p) =>
        p.variants.map((v) => [
          v.id,
          {
            title: p.title,
            handle: p.handle,
            options: v.options || [],
            image: p.images?.[0]?.url || null,
            unitPrice: Number(v.price),
            outOfStock: Boolean(v.outOfStock),
          },
        ]),
      ),
    );
    return {
      formatContext: { locale: catalog.locale, currency: catalog.currency },
      variants: map,
      authoritativeTotal: null,
    };
  }
  return null;
}

// A rubbish-bin icon for the remove button. The button's label names it.
function binIcon() {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "20");
  svg.setAttribute("height", "20");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  for (const d of [
    "M4 7h16",
    "M10 11v6",
    "M14 11v6",
    "M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12",
    "M9 7V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3",
  ]) {
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}

// Only https photo addresses are shown in the cart.
function cartPhoto(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

function renderCart() {
  if (!cartRoot) return;
  const cart = readCart();
  // Nothing to pay for: hide the checkout button and its note.
  const checkoutBar = checkoutButton?.closest(".cart-checkout-bar");
  if (checkoutBar) checkoutBar.hidden = !cart.length;
  const focus = rememberCartFocus(cartRoot);
  if (!cart.length) {
    cartRoot.replaceChildren();
    if (removed)
      cartRoot.append(
        undoControl(
          removed.label,
          () => {
            const rows = readCart();
            if (!rows.some((x) => x.variantId === removed.item.variantId))
              rows.splice(removed.index, 0, removed.item);
            removed = null;
            mutate(rows);
          },
          nb,
        ),
      );
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = text.empty;
    cartRoot.append(empty);
    checkoutButton.disabled = true;
    cartTotal.textContent = "";
    restoreCartFocus(cartRoot, focus);
    return;
  }
  const lookup = buildVariantLookup();
  if (!lookup) return;
  const { variants, formatContext, authoritativeTotal } = lookup;
  cartRoot.replaceChildren();
  if (removed)
    cartRoot.append(
      undoControl(
        removed.label,
        () => {
          const rows = readCart();
          if (!rows.some((x) => x.variantId === removed.item.variantId))
            rows.splice(removed.index, 0, removed.item);
          removed = null;
          mutate(rows);
        },
        nb,
      ),
    );
  let total = 0;
  for (const item of cart) {
    const found = variants.get(item.variantId),
      row = document.createElement("div");
    row.className = "cart-row";
    const name = document.createElement("div"),
      title = document.createElement(found?.handle ? "a" : "span");
    title.textContent = found?.title || text.unavailable;
    if (found?.handle) {
      const target = new URL(
        route(`/products/${encodeURIComponent(found.handle)}`),
        location.origin,
      );
      target.searchParams.set("variant", item.variantId);
      title.href = target.pathname + target.search;
    }
    name.append(title);
    if (found?.options?.length) {
      const options = document.createElement("small");
      options.textContent = found.options
        .map((o) => `${o.name}: ${o.value}`)
        .join(" · ");
      name.append(options);
    }
    const lineAmount = found
      ? Number.isFinite(found.lineTotal)
        ? found.lineTotal
        : found.unitPrice * item.quantity
      : null;
    const detail = document.createElement("span");
    detail.textContent =
      found && Number.isFinite(lineAmount)
        ? money(lineAmount, formatContext)
        : text.removeToContinue;
    function removeLine() {
      removed = {
        item: { ...item },
        label: title.textContent,
        index: cart.indexOf(item),
      };
      trackEvent("remove_from_cart", {
        variantId: item.variantId,
        quantity: item.quantity,
      });
      mutate(cart.filter((i) => i.variantId !== item.variantId));
    }
    const quantity = quantityControl(
      item.quantity,
      title.textContent,
      item.variantId,
      (next) => {
        if (next === 0) removeLine();
        else {
          item.quantity = next;
          mutate(cart);
        }
      },
      nb,
      stockLimits.get(item.variantId),
    );
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "cart-remove";
    remove.title = text.remove;
    remove.append(binIcon());
    remove.setAttribute("aria-label", `${text.remove} ${title.textContent}`);
    remove.dataset.cartFocus = item.variantId + ":remove";
    remove.addEventListener("click", removeLine);
    // A small photo beside the name. The name next to it already says what
    // it shows, so screen readers skip the image.
    const line = document.createElement("div");
    line.className = "cart-line";
    const photo = cartPhoto(found?.image);
    if (photo) {
      const image = document.createElement("img");
      image.className = "cart-thumb";
      image.src = photo;
      image.alt = "";
      image.width = 64;
      image.height = 64;
      image.loading = "lazy";
      image.decoding = "async";
      line.append(image);
    }
    line.append(name);
    row.append(line, detail, quantity, remove);
    const issue = stockIssues.get(item.variantId);
    const limit = stockLimits.get(item.variantId);
    if (!found?.outOfStock && !issue && limit && item.quantity >= limit) {
      const note = document.createElement("p");
      note.className = "cart-stock-note";
      note.setAttribute("role", "status");
      note.textContent = text.stockMax(limit);
      row.append(note);
    }
    if (found?.outOfStock || issue) {
      const warning = document.createElement("p");
      warning.className = "cart-stock-error";
      warning.setAttribute("role", "status");
      warning.textContent =
        found?.outOfStock || issue.maximumQuantity === 0
          ? text.outOfStock
          : text.stockLimit(issue.maximumQuantity);
      row.append(warning);
    }
    cartRoot.append(row);
    if (Number.isFinite(lineAmount)) total += lineAmount;
  }
  const finalTotal = Number.isFinite(authoritativeTotal)
    ? authoritativeTotal
    : total;
  checkoutButton.disabled =
    starting ||
    cart.some(
      (i) =>
        !variants.has(i.variantId) ||
        variants.get(i.variantId).outOfStock ||
        stockIssues.has(i.variantId),
    );
  cartTotal.textContent = `${text.total}: ${money(finalTotal, formatContext)}`;
  restoreCartFocus(cartRoot, focus);
}
async function loadCart() {
  if (!cartRoot) return;
  if (loading) {
    // Ask again once the current request is done, so quick taps on + and −
    // all end up in the final prices.
    requoteAgain = true;
    return loading;
  }
  const cart = readCart();
  if (!cart.length) {
    quote = null;
    checkoutError.hidden = true;
    renderCart();
    return;
  }
  checkoutButton.disabled = true;
  // Keep the lines on screen while prices are refreshed; only an empty
  // cart area shows the loading text.
  if (cartRoot.querySelector(".cart-row")) {
    cartRoot.setAttribute("aria-busy", "true");
    cartTotal.classList.add("is-updating");
  } else {
    cartRoot.textContent = text.loading;
    cartTotal.textContent = "";
  }
  checkoutError.hidden = true;
  loading = (async () => {
    try {
      const quoteResponse = await fetch(route("/reai/cart-quote"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lines: cart }),
        cache: "no-store",
      });
      if (quoteResponse.ok) {
        quote = await quoteResponse.json();
        renderCart();
        return;
      }
      if (quoteResponse.status === 409) {
        const details = await quoteResponse.json().catch(() => ({}));
        stockIssues = new Map(
          (details.stockIssues || []).map((i) => [i.variantId, i]),
        );
        // Lower a line to what can be bought instead of showing an error,
        // then ask for prices again.
        let capped = false;
        const rows = readCart().map((line) => {
          const max = stockIssues.get(line.variantId)?.maximumQuantity;
          if (!Number.isInteger(max) || max < 1) return line;
          stockLimits.set(line.variantId, max);
          if (line.quantity <= max) return line;
          capped = true;
          return { ...line, quantity: max };
        });
        if (capped) {
          try {
            saveCart(rows);
            stockIssues.clear();
            requoteAgain = true;
            return;
          } catch {
            // Keep the error line when the cart cannot be saved.
          }
        }
      }
      quote = null;
      const response = await fetch(route("/catalog.json"), {
        cache: "no-store",
      });
      if (!response.ok) throw new Error("Catalog unavailable");
      catalog = await response.json();
      renderCart();
    } catch {
      quote = null;
      catalog = null;
      cartRoot.textContent = text.cartError;
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "text-button";
      retry.textContent = text.retry;
      retry.addEventListener("click", loadCart);
      cartRoot.append(retry);
      checkoutButton.disabled = true;
    } finally {
      loading = null;
      cartRoot.removeAttribute("aria-busy");
      cartTotal.classList.remove("is-updating");
      if (requoteAgain) {
        requoteAgain = false;
        loadCart();
      }
    }
  })();
  return loading;
}
if (cartRoot && !dialog) loadCart();
checkoutButton?.addEventListener("click", async () => {
  if (checkoutButton.disabled || starting) return;
  starting = true;
  checkoutButton.disabled = true;
  checkoutButton.textContent = text.opening;
  checkoutError.hidden = true;
  trackEvent("checkout_view");
  try {
    const response = await fetch(route("/checkout/start"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": checkoutIdempotencyKey(),
      },
      body: JSON.stringify({
        lines: readCart(),
        analytics: checkoutAnalytics(),
      }),
    });
    const result = await response.json();
    if (!response.ok || !result.checkoutUrl) {
      stockIssues = new Map(
        (result.stockIssues || []).map((i) => [i.variantId, i]),
      );
      throw new Error(result.error || text.checkoutError);
    }
    clearCheckoutKey();
    location.assign(result.checkoutUrl);
  } catch (error) {
    report(error.message || text.checkoutError);
    checkoutError.focus();
    starting = false;
    checkoutButton.textContent = text.checkout;
    renderCart();
  }
});
window.addEventListener("storage", (event) => {
  if (event.key === CART_KEY) {
    clearCheckoutKey();
    updateCount();
    loadCart();
  }
});
document
  .querySelectorAll("[data-newsletter], [data-stock-signup]")
  .forEach((signup) =>
    signup.addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = event.currentTarget,
        button = form.querySelector("button"),
        status = form.querySelector("[data-newsletter-status]");
      if (
        button.disabled ||
        !form.reportValidity() ||
        !form.elements.consent.checked
      )
        return;
      button.disabled = true;
      status.textContent = text.signingUp;
      try {
        const response = await fetch(
          route(
            form.hasAttribute("data-stock-signup")
              ? "/stock/subscribe"
              : "/newsletter/subscribe",
          ),
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              email: form.elements.email.value.trim(),
              consent: form.elements.consent.checked,
              website: form.elements.website?.value || "",
              locale: document.body.dataset.storeLocale,
              ...(form.hasAttribute("data-stock-signup")
                ? { variantId: form.elements.variantId.value }
                : {}),
            }),
          },
        );
        const result = await response.json();
        if (!response.ok || result.accepted !== true)
          throw new Error("Signup unavailable");
        status.textContent = text.signupSuccess;
        form.reset();
      } catch {
        status.textContent = text.signupError;
      } finally {
        button.disabled = false;
      }
    }),
  );

// Mobile: slide the sticky header away once the footer is on screen.
const siteHeader = document.querySelector(".site-header");
const siteFooter = document.querySelector(".site-footer");
if (siteHeader && siteFooter && "IntersectionObserver" in window) {
  new IntersectionObserver(([entry]) => {
    siteHeader.classList.toggle("footer-in-view", entry.isIntersecting);
  }).observe(siteFooter);
}

// Mobile: scrolling down tucks the search row away so products get more room;
// scrolling up a little, or back near the top, brings it back. The header
// keeps its place in the page, so nothing below it jumps; CSS only clips the
// search row off (by --search-tuck, measured here).
const headerSearch = siteHeader?.querySelector(".header-search");
const narrow = matchMedia("(max-width: 700px)");
if (siteHeader && headerSearch) {
  let lastY = scrollY;
  let ticking = false;
  const measure = () => {
    const header = siteHeader.getBoundingClientRect();
    const search = headerSearch.getBoundingClientRect();
    siteHeader.style.setProperty("--search-tuck", `${Math.max(0, Math.round(header.bottom - search.top + 6))}px`);
  };
  const update = () => {
    ticking = false;
    const y = scrollY;
    if (!narrow.matches || y < siteHeader.offsetHeight) {
      siteHeader.classList.remove("search-tucked");
    } else if (y - lastY > 6) {
      if (!siteHeader.classList.contains("search-tucked")) measure();
      siteHeader.classList.add("search-tucked");
    } else if (lastY - y > 6) {
      siteHeader.classList.remove("search-tucked");
    }
    if (Math.abs(y - lastY) > 6) lastY = y;
  };
  addEventListener("scroll", () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(update);
    }
  }, { passive: true });
  narrow.addEventListener("change", update);
}

// A clear button inside the search fields. The typed text fades out before
// the field empties, and the cursor stays in the field for a new search. CSS
// hides the button while the placeholder shows, so values set by other
// scripts are covered too.
const clearFadeMs = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 180;
for (const input of document.querySelectorAll(".header-search input[type=search], [data-catalog-search]")) {
  const wrap = document.createElement("span");
  wrap.className = "search-clear-wrap";
  input.before(wrap);
  wrap.append(input);
  const button = document.createElement("button");
  button.type = "button";
  button.className = "search-clear";
  button.setAttribute("aria-label", text.clearSearch);
  button.textContent = "×";
  wrap.append(button);
  button.addEventListener("click", () => {
    input.classList.add("is-clearing");
    setTimeout(() => {
      input.value = "";
      input.classList.remove("is-clearing");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.focus();
    }, clearFadeMs);
  });
}

// Product page: arrow buttons that scroll each sideways product row by
// about one screen, disabled at either end.
for (const productRow of document.querySelectorAll(".product-row")) {
  const rowHeading = productRow.closest(".product-section")?.querySelector(".section-heading");
  if (!rowHeading) continue;
  const english = document.documentElement.lang?.startsWith("en");
  const arrows = document.createElement("div");
  arrows.className = "row-arrows";
  const make = (dir, label, path) => {
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-label", label);
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "20");
    svg.setAttribute("height", "20");
    svg.setAttribute("aria-hidden", "true");
    const line = document.createElementNS("http://www.w3.org/2000/svg", "path");
    line.setAttribute("d", path);
    line.setAttribute("fill", "none");
    line.setAttribute("stroke", "currentColor");
    line.setAttribute("stroke-width", "2.4");
    line.setAttribute("stroke-linecap", "round");
    line.setAttribute("stroke-linejoin", "round");
    svg.append(line);
    button.append(svg);
    button.addEventListener("click", () => {
      productRow.scrollBy({ left: dir * productRow.clientWidth * 0.9, behavior: "smooth" });
    });
    return button;
  };
  const back = make(-1, english ? "Previous products" : "Forrige produkter", "M15 5 8 12l7 7");
  const next = make(1, english ? "Next products" : "Neste produkter", "m9 5 7 7-7 7");
  arrows.append(back, next);
  rowHeading.insertBefore(arrows, rowHeading.querySelector(".text-link"));
  const sync = () => {
    const max = productRow.scrollWidth - productRow.clientWidth;
    arrows.hidden = max <= 2;
    back.disabled = productRow.scrollLeft <= 8;
    next.disabled = productRow.scrollLeft >= max - 8;
  };
  productRow.addEventListener("scroll", sync, { passive: true });
  addEventListener("resize", sync);
  sync();
}

// --- Product suggestions -----------------------------------------------
// One small product list (/search-index.json) feeds the search suggestions,
// the empty cart, "recently viewed" and the not-found page.
let productIndex = null;
const loadProductIndex = () =>
  (productIndex ??= fetch(route("/search-index.json"))
    .then((response) => (response.ok ? response.json() : null))
    .catch(() => null)
    .then((index) => {
      if (!index) productIndex = null;
      return index;
    }));
const productHref = (handle) => route(`/products/${encodeURIComponent(handle)}`);
const indexPrice = (product, index) =>
  product.price == null
    ? ""
    : `${product.from ? `${text.from} ` : ""}${money(product.price, index)}`;
const popularProducts = (index, limit) =>
  [...index.products]
    .filter((product) => product.image)
    .sort((a, b) => a.rank - b.rank)
    .slice(0, limit);

function miniCard(product, index) {
  const link = document.createElement("a");
  link.className = "mini-card";
  link.href = productHref(product.handle);
  const frame = document.createElement("span");
  frame.className = "mini-card-image";
  if (product.image) {
    const image = document.createElement("img");
    image.src = product.image;
    image.alt = "";
    image.loading = "lazy";
    image.decoding = "async";
    frame.append(image);
  }
  const title = document.createElement("span");
  title.className = "mini-card-title";
  title.textContent = product.title;
  const priceTag = document.createElement("span");
  priceTag.className = "mini-card-price";
  priceTag.textContent = indexPrice(product, index);
  link.append(frame, title, priceTag);
  return link;
}

function miniSection(heading, products, index, extraClass = "") {
  const section = document.createElement("section");
  section.className = `mini-section ${extraClass}`.trim();
  const title = document.createElement("h2");
  title.textContent = heading;
  const row = document.createElement("div");
  row.className = "mini-row";
  row.append(...products.map((product) => miniCard(product, index)));
  section.append(title, row);
  return section;
}

// Recently viewed: product handles kept only in this browser.
const RECENT_KEY = "tezzy-recently-viewed-v1";
const readRecent = () => {
  try {
    const value = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(value)
      ? value.filter((handle) => typeof handle === "string").slice(0, 12)
      : [];
  } catch {
    return [];
  }
};
const recentProducts = (index, skip = "") => {
  const byHandle = new Map(index.products.map((product) => [product.handle, product]));
  return readRecent()
    .filter((handle) => handle !== skip)
    .map((handle) => byHandle.get(handle))
    .filter(Boolean);
};
const productPageHandle = (() => {
  if (!document.querySelector("[data-analytics-product-id]")) return "";
  const base = document.body.dataset.storeBase || "";
  const match = location.pathname.slice(base.length).match(/^\/products\/([^/]+)\/?$/);
  try {
    return match ? decodeURIComponent(match[1]) : "";
  } catch {
    return "";
  }
})();
if (productPageHandle) {
  const earlier = readRecent();
  try {
    localStorage.setItem(
      RECENT_KEY,
      JSON.stringify(
        [productPageHandle, ...earlier.filter((handle) => handle !== productPageHandle)].slice(0, 12),
      ),
    );
  } catch {
    // Private mode or full storage: just skip the list.
  }
  if (earlier.some((handle) => handle !== productPageHandle)) {
    loadProductIndex().then((index) => {
      if (!index) return;
      const products = recentProducts(index, productPageHandle).slice(0, 8);
      const productSection = document.querySelector("[data-analytics-product-id]");
      if (products.length && productSection)
        productSection.append(
          miniSection(text.recentlyViewed, products, index, "recently-viewed"),
        );
    });
  }
}

// Empty cart: offer something to look at instead of a dead end.
function suggestForEmptyCart(emptyNote) {
  loadProductIndex().then((index) => {
    if (!index || !emptyNote.isConnected || readCart().length) return;
    const holder = emptyNote.parentElement;
    if (!holder || holder.querySelector(".cart-suggestions")) return;
    const recent = recentProducts(index).slice(0, 4);
    const products = recent.length ? recent : popularProducts(index, 4);
    if (!products.length) return;
    const section = miniSection(
      recent.length ? text.recentlyViewed : text.popular,
      products,
      index,
      "cart-suggestions",
    );
    const all = document.createElement("a");
    all.className = "button button-secondary";
    all.href = route("/collections/all");
    all.textContent = text.browseAll;
    section.append(all);
    emptyNote.after(section);
  });
}
for (const root of document.querySelectorAll("[data-cart-items]")) {
  const check = () => {
    const note = root.querySelector(":scope > .empty-state");
    if (note && !root.querySelector(".cart-suggestions")) suggestForEmptyCart(note);
  };
  new MutationObserver(check).observe(root, { childList: true });
  check();
}

// Not-found page reached through an unknown address: show a few products.
const notFound = document.querySelector(".not-found");
if (notFound && !notFound.nextElementSibling?.classList.contains("product-section")) {
  loadProductIndex().then((index) => {
    if (!index) return;
    const recent = recentProducts(index).slice(0, 4);
    const products = recent.length ? recent : popularProducts(index, 4);
    if (products.length)
      notFound.append(
        miniSection(recent.length ? text.recentlyViewed : text.popular, products, index),
      );
  });
}

// Search suggestions under the header search field. Words must all match the
// product name, or the name plus one and the same variant (SKU, colour, size).
// Suppliers name the same colour differently (Samsung «Sort», Xiaomi «Svart»).
const WORD_ALIASES = { svart: ["sort"], sort: ["svart"] };
const has = (haystack, word) =>
  haystack.includes(word) || (WORD_ALIASES[word] || []).some((alias) => haystack.includes(alias));
const matchesQuery = (product, words) =>
  words.every((word) => has(product.text, word)) ||
  product.variants.some((variant) =>
    words.every((word) => has(product.text, word) || has(variant, word)),
  );
let suggestCount = 0;
for (const form of document.querySelectorAll("form.header-search")) {
  const input = form.querySelector('input[type="search"]');
  if (!input) continue;
  const listId = `search-suggest-${++suggestCount}`;
  const list = document.createElement("div");
  list.className = "search-suggest";
  list.id = listId;
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-label", text.searchSuggestions);
  list.hidden = true;
  // The header clips its overflow, so the list lives on <body> and is placed
  // under the field while it is open.
  document.body.append(list);
  const place = () => {
    if (list.hidden) return;
    const box = form.getBoundingClientRect();
    list.style.top = `${Math.round(box.bottom + 6)}px`;
    list.style.left = `${Math.round(box.left)}px`;
    list.style.width = `${Math.round(box.width)}px`;
  };
  addEventListener("resize", place);
  addEventListener("scroll", place, { passive: true });
  const inside = (node) => form.contains(node) || list.contains(node);
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-controls", listId);
  input.setAttribute("aria-expanded", "false");
  let active = -1;
  let timer = 0;
  let lastQuery = "";
  const options = () => [...list.querySelectorAll('[role="option"]')];
  const close = () => {
    list.hidden = true;
    active = -1;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  };
  const highlight = (next) => {
    const items = options();
    if (!items.length) return;
    active = (next + items.length) % items.length;
    items.forEach((item, i) => item.setAttribute("aria-selected", String(i === active)));
    input.setAttribute("aria-activedescendant", items[active].id);
    items[active].scrollIntoView({ block: "nearest" });
  };
  const render = async () => {
    const query = input.value.trim();
    lastQuery = query;
    if (query.length < 2) return close();
    const index = await loadProductIndex();
    if (!index || query !== lastQuery || document.activeElement !== input) return;
    const lower = query.toLowerCase();
    const words = lower.split(/\s+/).filter(Boolean);
    const hits = index.products
      .filter((product) => matchesQuery(product, words))
      .sort(
        (a, b) =>
          Number(!a.title.toLowerCase().startsWith(lower)) -
            Number(!b.title.toLowerCase().startsWith(lower)) ||
          a.rank - b.rank ||
          a.title.localeCompare(b.title, index.locale),
      )
      .slice(0, 6);
    list.replaceChildren();
    active = -1;
    input.removeAttribute("aria-activedescendant");
    if (!hits.length) {
      const none = document.createElement("p");
      none.className = "search-suggest-empty";
      none.textContent = text.noResults;
      list.append(none);
    }
    hits.forEach((product, i) => {
      const item = miniCard(product, index);
      item.className = "search-suggest-item";
      item.id = `${listId}-${i}`;
      item.setAttribute("role", "option");
      item.setAttribute("aria-selected", "false");
      item.tabIndex = -1;
      list.append(item);
    });
    const all = document.createElement("button");
    all.type = "button";
    all.className = "search-suggest-all";
    all.textContent = text.seeAllResults(query);
    all.addEventListener("click", () => form.requestSubmit());
    list.append(all);
    list.hidden = false;
    place();
    input.setAttribute("aria-expanded", "true");
  };
  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(render, 120);
  });
  input.addEventListener("focus", () => {
    loadProductIndex();
    if (input.value.trim().length >= 2) render();
  });
  input.addEventListener("keydown", (event) => {
    if (list.hidden) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      highlight(active + 1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      highlight(active - 1);
    } else if (event.key === "Enter" && active >= 0) {
      event.preventDefault();
      options()[active]?.click();
    } else if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
  });
  for (const area of [form, list])
    area.addEventListener("focusout", (event) => {
      if (!inside(event.relatedTarget)) setTimeout(() => inside(document.activeElement) || close(), 120);
    });
  document.addEventListener("pointerdown", (event) => {
    if (!inside(event.target)) close();
  });
}

// --- Colour dots on product cards ------------------------------------------
// Mouse: hovering a dot shows that colour's photo; clicking opens the product
// in that colour. Touch and keyboard: a tap or Enter picks the colour on the
// card, and the card's links then open the product in that colour.
let lastPointer = "";
document.addEventListener("pointerdown", (event) => {
  lastPointer = event.pointerType;
}, true);
const cardPhoto = (card) =>
  card.querySelector(".product-image > img:not(.product-image-hover)");
function showCardColour(card, dot) {
  const photo = cardPhoto(card);
  if (!photo) return;
  if (!("originalSrc" in photo.dataset)) {
    photo.dataset.originalSrc = photo.getAttribute("src") || "";
    photo.dataset.originalSrcset = photo.getAttribute("srcset") || "";
  }
  const src = dot?.dataset.imageSrc || photo.dataset.originalSrc;
  const srcset = dot?.dataset.imageSrc ? dot.dataset.imageSrcset || "" : photo.dataset.originalSrcset;
  if (photo.getAttribute("src") === src) return;
  if (srcset) photo.setAttribute("srcset", srcset);
  else photo.removeAttribute("srcset");
  photo.setAttribute("src", src);
}
const pickedDot = (card) => card.querySelector('.colour-dot[aria-pressed="true"]');
function linkWithVariant(href, variant) {
  const target = new URL(href, location.href);
  target.searchParams.set("variant", variant);
  return target.pathname + target.search + target.hash;
}
function pickCardColour(card, dot) {
  for (const other of card.querySelectorAll(".colour-dot"))
    other.setAttribute("aria-pressed", String(other === dot));
  card.classList.add("colour-picked");
  card.dataset.colourVariant = dot.dataset.variant;
  showCardColour(card, dot);
  for (const link of card.querySelectorAll('a[href*="/products/"]'))
    link.href = linkWithVariant(link.getAttribute("href"), dot.dataset.variant);
}
document.addEventListener("pointerover", (event) => {
  if (event.pointerType !== "mouse") return;
  const dot = event.target.closest?.(".colour-dot");
  const card = dot?.closest(".product-card");
  if (card) showCardColour(card, dot);
});
document.addEventListener("pointerout", (event) => {
  if (event.pointerType !== "mouse") return;
  const group = event.target.closest?.(".colour-dots");
  if (!group || group.contains(event.relatedTarget)) return;
  const card = group.closest(".product-card");
  if (card) showCardColour(card, pickedDot(card));
});
document.addEventListener("click", (event) => {
  const dot = event.target.closest?.(".colour-dot");
  const card = dot?.closest(".product-card");
  if (!card) return;
  event.preventDefault();
  pickCardColour(card, dot);
  if (lastPointer === "mouse") {
    const link = card.querySelector('a.product-image[href*="/products/"], h3 a[href*="/products/"]');
    if (link) location.href = link.href;
  }
  lastPointer = "";
});

// --- Product photo carousel -------------------------------------------------
// All photos sit side by side in a scroll-snapping row, so a finger swipe
// moves them natively (works the same in every mobile browser). Arrows,
// thumbnails, arrow keys and colour choices scroll the row; the thumbnail
// for the photo in view stays marked. A tap still opens the full-screen view.
const mainPhoto = document.querySelector("[data-gallery-main]");
if (mainPhoto && galleryButtons.length > 1) {
  const frame = document.createElement("div");
  frame.className = "gallery-frame";
  mainPhoto.before(frame);
  frame.append(mainPhoto);
  const sizes = mainPhoto.querySelector("img")?.getAttribute("sizes") || "";
  const startIndex = Math.max(
    galleryButtons.findIndex((button) => button.getAttribute("aria-pressed") === "true"),
    0,
  );
  const track = document.createElement("div");
  track.className = "gallery-track";
  galleryButtons.forEach((button, index) => {
    const slide = document.createElement("div");
    slide.className = "gallery-slide";
    const thumb = button.querySelector("img");
    const photo =
      index === startIndex && mainPhoto.querySelector("img")
        ? mainPhoto.querySelector("img")
        : thumb?.cloneNode();
    if (photo) {
      if (sizes) photo.setAttribute("sizes", sizes);
      if (index !== startIndex) photo.setAttribute("loading", "lazy");
      slide.append(photo);
    }
    track.append(slide);
  });
  mainPhoto.replaceChildren(track);
  mainPhoto.classList.add("has-carousel");
  const markThumb = (index) =>
    galleryButtons.forEach((item, other) =>
      item.setAttribute("aria-pressed", String(other === index)),
    );
  const currentIndex = () => Math.round(track.scrollLeft / Math.max(track.clientWidth, 1));
  galleryCarousel = (button, smooth = true) => {
    const index = galleryButtons.indexOf(button);
    if (index < 0) return;
    track.scrollTo({ left: index * track.clientWidth, behavior: smooth ? "smooth" : "instant" });
    markThumb(index);
  };
  requestAnimationFrame(() => galleryCarousel(galleryButtons[startIndex], false));
  let settle = 0;
  track.addEventListener("scroll", () => {
    clearTimeout(settle);
    settle = setTimeout(() => markThumb(currentIndex()), 80);
  }, { passive: true });
  addEventListener("resize", () => galleryCarousel(galleryButtons[currentIndex()], false));
  const step = (by) => {
    const next = (currentIndex() + by + galleryButtons.length) % galleryButtons.length;
    galleryCarousel(galleryButtons[next]);
  };
  for (const [by, label, symbol, side] of [
    [-1, text.previousPhoto, "‹", "prev"],
    [1, text.nextPhoto, "›", "next"],
  ]) {
    const arrow = document.createElement("button");
    arrow.type = "button";
    arrow.className = `gallery-arrow ${side}`;
    arrow.setAttribute("aria-label", label);
    arrow.textContent = symbol;
    arrow.addEventListener("click", () => step(by));
    frame.append(arrow);
  }
  mainPhoto.addEventListener("keydown", (event) => {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      step(event.key === "ArrowLeft" ? -1 : 1);
    }
  });
}

// --- Share icon on the product photo -----------------------------------------
// Phones open their own share sheet (Messenger, SMS, Snapchat …); elsewhere
// the link is copied. The shared link drops the private return path.
const sharePhoto = document.querySelector("[data-gallery-main]");
if (sharePhoto) {
  let frame = sharePhoto.closest(".gallery-frame");
  if (!frame) {
    frame = document.createElement("div");
    frame.className = "gallery-frame";
    sharePhoto.before(frame);
    frame.append(sharePhoto);
  }
  const svg = (tag, attributes) => {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    return node;
  };
  const icon = svg("svg", { viewBox: "0 0 24 24", width: "20", height: "20", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" });
  icon.append(
    svg("path", { d: "M12 3v12" }),
    svg("path", { d: "M7.5 7.5 12 3l4.5 4.5" }),
    svg("path", { d: "M8 11H6a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-2" }),
  );
  const shareButton = document.createElement("button");
  shareButton.type = "button";
  shareButton.className = "share-button";
  shareButton.setAttribute("aria-label", text.share);
  shareButton.title = text.share;
  shareButton.append(icon);
  const shareStatus = document.createElement("span");
  shareStatus.className = "share-status";
  shareStatus.setAttribute("role", "status");
  frame.append(shareButton, shareStatus);
  let statusTimer = 0;
  const showStatus = (message) => {
    shareStatus.textContent = message;
    shareStatus.classList.add("is-visible");
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => shareStatus.classList.remove("is-visible"), 2500);
  };
  shareButton.addEventListener("click", async () => {
    const url = new URL(location.href);
    for (const key of ["return", "market", "locale"]) url.searchParams.delete(key);
    const title = document.querySelector("h1")?.textContent?.trim() || document.title;
    if (navigator.share && matchMedia("(pointer: coarse)").matches) {
      try {
        await navigator.share({ title, url: url.toString() });
      } catch {
        // The customer closed the share sheet.
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url.toString());
      showStatus(text.linkCopied);
    } catch {
      showStatus(text.copyFromAddressBar);
    }
  });
}

// --- Photos fade in as they arrive -------------------------------------------
// Only photos still loading get the fade, so cached ones never flicker and a
// failed script never hides anything.
const fadePhotos = () => {
  for (const image of document.querySelectorAll(
    ".product-image > img:not(.product-image-hover), .detail-image img",
  )) {
    if (image.complete || image.dataset.fade) continue;
    image.dataset.fade = "";
    image.classList.add("is-loading");
    const done = () => image.classList.remove("is-loading");
    image.addEventListener("load", done, { once: true });
    image.addEventListener("error", done, { once: true });
  }
};
fadePhotos();

// --- Smooth move from a product card to its page ------------------------------
// Browsers with cross-page view transitions slide the tapped photo into the
// product page's photo; others just load the page as before.
document.addEventListener("click", (event) => {
  const link = event.target.closest?.(".product-card a[href]");
  if (!link || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey) return;
  document.querySelectorAll(".vt-photo").forEach((item) => item.classList.remove("vt-photo"));
  link.closest(".product-card")?.querySelector(".product-image")?.classList.add("vt-photo");
  document.documentElement.classList.add("vt-leaving");
});
addEventListener("pageshow", () => {
  document.querySelectorAll(".vt-photo").forEach((item) => item.classList.remove("vt-photo"));
  document.documentElement.classList.remove("vt-leaving");
});
