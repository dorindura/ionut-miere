import { getPrisma } from "@/lib/db";
import { buildMerchantFeed } from "@/lib/merchantFeed";

// generat la cerere din baza de date, ca sitemap-ul: Merchant Center îl citește zilnic
export const dynamic = "force-dynamic";

export async function GET() {
    const products = await getPrisma().product.findMany({
        orderBy: [{ createdAt: "asc" }, { slug: "asc" }],
        select: {
            slug: true,
            name: true,
            shortDescription: true,
            description: true,
            priceRon: true,
            weight: true,
            inStock: true,
            images: { select: { url: true }, orderBy: { sortOrder: "asc" } },
        },
    });

    return new Response(buildMerchantFeed(products), {
        headers: {
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
        },
    });
}
