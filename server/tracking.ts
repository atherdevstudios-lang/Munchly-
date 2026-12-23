import type { Response } from 'express';
import { db } from './db';
import {
  type AddressSnapshot,
  type MenuItemRow,
  type OrderItemSnapshot,
  type OrderRow,
  type OrderStatus,
  type RestaurantRow,
} from './serializers';

const subscribers = new Map<string, Set<Response>>();
type RestaurantCoords = { name: string; lat: number; lng: number };

export function getOrderRow(id: string): OrderRow | undefined {
  return db
    .prepare(
      `SELECT o.*, r.slug AS restaurant_slug, r.image AS restaurant_image, r.lat AS restaurant_lat, r.lng AS restaurant_lng
       FROM orders o LEFT JOIN restaurants r ON r.id = o.restaurant_id WHERE o.id = ?`,
    )
    .get(id) as OrderRow | undefined;
}

export function getPickupRow(restaurantId: string): RestaurantCoords | undefined {
  return db.prepare('SELECT name, lat, lng FROM restaurants WHERE id = ?').get(restaurantId) as
    | RestaurantCoords
    | undefined;
}

export function buildOrderSnapshot(row: OrderRow) {
  const restaurant = getPickupRow(row.restaurant_id);
  const items = JSON.parse(row.items_json) as OrderItemSnapshot[];
  const destination = JSON.parse(row.address_json) as AddressSnapshot;
  return {
    id: row.id,
    restaurantId: row.restaurant_id,
    restaurantName: row.restaurant_name,
    items,
    subtotal: row.subtotal,
    deliveryFee: row.delivery_fee,
    platformFee: row.platform_fee,
    gst: row.gst,
    discount: row.discount,
    total: row.total,
    coupon: row.coupon,
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    paymentDetail: row.payment_detail,
    status: row.status,
    etaMinutes: row.eta_minutes,
    progress: row.progress,
    isDemo: Boolean(row.is_demo),
    rider: {
      name: row.rider_name,
      phone: row.rider_phone,
      lat: row.rider_lat,
      lng: row.rider_lng,
    },
    restaurant: {
      name: restaurant?.name ?? row.restaurant_name,
      lat: restaurant?.lat ?? row.rider_lat,
      lng: restaurant?.lng ?? row.rider_lng,
    },
    destination: {
      label: destination.label,
      line1: destination.line1,
      area: destination.area,
      city: destination.city,
      pincode: destination.pincode,
      lat: row.dest_lat,
      lng: row.dest_lng,
    },
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function publishOrder(orderId: string) {
  const clients = subscribers.get(orderId);
  if (!clients || clients.size === 0) return;
  const row = getOrderRow(orderId);
  if (!row) return;
  const payload = `data: ${JSON.stringify(buildOrderSnapshot(row))}\n\n`;
  for (const res of clients) {
    res.write(payload);
  }
}

export function streamOrder(orderId: string, res: Response, req: { on: (event: string, cb: () => void) => void }) {
  const row = getOrderRow(orderId);
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('retry: 2500\n\n');

  if (!row) {
    res.write('event: notfound\ndata: {}\n\n');
    res.end();
    return;
  }

  res.write(`data: ${JSON.stringify(buildOrderSnapshot(row))}\n\n`);

  let clients = subscribers.get(orderId);
  if (!clients) {
    clients = new Set();
    subscribers.set(orderId, clients);
  }
  clients.add(res);

  const heartbeat = setInterval(() => {
    res.write(': ping\n\n');
  }, 20000);

  req.on('close', () => {
    clearInterval(heartbeat);
    clients?.delete(res);
    if (clients && clients.size === 0) subscribers.delete(orderId);
  });
}

const STATUS_LABELS: Record<OrderStatus, string> = {
  confirmed: 'confirmed',
  preparing: 'preparing',
  picked_up: 'picked_up',
  on_the_way: 'on_the_way',
  delivered: 'delivered',
};

export function isOrderStatus(value: unknown): value is OrderStatus {
  return typeof value === 'string' && value in STATUS_LABELS;
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

function clampT(t: number) {
  return Math.max(0, Math.min(1, t));
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function tickAutoOrders() {
  const rows = db
    .prepare("SELECT * FROM orders WHERE status != 'delivered' AND tracking_mode = 'auto'")
    .all() as unknown as OrderRow[];

  for (const row of rows) {
    const start = Date.parse(row.created_at);
    const duration = row.is_demo ? 80000 : 180000;
    const elapsed = Number.isFinite(start) ? Date.now() - start : duration;
    const fraction = clampT(elapsed / duration);
    const pickup = getPickupRow(row.restaurant_id);
    const base = pickup ?? { lat: row.rider_lat, lng: row.rider_lng };
    const deliveryRow = pickup
      ? (db.prepare('SELECT delivery_time FROM restaurants WHERE id = ?').get(row.restaurant_id) as
          | { delivery_time: number }
          | undefined)
      : undefined;

    let status: OrderStatus;
    if (fraction >= 1) status = 'delivered';
    else if (fraction < 0.05) status = 'confirmed';
    else if (fraction < 0.16) status = 'preparing';
    else if (fraction < 0.26) status = 'picked_up';
    else status = 'on_the_way';

    const rideT = clampT((fraction - 0.16) / 0.84);
    const curve = Math.sin(Math.PI * rideT) * 0.0045;
    let riderLat = lerp(base.lat, row.dest_lat, rideT) + curve;
    let riderLng = lerp(base.lng, row.dest_lng, rideT) - curve * 0.8;
    if (status === 'delivered') {
      riderLat = row.dest_lat;
      riderLng = row.dest_lng;
    }

    const baseEta = row.is_demo ? 12 : Math.max(18, deliveryRow?.delivery_time ?? 30) + 2;
    const eta = status === 'delivered' ? 0 : Math.max(1, Math.ceil((1 - fraction) * baseEta));
    const progress = status === 'delivered' ? 100 : Math.round(rideT * 100);
    const now = new Date().toISOString();

    db.prepare(
      `UPDATE orders SET status = ?, progress = ?, eta_minutes = ?, rider_lat = ?, rider_lng = ?, updated_at = ? WHERE id = ?`,
    ).run(status, progress, eta, riderLat, riderLng, now, row.id);

    publishOrder(row.id);
  }
}

export function startSimulator() {
  tickAutoOrders();
  const timer = setInterval(tickAutoOrders, 3000);
  timer.unref?.();
}

export function findDishForSuggestion(row: MenuItemRow) {
  return row;
}
