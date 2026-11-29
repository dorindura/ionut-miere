import { grams, varietyName } from "@/lib/hive";
import { SITE, absoluteUrl } from "@/lib/site";
import { SHIPPING_RON, type DeliveryMethod } from "@/lib/shipping";

/**
 * Feed-ul de produse pentru Google Merchant Center (RSS 2.0 cu atribute g:).
 * Din el apar produsele în caruselul de produse și în tab-ul Shopping din Google.
 * Specificația: https://support.google.com/merchants/answer/7052112
 */

export type FeedProduct = {
    slug: string;
    name: string;
    shortDescription: string;
    description: string;
    priceRon: number;
    weight: string;
    inStock: boolean;
    images: { url: string }[];
};

const SHIPPING_SERVICE: Record<DeliveryMethod, string> = { ADDRESS: "Curier la adresă", EASYBOX: "easybox" };

/** Google nu acceptă animale vii în Shopping: mătcile rămân doar pe site. */
export function isFeedEligible(p: FeedProduct): boolean {
    if (/m[aă]tc/i.test(`${p.slug} ${p.name}`)) return false;
    return p.priceRon > 0;
}

/** „1000g" → „1 kg", „500g" → „500 g"; altceva (ex. „1" la mătci) → null */
function displayWeight(weight: string): string | null {
    if (!/\d\s*(?:kg|g|gr)\.?\s*$/i.test(weight)) return null;
    const g = grams(weight);
    if (!g) return null;
    return g >= 1000 ? `${String(g / 1000).replace(".", ",")} kg` : `${g} g`;
}

/** Titlul pe care îl vede cumpărătorul în Google: sortiment + origine + gramaj, cuvintele pe care le caută lumea. */
export function feedTitle(p: FeedProduct): string {
    const weight = displayWeight(p.weight);
    return [varietyName(p.name), "din Munții Apuseni", weight].filter(Boolean).join(" ").slice(0, 150);
}

function escapeXml(s: string): string {
    return s
        // caractere de control interzise în XML
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&apos;");
}

function tag(name: string, value: string | number): string {
    return `<g:${name}>${escapeXml(String(value))}</g:${name}>`;
}

function itemXml(p: FeedProduct, images: string[], groupId: string | null): string {
    const description = (p.description.trim() || p.shortDescription.trim()).replace(/\r\n?/g, "\n").slice(0, 5000);
    const g = /\d\s*(?:kg|g|gr)\.?\s*$/i.test(p.weight) ? grams(p.weight) : 0;

    const lines = [
        tag("id", p.slug),
        tag("title", feedTitle(p)),
        tag("description", description),
        tag("link", absoluteUrl(`/magazin/${p.slug}`)),
        tag("image_link", images[0]),
        ...images.slice(1, 11).map((url) => tag("additional_image_link", url)),
        tag("availability", p.inStock ? "in_stock" : "out_of_stock"),
        tag("price", `${p.priceRon.toFixed(2)} RON`),
        tag("brand", SITE.name),
        tag("condition", "new"),
        // produse proprii, fără cod de bare (GTIN)
        tag("identifier_exists", "no"),
        tag("product_type", /miere/i.test(p.name) ? "Miere naturală" : "Produse apicole"),
        // variantele dintr-un grup trebuie să difere printr-un atribut: aici gramajul
        ...(groupId ? [tag("item_group_id", groupId), tag("size", displayWeight(p.weight) ?? p.weight)] : []),
        // prețul pe kilogram, afișat lângă preț în UE
        ...(g ? [tag("unit_pricing_measure", `${g} g`), tag("unit_pricing_base_measure", "1000 g")] : []),
        ...(Object.keys(SHIPPING_RON) as DeliveryMethod[]).map(
            (method) =>
                `<g:shipping>${tag("country", "RO")}${tag("service", SHIPPING_SERVICE[method])}${tag(
                    "price",
                    `${SHIPPING_RON[method].toFixed(2)} RON`,
                )}${tag("min_handling_time", 0)}${tag("max_handling_time", 1)}${tag("min_transit_time", 1)}${tag(
                    "max_transit_time",
                    2,
                )}</g:shipping>`,
        ),
    ];

    return `<item>\n      ${lines.join("\n      ")}\n    </item>`;
}

export function buildMerchantFeed(products: FeedProduct[]): string {
    const eligible = products.filter(isFeedEligible);

    // gramajele aceluiași sortiment sunt variante: același item_group_id, iar pozele se împart între ele (ca pe pagină)
    const byVariety = new Map<string, FeedProduct[]>();
    for (const p of eligible) {
        const key = varietyName(p.name);
        byVariety.set(key, [...(byVariety.get(key) ?? []), p]);
    }

    const items: string[] = [];
    for (const variants of byVariety.values()) {
        const shared = variants.flatMap((v) => v.images.map((i) => i.url));
        const groupId = variants.length > 1 ? [...variants].sort((a, b) => grams(b.weight) - grams(a.weight))[0].slug : null;
        for (const p of variants) {
            const own = p.images.map((i) => i.url);
            const images = [...new Set(own.length ? own : shared)].map(absoluteUrl);
            // Google respinge produsele fără poză
            if (!images.length) continue;
            items.push(itemXml(p, images, groupId));
        }
    }

    return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
  <channel>
    <title>${escapeXml(SITE.name)}</title>
    <link>${escapeXml(SITE.url)}</link>
    <description>Miere naturală din Munții Apuseni, direct de la apicultor</description>
    ${items.join("\n    ")}
  </channel>
</rss>
`;
}
