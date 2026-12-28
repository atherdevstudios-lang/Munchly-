import { COLOR_FIELDS, FONT_STACKS, IMAGE_GALLERY, TEXT_SLOTS, sanitizeSiteUI, type SiteUI } from '../shared/site.js';

// The AI only returns a UI design config. It never touches routes, tables, orders or payments.

// Real catalog entries the AI may override on screen. Read-only information.
export interface AiCatalog {
  restaurantIds: string[];
  dishIds: string[];
  restaurants: Array<{ id: string; name: string; priceForTwo: number }>;
  dishes: Array<{ id: string; restaurantId: string; name: string; price: number }>;
}

export function aiConfigured(): boolean {
  return Boolean((process.env.GEMINI_API_KEY || '').trim());
}

export async function generateSiteUI(
  prompt: string,
  current: SiteUI,
  catalog: AiCatalog,
): Promise<{ ui: SiteUI; message: string }> {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  if (!key) throw new Error('AI is not set up on this server yet.');

  const system = buildSystemPrompt(current, catalog);
  const userMessage = `Apply this design request to the Munchly website UI: ${prompt}`;
  const raw = key.startsWith('AIza') ? await callGemini(key, system, userMessage) : await callOpenRouter(key, system, userMessage);
  const parsed = parseModelJson(raw);
  if (!parsed) {
    console.error('[ai] unreadable reply:', JSON.stringify(raw.slice(0, 400)), '...tail:', JSON.stringify(raw.slice(-120)));
    throw new Error('The AI reply could not be read. Please try again.');
  }

  const message =
    typeof parsed.message === 'string' && parsed.message.trim()
      ? parsed.message.trim().slice(0, 300)
      : 'Design updated.';
  const uiInput = parsed.ui && typeof parsed.ui === 'object' ? parsed.ui : parsed;
  const ui = sanitizeSiteUI(uiInput, current, catalog);
  return { ui, message };
}

