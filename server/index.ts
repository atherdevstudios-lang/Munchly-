import './env.js';
import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { randomBytes, randomUUID } from 'node:crypto';
import { db, parseJson } from './db.js';
import { getSessionUser, registerAuthRoutes } from './auth.js';
import { readPublishedUi, registerSiteRoutes } from './site.js';
import { registerAnalyticsRoutes } from './analytics.js';
import { applyDishPatch } from '../shared/site.js';
import {
  type AddressRow,
  type MenuItemRow,
  type OrderItemSnapshot,
  type OrderRow,
  type RestaurantRow,
  type UserRow,
  mapAddress,
  mapMenuItem,
  mapOrder,
  mapRestaurant,
  mapRiderAssignment,
} from './serializers.js';
import {
  buildOrderSnapshot,
  getOrderRow,
  getPickupRow,
  haversineKm,
  isOrderStatus,
  refreshOrder,
} from './tracking.js';
import { computeBill } from '../shared/pricing.js';

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());

// Express 4 does not catch errors thrown by async handlers. Wrap route handlers
// so a failed database call reaches the error middleware below.
type RouteHandler = (req: Request, res: Response, next: NextFunction) => unknown;
for (const method of ['get', 'post', 'put', 'patch', 'delete'] as const) {
  const original = app[method].bind(app) as unknown as (path: string, ...handlers: RouteHandler[]) => unknown;
  (app as unknown as Record<string, unknown>)[method] = (path: string, ...handlers: RouteHandler[]) =>
    original(
      path,
      ...handlers.map((handler) => (req: Request, res: Response, next: NextFunction) => {
        try {
          const result = handler(req, res, next);
          if (result && typeof (result as Promise<unknown>).then === 'function') {
            (result as Promise<unknown>).catch(next);
          }
        } catch (error) {
          next(error);
        }
      }),
    );
}

const DIST_DIR = path.join(process.cwd(), 'dist');
const PORT = Number(process.env.PORT) || 3000;

function cleanText(value: unknown, max = 200): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

async function requireUser(req: Request, res: Response): Promise<UserRow | null> {
  const user = await getSessionUser(req);
  if (!user) {
    res.status(401).json({ error: 'Please sign in to continue.' });
    return null;
  }
  return user;
}

async function getFullRestaurant(slug: string) {
  const row = (await db.prepare('SELECT * FROM restaurants WHERE slug = ?').get(slug)) as RestaurantRow | undefined;
  if (!row) return null;
  const items = (await db
    .prepare('SELECT * FROM menu_items WHERE restaurant_id = ? ORDER BY rowid')
    .all(row.id)) as unknown as MenuItemRow[];
  return { ...mapRestaurant(row), menu: items.map(mapMenuItem) };
}

/* ------------------------------- Catalog ------------------------------- */

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'munchly', time: new Date().toISOString() });
});

app.get('/api/restaurants', async (req, res) => {
  const q = cleanText(req.query.q, 80).toLowerCase();
  const cuisine = cleanText(req.query.cuisine, 60);
  const sort = cleanText(req.query.sort, 20);
  const vegOnly = req.query.veg === '1' || req.query.veg === 'true';

  let list = ((await db.prepare('SELECT * FROM restaurants').all()) as unknown as RestaurantRow[]).map(mapRestaurant);

  if (q) {
    list = list.filter((r) =>
      [r.name, r.area, r.tagline, r.cuisines.join(' ')].some((field) => field.toLowerCase().includes(q)),
    );
  }
  if (cuisine && cuisine.toLowerCase() !== 'all') {
    const needle = cuisine.toLowerCase();
    list = list.filter((r) => r.cuisines.some((c) => c.toLowerCase() === needle));
  }
  if (vegOnly) list = list.filter((r) => r.veg);

  if (sort === 'rating') list.sort((a, b) => b.rating - a.rating);
  else if (sort === 'delivery') list.sort((a, b) => a.deliveryTime - b.deliveryTime);
  else if (sort === 'cost-low') list.sort((a, b) => a.priceForTwo - b.priceForTwo);
  else if (sort === 'cost-high') list.sort((a, b) => b.priceForTwo - a.priceForTwo);
  else list.sort((a, b) => Number(b.featured) - Number(a.featured) || b.rating - a.rating);

  const cuisines = Array.from(
    new Set(
      ((await db.prepare('SELECT cuisines FROM restaurants').all()) as unknown as { cuisines: string }[]).flatMap((row) =>
        parseJson<string[]>(row.cuisines, []),
      ),
    ),
  ).sort();

  res.json({ restaurants: list, cuisines });
});

