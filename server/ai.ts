import { COLOR_FIELDS, FONT_STACKS, TEXT_SLOTS, sanitizeSiteUI, type SiteUI } from '../shared/site.js';

// The AI only returns a UI design config. It never touches routes, data, orders or payments.

export function aiConfigured(): boolean {
  return Boolean((process.env.GEMINI_API_KEY || '').trim());
}

export async function generateSiteUI(prompt: string, current: SiteUI): Promise<{ ui: SiteUI; message: string }> {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  if (!key) throw new Error('AI is not set up on this server yet.');

  const system = buildSystemPrompt(current);
  const userMessage = `Apply this design request to the Munchly website UI: ${prompt}`;
  const raw = key.startsWith('AIza') ? await callGemini(key, system, userMessage) : await callOpenRouter(key, system, userMessage);
  const parsed = parseModelJson(raw);
  if (!parsed) throw new Error('The AI reply could not be read. Please try again.');

  const message =
    typeof parsed.message === 'string' && parsed.message.trim()
      ? parsed.message.trim().slice(0, 300)
      : 'Design updated.';
  const uiInput = parsed.ui && typeof parsed.ui === 'object' ? parsed.ui : parsed;
  const ui = sanitizeSiteUI(uiInput, current);
  return { ui, message };
}

function buildSystemPrompt(current: SiteUI): string {
  const fonts = Object.entries(FONT_STACKS)
    .map(([id, font]) => `${id} (${font.label})`)
    .join(', ');
  const colorKeys = COLOR_FIELDS.map((field) => `${field.key} (${field.label})`).join(', ');
  const slots = TEXT_SLOTS.map((slot) => ({
    key: slot.key,
    group: slot.isButton ? 'buttons' : 'text',
    max: slot.max,
    current: (slot.isButton ? current.buttons[slot.key] : current.text[slot.key]) ?? slot.default,
  }));
  const textKeys = TEXT_SLOTS.filter((slot) => !slot.isButton)
    .map((slot) => slot.key)
    .join(', ');
  const buttonKeys = TEXT_SLOTS.filter((slot) => slot.isButton)
    .map((slot) => slot.key)
    .join(', ');

  return `You are the design assistant for "Munchly", a food delivery website. You change ONLY the look and visible copy of the website by returning a design config. You must never change backend code, data, menus, prices, orders, accounts, payments, login or APIs.

Reply with ONLY a JSON object in this exact shape:
{"message":"<one or two short sentences for the user>","ui":{"theme":{"colors":{...},"fontHeading":"...","fontBody":"...","fontAccent":"...","radius":22,"buttonShape":"pill"},"brand":{"name":"..."},"text":{...},"buttons":{...}}}

Rules:
- theme.colors keys: ${colorKeys}. Every colour must be a 6-digit hex value like "#ff532e".
- Keep good contrast: "ink" (main text), "inkSoft" and "muted" must stay readable on "bg" and "surface" (cards). For a dark theme, use light text colours and a dark "surface". Keep "primary" bright enough for buttons with white text.
- theme.fontHeading, theme.fontBody and theme.fontAccent must be ids from: ${fonts}.
- theme.radius is a whole number from 0 to 40 (card corner roundness in pixels).
- theme.buttonShape is "pill", "rounded" or "square".
- brand.name is 1 to 24 characters, plain text only.
- "text" may ONLY use these keys: ${textKeys}.
- "buttons" may ONLY use these keys: ${buttonKeys}.
- Never add other keys and never return HTML, CSS, markdown or scripts.
- For any key you do not want to change, copy its current value exactly. To reset a text to its default, write the default value explicitly.
- Keep every value short and within its max length. Keep the site family-friendly.

Current config:
${JSON.stringify(current)}

Editable slots (key, group, max, current value):
${JSON.stringify(slots)}`;
}

function parseModelJson(raw: string): Record<string, unknown> | null {
  let text = raw.trim();
  const fence = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(text);
  if (fence) text = fence[1].trim();
  try {
    const value = JSON.parse(text);
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
  } catch {
    // Try the first JSON object in the reply.
  }
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try {
      const value = JSON.parse(text.slice(start, end + 1));
      return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
    } catch {
      // Ignore and report below.
    }
  }
  return null;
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
            max_tokens: 3000,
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
