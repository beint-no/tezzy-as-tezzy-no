const root = document.body;
const basePath = root.dataset.storeBase || "";
const sitePath = (path) => `${basePath}${path === "/" ? "/" : path}`;
let state = JSON.parse(root.dataset.checkout);

const no = !state.locale || /^(?:no|nb|nn)/i.test(state.locale);
const t = (en, nb) => (no ? nb : en);
const money = (v) => {
  const digits = Number.isInteger(Number(v)) ? 0 : 2;
  return new Intl.NumberFormat(no ? "nb-NO" : "en-GB", {
    style: "currency",
    currency: state.currency || "NOK",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(Number(v));
};

const form = document.querySelector("[data-details-form]");
const errorBox = document.querySelector("[data-error]");
const status = document.querySelector("[data-save-status]");
const continueButton = document.querySelector("[data-continue]");
const continueLabel = continueButton?.querySelector("[data-continue-label]");
const continueText = continueLabel?.textContent || "";
const payStatus = document.querySelector("[data-pay-status]");

// The pay button says what is happening while the payment is prepared, so a
// slow response doesn't look like a frozen page. Without a step it resets.
function payButtonStep(step) {
  if (!continueButton) return;
  const label = {
    preparing: t("Preparing your payment …", "Gjør klar betalingen …"),
    redirecting: t("Taking you to payment …", "Sender deg til betaling …"),
  }[step];
  continueButton.classList.toggle("is-busy", Boolean(label));
  if (label) continueButton.setAttribute("aria-busy", "true");
  else continueButton.removeAttribute("aria-busy");
  if (continueLabel) continueLabel.textContent = label || continueText;
  if (payStatus) payStatus.textContent = label || "";
}
const delivery = document.querySelector("[data-delivery-options]");
const customerFields = [
  "email",
  "phone",
  "name",
  "countryCode",
  "addressPart1",
  "addressPart2",
  "postalCode",
  "city",
  "province",
];
let chain = Promise.resolve();
let timer;
let conflict = false;
let submitting = false;
let lastSentCustomer = null;
let options = [];
let discovery = 0;
let choosingOption = null;

const pickupMethod = () =>
  (state.shippingMethods || []).find((m) => m.id === state.shippingMethodId && m.pickupDetails);
let fulfillment = pickupMethod()?.id || "delivery";
const storePickup = () => fulfillment !== "delivery";
const noShipping = () => state.shippingRequired === false;
const fulfillmentSaved = () =>
  storePickup()
    ? pickupMethod()?.id === fulfillment
    : Boolean(state.shippingMethodId) && !pickupMethod();
const deliveryAddress = (c) =>
  JSON.stringify(
    ["name", "countryCode", "addressPart1", "addressPart2", "postalCode", "city", "province"].map(
      (n) => c[n],
    ),
  );
const apiPath = sitePath(`/reai/checkout/${state.id}`);
const customer = () =>
  Object.fromEntries(
    customerFields.map((name) => [name, form?.elements.namedItem(name)?.value.trim() || ""]),
  );
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const draftKey = "tezzy-checkout-details-v1";
const CART_KEY = "reai-storefront-cart-v1";
const COMPLETED_KEY = "tezzy-completed-checkouts-v1";

function readDraft() {
  try {
    const draft = JSON.parse(sessionStorage.getItem(draftKey));
    if (!draft || !Number.isFinite(draft.expiresAt) || draft.expiresAt <= Date.now()) {
      sessionStorage.removeItem(draftKey);
      return null;
    }
    return draft;
  } catch {
    return null;
  }
}

function rememberDraft() {
  if (!form || !state.editable || root.dataset.completed === "true") return;
  try {
    sessionStorage.setItem(
      draftKey,
      JSON.stringify({
        id: state.id,
        expiresAt: Date.now() + 24 * 60 * 60 * 1000,
        base: state.customer,
        sent: lastSentCustomer,
        customer: customer(),
      }),
    );
  } catch {
    // Storage may be unavailable; server autosave still works.
  }
}

function clearDraft() {
  try {
    if (readDraft()?.id === state.id) sessionStorage.removeItem(draftKey);
  } catch {
    // Ignore storage errors.
  }
}

function restoreDraft() {
  const draft = readDraft();
  if (!form || !state.editable || !draft?.customer) return false;
  let restored = false;
  for (const name of customerFields) {
    if (name === "countryCode") continue;
    if (
      !["email", "phone", "name"].includes(name) &&
      draft.customer.countryCode !== state.customer?.countryCode
    )
      continue;
    const input = form.elements.namedItem(name);
    const value = draft.customer[name];
    if (!input || typeof value !== "string" || value.length > 254) continue;
    if (
      draft.id === state.id
        ? state.customer?.[name] !== draft.base?.[name] &&
          state.customer?.[name] !== draft.sent?.[name]
        : input.value
    )
      continue;
    if (input.value !== value) {
      input.value = value;
      restored = true;
    }
  }
  return restored;
}

const restoredDraft = restoreDraft();

function message(value = "") {
  if (errorBox) {
    errorBox.textContent = value;
    errorBox.hidden = !value;
  }
}

function text(selector, value) {
  const node = document.querySelector(selector);
  if (node) node.textContent = value;
}

function refresh(next) {
  state = next;
  renderFulfillment();
  rememberDraft();
  text("[data-subtotal]", money(state.subtotal));
  text("[data-total]", money(state.total));
  text("[data-mobile-total]", money(state.total));
  text(
    "[data-shipping-price]",
    state.shippingGross == null
      ? t("Choose delivery", "Velg levering")
      : Number(state.shippingGross) === 0
        ? t("Free", "Gratis")
        : money(state.shippingGross),
  );
  text("[data-discount-name]", state.discountCode || "");
  text("[data-discount-amount]", money(-(state.discountGross || 0)));
  const discountRow = document.querySelector("[data-discount-row]");
  if (discountRow) discountRow.hidden = !state.discountCode;
  text("[data-gift-card-name]", state.giftCardCode ? `•••• ${state.giftCardCode.slice(-4)}` : "");
  text("[data-gift-card-amount]", money(-(state.giftCardAmount || 0)));
  const giftCardRow = document.querySelector("[data-gift-card-row]");
  if (giftCardRow) giftCardRow.hidden = !state.giftCardCode;
  text("[data-total-label]", state.giftCardCode ? t("Left to pay", "Å betale") : t("Total", "Totalt"));
  const taxNode = document.querySelector("[data-tax]");
  if (taxNode) {
    const vatAmount = Number(state.vat);
    if (Number.isFinite(vatAmount) && vatAmount > 0) {
      taxNode.textContent = `${t("Including VAT", "Inkludert MVA")} ${money(vatAmount)}`;
      taxNode.hidden = false;
    } else {
      taxNode.textContent = "";
      taxNode.hidden = true;
    }
  }
}

async function api(suffix = "", method = "GET", body, idempotencyKey, signal) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  try {
    const response = await fetch(apiPath + suffix, {
      method,
      cache: "no-store",
      credentials: "same-origin",
      signal: signal ? AbortSignal.any([signal, controller.signal]) : controller.signal,
      ...(body
        ? {
            headers: {
              "Content-Type": "application/json",
              ...(suffix === "/change-country"
                ? { "Idempotency-Key": idempotencyKey || crypto.randomUUID() }
                : {}),
            },
            body: JSON.stringify(body),
          }
        : {}),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      let detail =
        result.detail ||
        result.error ||
        t("We could not update checkout. Please try again.", "Vi kunne ikke oppdatere kassen. Prøv igjen.");
      if (response.status === 409) {
        conflict = true;
        detail =
          result.code === "INSUFFICIENT_STOCK"
            ? (result.stockIssues || [])
                .map(
                  (i) =>
                    `${i.title}: ${i.maximumQuantity === 0 ? t("sold out", "utsolgt") : t("quantity unavailable", "antallet er ikke tilgjengelig")}`,
                )
                .join(". ") || detail
            : t(
                "Checkout changed in another tab or payment has started. Refresh this page to continue.",
                "Kassen er endret i en annen fane eller betalingen har startet. Last inn siden på nytt for å fortsette.",
              );
      }
      throw new Error(detail);
    }
    return result;
  } catch (error) {
    if (signal?.aborted) throw error;
    if (error.name === "AbortError") {
      throw new Error(
        t(
          "This is taking longer than expected. Refresh to check the saved checkout before trying again.",
          "Dette tar lengre tid enn forventet. Last inn siden på nytt for å sjekke lagrede detaljer før du prøver igjen.",
        ),
      );
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function enqueue(task) {
  const operation = chain.catch(() => {}).then(task);
  chain = operation;
  return operation;
}

async function save(extra = {}, complete = false) {
  if (conflict) {
    throw new Error(t("Refresh this page before continuing.", "Last inn siden på nytt før du fortsetter."));
  }
  const c = customer();
  return enqueue(async () => {
    if (conflict) {
      throw new Error(t("Refresh this page before continuing.", "Last inn siden på nytt før du fortsetter."));
    }
    if (status) status.textContent = t("Saving…", "Lagrer…");
    lastSentCustomer = c;
    rememberDraft();
    const next = await api("", "PATCH", { revision: state.revision, customer: c, complete, ...extra });
    lastSentCustomer = null;
    refresh(next);
    if (status) status.textContent = t("Saved", "Lagret");
    return next;
  });
}

function addressComplete(c) {
  return ["name", "addressPart1", "postalCode", "city", "countryCode"].every((n) => c[n]);
}

function reportError(err, reveal = false) {
  message(err.message);
  if (status) status.textContent = "";
  if (reveal && errorBox) {
    errorBox.scrollIntoView({ block: "center" });
    errorBox.focus({ preventScroll: true });
  }
}

function clearFieldError(input) {
  const hint = document.getElementById(`checkout-${input.name}-error`);
  input.removeAttribute("aria-invalid");
  input.removeAttribute("aria-describedby");
  if (hint) {
    hint.hidden = true;
    hint.textContent = "";
  }
}

// A short shake draws the eye to a field that needs fixing. It only runs on
// submit, and the CSS leaves it out for reduced motion.
function shake(input) {
  input.classList.remove("co-shake");
  void input.offsetWidth;
  input.classList.add("co-shake");
  input.addEventListener("animationend", () => input.classList.remove("co-shake"), { once: true });
}

function validateDetails() {
  let first;
  for (const name of customerFields) {
    const input = form.elements.namedItem(name);
    if (!input) continue;
    clearFieldError(input);
    let detail = "";
    if (input.required && !input.value.trim()) {
      detail = t("Please complete this required field.", "Fyll ut dette obligatoriske feltet.");
    } else if (
      name === "email" &&
      (input.validity.typeMismatch || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.value.trim()))
    ) {
      detail = t("Enter a valid email address.", "Oppgi en gyldig e-postadresse.");
    } else if (!input.validity.valid) {
      detail = t("Check this field before continuing.", "Sjekk dette feltet før du fortsetter.");
    }
    if (detail) {
      const hint = document.getElementById(`checkout-${name}-error`);
      if (hint) {
        hint.textContent = detail;
        hint.hidden = false;
        input.setAttribute("aria-describedby", hint.id);
      }
      input.setAttribute("aria-invalid", "true");
      shake(input);
      first ||= input;
    }
  }
  if (first) {
    first.scrollIntoView({ block: "center" });
    first.focus({ preventScroll: true });
    return false;
  }
  return true;
}

let comboSequence = 0;
function combobox(input, { search, choose, draw, empty, restore }) {
  const wrap = document.createElement("div");
  wrap.className = "co-combobox";
  input.replaceWith(wrap);
  wrap.append(input);
  const list = document.createElement("div");
  list.className = "co-listbox";
  list.id = `co-list-${++comboSequence}`;
  list.role = "listbox";
  list.hidden = true;
  wrap.append(list);
  const announcement = document.createElement("span");
  announcement.className = "sr-only";
  announcement.role = "status";
  wrap.append(announcement);
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-controls", list.id);
  input.setAttribute("aria-expanded", "false");

  let items = [];
  let active = -1;
  let generation = 0;
  let pending;
  let controller;
  let selecting = false;

  function close() {
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    active = -1;
  }

  function highlight(index) {
    active = index;
    [...list.children].forEach((el, i) => el.setAttribute("aria-selected", String(i === index)));
    if (index < 0) input.removeAttribute("aria-activedescendant");
    else {
      input.setAttribute("aria-activedescendant", list.children[index].id);
      list.children[index].scrollIntoView({ block: "nearest" });
    }
  }

  function select(index) {
    const item = items[index];
    if (!item) return;
    items = [];
    generation++;
    controller?.abort();
    clearTimeout(pending);
    selecting = true;
    choose(item);
    selecting = false;
    close();
  }

  async function update() {
    const current = ++generation;
    controller?.abort();
    controller = new AbortController();
    try {
      const results = await search(input.value, controller.signal);
      if (current !== generation || document.activeElement !== input) return;
      items = results;
      list.replaceChildren();
      active = -1;
      input.removeAttribute("aria-activedescendant");
      items.forEach((item, i) => {
        const row = document.createElement("div");
        row.role = "option";
        row.id = `${list.id}-${i}`;
        row.className = "co-choice";
        row.setAttribute("aria-selected", "false");
        draw(row, item);
        let touchPress;
        row.addEventListener("pointerdown", (e) => {
          if (e.pointerType !== "touch") e.preventDefault();
          if (e.pointerType === "touch") touchPress = { id: e.pointerId, x: e.clientX, y: e.clientY };
        });
        row.addEventListener("pointermove", (e) => {
          if (touchPress?.id === e.pointerId && Math.hypot(e.clientX - touchPress.x, e.clientY - touchPress.y) > 10)
            touchPress = null;
        });
        row.addEventListener("pointercancel", () => {
          touchPress = null;
        });
        row.addEventListener(
          "touchend",
          (e) => {
            if (touchPress) {
              touchPress = null;
              e.preventDefault();
              select(i);
            }
          },
          { passive: false },
        );
        row.addEventListener("click", (e) => {
          e.preventDefault();
          select(i);
        });
        list.append(row);
      });
      if (!items.length && empty && input.value.trim()) {
        const p = document.createElement("p");
        p.className = "co-empty";
        p.textContent = empty;
        list.append(p);
      }
      list.hidden = !list.childElementCount;
      input.setAttribute("aria-expanded", String(!list.hidden));
      announcement.textContent = items.length
        ? t(`${items.length} suggestions available. Use the arrow keys to choose.`, `${items.length} forslag. Bruk piltastene for å velge.`)
        : "";
    } catch {
      if (current === generation) close();
    }
  }

  input.addEventListener("input", () => {
    if (selecting) return;
    generation++;
    controller?.abort();
    clearTimeout(pending);
    close();
    pending = setTimeout(update, 180);
  });
  input.addEventListener("focus", () => {
    if (input.dataset.skipOpen) {
      delete input.dataset.skipOpen;
      return;
    }
    if (restore) input.value = "";
    update();
  });
  input.addEventListener("click", () => {
    if (list.hidden) {
      if (restore) input.value = "";
      update();
    }
  });
  input.addEventListener("keydown", async (e) => {
    if (e.key === "ArrowDown" && list.hidden) {
      e.preventDefault();
      if (restore) input.value = "";
      await update();
      if (items.length && !list.hidden) highlight(0);
      return;
    }
    if (e.key === "Escape") {
      generation++;
      controller?.abort();
      clearTimeout(pending);
      close();
      if (restore) input.value = restore();
      e.preventDefault();
      return;
    }
    if (e.key === "Enter" && !list.hidden) {
      e.preventDefault();
      if (active >= 0) select(active);
      return;
    }
    if (["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key) && !list.hidden && items.length) {
      e.preventDefault();
      highlight(
        e.key === "Home"
          ? 0
          : e.key === "End"
            ? items.length - 1
            : e.key === "ArrowDown"
              ? (active + 1) % items.length
              : (active - 1 + items.length) % items.length,
      );
    }
  });
  wrap.addEventListener("focusout", () =>
    queueMicrotask(() => {
      if (!wrap.contains(document.activeElement)) {
        generation++;
        controller?.abort();
        clearTimeout(pending);
        close();
        if (restore && !input.disabled) input.value = restore();
      }
    }),
  );
  return input;
}

function distance(meters) {
  if (meters == null) return "";
  return meters < 1000
    ? `${meters} m`
    : `${new Intl.NumberFormat(no ? "nb-NO" : "en-GB", { maximumFractionDigits: 1 }).format(meters / 1000)} km`;
}

function pickupDisplay(row, p) {
  const name = document.createElement("span");
  name.className = "co-choice-name";
  name.textContent = p.name;
  const badge = document.createElement("span");
  badge.className = "co-distance";
  badge.textContent = distance(p.distanceMeters);
  if (badge.textContent) name.append(badge);
  const address = document.createElement("small");
  address.textContent = `${p.address}, ${p.postalCode} ${p.city}`;
  const kind = document.createElement("small");
  kind.className = "co-choice-type";
  kind.textContent = p.typeLabel || "";
  row.append(name, address);
  if (kind.textContent) row.append(kind);
}

function renderFulfillment() {
  const target = document.querySelector("[data-fulfillment-options]");
  if (!target) return;
  const focused = target.contains(document.activeElement) ? document.activeElement.value : null;
  const pickups = (state.shippingMethods || []).filter((m) => m.pickupDetails);
  if (storePickup() && !pickups.some((m) => m.id === fulfillment)) fulfillment = "delivery";
  target.replaceChildren();
  const methods = [
    {
      id: "delivery",
      name: t("Deliver with Bring or PostNord", "Levering med Bring eller PostNord"),
      subtitle: t(
        "Pickup point, parcel locker, mailbox or home delivery",
        "Hentested, pakkeboks, postkasse eller hjemlevering",
      ),
    },
    ...pickups,
  ];
  methods.forEach((method) => {
    const card = document.createElement("div");
    card.className = "co-delivery-card";
    card.classList.toggle("is-selected", fulfillment === method.id);
    const label = document.createElement("label");
    label.className = "co-option";
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "fulfillment";
    input.value = method.id;
    input.checked = fulfillment === method.id;
    const content = document.createElement("span");
    content.className = "co-option-content";
    const title = document.createElement("strong");
    title.textContent = method.name || t("Pick up in store", "Hent i butikk");
    content.append(title);
    if (method.pickupDetails || method.subtitle) {
      const details = document.createElement("small");
      details.textContent = method.pickupDetails || method.subtitle;
      content.append(details);
    }
    label.append(input, content);
    if (method.pickupDetails) {
      const price = document.createElement("b");
      price.textContent =
        method.gross != null && Number(method.gross) > 0 ? money(method.gross) : t("Free", "Gratis");
      label.append(price);
    }
    card.append(label);
    target.append(card);
    input.addEventListener("change", async () => {
      fulfillment = method.id;
      discovery++;
      choosingOption = null;
      clearTimeout(timer);
      message();
      renderFulfillment();
      try {
        if (storePickup()) {
          await save({ shippingMethodId: method.id });
        } else {
          if (pickupMethod()) {
            text("[data-shipping-price]", t("Choose delivery", "Velg levering"));
          }
          renderDelivery();
          if (state.dynamicShipping && addressComplete(customer())) await discover();
        }
        warmPayment();
      } catch (e) {
        reportError(e, true);
      }
    });
  });
  if (focused) target.querySelector(`input[value="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  const skipAddress = storePickup() || noShipping();
  document.querySelector(".co-fulfillment").hidden = !pickups.length || noShipping();
  const address = document.querySelector("[data-delivery-address]");
  address.hidden = skipAddress;
  address.querySelectorAll("input").forEach((input) => {
    input.required = !skipAddress && ["addressPart1", "postalCode", "city"].includes(input.name);
    if (skipAddress) clearFieldError(input);
  });
  document.querySelector("[data-carrier-delivery]").hidden = skipAddress;
  document.querySelector("[data-delivery-heading]").hidden = skipAddress;
}

function renderDelivery() {
  if (!delivery) return;
  delivery.replaceChildren();
  const methods = state.dynamicShipping
    ? options
    : (state.shippingMethods || []).filter((m) => !m.pickupDetails);
  if (!methods.length) {
    const p = document.createElement("p");
    p.textContent =
      state.dynamicShipping && !addressComplete(customer())
        ? t("Enter your address to see delivery options.", "Oppgi adressen for å se leveringsalternativer.")
        : t(
            "No delivery options are available for this address. Check your address or contact us.",
            "Ingen leveringsalternativer for denne adressen. Sjekk adressen eller kontakt oss.",
          );
    delivery.append(p);
    return;
  }
  methods.forEach((o) => {
    const dynamic = state.dynamicShipping;
    const selected = dynamic
      ? o.token === (choosingOption || state.selectedOptionToken)
      : o.id === state.shippingMethodId;
    const card = document.createElement("div");
    card.className = "co-delivery-card";
    card.classList.toggle("is-selected", selected);
    const label = document.createElement("label");
    label.className = "co-option";
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "delivery";
    input.value = dynamic ? o.token : o.id;
    input.checked = selected;
    const content = document.createElement("span");
    content.className = "co-option-content";
    const title = document.createElement("strong");
    title.textContent = o.name;
    content.append(title);
    if (o.carrierLogoUrl) {
      const logo = document.createElement("img");
      logo.src = o.carrierLogoUrl;
      logo.alt = o.carrierName || "";
      logo.className = "co-carrier";
      logo.width = 84;
      logo.height = 28;
      content.append(logo);
    } else if (o.carrierName) {
      const carrier = document.createElement("small");
      carrier.textContent = o.carrierName;
      content.append(carrier);
    }
    if (o.description) {
      const description = document.createElement("small");
      description.textContent = o.description;
      content.append(description);
    }
    const price = document.createElement("b");
    price.textContent = Number(o.gross) === 0 ? t("Free", "Gratis") : money(o.gross);
    label.append(input, content, price);
    card.append(label);
    delivery.append(card);
    input.addEventListener("change", async () => {
      message();
      choosingOption = dynamic ? o.token : null;
      try {
        if (dynamic && o.pickupRequired) {
          renderDelivery();
          await discover(o.token);
          if (choosingOption === o.token)
            delivery.querySelector(`[data-pickup-option="${CSS.escape(o.token)}"]`)?.focus();
        } else {
          await save(dynamic ? { optionToken: o.token } : { shippingMethodId: o.id });
          choosingOption = null;
          renderDelivery();
          warmPayment();
        }
      } catch (e) {
        reportError(e, true);
      }
    });
    if (dynamic && o.pickupRequired && selected) {
      const box = document.createElement("div");
      box.className = "co-pickup";
      card.append(box);
      if (!o.pickups?.length) {
        const p = document.createElement("p");
        p.textContent = o.pickupsLoaded
          ? t(
              "No pickup locations found. Check the address or choose another delivery method.",
              "Fant ingen hentesteder. Sjekk adressen eller velg en annen leveringsmåte.",
            )
          : t("Finding pickup locations…", "Henter hentesteder…");
        box.append(p);
        if (o.pickupsLoaded) {
          const retry = document.createElement("button");
          retry.type = "button";
          retry.className = "co-retry";
          retry.textContent = t("Try again", "Prøv igjen");
          retry.addEventListener("click", () => discover(o.token).catch((e) => reportError(e)));
          box.append(retry);
        }
        return;
      }
      const selectedPickup = () =>
        state.selectedOptionToken === o.token ? o.pickups.find((p) => p.token === state.selectedPickupToken) : null;
      const pickLabel = document.createElement("label");
      pickLabel.textContent = o.pickupLabel || t("Pickup point", "Hentested");
      const search = document.createElement("input");
      search.type = "text";
      search.autocomplete = "off";
      search.maxLength = 254;
      search.dataset.pickupOption = o.token;
      search.placeholder = t("Search name, street, postal code or city", "Søk på navn, gate, postnummer eller sted");
      search.value = selectedPickup()?.name || "";
      pickLabel.append(search);
      box.append(pickLabel);
      combobox(search, {
        search: (query) => {
          const q = query.trim().toLocaleLowerCase(no ? "nb-NO" : "en");
          return o.pickups.filter((p) =>
            [p.name, p.address, p.postalCode, p.city].join(" ").toLocaleLowerCase(no ? "nb-NO" : "en").includes(q),
          );
        },
        draw: pickupDisplay,
        empty: t(
          "No matching pickup locations. Try another street or name.",
          "Ingen hentesteder matcher. Prøv en annen gate eller et annet navn.",
        ),
        restore: () => selectedPickup()?.name || "",
        choose: async (p) => {
          search.value = p.name;
          search.disabled = true;
          message();
          try {
            await save({ optionToken: o.token, pickupToken: p.token });
            choosingOption = null;
            renderDelivery();
            const next = delivery.querySelector(`[data-pickup-option="${CSS.escape(o.token)}"]`);
            if (next) {
              next.dataset.skipOpen = "true";
              next.focus({ preventScroll: true });
            }
            warmPayment();
          } catch (e) {
            reportError(e, true);
            search.disabled = false;
            search.value = selectedPickup()?.name || "";
          }
        },
      });
      const chosen = selectedPickup();
      if (chosen) {
        const address = document.createElement("p");
        address.className = "co-selected-address";
        address.textContent = `${chosen.address}, ${chosen.postalCode} ${chosen.city}`;
        box.append(address);
      }
    }
  });
}

function enhanceAddress() {
  const input = form?.elements.addressPart1;
  if (!input) return;
  combobox(input, {
    search: (query, signal) =>
      form.elements.countryCode.value === "NO" && query.trim().length >= 3
        ? api(
            `/address-suggestions?${new URLSearchParams({ query: query.trim(), countryCode: "NO" })}`,
            "GET",
            undefined,
            undefined,
            signal,
          )
        : [],
    draw: (row, p) => {
      const title = document.createElement("span");
      title.className = "co-choice-name";
      title.textContent = p.streetAddress;
      const address = document.createElement("small");
      address.textContent = `${p.postalCode} ${p.city}`;
      row.append(title, address);
    },
    choose: (p) => {
      input.value = p.streetAddress;
      form.elements.postalCode.value = p.postalCode;
      form.elements.city.value = p.city;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    },
  });
}

async function discover(optionToken, includeOtherOptions = false) {
  if (noShipping()) return;
  const generation = ++discovery;
  const c = customer();
  if (storePickup() || !addressComplete(c)) return;
  if (!optionToken) text("[data-delivery-options]", t("Finding delivery options…", "Henter leveringsalternativer…"));
  const result = await api("/delivery-options", "POST", {
    customer: c,
    includeOtherOptions,
    ...(optionToken ? { optionToken } : {}),
  });
  if (generation !== discovery || storePickup() || !equal(c, customer())) return;
  if (result.error === "OPTION_EXPIRED") {
    state.shippingMethodId = null;
    state.selectedOptionToken = null;
    state.selectedPickupToken = null;
    message(
      t(
        "Please choose delivery again; the previous quote expired.",
        "Velg levering på nytt; forrige tilbud har utløpt.",
      ),
    );
    return discover();
  }
  if (optionToken) {
    result.options.forEach((o) => {
      if (o.token === optionToken) o.pickupsLoaded = true;
    });
  }
  options =
    optionToken && options.length && !includeOtherOptions
      ? options.map((o) => result.options.find((n) => n.token === o.token) || o)
      : result.options;
  if (result.error && !options.length) {
    throw new Error(
      t(
        "Delivery options are temporarily unavailable. Check your address and try again.",
        "Leveringsalternativer er ikke tilgjengelige nå. Sjekk adressen og prøv igjen.",
      ),
    );
  }
  if (result.error && optionToken) {
    renderDelivery();
    throw new Error(
      t(
        "Pickup locations are temporarily unavailable. Select delivery again to retry.",
        "Hentesteder er ikke tilgjengelige nå. Velg levering på nytt for å prøve igjen.",
      ),
    );
  }
  renderDelivery();
}

function warmPayment() {
  if (!form?.checkValidity() || (state.shippingRequired && !fulfillmentSaved()) || conflict) return;
  const revision = state.revision;
  enqueue(async () => {
    if (state.revision !== revision || (state.shippingRequired && !fulfillmentSaved())) return;
    const next = await api("/prepare-payment", "POST", { revision });
    if (next.revision === revision) refresh(next);
  }).catch(() => {});
}

form?.addEventListener("input", (e) => {
  if (!customerFields.includes(e.target.name) || submitting) return;
  clearFieldError(e.target);
  rememberDraft();
  if (e.target.name === "countryCode" && !(state.countries || []).includes(e.target.value)) return;
  const addressChanged = deliveryAddress(state.customer || {}) !== deliveryAddress(customer());
  clearTimeout(timer);
  if (addressChanged) {
    discovery++;
    choosingOption = null;
  }
  message();
  timer = setTimeout(async () => {
    try {
      const needsDiscovery = deliveryAddress(state.customer || {}) !== deliveryAddress(customer());
      await save();
      if (state.dynamicShipping && !storePickup() && needsDiscovery && addressComplete(customer())) {
        await discover();
      } else if (!state.dynamicShipping) {
        renderDelivery();
      }
      warmPayment();
    } catch (err) {
      reportError(err);
    }
  }, 650);
});

function provinceVisibility() {
  const node = document.querySelector("[data-province]");
  if (node) node.hidden = !["US", "CA", "AU"].includes(form?.elements.countryCode.value);
}

form?.elements.countryCode?.addEventListener("change", async () => {
  provinceVisibility();
  if ((state.countries || []).includes(form.elements.countryCode.value)) return;
  clearTimeout(timer);
  discovery++;
  continueButton.disabled = true;
  message();
  const c = customer();
  form.inert = true;
  try {
    const key = crypto.randomUUID();
    const next = await enqueue(async () => {
      const body = { revision: state.revision, customer: c };
      try {
        return await api("/change-country", "POST", body, key);
      } catch {
        return api("/change-country", "POST", body, key);
      }
    });
    location.assign(next.checkoutUrl);
  } catch (err) {
    form.inert = false;
    reportError(err, true);
    form.elements.countryCode.value = state.customer?.countryCode || "NO";
    continueButton.disabled = false;
    provinceVisibility();
    rememberDraft();
  }
});

provinceVisibility();
enhanceAddress();

form?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (submitting) return;
  if (!validateDetails()) return;
  submitting = true;
  continueButton.disabled = true;
  payButtonStep("preparing");
  clearTimeout(timer);
  message();
  const c = customer();
  try {
    if (state.shippingRequired && !fulfillmentSaved()) {
      throw new Error(t("Choose a delivery method before continuing.", "Velg leveringsmåte før du fortsetter."));
    }
    await save({}, true);
    if (state.shippingRequired && !fulfillmentSaved()) {
      throw new Error(t("Choose a delivery method before continuing.", "Velg leveringsmåte før du fortsetter."));
    }
    const revision = state.revision;
    const next = await enqueue(() => api("/prepare-payment", "POST", { revision }));
    refresh(next);
    if (next.revision !== revision || !equal(c, customer())) {
      throw new Error(
        t(
          "Your details changed. Review them and continue again.",
          "Detaljene er endret. Sjekk dem og fortsett igjen.",
        ),
      );
    }
    payButtonStep("redirecting");
    location.assign(state.paymentUrl);
  } catch (err) {
    payButtonStep();
    reportError(err, true);
    submitting = false;
    continueButton.disabled = false;
  }
});

const codeForm = document.querySelector("[data-code-form]");
const normalizeCode = (value) => value.replace(/\s/gu, "").toUpperCase();
codeForm?.elements.code.addEventListener("paste", (e) => {
  const pasted = e.clipboardData?.getData("text");
  if (pasted == null) return;
  e.preventDefault();
  const input = e.currentTarget;
  input.setRangeText(normalizeCode(pasted), input.selectionStart, input.selectionEnd, "end");
});
codeForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const input = codeForm.elements.code;
  const code = normalizeCode(input.value);
  input.value = code;
  if (!code) return;
  const btn = codeForm.querySelector("button");
  btn.disabled = true;
  text("[data-code-status]", "");
  try {
    await save({ code });
    codeForm.reset();
    text("[data-code-status]", t("Code applied.", "Koden er lagt til."));
    warmPayment();
  } catch (err) {
    text("[data-code-status]", err.message);
  } finally {
    btn.disabled = false;
  }
});

for (const [selector, field] of [
  ["[data-remove-discount]", "discountCode"],
  ["[data-remove-gift-card]", "giftCardCode"],
]) {
  document.querySelector(selector)?.addEventListener("click", async (e) => {
    const button = e.currentTarget;
    button.disabled = true;
    try {
      await save({ [field]: "" });
      text("[data-code-status]", "");
      warmPayment();
    } catch (err) {
      text("[data-code-status]", err.message);
    } finally {
      button.disabled = false;
    }
  });
}

if (form) {
  if (!state.editable) {
    form.hidden = true;
    const p = document.createElement("p");
    p.textContent =
      state.phase === "expired"
        ? t("This checkout has expired. Your cart is still available.", "Denne kassen har utløpt. Handlekurven din er bevart.")
        : t(
            "Payment is in progress. Continue on the secure payment page.",
            "Betalingen er i gang. Fortsett på den sikre betalingssiden.",
          );
    const link = document.createElement("a");
    link.className = "co-button";
    link.href = state.phase === "expired" ? sitePath("/cart") : state.paymentUrl;
    link.textContent =
      state.phase === "expired"
        ? t("Return to cart", "Tilbake til handlekurven")
        : t("Continue payment", "Fortsett betaling");
    form.before(p, link);
  } else {
    renderFulfillment();
    if (restoredDraft) {
      save()
        .then(() => {
          if (state.dynamicShipping && !storePickup() && addressComplete(customer())) {
            return discover(state.selectedOptionToken || undefined, true);
          }
        })
        .then(warmPayment)
        .catch((err) => reportError(err));
    } else if (state.dynamicShipping && !storePickup() && addressComplete(customer())) {
      discover(state.selectedOptionToken || undefined, true)
        .then(() => {
          if (options.find((o) => o.token === state.selectedOptionToken)?.pickupRequired) {
            return discover(state.selectedOptionToken);
          }
        })
        .catch((err) => reportError(err));
    } else if (!state.dynamicShipping) {
      renderDelivery();
    }
    warmPayment();
  }
}

if (root.dataset.cartReturn === "true") {
  let polls = 0;
  const verify = async () => {
    try {
      refresh(await api());
      if (state.phase === "complete") {
        clearDraft();
        try {
          const cleared = JSON.parse(localStorage.getItem(COMPLETED_KEY) || "[]");
          const cart = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
          const remaining = cart.flatMap((l) => {
            const bought = (state.lines || []).find((b) => b.variantId === l.variantId);
            const quantity = l.quantity - (bought?.quantity || 0);
            return quantity > 0 ? [{ ...l, quantity }] : [];
          });
          if (!cleared.includes(state.id)) {
            localStorage.setItem(CART_KEY, JSON.stringify(remaining));
            localStorage.setItem(COMPLETED_KEY, JSON.stringify([...cleared.slice(-19), state.id]));
          }
        } catch {
          // Ignore storage errors.
        }
        text(".co-complete h1", t("Thank you for your order", "Takk for bestillingen"));
        text(
          "[data-result-message]",
          t(
            "Your order is confirmed. We will send your order confirmation by email.",
            "Bestillingen er bekreftet. Vi sender ordrebekreftelse på e-post.",
          ),
        );
      } else if (["failed", "expired", "details"].includes(state.phase)) {
        text(".co-complete h1", t("Your payment is not complete", "Betalingen er ikke fullført"));
        text(
          "[data-result-message]",
          t(
            "Your cart has been kept. Return to checkout to try again.",
            "Handlekurven er bevart. Gå tilbake til kassen for å prøve igjen.",
          ),
        );
        const link = document.querySelector(".co-complete .co-button");
        if (link) {
          link.href = state.checkoutUrl;
          link.textContent = t("Return to checkout", "Tilbake til kassen");
        }
      } else if (++polls < 30) {
        setTimeout(verify, 2000);
      } else {
        text(
          "[data-result-message]",
          t(
            "Confirmation is taking longer than usual. We will email you when your order is confirmed. Please avoid placing a second order.",
            "Bekreftelsen tar lengre tid enn vanlig. Vi sender e-post når bestillingen er bekreftet. Unngå å legge inn en ny bestilling.",
          ),
        );
      }
    } catch {
      if (++polls < 30) setTimeout(verify, 3000);
    }
  };
  verify();
}

if (root.dataset.completed === "true" && state.phase === "complete") clearDraft();
window.addEventListener("pagehide", rememberDraft);
window.addEventListener("pageshow", (e) => {
  if (e.persisted) location.reload();
});
if (matchMedia("(max-width:780px)").matches) {
  const mobileSummary = document.querySelector(".co-summary-mobile");
  if (mobileSummary) mobileSummary.open = false;
}
