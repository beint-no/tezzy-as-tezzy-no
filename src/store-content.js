// Edit this file for each store. ReAI supplies the store name, market, and catalog.
// Review policy copy and add the merchant's public details before launch.
export const storeContent = {
  contactEmail: "kundeservice@tezzy.no",
  legalName: "Tezzy AS",
  organizationNumber: "938 650 241, Foretaksregisteret",
  address: "Åsenveien 16, 3159 Melsomvik",
  // Company details are shown only on these information pages, not in the footer.
  companyDetailsPages: ["about"],
  // Printable withdrawal form linked from the footer and the returns page.
  withdrawalFormUrl: "/angrerettskjema.pdf",
  // Payment methods shown as badges in the footer. Keep in step with checkout.
  paymentMethods: ["Vipps", "Visa", "Mastercard", "Apple Pay", "Google Pay"],
  // Delivery options shown under the payment badges. Keep in step with checkout.
  deliveryMethods: [
    { name: "Bring", logo: "/assets/logos/bring.svg", width: 126, height: 48 },
    { name: "PostNord", logo: "/assets/logos/postnord.svg", width: 142, height: 27 },
    { name: "Henting i Stokke" },
  ],
  // Logo shown in the header and footer instead of the store name.
  logo: { src: "/tezzy-logo.avif", width: 494, height: 240 },
  // Google Search Console ownership check for https://tezzy.no/ (HTML tag
  // method). Keep it: removing it makes Google drop the verification.
  googleSiteVerification: "flVPW0QArPY7wtvFJc_00vWURFVTyYvUHdxqP6ZLuDY",
  // Shipping and returns in product structured data (Google merchant listings).
  // Keep in step with the checkout's cheapest shipping price, the returns page
  // and Google Merchant Center.
  offerPolicies: {
    country: "NO",
    shippingRate: 109,
    handlingDays: [1, 4],
    // Products on remote stock are ordered from the supplier after the sale.
    remoteHandlingDays: [5, 9],
    transitDays: [1, 3],
    returnDays: 14,
    // Mailbox parcels may be left outside the door; above this order value
    // (goods, NOK) checkout only offers pickup points, lockers and home delivery.
    mailboxMaxSubtotal: 2000,
  },
  // ReAI collection used for campaigns. It is kept out of the normal category
  // lists and, while it has products, gets a header button and a home-page block.
  campaignCollection: "kampanje",
  newsletterEnabled: true,
  // Enable only after configuring the merchant's ReAI back-in-stock flow.
  stockNotificationsEnabled: false,
  // The home page picture rotates between products, but never from these
  // collections, so a cable or charger does not stand in for the store.
  heroSkipCollections: ["tilbehor"],
  // When set, the home page picture is only taken from these collections
  // (and its frame takes the first one's colour).
  heroCollections: ["mobil"],
  // Product (handle) whose first image pictures a category tile. Falls back
  // to the category's first product with an image.
  tileProducts: {
    tilbehor: "samsung-trio-lader-65w-3-porter",
  },
  // Colour per category (collection handle → tone in public/styles.css:
  // blue, violet, peach, mint or rose). Used on the category tile and the
  // category page. Products share one standard colour.
  // Social profiles shown as icons in the footer (tiktok, instagram, facebook).
  // The heading is per language (social in nb/en below).
  // When each product went on sale, newest first. Drives the «Nyeste» sort
  // and the «Nyhet» badge (shown for newBadgeDays after the date). Add new
  // products at the top with today's date; null = date not known.
  newBadgeDays: 14,
  productsAdded: [
    ["anker-maggo-3-i-1-sammenleggbar-ladestasjon", "2026-12-05"],
    ["andersson-usb-c-hub", "2026-12-05"],
    ["anker-prime-3-i-1-tradlos-ladestasjon", "2026-12-05"],
    ["samsung-galaxy-s26", "2026-12-05"],
    ["samsung-galaxy-s26-plus", "2026-12-05"],
    ["samsung-galaxy-s26-ultra", "2026-12-05"],
    ["dbramante1928-iceland-ultra-d3o-med-magsafe-for-iphone-18-pro-pro-max", "2026-12-04"],
    ["key-frosted-deksel-med-magsafe-for-iphone-18-pro-pro-max", "2026-12-04"],
    ["key-silikondeksel-med-magsafe-for-iphone-18-pro-pro-max", "2026-12-04"],
    ["acer-aspire-17-core-5-16-gb-1-tb", "2026-12-04"],
    ["lenovo-thinkpad-e14-g8-core-ultra-5-16-gb-512-gb", "2026-12-04"],
    ["anker-nano-usb-c-kabel-240w-3-m-flettet", "2026-12-03"],
    ["samsung-usb-c-kabel-1-m", "2026-12-03"],
    ["anker-322-usb-c-til-lightning-kabel-1-8-m", "2026-12-03"],
    ["samsung-lader-140w-usb-c", "2026-12-03"],
    ["samsung-trio-lader-65w-3-porter", "2026-12-03"],
    ["samsung-lader-45w-usb-c", "2026-12-03"],
    ["samsung-lader-25w-usb-c", "2026-12-03"],
    ["andersson-billader-66w-2-porter", "2026-12-03"],
    ["andersson-lader-140w-4-porter", "2026-12-03"],
    ["andersson-lader-65w-3-porter", "2026-12-03"],
    ["andersson-lader-45w-2-porter", "2026-12-03"],
    ["andersson-lader-20w-usb-c", "2026-12-03"],
    ["anker-zolo-powerbank-10000-mah-22-5w", "2026-12-03"],
    ["anker-powerbank-25000-mah-165w", "2026-12-03"],
    ["anker-nano-powerbank-10000-mah-45w", "2026-12-03"],
    ["anker-usb-c-kabel-240w-1-8-m-flettet", "2026-12-03"],
    ["anker-nano-lader-45w-med-skjerm", "2026-12-03"],
    ["anker-nano-lader-45w-usb-c", "2026-12-03"],
    ["honor-magic-v6", null],
    ["samsung-galaxy-watch-ultra2", null],
    ["samsung-galaxy-watch9", null],
    ["xiaomi-18-pro-max", null],
    ["xiaomi-18-pro", null],
    ["iphone-18-pro", null],
    ["iphone-18-pro-max", null],
  ],
  socialLinks: {
    tiktok: "https://www.tiktok.com/@tezzy.no",
    instagram: "https://www.instagram.com/tezzy.no/",
    facebook: "https://www.facebook.com/profile.php?id=61595466566345",
  },
  categoryTones: {
    mobil: "blue",
    smartklokker: "violet",
    tilbehor: "peach",
    "data-pc": "mint",
    lyd: "rose",
  },
  nb: {
    // Extra box on a category page (by collection handle), under the
    // category description. link is a local path.
    categoryNotes: {
      mobil: {
        heading: "Finner du ikke telefonen du leter etter?",
        text: "Vi kan også skaffe telefoner som er lansert i Europa, men som er vanskelige å finne i norske butikker. Alle telefonene vi selger, er europeiske versjoner. Si hvilken modell du er ute etter, så sjekker vi pris og leveringstid før du bestiller.",
        linkText: "Ta kontakt for en uforpliktende prat",
        link: "/pages/contact",
      },
    },
    social: {
      heading: "Følg oss",
    },
    tagline: "Trygg betaling med Vipps og kort · Levering i hele Norge · Henting i Stokke",
    // Short reassurances under the buy button on product pages.
    productAssurances: [
      "Trygg betaling med Vipps og kort",
      "Levering i hele Norge eller henting i Stokke",
    ],
    heroEyebrow: "",
    heroTitle: "Ting som er verdt pengene",
    heroDescription:
      "Vi selger bare det vi selv ville kjøpt – så du kan trygt lukke de femti andre fanene.",
    aboutIntro:
      "Norsk nettbutikk med utvalgte varer. Vi selger bare det vi selv ville kjøpt.",
    // Brand buttons on the home page; each searches the collection for the brand.
    brandLinks: {
      heading: "Mobil etter merke",
      collection: "mobil",
      brands: ["iPhone", "Samsung", "Xiaomi", "Honor"],
    },
    pages: {
      about: {
        title: "Om oss",
        // Shown as the page heading; the title stays in the browser tab and menu.
        heading: "Velkommen til {name}",
        eyebrow: "",
        lead: "",
        sections: [
          [
            "",
            "Tezzy er en ny norsk nettbutikk. Vi selger bare ting vi selv ville kjøpt, så du slipper å åpne femti faner for å finne noe som er verdt pengene. Lurer du på noe? Bare spør på {contact}. Vi biter ikke, og vi prøver å svare så raskt vi kan.",
          ],
        ],
      },
      contact: {
        title: "Kontakt oss",
        eyebrow: "Vi hjelper deg",
        lead: "Har du spørsmål om et produkt eller en ordre? Ta gjerne kontakt.",
        sections: [
          [
            "Ta kontakt",
            "Skriv til {contact}. Oppgi gjerne ordrenummeret hvis spørsmålet gjelder en bestilling.",
          ],
          [
            "Ikke hørt fra oss? Sjekk søppelposten",
            "E-postene våre har en lei vane med å gå seg vill og havne i søppelposten, midt mellom prinser som vil dele formuen sin og iPhoner du visstnok har vunnet. Har du ikke hørt fra oss etter en stund, ta en titt der. Merk oss gjerne som «ikke søppelpost», så finner vi veien neste gang.",
          ],
          [
            "Levering og retur",
            "Du finner mer informasjon om levering og retur på sidene under.",
          ],
        ],
      },
      shipping: {
        title: "Frakt og levering",
        eyebrow: "Din bestilling",
        lead: "Vi sender med Bring og PostNord over hele Norge, og tilbyr gratis henting i Stokke.",
        sections: [
          [
            "Leveringsalternativer",
            `I kassen kan du velge mellom:

- Bring hentested eller pakke i postkassen
- PostNord pakkeboks eller hjemlevering
- Gratis henting i Stokke (vi kontakter deg når varen er klar og avtaler tid og sted)

Oppgi leveringsadressen i kassen for å se tilgjengelige hentesteder, leveringsmåter og eksakt fraktpris før du betaler.`,
          ],
          [
            "Trenger du hjelp?",
            "Kontakt {contact} og oppgi ordrenummeret hvis du har spørsmål om en levering.",
          ],
        ],
      },
      faq: {
        title: "Ofte stilte spørsmål",
        eyebrow: "Greit å vite",
        lead: "Svar på vanlige spørsmål om å handle hos oss.",
        sections: [
          [
            "Hvordan bestiller jeg?",
            "Legg et produkt i handlekurven, se over bestillingen og gå videre til sikker betaling.",
          ],
          [
            "Når ser jeg fraktkostnaden?",
            "Tilgjengelige leveringsmåter og priser vises i kassen før du betaler.",
          ],
          [
            "Kan jeg endre eller returnere en ordre?",
            "Kontakt {contact} så snart som mulig. Se retursiden for mer informasjon.",
          ],
          [
            "Jeg har ikke fått e-post fra dere?",
            "Sjekk søppelposten. Ordrebekreftelser og svar fra oss sniker seg innimellom inn der, og vi tar det ikke personlig. Merk e-posten som «ikke søppelpost», så havner vi i innboksen neste gang. Finner du oss ikke der heller, skriv til {contact}.",
          ],
        ],
      },
      returns: {
        title: "Retur",
        eyebrow: "Etter kjøpet",
        lead: "Her er det viktigste om angrerett, retur og reklamasjon. De fullstendige reglene står i kjøpsvilkårene.",
        sections: [
          [
            "14 dagers angrerett",
            "Du kan angre kjøpet innen 14 dager etter at du har mottatt varen, uten å oppgi grunn.",
          ],
          [
            "Slik returnerer du",
            `- Gi oss beskjed på {contact} med ordrenummeret ditt, eller fyll ut angrerettskjemaet under og send det til oss.
- Send varen til Tezzy AS, Åsenveien 16, 3159 Melsomvik, senest 14 dager etter at du ga beskjed. Skriv ordrenummeret på pakken.
- Du betaler selv returfrakten. Send gjerne med sporing, og ta vare på kvitteringen.`,
          ],
          [
            "Pengene tilbake",
            "Vi betaler tilbake senest 14 dager etter at vi fikk beskjed om at du angrer. Vi kan vente med tilbakebetalingen til vi har mottatt varen eller du har dokumentert at den er sendt.",
          ],
          [
            "Feil ved varen",
            "Er det noe galt med varen, kan du reklamere etter forbrukerkjøpsloven. Send en e-post til {contact} med ordrenummer og en beskrivelse av feilen. Ved reklamasjon dekker vi returfrakten.",
          ],
          [
            "Gammel elektronikk og batterier",
            "Du kan levere gammel elektronikk og brukte batterier gratis til oss når du henter en bestilling i Stokke, også om du ikke kjøpte dem hos oss. Vi tar imot samme type produkter som vi selger, som mobiler, PC-er, smartklokker og ladere. Alle elektronikkbutikker og gjenvinningsstasjoner tar også imot elektronikk og batterier gratis. Ikke kast elektronikk eller batterier i restavfallet.",
          ],
        ],
      },
      privacy: {
        title: "Personvern",
        eyebrow: "Dine opplysninger",
        lead: "Sist oppdatert 14. desember 2026",
        sections: [
          [
            "Behandlingsansvarlig",
            "Tezzy AS (org.nr. 938 650 241, Foretaksregisteret, Åsenveien 16, 3159 Melsomvik) er behandlingsansvarlig for personopplysningene du gir oss når du handler eller kontakter oss. Spørsmål om personvern kan sendes til {contact}.",
          ],
          [
            "Hvilke opplysninger vi behandler",
            `Når du handler hos oss, behandler vi navn, leveringsadresse, e-postadresse, telefonnummer, hva du har bestilt og informasjon om betalingen (for eksempel at den er gjennomført). Vi får ikke kortnummeret ditt. Det håndteres av betalingsleverandøren vår, Adyen.

Når du skriver til oss, lagrer vi meldingen din og svaret vårt.`,
          ],
          [
            "Hvorfor vi bruker dem, og på hvilket grunnlag",
            `- For å gjennomføre kjøpet, levere varen, sende ordrebekreftelse, kvittering og sporing, og håndtere angrerett, retur og reklamasjon. Grunnlaget er avtalen med deg.
- For å oppfylle regnskaps- og bokføringsreglene. Grunnlaget er lovpålagte krav.
- For å svare på henvendelser, forebygge svindel og sikre at nettbutikken fungerer. Grunnlaget er vår berettigede interesse.
- For å sende deg nyhetsbrev eller markedsføring. Det gjør vi bare hvis du har gitt samtykke, og du kan trekke det tilbake når som helst.`,
          ],
          [
            "Hvem vi deler opplysningene med",
            `Vi deler bare det som er nødvendig, med:

- betalingsleverandøren Adyen, som gjennomfører betalingen med bankkort, Vipps, Google Pay og Apple Pay
- transportører (Bring og PostNord), som får navn, adresse og kontaktinformasjon for å levere pakken
- leverandøren av nettbutikk- og regnskapssystemet vårt (ReAI), som lagrer ordre- og regnskapsdata for oss
- offentlige myndigheter når loven krever det

Vi selger ikke personopplysningene dine. Hvis en leverandør behandler opplysninger utenfor EU/EØS, sørger vi for at overføringen har et lovlig grunnlag, for eksempel EUs standardkontrakter.`,
          ],
          [
            "Hvor lenge vi lagrer opplysningene",
            "Vi lagrer opplysningene så lenge det er nødvendig for formålet. Regnskapsdokumentasjon, inkludert fakturaer og kvitteringer, lagrer vi så lenge bokføringsloven krever. Henvendelser til kundeservice sletter vi når saken er avsluttet og det ikke lenger er behov for dem.",
          ],
          [
            "Handlekurv og informasjonskapsler",
            `Handlekurven og valget ditt om statistikk lagres lokalt i nettleseren din. Det er nødvendig for at nettbutikken skal fungere.

Statistikk bruker vi bare hvis du godtar det. Da lagrer vi en tilfeldig ID i nettleseren din til du lukker den, og registrerer hvilke sider og produkter som blir sett, hva som legges i handlekurven og når kassen åpnes. Vi registrerer også hvilket nettsted eller hvilken kampanjelenke du kom fra (bare domenet, for eksempel youtube.com), og kobler en eventuell bestilling til besøket, så vi ser hvilke kanaler som fungerer. Vi får ikke navn eller e-post fra statistikken, og bruker den ikke til reklame. Opplysningene lagres hos ReAI. Grunnlaget er samtykket ditt.

Du kan endre valget når som helst under «Personvernvalg» nederst på siden.`,
          ],
          [
            "Nyhetsbrev",
            "Melder du deg på nyhetsbrevet, lagrer vi e-postadressen og samtykket ditt i ReAI. Påmelding er frivillig og ikke nødvendig for å handle. Du kan melde deg av når som helst, eller kontakte {contact}.",
          ],
          [
            "Dine rettigheter",
            `Du har rett til å be om innsyn i opplysningene vi har om deg, å få dem rettet eller slettet, å begrense eller protestere mot behandlingen, og å få utlevert opplysningene dine i et vanlig format. Send en e-post til {contact}, så svarer vi innen én måned. Noen opplysninger må vi beholde selv om du ber om sletting, for eksempel regnskapsbilag.

Mener du at vi behandler personopplysningene dine i strid med regelverket, kan du klage til Datatilsynet (datatilsynet.no). Vi setter pris på om du tar kontakt med oss først, så vi kan rette opp i det.`,
          ],
        ],
      },
      terms: {
        title: "Kjøpsvilkår",
        heading: "Kjøpsvilkår, angrerett og retur",
        eyebrow: "Før du bestiller",
        lead: "Sist oppdatert 14. desember 2026",
        sections: [
          [
            "1. Om selger",
            "Tezzy AS, org.nr. 938 650 241, Foretaksregisteret, Åsenveien 16, 3159 Melsomvik. E-post: {contact}",
          ],
          [
            "2. Priser og betaling",
            `Alle priser er oppgitt i norske kroner. Fraktkostnaden kommer i tillegg og vises i kassen før du betaler.

Vi tar imot betaling med bankkort, Vipps, Google Pay og Apple Pay. Betalingen håndteres av Adyen og gjennomføres når du bestiller. Tilgjengelige betalingsmåter vises i kassen.`,
          ],
          [
            "3. Bestilling",
            "Avtalen er inngått når du har fått ordrebekreftelse på e-post. Er en vare utsolgt eller har fått feil pris, gir vi deg beskjed så fort vi kan, og du får pengene tilbake.",
          ],
          [
            "4. Levering",
            `Vi sender over hele Norge med Bring og PostNord. Leveringsalternativer og priser vises i kassen. Du får sporingsnummer på e-post når pakken er sendt.

Hvis ikke annet er oppgitt, leverer vi senest 30 dager etter bestilling. Du overtar risikoen for varen når du har mottatt den. Sjekk pakken når du henter eller åpner den, og gi oss beskjed med en gang hvis den er skadet.`,
          ],
          [
            "5. Angrerett (14 dager)",
            `Du har 14 dagers angrerett når du handler i nettbutikken vår, og du trenger ikke oppgi noen grunn.

### Når begynner fristen?

Angrefristen begynner den dagen du (eller en annen du har utpekt, som ikke er transportøren) mottar varen. Hvis du har bestilt flere varer som leveres hver for seg, regnes fristen fra du mottar den siste. Fristen er overholdt hvis du sender oss beskjed før de 14 dagene er gått.

### Slik bruker du angreretten

Send oss en tydelig beskjed om at du angrer, med ordrenummeret ditt. Du kan:

- sende e-post til {contact}, eller
- fylle ut angrerettskjemaet (lenke nederst på siden) og sende det til oss. Du får det også i ordrebekreftelsen på e-post.

Vi bekrefter at vi har mottatt beskjeden din.

### Retur av varen

Send varen tilbake uten ugrunnet opphold, og senest 14 dager etter at du ga oss beskjed om at du angrer. Returadressen er Tezzy AS, Åsenveien 16, 3159 Melsomvik. Skriv ordrenummeret på pakken.

### Hvem betaler returfrakten?

Du betaler selv kostnaden ved å sende varen tilbake. Vi anbefaler at du sender med sporing og tar vare på kvitteringen, siden du har risikoen for varen under transporten.

### Varens tilstand og verdireduksjon

Du kan undersøke varen på samme måte som i en fysisk butikk. Hvis varen har fått redusert verdi fordi den er håndtert mer enn det som er nødvendig for å fastslå hva slags vare det er, og hvilke egenskaper og funksjoner den har, kan du bli ansvarlig for verdireduksjonen. Send varen tilbake med tilbehør og gjerne i originalemballasjen.

### Pengene tilbake

Vi betaler tilbake kjøpesummen senest 14 dager etter at vi fikk beskjed om at du angrer. Vi refunderer også fraktkostnaden du betalte ved bestilling, opptil prisen på vår rimeligste standardlevering. Vi kan holde tilbake pengene til vi har mottatt varen eller du har dokumentert at du har sendt den tilbake. Pengene går tilbake til det betalingsmiddelet du brukte ved kjøpet.

### Unntak

Angreretten gjelder ikke for forseglede lyd- eller bildeopptak og forseglet programvare der forseglingen er brutt etter levering, eller for varer som er laget etter dine spesifikasjoner.`,
          ],
          [
            "6. Angrerettskjema",
            "Du kan laste ned angrerettskjemaet som PDF nederst på siden. Du får det også i ordrebekreftelsen på e-post. Du trenger ikke bruke skjemaet, en tydelig beskjed på e-post holder.",
          ],
          [
            "7. Reklamasjon",
            `Hvis varen har en feil, har du rettigheter etter forbrukerkjøpsloven. Reklamasjonsfristen er normalt to år, og fem år for varer som er ment å vare vesentlig lenger. Gi oss beskjed innen rimelig tid etter at du oppdaget feilen. En reklamasjon innen to måneder regnes alltid som rask nok.

Send reklamasjonen til {contact}, beskriv feilen og oppgi ordrenummer. Du kan kreve retting, ny vare, prisavslag eller heving av kjøpet, avhengig av situasjonen. Ved reklamasjon dekker vi fraktkostnaden for retur av varen.`,
          ],
          [
            "8. Kontakt, klager og tvister",
            `Har du spørsmål eller klager? Send en e-post til {contact}, så svarer vi så raskt vi kan.

Blir vi ikke enige, kan du få hjelp av Forbrukerrådet (forbrukerradet.no). Forbrukerrådet kan mekle mellom oss, og saken kan deretter bringes inn for Forbrukerklageutvalget.`,
          ],
          [
            "9. Personvern",
            "Les om hvordan vi behandler personopplysningene dine på personvernsiden.",
          ],
        ],
      },
    },
  },
  en: {
    social: {
      heading: "Follow us",
    },
    tagline: "Browse the range and find what you need.",
    heroEyebrow: "Welcome to the store",
    heroTitle: "Explore our range",
    heroDescription:
      "Browse products and prices, choose an option, and order online.",
    aboutIntro: "Explore our range. Get in touch if you need help choosing.",
    pages: {
      about: {
        title: "About us",
        eyebrow: "The story",
        lead: "A store for the things you reach for, return to, and love to share.",
        sections: [
          [
            "Welcome to {name}",
            "We bring together products with an eye for quality, usefulness, and enduring appeal. Explore the collection and find something that feels right for you.",
          ],
          [
            "Our selection",
            "Our selection changes as new products arrive. Browse the store to see what is available today.",
          ],
        ],
      },
      contact: {
        title: "Contact us",
        eyebrow: "We're here to help",
        lead: "Have a question about a product or an order? We would love to hear from you.",
        sections: [
          [
            "Get in touch",
            "Email {contact}. Include your order number if your question concerns an order.",
          ],
          [
            "Haven't heard from us? Check your spam folder",
            "Our emails have a bad habit of getting lost and ending up in spam, somewhere between princes eager to share their fortune and iPhones you have apparently won. If you haven't heard from us after a while, take a look there. Marking us as “not spam” helps us find our way next time.",
          ],
          [
            "Delivery and returns",
            "You can find more information about delivery and returns on the pages below.",
          ],
        ],
      },
      shipping: {
        title: "Shipping & delivery",
        eyebrow: "Your order",
        lead: "Delivery choices and their prices are shown before you place an order.",
        sections: [
          [
            "Delivery at checkout",
            "Enter your delivery details during checkout to see the available shipping methods and the total cost for your order. Availability and delivery times depend on the destination and the selected method.",
          ],
          [
            "Need help?",
            "Contact {contact} and include your order number if you have questions about a delivery.",
          ],
        ],
      },
      faq: {
        title: "Frequently asked questions",
        eyebrow: "Good to know",
        lead: "Answers to common questions about shopping with us.",
        sections: [
          [
            "How do I place an order?",
            "Add a product to your cart, review it, and continue to secure checkout.",
          ],
          [
            "When will I see shipping costs?",
            "Available delivery methods and their prices are shown during checkout, before you pay.",
          ],
          [
            "Can I change or return an order?",
            "Contact {contact} as soon as possible. See the returns page for more information.",
          ],
          [
            "I haven't received an email from you?",
            "Check your spam folder. Order confirmations and replies from us sometimes sneak in there, and we try not to take it personally. Mark the email as “not spam” so we land in your inbox next time. Still can't find us? Email {contact}.",
          ],
        ],
      },
      returns: {
        title: "Returns",
        eyebrow: "After your purchase",
        lead: "If something is not right with your order, please get in touch.",
        sections: [
          [
            "Request a return",
            "Contact {contact} with your order number, the item concerned, and the reason for your request before sending anything back. We will explain the next steps and applicable costs.",
          ],
          ["Your rights", "Your statutory consumer rights remain unaffected."],
          [
            "Old electronics and batteries",
            "You can hand in old electronics and used batteries to us free of charge when you collect an order in Stokke, even if you did not buy them from us. We accept the same types of products that we sell, such as phones, PCs, smartwatches and chargers. All electronics stores and recycling stations also accept electronics and batteries free of charge. Do not put electronics or batteries in your general waste.",
          ],
        ],
      },
      privacy: {
        title: "Privacy",
        eyebrow: "Your information",
        lead: "We use the information you provide to process and deliver your order.",
        sections: [
          [
            "Order information",
            "Checkout collects the contact, delivery, and payment information needed to complete your purchase. Payment is handled on ReAI's hosted checkout. Contact {contact} for questions about your personal information.",
          ],
          [
            "Newsletter and cart",
            "If you subscribe, we store your email address and consent in ReAI. Contact {contact} to withdraw consent. Your cart is stored locally in your browser. Newsletter signup is optional and is not required to shop.",
          ],
          [
            "Statistics",
            "We only collect statistics if you accept. We then store a random ID in your browser until you close it and record which pages and products are viewed, what is added to the cart and when checkout opens. We also record which website or campaign link brought you here (the domain only, such as youtube.com) and link any order to the visit, so we can see which channels work. Statistics contain no name or email and are not used for advertising. The data is stored with ReAI. You can change your choice at any time under “Privacy choices” at the bottom of the page.",
          ],
        ],
      },
      terms: {
        title: "Terms of sale",
        eyebrow: "Before you order",
        lead: "Review your products, delivery choice, and total before confirming payment.",
        sections: [
          [
            "Prices and payment",
            "Product prices appear in the store's selected currency. The final total, including any delivery cost, is shown during checkout before you pay.",
          ],
          [
            "Questions",
            "Contact {contact} if you have questions about an order.",
          ],
        ],
      },
    },
  },
};
