import type { Express } from 'express';
import { db, parseJson } from './db.js';
import { getSessionUser } from './auth.js';
import { DEFAULT_SITE_UI, sanitizeSiteUI, type SiteUI } from '../shared/site.js';
import { aiConfigured, generateSiteUI, type AiCatalog } from './ai.js';

// Published look-and-text settings live in their own table. This module only stores
// theme, brand name, UI copy and display overrides for menus and pictures. It never
// writes the catalog, orders or accounts. Catalog reads here are read-only.

const ROW_ID = 'default';

// Read the real catalog ids and base values so overrides only point at real items.
export async function loadCatalog(): Promise<AiCatalog> {
  const restaurants = (await db.prepare('SELECT id, name, price_for_two FROM restaurants ORDER BY rowid').all()) as unknown as Array<{
    id: string;
    name: string;
    price_for_two: number;
  }>;
  const dishes = (await db.prepare('SELECT id, restaurant_id, name, price FROM menu_items ORDER BY rowid').all()) as unknown as Array<{
    id: string;
    restaurant_id: string;
    name: string;
    price: number;
  }>;
  return {
    restaurantIds: restaurants.map((row) => row.id),
    dishIds: dishes.map((row) => row.id),
    restaurants: restaurants.map((row) => ({ id: row.id, name: row.name, priceForTwo: row.price_for_two })),
    dishes: dishes.map((row) => ({ id: row.id, restaurantId: row.restaurant_id, name: row.name, price: row.price })),
  };
}

export async function readPublished(): Promise<{ ui: SiteUI; updatedAt: string | null }> {
  const row = (await db.prepare('SELECT config, updated_at FROM site_ui WHERE id = ?').get(ROW_ID)) as
    | { config: string; updated_at: string }
    | undefined;
  if (!row) return { ui: sanitizeSiteUI(DEFAULT_SITE_UI), updatedAt: null };
  return { ui: sanitizeSiteUI(parseJson<unknown>(row.config, DEFAULT_SITE_UI)), updatedAt: row.updated_at };
}

// Other server modules read the published display overrides through this.
export async function readPublishedUi(): Promise<SiteUI> {
  return (await readPublished()).ui;
}

async function writePublished(ui: SiteUI, userId: string): Promise<string> {
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO site_ui (id, config, updated_at, updated_by) VALUES (?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET config = excluded.config, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
    )
    .run(ROW_ID, JSON.stringify(ui), now, userId);
  return now;
}

export function registerSiteRoutes(app: Express) {
  // Public: the site reads its published look and text from here.
  app.get('/api/ui', async (_req, res) => {
    const { ui, updatedAt } = await readPublished();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ui,
      updatedAt,
      aiEnabled: aiConfigured(),
      githubEnabled: Boolean((process.env.GITHUB_TOKEN || '').trim()),
    });
  });

  // Publish a new UI design. Signed-in editors only.
  app.put('/api/ui', async (req, res) => {
    const user = await getSessionUser(req);
    if (!user) return res.status(401).json({ error: 'Sign in to publish changes.' });
    const incoming = req.body?.ui;
    if (!incoming || typeof incoming !== 'object') {
      return res.status(400).json({ error: 'Send a UI design to publish.' });
    }
    // The editor always sends the complete design, so publish exactly that design.
    // Menu and picture overrides must point at real catalog ids.
    const catalog = await loadCatalog();
    const ui = sanitizeSiteUI(incoming, DEFAULT_SITE_UI, catalog);
    const updatedAt = await writePublished(ui, user.id);
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ ok: true, ui, updatedAt });
  });

  // AI designer: turns a plain request into a new UI design. Returns UI fields only.
  app.post('/api/ai/design', async (req, res) => {
    const user = await getSessionUser(req);
    if (!user) return res.status(401).json({ error: 'Sign in to use the AI designer.' });
    if (!aiConfigured()) {
      return res.status(503).json({ error: 'AI is not set up yet. Add GEMINI_API_KEY to the server environment.' });
    }
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim().slice(0, 1200) : '';
    if (!prompt) return res.status(400).json({ error: 'Describe the change you want first.' });

    const published = (await readPublished()).ui;
    const catalog = await loadCatalog();
    const current = req.body?.ui ? sanitizeSiteUI(req.body.ui, published, catalog) : published;
    try {
      const result = await generateSiteUI(prompt, current, catalog);
      return res.json({ ok: true, ui: result.ui, message: result.message });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The AI designer failed. Please try again.';
      return res.status(502).json({ error: message.slice(0, 260) });
    }
  });
}
