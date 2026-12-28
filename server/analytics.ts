import type { Express, Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { db, parseJson } from './db.js';
import type { OrderRow } from './serializers.js';
import { aiConfigured, generateAdviceChat, generateWebsiteAdvice, type AdviceChatMessage, type AdviceResult } from './ai.js';

// Lightweight first-party analytics for the Munchly Insights dashboard.
// The site records page visits and sign-ins here. Orders and revenue are read
// from the existing orders table. Nothing in this module changes catalog or order data.

const DEMO_PASSWORD = 'hello';
const DAY_MS = 24 * 60 * 60 * 1000;
type Role = 'owner' | 'staff';

function studioPassword() {
  return (process.env.STUDIO_PASSWORD || DEMO_PASSWORD).trim();
}

function makeId(prefix: string) {
  return `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

function readHeader(req: Request, name: string): string {
  const value = req.header(name);
  return typeof value === 'string' ? value.trim() : '';
}

function safeDecode(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

type Geo = { city: string | null; region: string | null; country: string | null; lat: number | null; lng: number | null };

// Vercel adds the visitor's approximate location as request headers.
function getGeo(req: Request): Geo {
  const city = safeDecode(readHeader(req, 'x-vercel-ip-city')).slice(0, 80) || null;
  const region = safeDecode(readHeader(req, 'x-vercel-ip-country-region')).slice(0, 80) || null;
  const country = safeDecode(readHeader(req, 'x-vercel-ip-country')).slice(0, 80) || null;
  const latRaw = readHeader(req, 'x-vercel-ip-latitude');
  const lngRaw = readHeader(req, 'x-vercel-ip-longitude');
  const latNum = Number(latRaw);
  const lngNum = Number(lngRaw);
  return {
    city,
    region,
    country,
    lat: latRaw && Number.isFinite(latNum) && Math.abs(latNum) <= 90 ? latNum : null,
    lng: lngRaw && Number.isFinite(lngNum) && Math.abs(lngNum) <= 180 ? lngNum : null,
  };
}

function cleanId(value: unknown): string {
  return typeof value === 'string' ? value.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) : '';
}

function cleanPath(value: unknown): string {
  if (typeof value !== 'string') return '';
  const path = value.split(/[?#]/)[0].trim().slice(0, 160);
  if (!path.startsWith('/') || path.startsWith('//')) return '';
  if (path.startsWith('/api') || path.startsWith('/editor') || path.startsWith('/rider')) return '';
  return path;
}

// Record a sign-in on the Munchly website. This is called after a session is created.
export async function recordLogin(req: Request, userId: string, provider: string) {
  try {
    const geo = getGeo(req);
    await db
      .prepare(
        `INSERT INTO site_events (id, type, path, visitor_id, session_id, user_id, provider, city, region, country, lat, lng, created_at)
         VALUES (?, 'login', NULL, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(makeId('evt'), userId, provider, geo.city, geo.region, geo.country, geo.lat, geo.lng, new Date().toISOString());
  } catch (error) {
    console.error('[analytics] could not record login:', error instanceof Error ? error.message : error);
  }
}

async function recordVisit(req: Request, visitorId: string, sessionId: string, path: string) {
  try {
    const geo = getGeo(req);
    await db
      .prepare(
        `INSERT INTO site_events (id, type, path, visitor_id, session_id, user_id, provider, city, region, country, lat, lng, created_at)
         VALUES (?, 'visit', ?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?)`,
      )
      .run(makeId('evt'), path, visitorId, sessionId || null, geo.city, geo.region, geo.country, geo.lat, geo.lng, new Date().toISOString());
  } catch (error) {
    console.error('[analytics] could not record visit:', error instanceof Error ? error.message : error);
  }
}

/* ----------------------------- Summary builder ----------------------------- */

interface EventRow {
  id: string;
  type: string;
  path: string | null;
  visitor_id: string | null;
  session_id: string | null;
  city: string | null;
  country: string | null;
  created_at: string;
}

interface LoginRow {
  id: string;
  provider: string | null;
  city: string | null;
  country: string | null;
  created_at: string;
  name: string | null;
  email: string | null;
}

function dayKey(ms: number) {
  return new Date(ms).toISOString().slice(0, 10);
}

function mapOrderForDashboard(row: OrderRow) {
  const address = parseJson<{ name?: string; area?: string; city?: string }>(row.address_json, {});
  const items = parseJson<Array<{ name?: string; qty?: number; price?: number }>>(row.items_json, []);
  return {
    id: row.id,
    createdAt: row.created_at,
    restaurantName: row.restaurant_name,
    customerName: address.name || 'Guest',
    area: address.area || 'Unknown',
    city: address.city || '',
    total: Number(row.total) || 0,
    status: row.status,
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    isDemo: Boolean(row.is_demo),
    items: items.map((item) => ({
      name: item.name || 'Item',
      qty: Number(item.qty) || 1,
      price: Number(item.price) || 0,
    })),
  };
}

async function buildSummary(days: number, role: Role) {
  const now = new Date();
  const endMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) + DAY_MS;
  const startMs = endMs - days * DAY_MS;
  const prevStartMs = startMs - days * DAY_MS;
  const startIso = new Date(startMs).toISOString();
  const prevStartIso = new Date(prevStartMs).toISOString();
  const endIso = new Date(endMs).toISOString();

  const dailyKeys: string[] = [];
  for (let i = 0; i < days; i += 1) dailyKeys.push(dayKey(startMs + i * DAY_MS));

  const dayMap = new Map<
    string,
    { date: string; visitors: Set<string>; visits: number; logins: number; orders: number; revenue: number }
  >();
  for (const key of dailyKeys) {
    dayMap.set(key, { date: key, visitors: new Set(), visits: 0, logins: 0, orders: 0, revenue: 0 });
  }

  const events = (await db
    .prepare("SELECT * FROM site_events WHERE type IN ('visit', 'login') AND created_at >= ? AND created_at < ?")
    .all(prevStartIso, endIso)) as unknown as EventRow[];

  const currentVisitors = new Set<string>();
  const prevVisitors = new Set<string>();
  let visits = 0;
  let prevVisits = 0;
  let logins = 0;
  let prevLogins = 0;
  const pageCounts = new Map<string, number>();
  const cityMap = new Map<string, { city: string; visits: number; logins: number }>();

  const bumpCity = (city: string, field: 'visits' | 'logins') => {
    const entry = cityMap.get(city) ?? { city, visits: 0, logins: 0 };
    entry[field] += 1;
    cityMap.set(city, entry);
  };

  for (const event of events) {
    const time = Date.parse(event.created_at);
    if (!Number.isFinite(time)) continue;
    const inCurrent = time >= startMs && time < endMs;
    const inPrevious = time >= prevStartMs && time < startMs;
    if (!inCurrent && !inPrevious) continue;
    const key = dayKey(time);

    if (event.type === 'visit') {
      const visitorKey = event.visitor_id || event.session_id || event.id;
      if (inCurrent) {
        visits += 1;
        currentVisitors.add(visitorKey);
        const day = dayMap.get(key);
        if (day) {
          day.visits += 1;
          day.visitors.add(visitorKey);
        }
        if (role === 'owner') {
          const path = event.path || '/';
          pageCounts.set(path, (pageCounts.get(path) ?? 0) + 1);
          bumpCity(event.city || 'Unknown', 'visits');
        }
      } else {
        prevVisits += 1;
        prevVisitors.add(visitorKey);
      }
    } else if (event.type === 'login') {
      if (inCurrent) {
        logins += 1;
        const day = dayMap.get(key);
        if (day) day.logins += 1;
        if (role === 'owner') bumpCity(event.city || 'Unknown', 'logins');
      } else {
        prevLogins += 1;
      }
    }
  }

  const orderRows = (await db
    .prepare('SELECT * FROM orders WHERE created_at >= ? AND created_at < ? ORDER BY created_at DESC')
    .all(prevStartIso, endIso)) as unknown as OrderRow[];

  const currentOrderRows: OrderRow[] = [];
  let orderCount = 0;
  let revenue = 0;
  let prevOrders = 0;
  let prevRevenue = 0;

  for (const row of orderRows) {
    const time = Date.parse(row.created_at);
    if (!Number.isFinite(time)) continue;
    const total = Number(row.total) || 0;
    if (time >= startMs && time < endMs) {
      currentOrderRows.push(row);
      orderCount += 1;
      revenue += total;
      const day = dayMap.get(dayKey(time));
      if (day) {
        day.orders += 1;
        day.revenue += total;
      }
    } else if (time >= prevStartMs && time < startMs) {
      prevOrders += 1;
      prevRevenue += total;
    }
  }

  const orders = currentOrderRows.map(mapOrderForDashboard);

  if (role === 'staff') {
    return {
      role: 'staff' as const,
      days,
      generatedAt: new Date().toISOString(),
      previous: { orders: prevOrders },
      daily: dailyKeys.map((key) => ({
        date: key,
        orders: dayMap.get(key)?.orders ?? 0,
      })),
      orders,
    };
  }

  const areas = new Map<string, { area: string; city: string; orders: number; revenue: number }>();
  const restaurants = new Map<string, { restaurant: string; orders: number; revenue: number }>();
  for (const order of orders) {
    const areaKey = `${order.area}||${order.city}`;
    const areaEntry = areas.get(areaKey) ?? { area: order.area, city: order.city, orders: 0, revenue: 0 };
    areaEntry.orders += 1;
    areaEntry.revenue += order.total;
    areas.set(areaKey, areaEntry);

    const restaurantEntry = restaurants.get(order.restaurantName) ?? {
      restaurant: order.restaurantName,
      orders: 0,
      revenue: 0,
    };
    restaurantEntry.orders += 1;
    restaurantEntry.revenue += order.total;
    restaurants.set(order.restaurantName, restaurantEntry);
  }

  const recentLoginRows = (await db
    .prepare(
      `SELECT e.id, e.provider, e.city, e.country, e.created_at, u.name, u.email
       FROM site_events e LEFT JOIN users u ON u.id = e.user_id
       WHERE e.type = 'login' AND e.created_at >= ? AND e.created_at < ?
       ORDER BY e.created_at DESC LIMIT 25`,
    )
    .all(startIso, endIso)) as unknown as LoginRow[];

  return {
    role: 'owner' as const,
    days,
    generatedAt: new Date().toISOString(),
    totals: {
      visitors: currentVisitors.size,
      visits,
      logins,
      orders: orderCount,
      revenue,
      avgOrderValue: orderCount > 0 ? Math.round(revenue / orderCount) : 0,
    },
    previous: {
      visitors: prevVisitors.size,
      visits: prevVisits,
      logins: prevLogins,
      orders: prevOrders,
      revenue: prevRevenue,
    },
    daily: dailyKeys.map((key) => {
      const day = dayMap.get(key)!;
      return {
        date: day.date,
        visitors: day.visitors.size,
        visits: day.visits,
        logins: day.logins,
        orders: day.orders,
        revenue: day.revenue,
      };
    }),
    orders,
    cities: Array.from(cityMap.values()).sort((a, b) => b.visits - a.visits || b.logins - a.logins),
    areas: Array.from(areas.values()).sort((a, b) => b.orders - a.orders || b.revenue - a.revenue),
    topPages: Array.from(pageCounts.entries())
      .map(([path, count]) => ({ path, visits: count }))
      .sort((a, b) => b.visits - a.visits)
      .slice(0, 10),
    recentLogins: recentLoginRows.map((row) => ({
      id: row.id,
      name: row.name || 'Munchly user',
      email: row.email || '',
      provider: row.provider || 'demo',
      city: row.city || 'Unknown',
      country: row.country || '',
      createdAt: row.created_at,
    })),
    revenueByRestaurant: Array.from(restaurants.values()).sort((a, b) => b.revenue - a.revenue),
  };
}