app.get('/api/restaurants/:slug', async (req, res) => {
  const restaurant = await getFullRestaurant(req.params.slug);
  if (!restaurant) return res.status(404).json({ error: 'Restaurant not found.' });
  return res.json({ restaurant });
});

app.get('/api/search', async (req, res) => {
  const q = cleanText(req.query.q, 80).toLowerCase();
  if (!q) return res.json({ restaurants: [], dishes: [] });

  const restaurants = ((await db.prepare('SELECT * FROM restaurants').all()) as unknown as RestaurantRow[])
    .map(mapRestaurant)
    .filter((r) => [r.name, r.area, r.tagline, r.cuisines.join(' ')].some((field) => field.toLowerCase().includes(q)))
    .slice(0, 4);

  const like = `%${q}%`;
  const dishRows = (await db
    .prepare(
      `SELECT m.*, r.name AS restaurant_name, r.slug AS restaurant_slug, r.area AS restaurant_area,
              r.image AS restaurant_image, r.rating AS restaurant_rating, r.delivery_time AS restaurant_delivery_time
       FROM menu_items m JOIN restaurants r ON r.id = m.restaurant_id
       WHERE lower(m.name) LIKE ? OR lower(m.description) LIKE ? OR lower(m.category) LIKE ? OR lower(r.name) LIKE ?
       ORDER BY m.bestseller DESC, m.rating DESC LIMIT 8`,
    )
    .all(like, like, like, like)) as unknown as MenuItemRow[];

  return res.json({ restaurants, dishes: dishRows.map(mapMenuItem) });
});

app.get('/api/suggestions', async (req, res) => {
  const user = await getSessionUser(req);
  const dishRows = (await db
    .prepare(
      `SELECT m.*, r.name AS restaurant_name, r.slug AS restaurant_slug, r.area AS restaurant_area,
              r.image AS restaurant_image, r.rating AS restaurant_rating, r.delivery_time AS restaurant_delivery_time
       FROM menu_items m JOIN restaurants r ON r.id = m.restaurant_id`,
    )
    .all()) as unknown as MenuItemRow[];
  const all = dishRows.map((row) => mapMenuItem(row)) as Array<ReturnType<typeof mapMenuItem> & {
    restaurantName: string;
    restaurantSlug: string;
    restaurantArea: string;
    restaurantRating: number;
  }>;

  const byBestseller = (a: typeof all[number], b: typeof all[number]) =>
    Number(Boolean(b.bestseller)) - Number(Boolean(a.bestseller)) || b.rating - a.rating;

  if (user) {
    const orders = (await db
      .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 20')
      .all(user.id)) as unknown as OrderRow[];
    if (orders.length > 0) {
      const orderedItemIds = new Set<string>();
      const orderedRestaurants = new Set<string>();
      for (const order of orders) {
        orderedRestaurants.add(order.restaurant_id);
        for (const item of parseJson<OrderItemSnapshot[]>(order.items_json, [])) orderedItemIds.add(item.id);
      }
      const picked: Array<(typeof all)[number] & { reason: string }> = [];
      const seen = new Set<string>();
      const recentName = orders[0].restaurant_name;

      const fromHistory = all
        .filter((d) => orderedRestaurants.has(d.restaurantId) && !orderedItemIds.has(d.id))
        .sort(byBestseller);
      for (const dish of fromHistory) {
        if (picked.length >= 8) break;
        picked.push({ ...dish, reason: `Because you ordered from ${recentName}` });
        seen.add(dish.id);
      }
      const newKitchens = all.filter((d) => !orderedRestaurants.has(d.restaurantId)).sort(byBestseller);
      for (const dish of newKitchens) {
        if (picked.length >= 8) break;
        if (seen.has(dish.id)) continue;
        picked.push({ ...dish, reason: `Bestseller in ${dish.restaurantArea}` });
        seen.add(dish.id);
      }
      for (const dish of [...all].sort(byBestseller)) {
        if (picked.length >= 8) break;
        if (seen.has(dish.id)) continue;
        picked.push({ ...dish, reason: 'Loved by foodies near you' });
        seen.add(dish.id);
      }
      return res.json({
        title: 'Suggested for you',
        subtitle: `Because you loved ${recentName}`,
        personalized: true,
        items: picked,
      });
    }
  }

  const items = [...all]
    .sort(byBestseller)
    .slice(0, 8)
    .map((dish) => ({ ...dish, reason: `Bestseller in ${dish.restaurantArea}` }));

  return res.json({
    title: 'Suggested for you',
    subtitle: 'Handpicked by food lovers in Bengaluru',
    personalized: false,
    items,
  });
});

