import { z } from "zod";

/** What the AI returns for one item. All free text is in Swedish (the app UI and Tradera are Swedish). */
export const AppraisalSchema = z.strictObject({
  lot_type: z
    .enum(["single", "set", "multiple_items"])
    .describe("single = one object; set = items that belong together (service, pair of figurines); multiple_items = several unrelated or separately sellable objects in the photos (coin collection, a stack of records)"),
  item_name: z.string().describe("Short Swedish name of what the item is, e.g. 'Gustavsberg Argenta-vas'"),
  identification: z
    .string()
    .describe("1-2 sentences in Swedish: a short summary of what it is"),
  about_item: z
    .string()
    .describe(
      "Detailed description for the family, in Swedish, 2-4 short paragraphs separated by a blank line: exactly what it is (type, model, pattern or series, material, technique), the maker and its background, when and where it was made, which details in the photos (marks, stamps, signatures, construction) the identification is based on, what to check to confirm it or tell variants and reproductions apart, and what drives the value of this kind of item. Say plainly what is certain and what is a guess",
    ),
  maker: z.string().describe("Maker, brand, artist or designer. Empty string if unknown"),
  era: z.string().describe("Approximate period of manufacture, e.g. '1950-tal'. Empty string if unknown"),
  condition_notes: z.string().describe("Visible condition issues or what to check, in Swedish"),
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
        name: z.string().describe("Short Swedish name, specific enough to find it in the photo, e.g. 'Rolling Stones EP, Decca SDE 7262'"),
        price_low_sek: z.number().int(),
        price_high_sek: z.number().int(),
        note: z.string().describe("In Swedish: why it is worth more or less than the rest, or empty string"),
      }),
    )
    .describe("For set or multiple_items: each piece with its own estimate, most valuable first. Empty for single"),
  material_value_note: z
    .string()
    .describe("For silver, gold, copper/brass in quantity etc: metal content and approximate scrap/melt value as a price floor, in Swedish. Empty string otherwise"),
  shipping: z
    .enum(["ship_letter", "ship_parcel", "pickup_only"])
    .describe("ship_letter = small and flat or light (coins, records, jewellery); ship_parcel = fits a normal parcel; pickup_only = furniture, large lamps, very fragile or heavy"),
  confidence: z.enum(["low", "medium", "high"]),
  price_reasoning: z.string().describe("Why this price range, in Swedish, referring to the comparables"),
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
  recommendation_note: z.string().describe("One sentence in Swedish explaining the recommendation"),
  tradera_title: z.string().describe("Swedish Tradera listing title, max 80 characters, keyword rich"),
  tradera_description: z
    .string()
    .describe(
      "Short Swedish Tradera listing text that the family will edit themselves: 3-6 short lines covering what it is, maker and era, measurements if visible, and an honest note on condition. Factual, no sales talk, no headings, no shipping or payment terms. Plain text with line breaks",
    ),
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
    .describe("In Swedish. Problems before these photos are published on Tradera: people or faces visible, personal documents or handwriting, addresses, other valuables in view, heavy glare, item cut off. Empty if none"),
  other_items_noticed: z
    .array(z.string())
    .describe("Other possibly sellable or valuable objects visible in the background worth photographing as their own items, in Swedish, e.g. 'Oljemålning signerad nere till höger'. Empty if none"),
  follow_up_questions: z
    .array(z.string())
    .describe("In Swedish: what extra photos or info would improve the valuation, e.g. 'Bild på stämpeln under botten'"),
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