/* ----------------------------- AI website advice ----------------------------- */

// The AI reads aggregate numbers only. Customer names and emails stay out of the prompt.
async function buildAdviceContext(days: number, site: string) {
  const summary = await buildSummary(days, 'owner');
  if (summary.role !== 'owner') throw new Error('Could not read the website data.');

  const percent = (current: number, previous: number) =>
    previous > 0 ? Math.round(((current - previous) / previous) * 100) : null;

  const statusCounts = new Map<string, number>();
  const paymentCounts = new Map<string, number>();
  const itemCounts = new Map<string, number>();
  const customerCounts = new Map<string, number>();
  for (const order of summary.orders) {
    statusCounts.set(order.status, (statusCounts.get(order.status) ?? 0) + 1);
    paymentCounts.set(order.paymentMethod, (paymentCounts.get(order.paymentMethod) ?? 0) + 1);
    customerCounts.set(order.customerName, (customerCounts.get(order.customerName) ?? 0) + 1);
    for (const item of order.items) itemCounts.set(item.name, (itemCounts.get(item.name) ?? 0) + item.qty);
  }

  const topItems = Array.from(itemCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([name, qty]) => ({ name, qty }));

  return {
    website: site || 'Munchly website',
    rangeDays: days,
    totals: summary.totals,
    previousPeriod: summary.previous,
    changePercent: {
      visitors: percent(summary.totals.visitors, summary.previous.visitors),
      visits: percent(summary.totals.visits, summary.previous.visits),
      logins: percent(summary.totals.logins, summary.previous.logins),
      orders: percent(summary.totals.orders, summary.previous.orders),
      revenue: percent(summary.totals.revenue, summary.previous.revenue),
    },
    daily: summary.daily.map((day) => ({
      date: day.date,
      visitors: day.visitors,
      pageViews: day.visits,
      logins: day.logins,
      orders: day.orders,
      revenue: day.revenue,
    })),
    topCities: summary.cities.slice(0, 8),
    orderAreas: summary.areas.slice(0, 8),
    topPages: summary.topPages,
    revenueByRestaurant: summary.revenueByRestaurant.slice(0, 8),
    orderStatusCounts: Object.fromEntries(statusCounts),
    paymentMethods: Object.fromEntries(paymentCounts),
    topOrderedItems: topItems,
    repeatCustomers: Array.from(customerCounts.values()).filter((count) => count > 1).length,
    distinctOrderingCustomers: customerCounts.size,
    hasLocationData: summary.cities.length > 0,
  };
}

