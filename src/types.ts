export type OrderStatus = 'confirmed' | 'preparing' | 'picked_up' | 'on_the_way' | 'delivered';

export interface User {
  id: string;
  name: string;
  email: string;
  avatar: string | null;
  provider: string;
  phone: string | null;
  createdAt: string;
}

export interface AppConfig {
  auth: { google: boolean; microsoft: boolean; apple: boolean };
  paymentMode: string;
}

export interface FavoriteRef {
  itemType: 'restaurant' | 'dish';
  refId: string;
}

export interface Address {
  id: string;
  label: string;
  name: string;
  phone: string;
  line1: string;
  area: string;
  city: string;
  pincode: string;
  lat: number;
  lng: number;
  isDefault: boolean;
}

export interface MenuItem {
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
  reason?: string;
}

export interface Restaurant {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  cuisines: string[];
  area: string;
  city: string;
  rating: number;
  ratingCount: string;
  deliveryTime: number;
  distanceKm: number;
  priceForTwo: number;
  image: string;
  offer: string;
  featured: boolean;
  veg: boolean;
  lat: number;
  lng: number;
  menu?: MenuItem[];
}

export interface OrderItem {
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

export interface Order {
  id: string;
  userId: string | null;
  restaurantId: string;
  restaurantName: string;
  restaurantSlug?: string | null;
  restaurantImage?: string | null;
  items: OrderItem[];
  subtotal: number;
  deliveryFee: number;
  platformFee: number;
  gst: number;
  discount: number;
  total: number;
  coupon: string | null;
  address: AddressSnapshot;
  paymentMethod: string;
  paymentStatus: string;
  paymentDetail: string | null;
  status: OrderStatus;
  etaMinutes: number;
  progress: number;
  riderName: string;
  riderPhone: string;
  riderLat: number;
  riderLng: number;
  destLat: number;
  destLng: number;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TrackSnapshot {
  id: string;
  restaurantId: string;
  restaurantName: string;
  items: OrderItem[];
  subtotal: number;
  deliveryFee: number;
  platformFee: number;
  gst: number;
  discount: number;
  total: number;
  coupon: string | null;
  paymentMethod: string;
  paymentStatus: string;
  paymentDetail: string | null;
  status: OrderStatus;
  etaMinutes: number;
  progress: number;
  isDemo: boolean;
  rider: { name: string; phone: string; lat: number; lng: number };
  restaurant: { name: string; lat: number; lng: number };
  destination: { label: string; line1: string; area: string; city: string; pincode: string; lat: number; lng: number };
  createdAt: string;
  updatedAt: string;
}

export interface CartItem {
  id: string;
  name: string;
  price: number;
  image: string;
  isVeg: boolean;
  qty: number;
}

export interface CartState {
  restaurantId: string;
  restaurantName: string;
  restaurantSlug: string;
  items: CartItem[];
}

export interface RestaurantLite {
  id: string;
  name: string;
  slug: string;
}

export interface PendingCart {
  restaurant: RestaurantLite;
  items: CartItem[];
  goToCart: boolean;
}

export interface RiderAssignment {
  id: string;
  restaurantName: string;
  restaurantLat: number;
  restaurantLng: number;
  destLat: number;
  destLng: number;
  riderLat: number;
  riderLng: number;
  status: OrderStatus;
  progress: number;
  etaMinutes: number;
  area: string;
  paymentMethod: string;
  paymentStatus: string;
  total: number;
  trackingMode: string;
  riderToken: string;
  createdAt: string;
}