app.post('/api/coupons/validate', (req, res) => {
  const code = cleanText(req.body?.code, 30);
  const subtotal = Number(req.body?.subtotal);
  if (!Number.isFinite(subtotal) || subtotal < 0) return res.status(400).json({ error: 'Invalid cart subtotal.' });
  const bill = computeBill(Math.round(subtotal), code);
  return res.json({
    valid: !bill.couponError && Boolean(bill.coupon),
    coupon: bill.coupon,
    discount: bill.discount,
    error: bill.couponError,
    bill,
  });
});

/* ------------------------------- Favorites ------------------------------- */

async function getUserFavorites(userId: string) {
  const rows = (await db
    .prepare('SELECT item_type, ref_id FROM favorites WHERE user_id = ? ORDER BY created_at DESC')
    .all(userId)) as unknown as { item_type: string; ref_id: string }[];
  return rows.map((f) => ({ itemType: f.item_type, refId: f.ref_id }));
}

app.get('/api/favorites', async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  const favorites = await getUserFavorites(user.id);
  const restaurantIds = favorites.filter((f) => f.itemType === 'restaurant').map((f) => f.refId);
  const dishIds = favorites.filter((f) => f.itemType === 'dish').map((f) => f.refId);

  const restaurants = restaurantIds.length
    ? ((await db
        .prepare(`SELECT * FROM restaurants WHERE id IN (${restaurantIds.map(() => '?').join(',')})`)
        .all(...restaurantIds)) as unknown as RestaurantRow[]).map(mapRestaurant)
    : [];
  const dishRows = dishIds.length
    ? ((await db
        .prepare(
          `SELECT m.*, r.name AS restaurant_name, r.slug AS restaurant_slug, r.area AS restaurant_area,
                  r.image AS restaurant_image, r.rating AS restaurant_rating, r.delivery_time AS restaurant_delivery_time
           FROM menu_items m JOIN restaurants r ON r.id = m.restaurant_id
           WHERE m.id IN (${dishIds.map(() => '?').join(',')})`,
        )
        .all(...dishIds)) as unknown as MenuItemRow[])
    : [];

  const orderIndex = (type: string, id: string) => favorites.findIndex((f) => f.itemType === type && f.refId === id);
  restaurants.sort((a, b) => orderIndex('restaurant', a.id) - orderIndex('restaurant', b.id));
  const dishes = dishRows.map(mapMenuItem).sort((a, b) => orderIndex('dish', a.id) - orderIndex('dish', b.id));
  return res.json({ restaurants, dishes });
});

app.post('/api/favorites/toggle', async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  const itemType = req.body?.itemType;
  const refId = cleanText(req.body?.refId, 80);
  if ((itemType !== 'restaurant' && itemType !== 'dish') || !refId) {
    return res.status(400).json({ error: 'Invalid favorite item.' });
  }
  const exists =
    itemType === 'restaurant'
      ? await db.prepare('SELECT id FROM restaurants WHERE id = ?').get(refId)
      : await db.prepare('SELECT id FROM menu_items WHERE id = ?').get(refId);
  if (!exists) return res.status(404).json({ error: 'That item no longer exists.' });

  const existing = (await db
    .prepare('SELECT 1 AS found FROM favorites WHERE user_id = ? AND item_type = ? AND ref_id = ?')
    .get(user.id, itemType, refId)) as { found: number } | undefined;

  let favorited: boolean;
  if (existing) {
    await db.prepare('DELETE FROM favorites WHERE user_id = ? AND item_type = ? AND ref_id = ?').run(user.id, itemType, refId);
    favorited = false;
  } else {
    await db
      .prepare('INSERT INTO favorites (user_id, item_type, ref_id, created_at) VALUES (?, ?, ?, ?)')
      .run(user.id, itemType, refId, new Date().toISOString());
    favorited = true;
  }
  return res.json({ favorited, favorites: await getUserFavorites(user.id) });
});

/* ------------------------------- Addresses ------------------------------- */

async function listAddresses(userId: string) {
  return ((await db
    .prepare('SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, created_at DESC')
    .all(userId)) as unknown as AddressRow[]).map(mapAddress);
}

