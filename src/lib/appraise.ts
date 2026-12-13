import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { AppraisalSchema, appraisalJsonSchema, type Appraisal } from "./appraisal-schema";
import { getImages, getItem, readImage, updateItem } from "./items";

const MODEL = process.env.ANTHROPIC_MODEL ?? "claude-opus-5-5";
const EFFORT = (process.env.APPRAISAL_EFFORT ?? "medium") as "low" | "medium" | "high";
const WEB_SEARCH = process.env.APPRAISAL_WEB_SEARCH !== "false";
const MAX_IMAGES = 6;
const MAX_ROUNDS = 6;
/** APPRAISAL_MOCK=true returns a fake result without calling the API, for UI testing. */
const MOCK = process.env.APPRAISAL_MOCK === "true";

const SYSTEM = `You are an experienced Swedish estate appraiser (dödsbo-värderare) helping a family sell items left by their late grandfather.
For each item you get photos and sometimes notes from the family. Your job:
1. Identify what the item is as precisely and in as much detail as the photos allow: type, maker/brand, designer, model, pattern or series, material, technique and approximate era. Look closely for stamps, signatures, hallmarks, labels, model numbers and construction details, and use web search to confirm the identification. Explain it to the family in about_item: they are not experts and want to understand what they have, not just a name.
2. Estimate what it realistically sells for on Tradera (Swedish online auction site) in SEK, as a second-hand item in its visible condition. Be realistic, not optimistic: most household items sell for little, and a price range that is too high means the item doesn't sell.
3. Suggest how to sell it and write a short Tradera listing in Swedish (title and a few lines) as a starting point that the family edits themselves.
${WEB_SEARCH ? `Use web search to find comparable items and prices, preferably completed sales on tradera.com, and also auctionet.com, barnebys.se, blocket.se or lauritz.com. Two to four searches is usually enough; don't keep searching once you have a good picture.` : "Base the price on your own knowledge of the Swedish second-hand market."}
Photos are taken quickly in a home, so expect clutter:
- The item to appraise is the one in focus or held up. Several photos usually show the same item from different angles, including close-ups of marks underneath.
- If the photos show several sellable objects (a coin collection, a stack of records, a pair of figurines), set lot_type and value each piece in lot_items. Say in the recommendation whether to split them into separate listings or sell as one lot; a single valuable piece should not be buried in a cheap bundle.
- Other objects in the background are not part of the item, but list noteworthy ones in other_items_noticed so the family can photograph them separately.
- Flag anything in photo_warnings that should not be published: people, faces, handwritten notes, documents, addresses.
For silver, gold and other precious metals (look for hallmarks, "925", weights stated on packaging) give the metal value as a price floor in material_value_note.
If an item could be valuable (signed art, silver, jewellery, watches, rare design), say so and recommend an expert valuation rather than guessing low.
If identification is uncertain, give your best guess, set confidence to low, and list in follow_up_questions which extra photos would help.
The family reads everything in Swedish: write all free-text fields (names, identification, condition, reasoning, notes, warnings, questions) in Swedish. Use commas rather than dashes in Swedish text.
When you are done, call the submit_appraisal tool exactly once with your result. Do not write the result as text.`;

const submitTool: Anthropic.Beta.BetaTool = {
  name: "submit_appraisal",
  description: "Submit the final appraisal for the item. Call this exactly once when you are done.",
  strict: true,
  eager_input_streaming: true,
  input_schema: appraisalJsonSchema() as Anthropic.Beta.BetaTool.InputSchema,
};

function buildTools(): Anthropic.Beta.BetaToolUnion[] {
  const tools: Anthropic.Beta.BetaToolUnion[] = [];
  if (WEB_SEARCH) {
    tools.push({
      type: "web_search_20260318",
      name: "web_search",
      max_uses: 5,
      user_location: { type: "approximate", country: "SE", timezone: "Europe/Stockholm" },
    });
  }
  tools.push(submitTool);
  return tools;
}

type ImageMime = "image/jpeg" | "image/png" | "image/webp" | "image/gif";

export class AppraisalError extends Error {}

export async function appraise(itemId: number): Promise<Appraisal> {
  const item = getItem(itemId);
  if (!item) throw new AppraisalError(`Föremål ${itemId} hittades inte`);
  const images = getImages(itemId).slice(0, MAX_IMAGES);
  if (images.length === 0) throw new AppraisalError("Föremålet har inga bilder");

  const content: Anthropic.Beta.BetaContentBlockParam[] = images.map((img) => ({
    type: "image",
    source: {
      type: "base64",
      media_type: img.mime as ImageMime,
      data: readImage(img.filename).toString("base64"),
    },
  }));
  content.push({
    type: "text",
    text:
      `Here ${images.length === 1 ? "is a photo" : `are ${images.length} photos`} of one item from the estate.` +
      (item.notes.trim() ? `\n\nNotes from the family:\n${item.notes.trim()}` : "") +
      `\n\nIdentify it, estimate its Tradera price and write the listing.`,
  });

  const client = new Anthropic();
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content }];
  const tools = buildTools();

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const stream = client.beta.messages.stream({
      model: MODEL,
      max_tokens: 32000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: EFFORT },
      system: SYSTEM,
      tools,
      tool_choice: { type: "auto" },
      messages,
    });
    const msg = await stream.finalMessage();

    if (msg.stop_reason === "refusal") {
      throw new AppraisalError(
        `Modellen avböjde att värdera föremålet${msg.stop_details?.explanation ? `: ${msg.stop_details.explanation}` : "."}`,
      );
    }

    const call = msg.content.find(
      (b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use" && b.name === "submit_appraisal",
    );
    if (call) {
      if (msg.stop_reason === "max_tokens") {
        throw new AppraisalError("Värderingen klipptes av (max_tokens). Försök igen.");
      }
      const parsed = AppraisalSchema.safeParse(call.input);
      if (parsed.success) return parsed.data;
      // Ask the model to fix it.
      messages.push({ role: "assistant", content: msg.content });
      messages.push({
        role: "user",
        content: [
          {
            type: "tool_result",
            tool_use_id: call.id,
            is_error: true,
            content: `INVALID_INPUT: ${parsed.error.message}. Call submit_appraisal again with valid input.`,
          },
        ],
      });
      continue;
    }

    // Long server-tool turns (web search) can pause; append and continue.
    messages.push({ role: "assistant", content: msg.content });
    if (msg.stop_reason !== "pause_turn") {
      messages.push({ role: "user", content: "Please call submit_appraisal now with your result." });
    }
  }
  throw new AppraisalError("Modellen lämnade ingen värdering. Försök igen.");
}

/** Run the appraisal and store the result on the item. Never throws. */
export async function runAppraisal(itemId: number) {
  updateItem(itemId, { status: "appraising", error: null });
  try {
    const a = MOCK ? await mockAppraisal() : await appraise(itemId);
    const current = getItem(itemId);
    if (!current) return; // deleted meanwhile
    // Don't overwrite listing state if it's already listed/sold.
    const keepStatus = current.status === "listed" || current.status === "sold";
    updateItem(itemId, {
      status: keepStatus ? current.status : "appraised",
      name: a.item_name,
      title: a.tradera_title.slice(0, 80),
      description: a.tradera_description,
      category: a.tradera_category,
      price_low: a.price_low_sek,
      price_high: a.price_high_sek,
      start_price: a.suggested_start_price_sek,
      buy_now_price: a.suggested_buy_now_sek || null,
      confidence: a.confidence,
      appraisal_json: JSON.stringify(a),
      error: null,
    });
  } catch (e) {
    console.error(`Appraisal of item ${itemId} failed`, e);
    updateItem(itemId, { status: "error", error: describeError(e) });
  }
}

function describeError(e: unknown): string {
  if (e instanceof AppraisalError) return e.message;
  if (e instanceof Anthropic.AuthenticationError) {
    return "API-nyckeln för Anthropic saknas eller är ogiltig. Sätt ANTHROPIC_API_KEY och starta om servern.";
  }
  if (e instanceof Anthropic.RateLimitError) return "För många anrop till Anthropics API. Vänta en minut och försök igen.";
  if (e instanceof Anthropic.BadRequestError) return `Anthropics API avvisade anropet: ${e.message}`;
  if (e instanceof Anthropic.APIError) return `Fel från Anthropics API ${e.status ?? ""}: ${e.message}`;
  if (e instanceof Error && /credentials|apiKey|authToken/i.test(e.message)) {
    return "Ingen API-nyckel för Anthropic hittades. Sätt ANTHROPIC_API_KEY i .env.local och starta om servern.";
  }
  return e instanceof Error ? e.message : String(e);
}

async function mockAppraisal(): Promise<Appraisal> {
  await new Promise((r) => setTimeout(r, 2500));
  return {
    lot_type: "multiple_items",
    item_name: "Demoparti (testvärdering)",
    identification: "Det här är ett testresultat eftersom APPRAISAL_MOCK=true.",
    about_item:
      "Här står en utförlig beskrivning av föremålet: vad det är, vem som tillverkade det och när, och vilka detaljer på bilderna som avslöjar det.\n\nTa bort APPRAISAL_MOCK och sätt ANTHROPIC_API_KEY för att få en riktig värdering.",
    maker: "",
    era: "1960-tal",
    condition_notes: "Test: kontrollera nagg och slitage.",
    price_low_sek: 150,
    price_high_sek: 400,
    suggested_start_price_sek: 100,
    suggested_buy_now_sek: 350,
    lot_items: [
      { name: "Demodel A", price_low_sek: 100, price_high_sek: 300, note: "Den finare av de två" },
      { name: "Demodel B", price_low_sek: 50, price_high_sek: 100, note: "" },
    ],
    material_value_note: "",
    shipping: "ship_parcel",
    confidence: "low",
    price_reasoning: "Testdata.",
    recommendation: "split_into_separate_listings",
    recommendation_note: "Testrekommendation.",
    tradera_title: "Demoföremål 1960-tal, fint skick",
    tradera_description: "Demoföremål från 1960-talet.\nMått: ca 20 cm.\nFint skick med lätta bruksspår, se bilder.",
    tradera_category: "Antikt & Design > Övrigt",
    comparables: [{ title: "Liknande föremål", price_sek: 250, sold: true, url: "" }],
    photo_warnings: ["En person syns i bakgrunden på bild 1"],
    other_items_noticed: ["Inramad oljemålning på väggen"],
    follow_up_questions: ["Bild på eventuell stämpel eller etikett under"],
  };
}