const adviceCache = new Map<number, { at: number; data: AdviceResult }>();
const ADVICE_TTL_MS = 5 * 60 * 1000;

/* --------------------------- Team-wide site links --------------------------- */

// The Insights app can connect through any link of the Vercel team.
// We ask Vercel which project owns the link, then use the public site that runs this server.
const VERCEL_TEAM_ID = (process.env.VERCEL_TEAM_ID || 'team_AybkVxzeX5wX9aQVey8tRrF1').trim();
const TEAM_SITE_URL = (process.env.MUNCHLY_SITE_URL || 'https://munchly-delivery.vercel.app').replace(/\/+$/, '');

async function siteHasStudio(baseUrl: string): Promise<boolean> {
  try {
    const res = await fetch(`${baseUrl}/api/studio/info`, {
      signal: AbortSignal.timeout(6000),
      cache: 'no-store',
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { studio?: boolean };
    return data.studio === true;
  } catch {
    return false;
  }
}

async function lookupTeamDeployment(host: string): Promise<{ name: string; aliases: string[] } | null> {
  const token = (process.env.VERCEL_TOKEN || '').trim();
  if (!token) return null;
  try {
    const res = await fetch(
      `https://api.vercel.com/v13/deployments/${encodeURIComponent(host)}?teamId=${encodeURIComponent(VERCEL_TEAM_ID)}`,
      {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(8000),
        cache: 'no-store',
      },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { name?: unknown; alias?: unknown };
    const name = typeof data.name === 'string' ? data.name : '';
    if (!name) return null;
    const aliases = Array.isArray(data.alias)
      ? data.alias.filter((item): item is string => typeof item === 'string')
      : [];
    return { name, aliases };
  } catch {
    return null;
  }
}

/* --------------------------------- Routes --------------------------------- */

export function registerAnalyticsRoutes(app: Express) {
  // The dashboard runs on its own Vercel URL, so these endpoints allow cross-origin reads.
  app.use(['/api/studio', '/api/analytics'], (req: Request, res: Response, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Studio-Key');
    res.setHeader('Access-Control-Max-Age', '86400');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/studio/info', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, service: 'munchly', studio: true, dashboard: 'Munchly Insights' });
  });

  app.post('/api/studio/login', (req, res) => {
    const role = req.body?.role;
    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    if (role !== 'owner' && role !== 'staff') {
      return res.status(400).json({ error: 'Choose owner or staff sign-in.' });
    }
    if (password !== studioPassword()) {
      return res.status(401).json({ error: 'Wrong password. Try again.' });
    }
    return res.json({ ok: true, role });
  });

  app.get('/api/studio/analytics', async (req, res) => {
    const key = req.header('x-studio-key') || '';
    if (key !== studioPassword()) {
      return res.status(401).json({ error: 'Please sign in first.' });
    }
    const role: Role = req.query.role === 'owner' ? 'owner' : 'staff';
    const rawDays = Math.trunc(Number(req.query.days));
    const days = Number.isFinite(rawDays) ? Math.min(90, Math.max(1, rawDays)) : 14;
    const summary = await buildSummary(days, role);
    res.setHeader('Cache-Control', 'no-store');
    return res.json(summary);
  });

  // AI advisor: reads the owner summary and returns website improvement ideas. Owner only.
  app.post('/api/studio/advice', async (req, res) => {
    const key = req.header('x-studio-key') || '';
    if (key !== studioPassword()) {
      return res.status(401).json({ error: 'Please sign in first.' });
    }
    if (req.query.role !== 'owner') {
      return res.status(403).json({ error: 'AI advice is only for the owner sign-in.' });
    }
    if (!aiConfigured()) {
      return res.status(503).json({ error: 'AI is not set up yet. Add GEMINI_API_KEY to the server environment.' });
    }
    const rawDays = Math.trunc(Number(req.query.days));
    const days = Number.isFinite(rawDays) ? Math.min(90, Math.max(1, rawDays)) : 14;
    const refresh = req.body?.refresh === true;
    const cached = adviceCache.get(days);
    if (!refresh && cached && Date.now() - cached.at < ADVICE_TTL_MS) {
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ ...cached.data, days, cached: true });
    }
    try {
      const site = typeof req.body?.site === 'string' ? req.body.site.slice(0, 180) : '';
      const context = await buildAdviceContext(days, site);
      const data = await generateWebsiteAdvice(context);
      adviceCache.set(days, { at: Date.now(), data });
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ ...data, days, generatedAt: new Date().toISOString(), cached: false });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The AI could not analyse the data. Try again.';
      return res.status(502).json({ error: message.slice(0, 260) });
    }
  });

  // Connect any link from the Vercel team to the live website that runs this server.
  app.post('/api/studio/resolve', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const raw = typeof req.body?.url === 'string' ? req.body.url.trim().slice(0, 300) : '';
    if (!raw) return res.status(400).json({ error: 'Enter your website URL.' });
    const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    let parsed: URL;
    try {
      parsed = new URL(withScheme);
    } catch {
      return res.status(400).json({ error: 'Enter a valid website URL.' });
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return res.status(400).json({ error: 'Enter a valid website URL.' });
    }
    const siteUrl = parsed.origin;
    const host = parsed.hostname.toLowerCase();

    // 1. The link itself runs the Munchly Studio server.
    if (await siteHasStudio(siteUrl)) {
      return res.json({ ok: true, baseUrl: siteUrl, siteUrl, project: null, mapped: false });
    }

    // 2. Otherwise ask Vercel whether the link belongs to the team.
    if (!host.endsWith('.vercel.app')) {
      return res.status(422).json({ error: 'This website is not connected to Munchly Studio.' });
    }
    const deployment = await lookupTeamDeployment(host);
    if (!deployment) {
      return res.status(422).json({ error: 'This link is not part of your Vercel team.' });
    }
    if (deployment.name === 'munchly-insights') {
      return res.status(422).json({ error: 'That is the Munchly Insights dashboard. Enter a Munchly website link.' });
    }

    // Prefer a public production link of the same project (skip protected and branch links).
    const candidates = deployment.aliases
      .filter((alias) => alias !== host)
      .sort((a, b) => {
        const score = (alias: string) => (alias.includes('-git-') || alias.includes('-nexus-') ? 1 : 0);
        return score(a) - score(b) || Number(b === `${deployment.name}.vercel.app`) - Number(a === `${deployment.name}.vercel.app`);
      });
    for (const alias of candidates) {
      const candidateUrl = `https://${alias}`;
      if (await siteHasStudio(candidateUrl)) {
        return res.json({
          ok: true,
          baseUrl: candidateUrl,
          siteUrl,
          project: deployment.name,
          mapped: candidateUrl !== siteUrl,
        });
      }
      // Protected or old links cost one extra try each. Stop after the first two.
      if (candidates.indexOf(alias) >= 1) break;
    }

    // 3. Older team projects have no Studio server. Use the team's live Munchly site instead.
    if (await siteHasStudio(TEAM_SITE_URL)) {
      return res.json({ ok: true, baseUrl: TEAM_SITE_URL, siteUrl, project: deployment.name, mapped: true });
    }
    return res.status(422).json({ error: 'This website is not connected to Munchly Studio.' });
  });

  // AI advisor chat: answers the owner's follow-up questions with the same numbers. Owner only.
  app.post('/api/studio/advice/chat', async (req, res) => {
    const key = req.header('x-studio-key') || '';
    if (key !== studioPassword()) {
      return res.status(401).json({ error: 'Please sign in first.' });
    }
    if (req.query.role !== 'owner') {
      return res.status(403).json({ error: 'AI advice is only for the owner sign-in.' });
    }
    if (!aiConfigured()) {
      return res.status(503).json({ error: 'AI is not set up yet. Add GEMINI_API_KEY to the server environment.' });
    }
    const rawMessages = Array.isArray(req.body?.messages) ? req.body.messages : [];
    const messages: AdviceChatMessage[] = [];
    for (const item of rawMessages.slice(-12)) {
      if (!item || typeof item !== 'object') continue;
      const role = (item as { role?: unknown }).role;
      const content =
        typeof (item as { content?: unknown }).content === 'string'
          ? (item as { content: string }).content.trim().slice(0, 1200)
          : '';
      if ((role === 'user' || role === 'assistant') && content) messages.push({ role, content });
    }
    if (messages.length === 0 || messages[messages.length - 1].role !== 'user') {
      return res.status(400).json({ error: 'Type a question for the AI first.' });
    }
    const rawDays = Math.trunc(Number(req.query.days));
    const days = Number.isFinite(rawDays) ? Math.min(90, Math.max(1, rawDays)) : 14;
    try {
      const site = typeof req.body?.site === 'string' ? req.body.site.slice(0, 180) : '';
      const context = await buildAdviceContext(days, site);
      const reply = await generateAdviceChat(context, messages);
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ reply, days });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The AI could not answer. Try again.';
      return res.status(502).json({ error: message.slice(0, 260) });
    }
  });

  app.post('/api/analytics/visit', async (req, res) => {
    const path = cleanPath(req.body?.path);
    if (!path) return res.json({ ok: true });
    let visitorId = cleanId(req.body?.visitorId);
    let sessionId = cleanId(req.body?.sessionId);
    if (!visitorId && !sessionId) {
      sessionId = makeId('s');
    }
    await recordVisit(req, visitorId, sessionId, path);
    return res.json({ ok: true });
  });
}