function approximateCoords(pincode: string) {
  const n = parseInt(pincode.slice(-4), 10) || 1234;
  return {
    lat: Number((12.9716 + ((n % 97) / 97 - 0.5) * 0.09).toFixed(6)),
    lng: Number((77.5946 + ((Math.floor(n / 97) % 97) / 97 - 0.5) * 0.09).toFixed(6)),
  };
}

app.get('/api/addresses', async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  res.json({ addresses: await listAddresses(user.id) });
});

app.post('/api/addresses', async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  const body = req.body ?? {};
  const labelRaw = cleanText(body.label, 20);
  const label = ['Home', 'Work', 'Other'].includes(labelRaw) ? labelRaw : 'Home';
  const name = cleanText(body.name, 80);
  const phoneRaw = cleanText(body.phone, 24);
  const phoneDigits = phoneRaw.replace(/\D/g, '');
  const line1 = cleanText(body.line1, 180);
  const area = cleanText(body.area, 80);
  const city = cleanText(body.city, 60) || 'Bengaluru';
  const pincode = cleanText(body.pincode, 10);

  if (!name || name.length < 2) return res.status(400).json({ error: 'Please enter the recipient name.' });
  if (phoneDigits.length < 10 || phoneDigits.length > 13) return res.status(400).json({ error: 'Enter a valid phone number.' });
  if (line1.length < 4) return res.status(400).json({ error: 'Please enter a complete street address.' });
  if (area.length < 2) return res.status(400).json({ error: 'Please enter the locality or area.' });
  if (!/^\d{6}$/.test(pincode)) return res.status(400).json({ error: 'Enter a valid 6-digit PIN code.' });

  const approx = approximateCoords(pincode);
  const latNum = Number(body.lat);
  const lngNum = Number(body.lng);
  const lat = body.lat !== undefined && body.lat !== null && body.lat !== '' && Number.isFinite(latNum) && Math.abs(latNum) <= 90 ? latNum : approx.lat;
  const lng = body.lng !== undefined && body.lng !== null && body.lng !== '' && Number.isFinite(lngNum) && Math.abs(lngNum) <= 180 ? lngNum : approx.lng;

  const existingCount = ((await db.prepare('SELECT COUNT(*) AS n FROM addresses WHERE user_id = ?').get(user.id)) as { n: number }).n;
  const wantDefault = Boolean(body.isDefault) || existingCount === 0;
  if (wantDefault) await db.prepare('UPDATE addresses SET is_default = 0 WHERE user_id = ?').run(user.id);

  const id = `addr_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
  await db
    .prepare(
      `INSERT INTO addresses (id, user_id, label, name, phone, line1, area, city, pincode, lat, lng, is_default, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id, user.id, label, name, phoneRaw, line1, area, city, pincode, lat, lng, wantDefault ? 1 : 0, new Date().toISOString());

  const saved = (await db.prepare('SELECT * FROM addresses WHERE id = ?').get(id)) as unknown as AddressRow;
  return res.status(201).json({ address: mapAddress(saved), addresses: await listAddresses(user.id) });
});

app.delete('/api/addresses/:id', async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  const row = (await db.prepare('SELECT * FROM addresses WHERE id = ? AND user_id = ?').get(req.params.id, user.id)) as
    | AddressRow
    | undefined;
  if (!row) return res.status(404).json({ error: 'Address not found.' });
  await db.prepare('DELETE FROM addresses WHERE id = ?').run(row.id);
  if (row.is_default) {
    const next = (await db.prepare('SELECT id FROM addresses WHERE user_id = ? ORDER BY created_at DESC LIMIT 1').get(user.id)) as
      | { id: string }
      | undefined;
    if (next) await db.prepare('UPDATE addresses SET is_default = 1 WHERE id = ?').run(next.id);
  }
  return res.json({ ok: true, addresses: await listAddresses(user.id) });
});

/* ------------------------------- Payments ------------------------------- */

const RIDERS = [
  { name: 'Arjun Mehta', phone: '+91 98765 43210' },
  { name: 'Priya Das', phone: '+91 98111 22334' },
  { name: 'Rahul Verma', phone: '+91 99000 44556' },
  { name: 'Sneha Iyer', phone: '+91 98450 77889' },
];

