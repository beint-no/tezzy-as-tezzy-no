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

function safeImageUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
}

const PAYMENT_LOGOS = { vipps: "vipps", visa: "visa", mastercard: "mc", "apple pay": "applepay", "google pay": "googlepay" };
function paymentLogo(name) {
  const key = PAYMENT_LOGOS[String(name).toLowerCase()];
  return key ? `<img class="payment-logo" src="https://checkoutshopper-live.cdn.adyen.com/checkoutshopper/images/logos/${key}.svg" alt="" width="34" height="22" loading="lazy" decoding="async">` : "";
}

function renderPaymentMarks(isNorway) {
  const badges = [
    ...(isNorway ? ["Vipps"] : []),
    "Visa",
    "Mastercard",
    "Apple Pay",
    "Google Pay",
  ];
  return `<div class="co-payment-marks" aria-label="${isNorway ? "Støttede betalingsmåter" : "Supported payment methods"}">${badges
    .map((label) => `<span class="co-pay-pill">${escapeHtml(label)}${paymentLogo(label)}</span>`)
    .join("")}</div>`;
}

export function renderCheckoutPage(s, { completed = false, basePath = "" } = {}) {
  const countries = [...new Set((s.destinations || []).map((d) => d.countryCode))];
  if (!countries.length && s.customer?.countryCode) countries.push(s.customer.countryCode);
  if (!countries.length) countries.push("NO");
  const no = !s.locale || /^(?:no|nb|nn)/i.test(s.locale);
  const t = (en, nb) => (no ? nb : en);
  const lang = no ? "nb" : "en";
  const money = (v) => {
    const digits = Number.isInteger(Number(v)) ? 0 : 2;
    return new Intl.NumberFormat(no ? "nb-NO" : "en-GB", {
      style: "currency",
      currency: s.currency || "NOK",
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(Number(v));
  };
  const local = (path) => `${basePath}${path === "/" ? "/" : path}`;

  const field = (name, label, autocomplete, type = "text", required = true, extra = "") =>
    `<label>${escapeHtml(label)}${required ? ' <span class="co-req" aria-hidden="true">*</span>' : ""}<input id="checkout-${name}" name="${name}" value="${escapeHtml(s.customer?.[name] || "")}" type="${type}" autocomplete="${autocomplete}" maxlength="254" ${required ? "required" : ""} ${extra}><span class="co-field-error" id="checkout-${name}-error" hidden></span></label>`;

  const regionNames = new Intl.DisplayNames([lang], { type: "region" });
  const countryLabel = (code) => {
    try {
      return regionNames.of(code) || code;
    } catch {
      return code;
    }
  };

  const linesHtml = (s.lines || [])
    .map((l) => {
      const img = safeImageUrl(l.imageUrl);
      const optionsText = (l.options || []).map((o) => o.value).filter(Boolean).join(" · ");
      return `<article class="co-product"><div class="co-image">${img ? `<img src="${escapeHtml(img)}" width="72" height="72" alt="${escapeHtml(l.title)}">` : `<div class="co-image-placeholder" aria-hidden="true"></div>`}<span>${Number(l.quantity)}</span></div><div><strong>${escapeHtml(l.title)}</strong>${optionsText ? `<small>${escapeHtml(optionsText)}</small>` : ""}</div><span class="co-line-price">${escapeHtml(money(l.gross))}</span></article>`;
    })
    .join("");

  const codePlaceholder = s.giftCardRedemptionAvailable
    ? t("Discount code or gift card", "Rabattkode eller gavekort")
    : t("Discount code", "Rabattkode");

  const vatAmount = Number(s.vat);
  const showVat = Number.isFinite(vatAmount) && vatAmount > 0;

  const summary = `<div class="co-products">${linesHtml}</div>
  <form data-code-form class="co-discount" ${completed || !s.editable ? "hidden" : ""}><label class="sr-only" for="checkout-code">${escapeHtml(codePlaceholder)}</label><input id="checkout-code" name="code" placeholder="${escapeHtml(codePlaceholder)}" maxlength="100" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-describedby="checkout-code-status"><button type="submit">${t("Apply", "Bruk")}</button></form><p id="checkout-code-status" data-code-status role="status"></p>
  <div class="co-totals">
    <p><span>${t("Subtotal", "Delsum")}</span><span data-subtotal>${escapeHtml(money(s.subtotal))}</span></p>
    <p data-discount-row ${s.discountCode ? "" : "hidden"}><span data-discount-name>${escapeHtml(s.discountCode || "")}</span><span><span data-discount-amount>${escapeHtml(money(-(s.discountGross || 0)))}</span> <button type="button" class="co-text" data-remove-discount ${completed || !s.editable ? "hidden" : ""} aria-label="${t("Remove discount", "Fjern rabatt")}">×</button></span></p>
    <p><span>${t("Shipping", "Frakt")}</span><span data-shipping-price>${s.shippingGross == null ? t("Choose delivery", "Velg levering") : Number(s.shippingGross) === 0 ? t("Free", "Gratis") : escapeHtml(money(s.shippingGross))}</span></p>
    <p data-gift-card-row ${s.giftCardCode ? "" : "hidden"}><span>${t("Gift card", "Gavekort")} <span data-gift-card-name>${s.giftCardCode ? `•••• ${escapeHtml(s.giftCardCode.slice(-4))}` : ""}</span></span><span><span data-gift-card-amount>${escapeHtml(money(-(s.giftCardAmount || 0)))}</span> <button type="button" class="co-text" data-remove-gift-card ${completed || !s.editable ? "hidden" : ""} aria-label="${t("Remove gift card", "Fjern gavekort")}">×</button></span></p>
    <p class="co-total"><strong data-total-label>${s.giftCardCode ? t("Left to pay", "Å betale") : t("Total", "Totalt")}</strong><strong data-total>${escapeHtml(money(s.total))}</strong></p>
    <small data-tax ${showVat ? "" : "hidden"}>${showVat ? `${t("Including VAT", "Inkludert MVA")} ${escapeHtml(money(vatAmount))}` : ""}</small>
  </div>`;

  const storePickup = (s.shippingMethods || []).some(
    (m) => m.id === s.shippingMethodId && m.pickupDetails,
  );
  const finish = completed || s.phase === "complete";
  const isNorway = (s.customer?.countryCode || "NO") === "NO";

  return `<!doctype html>
<html lang="${lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex,nofollow">
  <meta name="theme-color" content="#ffffff">
  <title>${t("Checkout", "Kasse")} · Tezzy</title>
  <link rel="icon" href="${local("/storefront-mark.svg")}" type="image/svg+xml">
  <link rel="stylesheet" href="${local("/checkout.css")}">
  <script type="module" src="${local("/checkout.js")}"></script>
</head>
<body data-checkout="${escapeHtml(JSON.stringify(s))}" data-completed="${finish}" data-cart-return="${completed}" data-store-base="${escapeHtml(basePath)}">
  <div class="co-ribbon" aria-hidden="true"></div>
  <header class="co-header">
    <div class="co-header-inner">
      <a href="${local("/")}" class="co-logo" aria-label="Tezzy – ${t("home", "til forsiden")}"><img src="${local("/tezzy-logo.avif")}" alt="Tezzy" width="494" height="240"></a>
      <a href="${local("/cart")}" class="co-bag" aria-label="${t("Back to cart", "Tilbake til handlekurven")}">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 7h14l1 14H4L5 7Z M8 8V6a4 4 0 0 1 8 0v2"/></svg>
        <span>${t("Cart", "Handlekurv")}</span>
      </a>
    </div>
  </header>
  <main class="co-layout">
    <section class="co-details">
      <a href="${local("/cart")}" class="co-back">‹ ${t("Back to cart", "Tilbake til handlekurven")}</a>
      <nav aria-label="${t("Checkout progress", "Fremdrift i kassen")}" class="co-progress">
        <strong>1. ${t("Details & delivery", "Detaljer og levering")}</strong>
        <span aria-hidden="true">›</span>
        <span>2. ${t("Payment", "Betaling")}</span>
      </nav>
      ${
        finish
          ? `<div class="co-complete">
              <span class="co-kicker">${t("Your order", "Din bestilling")}</span>
              <h1>${s.phase === "complete" ? t("Thank you for your order", "Takk for bestillingen") : t("Confirming your payment", "Bekrefter betalingen")}</h1>
              <p data-result-message>${s.phase === "complete" ? t("Your order is confirmed. We will send your order confirmation by email.", "Bestillingen er bekreftet. Vi sender ordrebekreftelse på e-post.") : t("Please keep this page open while we verify the payment status.", "Hold denne siden åpen mens vi bekrefter betalingsstatusen.")}</p>
              <a class="co-button" href="${local("/collections/all")}"><span>${t("Continue shopping", "Fortsett å handle")}</span><span aria-hidden="true">→</span></a>
            </div>`
          : `<form data-details-form novalidate>
              <fieldset class="co-delivery co-fulfillment">
                <legend>${t("Delivery or pickup", "Levering eller henting")}</legend>
                <div data-fulfillment-options></div>
              </fieldset>
              <h1>${t("Contact", "Kontakt")}</h1>
              ${field("email", t("Email address", "E-postadresse"), "email", "email")}
              ${field("phone", t("Phone", "Telefon"), "tel", "tel")}
              ${field("name", t("Full name", "Fullt navn"), "name")}
              <h2 data-delivery-heading ${storePickup ? "hidden" : ""}>${t("Delivery address", "Leveringsadresse")}</h2>
              <label>${t("Country / region", "Land / region")} <span class="co-req" aria-hidden="true">*</span><select id="checkout-countryCode" name="countryCode" autocomplete="country" required>${countries.map((c) => `<option value="${escapeHtml(c)}" ${c === s.customer?.countryCode ? "selected" : ""}>${escapeHtml(countryLabel(c))}</option>`).join("")}</select><span class="co-field-error" id="checkout-countryCode-error" hidden></span></label>
              <div data-delivery-address ${storePickup ? "hidden" : ""}>
                ${field("addressPart1", t("Street address", "Gateadresse"), "address-line1")}
                ${field("addressPart2", t("Apartment, suite, etc. (optional)", "Leilighet, etasje osv. (valgfritt)"), "address-line2", "text", false)}
                <div class="co-row">
                  ${field("postalCode", t("Postal code", "Postnummer"), "postal-code")}
                  ${field("city", t("City", "Poststed"), "address-level2")}
                </div>
                <div data-province>${field("province", t("State / province (if applicable)", "Stat / region (hvis aktuelt)"), "address-level1", "text", false)}</div>
              </div>
              <fieldset class="co-delivery" data-carrier-delivery ${storePickup || s.shippingRequired === false ? "hidden" : ""}>
                <legend>${t("Delivery method", "Leveringsmåte")}</legend>
                <p class="co-hint">${t("Shipped from Tezzy in Stokke with Bring and PostNord.", "Sendes fra Tezzy i Stokke med Bring og PostNord.")}</p>
                <div data-delivery-options><p>${t("Enter your address to see delivery options.", "Oppgi adressen for å se leveringsalternativer.")}</p></div>
              </fieldset>
              <p class="co-error" data-error role="alert" tabindex="-1" hidden></p>
              <button class="co-button" data-continue type="submit"><span data-continue-label>${t("Continue to payment", "Fortsett til betaling")}</span><span class="co-button-icon" aria-hidden="true">→</span></button>
              <p class="sr-only" data-pay-status role="status"></p>
              <div class="co-trust">
                <p class="co-hint">${t("Secure payment via Adyen", "Sikker betaling via Adyen")}</p>
                ${renderPaymentMarks(isNorway)}
              </div>
              <p data-save-status role="status" class="co-save"></p>
            </form>`
      }
      <footer class="co-policies">
        <a href="${local("/pages/shipping")}">${t("Shipping", "Frakt og levering")}</a>
        <a href="${local("/policies/returns")}">${t("Returns", "Retur")}</a>
        <a href="${local("/policies/privacy")}">${t("Privacy", "Personvern")}</a>
        <a href="${local("/policies/terms")}">${t("Terms", "Kjøpsvilkår")}</a>
        <a href="${local("/pages/contact")}">${t("Contact", "Kontakt")}</a>
      </footer>
    </section>
    <aside class="co-summary">
      <details class="co-summary-mobile" open>
        <summary><span>${t("Order summary", "Ordreoversikt")}</span><strong data-mobile-total>${escapeHtml(money(s.total))}</strong></summary>
        <div>${summary}</div>
      </details>
    </aside>
  </main>
</body>
</html>`;
}
