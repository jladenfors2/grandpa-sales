import { z } from "zod";

/** What the AI returns for one item. Listing text is in Swedish (Tradera), the rest in English. */
export const AppraisalSchema = z.strictObject({
  lot_type: z
    .enum(["single", "set", "multiple_items"])
    .describe("single = one object; set = items that belong together (service, pair of figurines); multiple_items = several unrelated or separately sellable objects in the photos (coin collection, a stack of records)"),
  item_name: z.string().describe("Short English name of what the item is, e.g. 'Gustavsberg Argenta vase'"),
  identification: z
    .string()
    .describe("2-4 sentences in English: what it is, maker/brand, model/pattern, era, and how you identified it"),
  maker: z.string().describe("Maker, brand, artist or designer. Empty string if unknown"),
  era: z.string().describe("Approximate period of manufacture, e.g. '1950s'. Empty string if unknown"),
  condition_notes: z.string().describe("Visible condition issues or what to check, in English"),
  price_low_sek: z.number().int().describe("Low end of a realistic Tradera selling price, in SEK"),
  price_high_sek: z.number().int().describe("High end of a realistic Tradera selling price, in SEK"),
  suggested_start_price_sek: z.number().int().describe("Suggested auction start price on Tradera, in SEK"),
  suggested_buy_now_sek: z
    .number()
    .int()
    .describe("Suggested 'Köp nu' price in SEK, or 0 if a pure auction is better"),
  lot_items: z
    .array(
      z.strictObject({
        name: z.string().describe("Short English name, specific enough to find it in the photo, e.g. 'Rolling Stones EP, Decca SDE 7262'"),
        price_low_sek: z.number().int(),
        price_high_sek: z.number().int(),
        note: z.string().describe("Why it is worth more or less than the rest, or empty string"),
      }),
    )
    .describe("For set or multiple_items: each piece with its own estimate, most valuable first. Empty for single"),
  material_value_note: z
    .string()
    .describe("For silver, gold, copper/brass in quantity etc: metal content and approximate scrap/melt value as a price floor. Empty string otherwise"),
  shipping: z
    .enum(["ship_letter", "ship_parcel", "pickup_only"])
    .describe("ship_letter = small and flat or light (coins, records, jewellery); ship_parcel = fits a normal parcel; pickup_only = furniture, large lamps, very fragile or heavy"),
  confidence: z.enum(["low", "medium", "high"]),
  price_reasoning: z.string().describe("Why this price range, in English, referring to the comparables"),
  recommendation: z
    .enum([
      "sell_on_tradera",
      "split_into_separate_listings",
      "sell_bundled",
      "sell_locally",
      "donate_or_discard",
      "get_expert_valuation",
    ])
    .describe("Best way to deal with this item"),
  recommendation_note: z.string().describe("One sentence in English explaining the recommendation"),
  tradera_title: z.string().describe("Swedish Tradera listing title, max 80 characters, keyword rich"),
  tradera_description: z
    .string()
    .describe("Swedish Tradera listing description: what it is, measurements if visible, condition, honest about flaws. Plain text with line breaks"),
  tradera_category: z.string().describe("Best matching Tradera category path in Swedish, e.g. 'Antikt & Design > Glas > Konstglas'"),
  comparables: z
    .array(
      z.strictObject({
        title: z.string(),
        price_sek: z.number().int().describe("Price in SEK, 0 if unknown"),
        sold: z.boolean().describe("True if this is a completed sale, false if an asking price"),
        url: z.string().describe("Source URL, empty string if none"),
      }),
    )
    .describe("Comparable listings or sales you found, most relevant first (0-6 items)"),
  photo_warnings: z
    .array(z.string())
    .describe("Problems before these photos are published on Tradera: people or faces visible, personal documents or handwriting, addresses, other valuables in view, heavy glare, item cut off. Empty if none"),
  other_items_noticed: z
    .array(z.string())
    .describe("Other possibly sellable or valuable objects visible in the background worth photographing as their own items, e.g. 'Oil painting signed in the lower right corner'. Empty if none"),
  follow_up_questions: z
    .array(z.string())
    .describe("What extra photos or info would improve the valuation, e.g. 'Photo of the stamp on the bottom'"),
});

export type Appraisal = z.infer<typeof AppraisalSchema>;

/** JSON Schema for the strict `submit_appraisal` tool, derived from the zod schema. */
export function appraisalJsonSchema() {
  const schema = z.toJSONSchema(AppraisalSchema) as Record<string, unknown>;
  delete schema.$schema;
  // Strict tool schemas don't support numeric range constraints; zod adds them for .int().
  const strip = (node: unknown) => {
    if (Array.isArray(node)) node.forEach(strip);
    else if (node && typeof node === "object") {
      const o = node as Record<string, unknown>;
      delete o.minimum;
      delete o.maximum;
      Object.values(o).forEach(strip);
    }
  };
  strip(schema);
  return schema;
}