function luhnValid(digits: string) {
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let d = Number(digits[i]);
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

type PaymentResult = { ok: true; status: 'paid' | 'pending'; detail: string } | { ok: false; error: string };

function validatePayment(method: string, details: Record<string, unknown> | undefined): PaymentResult {
  if (method === 'cod') {
    return { ok: true, status: 'pending', detail: 'Cash on delivery' };
  }
  if (method === 'paytm') {
    const phone = String(details?.phone ?? '').replace(/\D/g, '');
    if (!/^[6-9]\d{9}$/.test(phone)) return { ok: false, error: 'Enter a valid 10-digit Paytm mobile number.' };
    return { ok: true, status: 'paid', detail: `Paytm •••• ${phone.slice(-4)}` };
  }
  if (method === 'upi') {
    const vpa = String(details?.vpa ?? '').trim();
    if (!/^[a-zA-Z0-9._-]{2,}@[a-zA-Z]{2,}$/.test(vpa)) {
      return { ok: false, error: 'Enter a valid UPI ID, for example yourname@okhdfcbank.' };
    }
    return { ok: true, status: 'paid', detail: `UPI • ${vpa}` };
  }
  if (method === 'card') {
    const number = String(details?.number ?? '').replace(/[\s-]/g, '');
    if (!/^\d{13,19}$/.test(number) || !luhnValid(number)) {
      return { ok: false, error: 'Enter a valid card number. You can use test card 4111 1111 1111 1111.' };
    }
    const expiry = String(details?.expiry ?? '').trim();
    const match = /^(0[1-9]|1[0-2])\/(\d{2})$/.exec(expiry);
    if (!match) return { ok: false, error: 'Enter the card expiry as MM/YY.' };
    const expiryEnd = new Date(2000 + Number(match[2]), Number(match[1]), 1);
    if (expiryEnd.getTime() <= Date.now()) return { ok: false, error: 'This card has expired. Please use another card.' };
    if (!/^\d{3,4}$/.test(String(details?.cvv ?? '').trim())) return { ok: false, error: 'Enter a valid 3 or 4 digit CVV.' };
    if (String(details?.name ?? '').trim().length < 2) return { ok: false, error: 'Enter the name on the card.' };
    const brand = number.startsWith('4') ? 'Visa' : /^5[1-5]/.test(number) || /^2[2-7]/.test(number) ? 'Mastercard' : number.startsWith('6') ? 'RuPay' : 'Card';
    return { ok: true, status: 'paid', detail: `${brand} •••• ${number.slice(-4)}` };
  }
  return { ok: false, error: 'Choose a valid payment method.' };
}

/* ------------------------------- Orders ------------------------------- */

async function listOrdersForUser(userId: string) {
  const rows = (await db
    .prepare(
      `SELECT o.*, r.slug AS restaurant_slug, r.image AS restaurant_image
       FROM orders o LEFT JOIN restaurants r ON r.id = o.restaurant_id
       WHERE o.user_id = ? ORDER BY o.created_at DESC`,
    )
    .all(userId)) as unknown as OrderRow[];
  return rows.map(mapOrder);
}

app.get('/api/orders', async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  res.json({ orders: await listOrdersForUser(user.id) });
});

