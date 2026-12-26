import { db } from './db.js';
import {
  type AddressSnapshot,
  type OrderItemSnapshot,
  type OrderRow,
  type OrderStatus,
} from './serializers.js';

type RestaurantCoords = { name: string; lat: number; lng: number };

export async function getOrderRow(id: string): Promise<OrderRow | undefined> {
  return (await db
    .prepare(
      `SELECT o.*, r.slug AS restaurant_slug, r.image AS restaurant_image, r.lat AS restaurant_lat, r.lng AS restaurant_lng
       FROM orders o LEFT JOIN restaurants r ON r.id = o.restaurant_id WHERE o.id = ?`,
    )
    .get(id)) as OrderRow | undefined;
}

export async function getPickupRow(restaurantId: string): Promise<RestaurantCoords | undefined> {
  return (await db.prepare('SELECT name, lat, lng FROM restaurants WHERE id = ?').get(restaurantId)) as
    | RestaurantCoords
    | undefined;
}

export async function buildOrderSnapshot(row: OrderRow) {
  const restaurant = await getPickupRow(row.restaurant_id);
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

// Orders that no rider updates move along a fixed route over time.
// This works out the position when the order is read, so it needs no timer and
// also works on serverless hosts, where the process stops between requests.
async function advanceAutoOrder(row: OrderRow): Promise<OrderRow> {
  if (row.status === 'delivered' || row.tracking_mode !== 'auto') return row;

  const start = Date.parse(row.created_at);
  const duration = row.is_demo ? 80000 : 180000;
  const elapsed = Number.isFinite(start) ? Date.now() - start : duration;
  const fraction = clampT(elapsed / duration);
  const pickup = await getPickupRow(row.restaurant_id);
  const base = pickup ?? { lat: row.rider_lat, lng: row.rider_lng };
  const deliveryRow = pickup
    ? ((await db.prepare('SELECT delivery_time FROM restaurants WHERE id = ?').get(row.restaurant_id)) as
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

  const changed =
    status !== row.status ||
    progress !== row.progress ||
    eta !== row.eta_minutes ||
    Math.abs(riderLat - row.rider_lat) > 1e-6 ||
    Math.abs(riderLng - row.rider_lng) > 1e-6;
  if (!changed) return row;

  await db
    .prepare('UPDATE orders SET status = ?, progress = ?, eta_minutes = ?, rider_lat = ?, rider_lng = ?, updated_at = ? WHERE id = ?')
    .run(status, progress, eta, riderLat, riderLng, now, row.id);

  return {
    ...row,
    status,
    progress,
    eta_minutes: eta,
    rider_lat: riderLat,
    rider_lng: riderLng,
    updated_at: now,
  };
}

// Load an order and move it forward if it is on the automatic route.
export async function refreshOrder(id: string): Promise<OrderRow | undefined> {
  const row = await getOrderRow(id);
  if (!row) return undefined;
  return advanceAutoOrder(row);
}