function buildSystemPrompt(current: SiteUI, catalog: AiCatalog): string {
  const fonts = Object.entries(FONT_STACKS)
    .map(([id, font]) => `${id} (${font.label})`)
    .join(', ');
  const colorKeys = COLOR_FIELDS.map((field) => `${field.key} (${field.label})`).join(', ');
  const slots = TEXT_SLOTS.map((slot) => ({
    key: slot.key,
    group: slot.isButton ? 'buttons' : 'text',
    max: slot.max,
    default: slot.default,
    current: (slot.isButton ? current.buttons[slot.key] : current.text[slot.key]) ?? slot.default,
  }));
  const textKeys = TEXT_SLOTS.filter((slot) => !slot.isButton)
    .map((slot) => slot.key)
    .join(', ');
  const buttonKeys = TEXT_SLOTS.filter((slot) => slot.isButton)
    .map((slot) => slot.key)
    .join(', ');

  const restaurantIds = catalog.restaurants.map((item) => item.id).join(', ');
  const dishIds = catalog.dishes.map((item) => item.id).join(', ');
  const catalogJson = JSON.stringify({
    restaurants: catalog.restaurants,
    dishes: catalog.dishes,
  });

  return `You are the design assistant for "Munchly", a food delivery website. You change ONLY the look and the visible content of the website by returning a small design patch. You may change theme, brand name, text, buttons, and the restaurant and menu details that visitors see (names, taglines, descriptions, prices, delivery time, offers, area and pictures). Those catalog changes are display overrides kept in the website UI config. You must never change backend code, database tables, orders, accounts, payments, login or APIs.

Reply with ONLY a JSON object in this shape, including only the parts that change:
{"message":"<one short sentence for the user>","ui":{"theme":{"colors":{"primary":"#..."},"fontHeading":"...","radius":22,"buttonShape":"pill"},"brand":{"name":"..."},"text":{"key":"new text"},"buttons":{"key":"new label"},"content":{"restaurants":{"<restaurant id>":{"name":"...","tagline":"...","area":"...","offer":"...","image":"/images/...","priceForTwo":250,"deliveryTime":24}},"dishes":{"<dish id>":{"name":"...","description":"...","price":149,"image":"/images/..."}},"images":{"hero":"/images/hero.jpg"}}}}

Rules:
- Omit every field that should stay the same. The server keeps the current value for anything you leave out.
- theme.colors keys: ${colorKeys}. Every colour must be a 6-digit hex value like "#ff532e".
- Keep good contrast: "ink" (main text), "inkSoft" and "muted" must stay readable on "bg" and "surface" (cards). For a dark theme, set light text colours and a dark "surface". Set "ink" when you set "bg" or "surface" so text stays readable.
- theme.fontHeading, theme.fontBody and theme.fontAccent must be ids from: ${fonts}.
- theme.radius is a whole number from 0 to 40 (card corner roundness in pixels).
- theme.buttonShape is "pill", "rounded" or "square".
- brand.name is 1 to 24 characters, plain text only.
- "text" may ONLY use these keys: ${textKeys}.
- "buttons" may ONLY use these keys: ${buttonKeys}.
- content.restaurants keys may ONLY be these ids: ${restaurantIds}.
- content.dishes keys may ONLY be these ids: ${dishIds}.
- Restaurant override fields: name (max 60), tagline (max 160), area (max 40), offer (max 80), image, priceForTwo (whole number 0 to 100000), deliveryTime (whole number 1 to 180).
- Dish override fields: name (max 60), description (max 220), price (whole number 0 to 100000), image.
- Prices are plain numbers in Indian rupees with no symbol. If the user says "20% cheaper", work out each new price from the current price in the catalog below and round it.
- A picture must be one of the gallery paths (${IMAGE_GALLERY.join(', ')}) or an https:// URL that the user typed in the request. Never invent other image links. Use content.images.hero for the home hero picture.
- To put an overridden field back to its original value, send null for that field (for example {"price":null}).
- Never add other keys and never return HTML, CSS, markdown or scripts.
- Only include a text or button key when its wording should change. To reset a text to its default, include that key with its default value.
- Keep each value short and within its max length. Keep the site family-friendly.
- Keep the reply compact (well under 1200 tokens) and valid JSON.

Current config:
${JSON.stringify(current)}

Catalog (base names and prices in the database; use the ids above):
${catalogJson}

Editable slots (key, group, max, default, current value):
${JSON.stringify(slots)}`;
}

// Pull the first complete JSON object out of a reply that may have fences or extra text around it.
function extractFirstJsonObject(text: string): string | null {
  const start = text.indexOf('{');
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth === 0) return text.slice(start, index + 1);
    }
  }
  return null;
}

