// Generates the crawlable, static parts of the site that AI answer engines and search
// crawlers read (most of them do not run JavaScript):
//   - parsha-ties/<slug>/index.html  one static product page per tie
//   - parsha-ties/index.html         static tie list + ItemList JSON-LD between <!--seo:...--> markers
//   - sitemap.xml
// The TIES array inside parsha-ties/index.html is the single source of truth.
// Run after changing ties, prices or pages:  node scripts/build-seo.mjs
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://doppelgifter.com";
const TODAY = new Date().toISOString().slice(0, 10);
const TIE_SALE_CENTS = 2999; // with code YUD (10% off); must match the Stripe coupon

// Indexable pages, in sitemap order. Utility pages (deck-ready, tgc-connected, charades/) are noindex.
const PAGES = ["/", "/pricing/", "/parsha-ties/", "/charades.html", "/scripture.html", "/about.html"];

const tiesHtmlPath = join(ROOT, "parsha-ties/index.html");
let tiesHtml = readFileSync(tiesHtmlPath, "utf8");
const TIES = JSON.parse(/const TIES = (\[.*?\]);\n/s.exec(tiesHtml)[1]);

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const money = (c) => "$" + (c / 100).toFixed(2);
const dollars = (c) => (c / 100).toFixed(2);
const tieUrl = (t) => `${SITE}/parsha-ties/${t.slug}/`;
const ld = (obj) => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, "\\u003c")}</script>`;

const SHIPPING_FREE_US = {
  "@type": "OfferShippingDetails",
  shippingRate: { "@type": "MonetaryAmount", value: "0", currency: "USD" },
  shippingDestination: { "@type": "DefinedRegion", addressCountry: "US" },
};
const SELLER = { "@type": "Organization", name: "DoppelGifter", url: SITE + "/" };

function tieProduct(t, i) {
  return {
    "@type": "Product",
    "@id": tieUrl(t) + "#product",
    name: `Parshat ${t.name} Tie`,
    alternateName: `${t.heb} necktie`,
    description: `Necktie for Parshat ${t.name} (${t.book}, parsha ${i + 1} of 54). ${t.blurb} 100% polyester satin, all-over dye-sublimation print, printed to order.`,
    image: t.views.map((v) => `${SITE}/parsha-ties/img/${t.slug}-${v}.webp`),
    sku: `tie-${t.slug}`,
    brand: { "@type": "Brand", name: "DoppelGifter" },
    category: "Apparel & Accessories > Clothing Accessories > Neckties",
    material: "Polyester",
    offers: {
      "@type": "Offer",
      url: tieUrl(t),
      price: dollars(t.price),
      priceCurrency: "USD",
      availability: "https://schema.org/InStock",
      itemCondition: "https://schema.org/NewCondition",
      shippingDetails: SHIPPING_FREE_US,
      seller: SELLER,
    },
  };
}

// ---------- per-tie static pages ----------
const css = readFileSync(join(ROOT, "scripts/tie-page.css"), "utf8");
TIES.forEach((t, i) => {
  const prev = TIES[(i + TIES.length - 1) % TIES.length], next = TIES[(i + 1) % TIES.length];
  const title = `Parshat ${t.name} Tie (${t.heb}) — ${money(t.price)}, free US shipping | DoppelGifter`;
  const desc = `A necktie for Parshat ${t.name}, parsha ${i + 1} of 54 in ${t.book}. ${t.blurb} ${money(t.price)}, or ${money(TIE_SALE_CENTS)} with code YUD. Free US shipping, printed to order.`;
  const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${tieUrl(t)}">
<meta property="og:type" content="product">
<meta property="og:site_name" content="DoppelGifter">
<meta property="og:title" content="Parshat ${esc(t.name)} Tie">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${tieUrl(t)}">
<meta property="og:image" content="${SITE}/parsha-ties/img/${t.slug}-boxed.webp">
<meta name="twitter:card" content="summary_large_image">
${ld({ "@context": "https://schema.org", ...tieProduct(t, i) })}
${ld({
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "DoppelGifter", item: SITE + "/" },
      { "@type": "ListItem", position: 2, name: "Parsha Ties", item: SITE + "/parsha-ties/" },
      { "@type": "ListItem", position: 3, name: `Parshat ${t.name} Tie`, item: tieUrl(t) },
    ],
  })}
<style>
${css}</style>
</head>
<body>
<div id="brandbar"><a href="/">Doppel<b>Gifter</b></a></div>
<nav class="crumbs" aria-label="Breadcrumb"><a href="/parsha-ties/">Parsha Ties</a> › ${esc(t.book)} › ${esc(t.name)}</nav>
<main class="tie">
  <div class="gallery">
    <img class="main" src="../img/${t.slug}-flat.webp" alt="Parshat ${esc(t.name)} tie, laid flat" width="720" height="720">
    <div class="thumbs">${t.views.filter((v) => v !== "flat").map((v) => `<img src="../img/${t.slug}-${v}.webp" alt="Parshat ${esc(t.name)} tie, ${v} view" width="720" height="720" loading="lazy">`).join("")}</div>
  </div>
  <div class="info">
    <div class="eyebrow">Parsha ${i + 1} of 54 · ${esc(t.book)}</div>
    <h1>Parshat ${esc(t.name)} Tie</h1>
    <div class="heb big">${t.heb}</div>
    <p class="blurb">${esc(t.blurb)}</p>
    <div class="price"><b>${money(t.price)}</b> · ${money(TIE_SALE_CENTS)} with code <code>YUD</code> · Free US shipping</div>
    <a class="buy" href="/parsha-ties/#${t.slug}">Buy this tie</a>
    <dl class="specs">
      <dt>Price</dt><dd>${money(t.price)} USD; code YUD takes 10% off (${money(TIE_SALE_CENTS)})</dd>
      <dt>Shipping</dt><dd>Free to US addresses. Printed to order, then shipped.</dd>
      <dt>Material</dt><dd>100% polyester, soft satin finish</dd>
      <dt>Print</dt><dd>All-over dye sublimation</dd>
      <dt>Size</dt><dd>One size, classic width, keeper loop, V-shaped end</dd>
      <dt>Payment</dt><dd>Secure card checkout by Stripe</dd>
    </dl>
  </div>
</main>
<nav class="pager"><a href="../${prev.slug}/">← ${esc(prev.name)}</a><a href="/parsha-ties/">All 54 ties</a><a href="../${next.slug}/">${esc(next.name)} →</a></nav>
<footer>DoppelGifter · <a href="/pricing/">Prices &amp; shipping</a> · Questions? <a href="mailto:hello@doppelgifter.com">hello@doppelgifter.com</a></footer>
</body>
</html>
`;
  mkdirSync(join(ROOT, "parsha-ties", t.slug), { recursive: true });
  writeFileSync(join(ROOT, "parsha-ties", t.slug, "index.html"), page);
});