app.post('/api/orders', async (req, res) => {
  const user = await requireUser(req, res);
  if (!user) return;
  const body = req.body ?? {};
  const restaurantId = cleanText(body.restaurantId, 80);
  const restaurant = (await db.prepare('SELECT * FROM restaurants WHERE id = ?').get(restaurantId)) as RestaurantRow | undefined;
  if (!restaurant) return res.status(400).json({ error: 'Restaurant not found.' });

  const requestedItems = Array.isArray(body.items) ? body.items : [];
  if (requestedItems.length === 0) return res.status(400).json({ error: 'Your cart is empty.' });
  if (requestedItems.length > 40) return res.status(400).json({ error: 'Too many items in one order.' });

  const menuRows = (await db.prepare('SELECT * FROM menu_items WHERE restaurant_id = ?').all(restaurant.id)) as unknown as MenuItemRow[];
  const menuMap = new Map(menuRows.map((m) => [m.id, m]));
  const merged = new Map<string, number>();
  for (const raw of requestedItems) {
    const id = cleanText((raw as { id?: unknown })?.id, 80);
    const qty = Number((raw as { qty?: unknown })?.qty);
    if (!menuMap.has(id) || !Number.isInteger(qty) || qty < 1 || qty > 20) {
      return res.status(400).json({ error: 'One of the items in your cart is no longer available.' });
    }
    merged.set(id, (merged.get(id) ?? 0) + qty);
  }

  // Use the published display overrides so the order matches the names, prices and
  // delivery time that the visitor saw on the site. The catalog tables stay unchanged.
  const shown = (await readPublishedUi()).content;
  const shownRestaurant = shown.restaurants[restaurant.id];
  const items: OrderItemSnapshot[] = Array.from(merged.entries()).map(([id, qty]) => {
    const row = menuMap.get(id)!;
    return applyDishPatch(
      { id: row.id, name: row.name, price: row.price, image: row.image, isVeg: Boolean(row.is_veg), qty },
      shown,
    );
  });
  const subtotal = items.reduce((sum, item) => sum + item.price * item.qty, 0);
  const couponInput = cleanText(body.coupon, 30) || null;
  const bill = computeBill(subtotal, couponInput);
  if (couponInput && bill.couponError) return res.status(400).json({ error: bill.couponError });

  const addressId = cleanText(body.addressId, 80);
  const address = (await db.prepare('SELECT * FROM addresses WHERE id = ? AND user_id = ?').get(addressId, user.id)) as
    | AddressRow
    | undefined;
  if (!address) return res.status(400).json({ error: 'Choose a delivery address.' });

  const paymentMethod = cleanText(body.paymentMethod, 20);
  if (!['paytm', 'upi', 'card', 'cod'].includes(paymentMethod)) {
    return res.status(400).json({ error: 'Choose a payment method.' });
  }
  const payment = validatePayment(paymentMethod, body.paymentDetails);
  if (!payment.ok) return res.status(400).json({ error: payment.error });

  // The customer's current location is required before payment is processed.
  const rawLocation = (body.location ?? null) as { lat?: unknown; lng?: unknown } | null;
  const destLat = Number(rawLocation?.lat);
  const destLng = Number(rawLocation?.lng);
  if (
    !rawLocation ||
    typeof rawLocation !== 'object' ||
    !Number.isFinite(destLat) ||
    !Number.isFinite(destLng) ||
    Math.abs(destLat) > 90 ||
    Math.abs(destLng) > 180
  ) {
    return res.status(400).json({ error: 'Share your location before payment.' });
  }

  const rider = RIDERS[Math.floor(Math.random() * RIDERS.length)];
  const now = new Date().toISOString();
  const orderId = `ord_${randomUUID().replace(/-/g, '').slice(0, 10)}`;
  const addressSnapshot = {
    label: address.label,
    name: address.name,
    phone: address.phone,
    line1: address.line1,
    area: address.area,
    city: address.city,
    pincode: address.pincode,
    lat: destLat,
    lng: destLng,
  };

  await db
    .prepare(
      `INSERT INTO orders (
        id, user_id, restaurant_id, restaurant_name, items_json, subtotal, delivery_fee, platform_fee, gst, discount, total,
        coupon, address_json, payment_method, payment_status, payment_detail, status, eta_minutes,
        rider_name, rider_phone, rider_token, rider_lat, rider_lng, dest_lat, dest_lng, progress, tracking_mode, is_demo,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, ?, ?, ?, ?, ?, ?, ?, 0, 'auto', 0, ?, ?)`,
    )
    .run(
      orderId, user.id, restaurant.id, shownRestaurant?.name ?? restaurant.name, JSON.stringify(items), bill.subtotal, bill.deliveryFee,
      bill.platformFee, bill.gst, bill.discount, bill.total, bill.coupon?.code ?? null, JSON.stringify(addressSnapshot),
      paymentMethod, payment.status, payment.detail, shownRestaurant?.deliveryTime ?? restaurant.delivery_time, rider.name,
      rider.phone, randomBytes(18).toString('hex'),
      restaurant.lat, restaurant.lng, destLat, destLng, now, now,
    );

  const row = (await getOrderRow(orderId))!;
  return res.status(201).json({ order: mapOrder(row) });
});