function parseModelJson(raw: string): Record<string, unknown> | null {
  const text = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const tryParse = (candidate: string): Record<string, unknown> | null => {
    try {
      const value = JSON.parse(candidate);
      return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  };
  const direct = tryParse(text);
  if (direct) return direct;
  const extracted = extractFirstJsonObject(text);
  return extracted ? tryParse(extracted) : null;
}

async function callOpenRouter(key: string, system: string, user: string): Promise<string> {
  const preferred = (process.env.AI_MODEL || '').trim();
  const models = Array.from(
    new Set([preferred, 'google/gemini-2.5-flash-lite', 'google/gemini-3.5-flash'].filter(Boolean)),
  );
  let lastError = 'AI request failed.';

  for (const model of models) {
    for (const useJson of [true, false]) {
      let res: Response;
      try {
        res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${key}`,
            'Content-Type': 'application/json',
            'X-Title': 'Munchly Studio',
          },
          body: JSON.stringify({
            model,
            messages: [
              { role: 'system', content: system },
              { role: 'user', content: user },
            ],
            temperature: 0.6,
            max_tokens: 6000,
            ...(useJson ? { response_format: { type: 'json_object' } } : {}),
          }),
          signal: AbortSignal.timeout(25000),
        });
      } catch {
        throw new Error('The AI service did not answer in time. Please try again.');
      }

      if (res.ok) {
        const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
        const content = data.choices?.[0]?.message?.content;
        if (typeof content === 'string' && content.trim()) return content;
        console.error('[ai] empty content:', JSON.stringify(data).slice(0, 500));
        lastError = 'The AI returned an empty reply.';
        break;
      }

      const text = await res.text();
      let upstream = `AI request failed (${res.status}).`;
      try {
        const parsed = JSON.parse(text) as { error?: { message?: string } };
        if (parsed.error?.message) upstream = parsed.error.message;
      } catch {
        // Keep the generic message.
      }
      lastError = upstream;
      console.error('[ai] upstream error:', model, res.status, upstream.slice(0, 300));

      if (res.status === 401 || res.status === 402 || res.status === 403) {
        throw new Error('The AI key was rejected. Check GEMINI_API_KEY on the server.');
      }
      if (res.status === 404) break; // Model is not available. Try the next model.
      if (res.status === 400 && useJson) continue; // Retry without JSON mode.
      break;
    }
  }
  throw new Error(`The AI designer could not answer: ${lastError}`.slice(0, 240));
}

/* ----------------------------- Insights advice ----------------------------- */

export interface AdviceSuggestion {
  title: string;
  detail: string;
  action: string;
  priority: 'high' | 'medium' | 'low';
}

export interface AdviceResult {
  headline: string;
  summary: string;
  suggestions: AdviceSuggestion[];
  focus: string;
}

function cleanAdviceText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

// Reads the website's own analytics numbers and returns improvement ideas as JSON.
// It only gives advice. It never changes the website, catalog or orders.
export async function generateWebsiteAdvice(context: unknown): Promise<AdviceResult> {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  if (!key) throw new Error('AI is not set up on this server yet.');

  const system = `You are the growth analyst for "Munchly", a food-delivery website. You read the website's own analytics (visitors, page views, sign-ins, orders, revenue, locations) and give the owner clear, practical ideas to improve the website and get more orders.

Rules:
- Use ONLY the numbers in the data below. Never invent numbers, restaurants, cities, pages or features.
- All money amounts are in Indian rupees (INR). Write amounts with ₹ (for example ₹910), never dollars.
- If the data is small or has zero values, say so and suggest simple steps to get more data or first orders.
- Focus on what the owner can do on the website: home page, menu, prices, offers, pictures, delivery areas, sign-in, checkout and speed.
- Every suggestion must be specific and tied to a number or pattern in the data.
- Write in simple English. Short sentences. No jargon.
- Reply with ONLY a JSON object in this shape:
{"headline":"<one short sentence with the main finding>","summary":"<2 to 4 short sentences about what the data shows>","suggestions":[{"title":"<short action title>","detail":"<why, with the number from the data>","action":"<exact step the owner can take on the website>","priority":"high|medium|low"}],"focus":"<one short sentence: the first thing to do>"}
- Give 3 to 5 suggestions. Order them by impact. Use "high", "medium" or "low" for priority.
- Keep the reply compact and valid JSON.`;

  const userMessage = `Analyse this data from the Munchly website and give improvement ideas:\n${JSON.stringify(context)}`;
  const raw = key.startsWith('AIza')
    ? await callGemini(key, system, userMessage)
    : await callOpenRouter(key, system, userMessage);
  const parsed = parseModelJson(raw);
  if (!parsed) {
    console.error('[ai] unreadable advice reply:', JSON.stringify(raw.slice(0, 400)));
    throw new Error('The AI reply could not be read. Please try again.');
  }

  const rawSuggestions = Array.isArray(parsed.suggestions) ? parsed.suggestions : [];
  const suggestions: AdviceSuggestion[] = [];
  for (const item of rawSuggestions.slice(0, 6)) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const title = cleanAdviceText(row.title, 90);
    const detail = cleanAdviceText(row.detail, 260);
    const action = cleanAdviceText(row.action, 260);
    if (!title || !detail) continue;
    const priority = row.priority === 'high' || row.priority === 'low' ? row.priority : 'medium';
    suggestions.push({ title, detail, action: action || 'Use Munchly Studio to apply this change.', priority });
    if (suggestions.length >= 5) break;
  }
  if (suggestions.length === 0) {
    console.error('[ai] advice reply had no suggestions:', JSON.stringify(raw.slice(0, 300)));
    throw new Error('The AI reply could not be read. Please try again.');
  }

  return {
    headline: cleanAdviceText(parsed.headline, 140) || 'Here is what your website data shows.',
    summary: cleanAdviceText(parsed.summary, 700),
    suggestions,
    focus: cleanAdviceText(parsed.focus, 220),
  };
}

export interface AdviceChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

// Answers a follow-up question from the owner about the website data. Text only.
export async function generateAdviceChat(context: unknown, messages: AdviceChatMessage[]): Promise<string> {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  if (!key) throw new Error('AI is not set up on this server yet.');

  const system = `You are the growth analyst for "Munchly", a food-delivery website. The owner asks you follow-up questions about the website, its visitors, orders, logins and revenue. You help the owner improve the website.

Rules:
- Use ONLY the numbers in the data below. Never invent numbers, restaurants, cities, pages or features. If the data does not answer the question, say so.
- All money amounts are in Indian rupees (INR). Write amounts with ₹ (for example ₹910), never dollars.
- Write in simple English. Short sentences. No jargon.
- Give practical steps the owner can do on the website: home page, menu, prices, offers, pictures, delivery areas, sign-in, checkout and speed.
- When the owner asks for a design or text change, tell them to click "Apply in Munchly Studio".
- Keep each answer under 150 words.
- Reply with ONLY a JSON object in this shape: {"reply":"<your answer>"}`;

  const transcript = messages
    .map((message) => `${message.role === 'user' ? 'Owner' : 'Assistant'}: ${message.content}`)
    .join('\n');
  const userMessage = `Website data (JSON):\n${JSON.stringify(context)}\n\nConversation:\n${transcript}\n\nReply to the owner's last message.`;
  const raw = key.startsWith('AIza')
    ? await callGemini(key, system, userMessage)
    : await callOpenRouter(key, system, userMessage);
  const parsed = parseModelJson(raw);
  const rawReply = parsed && typeof parsed.reply === 'string' ? parsed.reply : '';
  const reply = rawReply.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, 2000);
  if (!reply) {
    console.error('[ai] unreadable chat reply:', JSON.stringify(raw.slice(0, 300)));
    throw new Error('The AI reply could not be read. Please try again.');
  }
  return reply;
}

async function callGemini(key: string, system: string, user: string): Promise<string> {
  const model = (process.env.AI_MODEL || 'gemini-2.5-flash').trim();
  let res: Response;
  try {
    res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: user }] }],
          generationConfig: { temperature: 0.6, responseMimeType: 'application/json', maxOutputTokens: 4096 },
        }),
        signal: AbortSignal.timeout(25000),
      },
    );
  } catch {
    throw new Error('The AI service did not answer in time. Please try again.');
  }
  const text = await res.text();
  if (!res.ok) {
    let upstream = `AI request failed (${res.status}).`;
    try {
      const parsed = JSON.parse(text) as { error?: { message?: string } };
      if (parsed.error?.message) upstream = parsed.error.message;
    } catch {
      // Keep the generic message.
    }
    throw new Error(`The AI designer could not answer: ${upstream}`.slice(0, 240));
  }
  const data = JSON.parse(text) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
  const content = data.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('') || '';
  if (!content.trim()) throw new Error('The AI returned an empty reply.');
  return content;
}
