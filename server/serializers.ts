import { parseJson } from './db.js';

export type OrderStatus = 'confirmed' | 'preparing' | 'picked_up' | 'on_the_way' | 'delivered';

export interface RestaurantRow {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  cuisines: string;
  area: string;
  city: string;
  rating: number;
  rating_count: string;
  delivery_time: number;
  distance_km: number;
  price_for_two: number;
  image: string;
  offer: string;
  featured: number;
  veg: number;
  lat: number;
  lng: number;
}

export interface MenuItemRow {
  id: string;
  restaurant_id: string;
  name: string;
  description: string;
  price: number;
  image: string;
  category: string;
  is_veg: number;
  bestseller: number;
  rating: number;
  calories: number;
  serves: number;
  restaurant_name?: string;
  restaurant_slug?: string;
  restaurant_area?: string;
  restaurant_image?: string;
  restaurant_rating?: number;
  restaurant_delivery_time?: number;
}

export interface UserRow {
  id: string;
  name: string;
  email: string;
  avatar: string | null;
  provider: string;
  phone: string | null;
  created_at: string;
}

export interface AddressRow {
  id: string;
  user_id: string;
  label: string;
  name: string;
  phone: string;
  line1: string;
  area: string;
  city: string;
  pincode: string;
  lat: number;
  lng: number;
  is_default: number;
  created_at: string;
}

export interface OrderItemSnapshot {
  id: string;
  name: string;
  price: number;
  image: string;
  isVeg: boolean;
  qty: number;
}

export interface AddressSnapshot {
  label: string;
  name: string;
  phone: string;
  line1: string;
  area: string;
  city: string;
  pincode: string;
  lat: number;
  lng: number;
}

export interface OrderRow {
  id: string;
  user_id: string | null;
  restaurant_id: string;
  restaurant_name: string;
  items_json: string;
  subtotal: number;
  delivery_fee: number;
  platform_fee: number;
  gst: number;
  discount: number;
  total: number;
  coupon: string | null;
  address_json: string;
  payment_method: string;
  payment_status: string;
  payment_detail: string | null;
  status: OrderStatus;
  eta_minutes: number;
  rider_name: string;
  rider_phone: string;
  rider_token: string;
  rider_lat: number;
  rider_lng: number;
  dest_lat: number;
  dest_lng: number;
  progress: number;
  tracking_mode: string;
  is_demo: number;
  created_at: string;
  updated_at: string;
  restaurant_slug?: string;
  restaurant_image?: string;
  restaurant_lat?: number;
  restaurant_lng?: number;
}

export function mapRestaurant(row: RestaurantRow) {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    tagline: row.tagline,
    cuisines: parseJson<string[]>(row.cuisines, []),
    area: row.area,
    city: row.city,
    rating: row.rating,
    ratingCount: row.rating_count,
    deliveryTime: row.delivery_time,
    distanceKm: row.distance_km,
    priceForTwo: row.price_for_two,
    image: row.image,
    offer: row.offer,
    featured: Boolean(row.featured),
    veg: Boolean(row.veg),
    lat: row.lat,
    lng: row.lng,
  };
}

export interface MappedMenuItem {
  id: string;
  restaurantId: string;
  name: string;
  description: string;
  price: number;
  image: string;
  category: string;
  isVeg: boolean;
  bestseller: boolean;
  rating: number;
  calories: number;
  serves: number;
  restaurantName?: string;
  restaurantSlug?: string;
  restaurantArea?: string;
  restaurantImage?: string;
  restaurantRating?: number;
  restaurantDeliveryTime?: number;
}

export function mapMenuItem(row: MenuItemRow): MappedMenuItem {
  const item: MappedMenuItem = {
    id: row.id,
    restaurantId: row.restaurant_id,
    name: row.name,
    description: row.description,
    price: row.price,
    image: row.image,
    category: row.category,
    isVeg: Boolean(row.is_veg),
    bestseller: Boolean(row.bestseller),
    rating: row.rating,
    calories: row.calories,
    serves: row.serves,
  };
  if (row.restaurant_name !== undefined) {
    item.restaurantName = row.restaurant_name;
    item.restaurantSlug = row.restaurant_slug;
    item.restaurantArea = row.restaurant_area;
    item.restaurantImage = row.restaurant_image;
    item.restaurantRating = row.restaurant_rating;
    item.restaurantDeliveryTime = row.restaurant_delivery_time;
  }
  return item;
}

export function mapUser(row: UserRow) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    avatar: row.avatar,
    provider: row.provider,
    phone: row.phone,
    createdAt: row.created_at,
  };
}

export function mapAddress(row: AddressRow) {
  return {
    id: row.id,
    label: row.label,
    name: row.name,
    phone: row.phone,
    line1: row.line1,
    area: row.area,
    city: row.city,
    pincode: row.pincode,
    lat: row.lat,
    lng: row.lng,
    isDefault: Boolean(row.is_default),
  };
}

export function mapOrder(row: OrderRow) {
  const items = parseJson<OrderItemSnapshot[]>(row.items_json, []);
  const address = parseJson<AddressSnapshot>(row.address_json, {
    label: 'Home', name: '', phone: '', line1: '', area: '', city: 'Bengaluru', pincode: '', lat: 12.97, lng: 77.6,
  });
  return {
    id: row.id,
    userId: row.user_id,
    restaurantId: row.restaurant_id,
    restaurantName: row.restaurant_name,
    restaurantSlug: row.restaurant_slug,
    restaurantImage: row.restaurant_image,
    items,
    subtotal: row.subtotal,
    deliveryFee: row.delivery_fee,
    platformFee: row.platform_fee,
    gst: row.gst,
    discount: row.discount,
    total: row.total,
    coupon: row.coupon,
    address,
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    paymentDetail: row.payment_detail,
    status: row.status,
    etaMinutes: row.eta_minutes,
    progress: row.progress,
    riderName: row.rider_name,
    riderPhone: row.rider_phone,
    riderLat: row.rider_lat,
    riderLng: row.rider_lng,
    destLat: row.dest_lat,
    destLng: row.dest_lng,
    isDemo: Boolean(row.is_demo),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapRiderAssignment(row: OrderRow) {
  return {
    id: row.id,
    restaurantName: row.restaurant_name,
    restaurantLat: row.restaurant_lat ?? row.rider_lat,
    restaurantLng: row.restaurant_lng ?? row.rider_lng,
    destLat: row.dest_lat,
    destLng: row.dest_lng,
    riderLat: row.rider_lat,
    riderLng: row.rider_lng,
    status: row.status,
    progress: row.progress,
    etaMinutes: row.eta_minutes,
    area: parseJson<AddressSnapshot>(row.address_json, {
      label: '', name: '', phone: '', line1: '', area: '', city: '', pincode: '', lat: 0, lng: 0,
    }).area,
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    total: row.total,
    trackingMode: row.tracking_mode,
    riderToken: row.rider_token,
    createdAt: row.created_at,
  };
}