app.post('/api/orders/demo', async (_req, res) => {
  const restaurant = (await db.prepare('SELECT * FROM restaurants WHERE id = ?').get('r-dosa')) as RestaurantRow | undefined;
  if (!restaurant) return res.status(500).json({ error: 'Demo kitchen is unavailable.' });
  const menuRows = (await db.prepare("SELECT * FROM menu_items WHERE id IN ('dosa-masala', 'dosa-filter-coffee')").all()) as unknown as MenuItemRow[];
  const shown = (await readPublishedUi()).content;
  const shownRestaurant = shown.restaurants[restaurant.id];
  const items: OrderItemSnapshot[] = ['dosa-masala', 'dosa-filter-coffee'].map((id) => {
    const row = menuRows.find((m) => m.id === id)!;
    return applyDishPatch(
      { id: row.id, name: row.name, price: row.price, image: row.image, isVeg: Boolean(row.is_veg), qty: 1 },
      shown,
    );
  });
  const bill = computeBill(items.reduce((sum, item) => sum + item.price * item.qty, 0), null);
  const destination = {
    label: 'Home',
    name: 'Demo Foodie',
    phone: '+91 98765 43210',
    line1: '18, 5th Cross, Domlur',
    area: 'Indiranagar',
    city: 'Bengaluru',
    pincode: '560071',
    lat: 12.9609,
    lng: 77.6387,
  };
  const now = new Date().toISOString();
  const orderId = `ord_${randomUUID().replace(/-/g, '').slice(0, 10)}`;
  await db
    .prepare(
      `INSERT INTO orders (
        id, user_id, restaurant_id, restaurant_name, items_json, subtotal, delivery_fee, platform_fee, gst, discount, total,
        coupon, address_json, payment_method, payment_status, payment_detail, status, eta_minutes,
        rider_name, rider_phone, rider_token, rider_lat, rider_lng, dest_lat, dest_lng, progress, tracking_mode, is_demo,
        created_at, updated_at
      ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, 0, ?, NULL, ?, 'cod', 'pending', 'Cash on delivery', 'confirmed', ?,
        'Arjun Mehta', '+91 98765 43210', ?, ?, ?, ?, ?, 0, 'auto', 1, ?, ?)`,
    )
    .run(
      orderId, restaurant.id, shownRestaurant?.name ?? restaurant.name, JSON.stringify(items), bill.subtotal, bill.deliveryFee,
      bill.platformFee, bill.gst, bill.total, JSON.stringify(destination), shownRestaurant?.deliveryTime ?? restaurant.delivery_time,
      randomBytes(18).toString('hex'), restaurant.lat, restaurant.lng, destination.lat, destination.lng, now, now,
    );
  const row = (await getOrderRow(orderId))!;
  return res.status(201).json({ order: mapOrder(row), tracking: await buildOrderSnapshot(row) });
});

app.get('/api/orders/:id/public', async (req, res) => {
  const row = await refreshOrder(req.params.id);
  if (!row) return res.status(404).json({ error: 'Order not found.' });
  return res.json({ order: await buildOrderSnapshot(row) });
});

// The browser polls this endpoint for live updates. It used to be an event stream,
// but polling survives serverless hosts where a request cannot stay open for long.
app.get('/api/orders/:id/track', async (req, res) => {
  const row = await refreshOrder(req.params.id);
  if (!row) return res.status(404).json({ error: 'Order not found.' });
  return res.json({ order: await buildOrderSnapshot(row) });
});

/* ------------------------------- Rider API ------------------------------- */

function getRiderKey() {
  return (process.env.RIDER_KEY || 'rider-demo-key').trim();
}

function riderTokenValid(req: Request, row: OrderRow) {
  const token = req.header('x-rider-token') || '';
  return token.length > 0 && token === row.rider_token;
}

app.get('/api/rider/orders', async (req, res) => {
  const key = cleanText(req.query.key, 100) || req.header('x-rider-key') || '';
  if (key !== getRiderKey()) return res.status(401).json({ error: 'Invalid rider access key.' });
  const rows = (await db
    .prepare(
      `SELECT o.*, r.lat AS restaurant_lat, r.lng AS restaurant_lng, r.slug AS restaurant_slug, r.image AS restaurant_image
       FROM orders o LEFT JOIN restaurants r ON r.id = o.restaurant_id
       WHERE o.status != 'delivered' ORDER BY o.created_at DESC LIMIT 30`,
    )
    .all()) as unknown as OrderRow[];
  return res.json({ orders: rows.map(mapRiderAssignment) });
});