// ---------- static list + ItemList inside the catalog page ----------
function between(html, name, content) {
  const re = new RegExp(`(<!--seo:${name}-->)[\\s\\S]*?(<!--/seo:${name}-->)`);
  if (!re.test(html)) throw new Error(`missing <!--seo:${name}--> markers in parsha-ties/index.html`);
  return html.replace(re, `$1\n${content}\n$2`);
}
const books = [...new Set(TIES.map((t) => t.book))];
const staticList = books.map((b) => `<section><h2>${b}</h2><ul class="seo-list">` +
  TIES.filter((t) => t.book === b).map((t) =>
    `<li><a href="${t.slug}/">Parshat ${esc(t.name)} tie</a> <span class="heb">${t.heb}</span> — ${money(t.price)}. ${esc(t.blurb)}</li>`).join("") +
  `</ul></section>`).join("\n");
tiesHtml = between(tiesHtml, "list", staticList);
tiesHtml = between(tiesHtml, "jsonld", ld({
  "@context": "https://schema.org",
  "@type": "ItemList",
  name: "Parsha Ties — a necktie for each of the 54 weekly Torah portions",
  numberOfItems: TIES.length,
  itemListElement: TIES.map((t, i) => ({ "@type": "ListItem", position: i + 1, url: tieUrl(t), item: tieProduct(t, i) })),
}));
writeFileSync(tiesHtmlPath, tiesHtml);

// ---------- sitemap ----------
const urls = [...PAGES.map((p) => SITE + p), ...TIES.map(tieUrl)];
writeFileSync(join(ROOT, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${u}</loc><lastmod>${TODAY}</lastmod></url>`).join("\n")}
</urlset>
`);
console.log(`wrote ${TIES.length} tie pages, parsha-ties/index.html static list, sitemap.xml (${urls.length} urls)`);