app.post('/api/rider/orders/:id/location', async (req, res) => {
  const row = await getOrderRow(req.params.id);
  if (!row) return res.status(404).json({ error: 'Order not found.' });
  if (!riderTokenValid(req, row)) return res.status(403).json({ error: 'Invalid rider token for this order.' });

  const lat = Number(req.body?.lat);
  const lng = Number(req.body?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return res.status(400).json({ error: 'Send a valid latitude and longitude.' });
  }
  const requestedStatus = isOrderStatus(req.body?.status) ? req.body.status : null;
  const pickup = await getPickupRow(row.restaurant_id);
  const totalKm = Math.max(0.05, haversineKm(pickup?.lat ?? row.rider_lat, pickup?.lng ?? row.rider_lng, row.dest_lat, row.dest_lng));
  const remainingKm = haversineKm(lat, lng, row.dest_lat, row.dest_lng);
  const now = new Date().toISOString();

  if (requestedStatus === 'delivered' || row.status === 'delivered') {
    await db
      .prepare(
        `UPDATE orders SET status = 'delivered', progress = 100, eta_minutes = 0, rider_lat = dest_lat, rider_lng = dest_lng,
         tracking_mode = 'rider', updated_at = ? WHERE id = ?`,
      )
      .run(now, row.id);
  } else {
    const progress = Math.max(0, Math.min(99, Math.round((1 - Math.min(1, remainingKm / totalKm)) * 100)));
    let status = requestedStatus ?? row.status;
    if (!requestedStatus && (status === 'confirmed' || status === 'preparing')) status = 'picked_up';
    if (status === 'picked_up' && progress >= 20) status = 'on_the_way';
    const eta = Math.max(1, Math.ceil(remainingKm / 0.32));
    await db
      .prepare(
        `UPDATE orders SET status = ?, progress = ?, eta_minutes = ?, rider_lat = ?, rider_lng = ?,
         tracking_mode = 'rider', updated_at = ? WHERE id = ?`,
      )
      .run(status, progress, eta, lat, lng, now, row.id);
  }
  const updated = (await getOrderRow(row.id))!;
  return res.json({ ok: true, tracking: await buildOrderSnapshot(updated) });
});

app.post('/api/rider/orders/:id/status', async (req, res) => {
  const row = await getOrderRow(req.params.id);
  if (!row) return res.status(404).json({ error: 'Order not found.' });
  if (!riderTokenValid(req, row)) return res.status(403).json({ error: 'Invalid rider token for this order.' });
  const status = req.body?.status;
  if (!isOrderStatus(status)) return res.status(400).json({ error: 'Invalid order status.' });
  const now = new Date().toISOString();

  if (status === 'delivered') {
    await db
      .prepare(
        `UPDATE orders SET status = 'delivered', progress = 100, eta_minutes = 0, rider_lat = dest_lat, rider_lng = dest_lng,
         tracking_mode = 'rider', updated_at = ? WHERE id = ?`,
      )
      .run(now, row.id);
  } else {
    const pickup = await getPickupRow(row.restaurant_id);
    let lat = row.rider_lat;
    let lng = row.rider_lng;
    let progress = row.progress;
    let eta = row.eta_minutes;
    if (status === 'preparing' || status === 'confirmed') {
      lat = pickup?.lat ?? lat;
      lng = pickup?.lng ?? lng;
      progress = 0;
    }
    if (status === 'picked_up' || status === 'on_the_way') {
      const remainingKm = haversineKm(lat, lng, row.dest_lat, row.dest_lng);
      eta = Math.max(1, Math.ceil(remainingKm / 0.32));
    }
    await db
      .prepare(
        `UPDATE orders SET status = ?, progress = ?, eta_minutes = ?, rider_lat = ?, rider_lng = ?,
         tracking_mode = 'rider', updated_at = ? WHERE id = ?`,
      )
      .run(status, progress, eta, lat, lng, now, row.id);
  }
  const updated = (await getOrderRow(row.id))!;
  return res.json({ ok: true, tracking: await buildOrderSnapshot(updated) });
});

/* ------------------------------- Auth & static ------------------------------- */

registerAuthRoutes(app);
registerSiteRoutes(app);
registerAnalyticsRoutes(app);

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API route not found.' });
});

if (existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR, { index: false, maxAge: '1h' }));
  // The Munchly ordering app (copied from the Kesar demo) is the home page.
  app.get(['/', '/feedback', '/tracking'], (_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'order', 'index.html'));
  });
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    return res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

app.use((err: Error, req: Request, res: Response, _next: NextFunction) => {
  console.error('[server] error:', err.message);
  if (req.path.startsWith('/api/')) {
    return res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
  return res.status(500).send('Something went wrong.');
});

// On Vercel the app is exported as a serverless function (api/index.ts).
// Locally, start the HTTP server as usual.
if (!process.env.VERCEL) {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[munchly] Server running on http://0.0.0.0:${PORT}`);
  });
}

export default app;
