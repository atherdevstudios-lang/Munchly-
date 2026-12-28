export type Role = 'owner' | 'staff';

export interface OrderItem {
  name: string;
  qty: number;
  price: number;
}

export interface OrderRow {
  id: string;
  createdAt: string;
  restaurantName: string;
  customerName: string;
  area: string;
  city: string;
  total: number;
  status: string;
  paymentMethod: string;
  paymentStatus: string;
  isDemo: boolean;
  items: OrderItem[];
}

export interface OwnerDailyPoint {
  date: string;
  visitors: number;
  visits: number;
  logins: number;
  orders: number;
  revenue: number;
}

export interface StaffDailyPoint {
  date: string;
  orders: number;
}

export interface CityRow {
  city: string;
  visits: number;
  logins: number;
}

export interface AreaRow {
  area: string;
  city: string;
  orders: number;
  revenue: number;
}

export interface PageRow {
  path: string;
  visits: number;
}

export interface LoginEventRow {
  id: string;
  name: string;
  email: string;
  provider: string;
  city: string;
  country: string;
  createdAt: string;
}

export interface RestaurantRevenueRow {
  restaurant: string;
  orders: number;
  revenue: number;
}

export interface OwnerData {
  role: 'owner';
  days: number;
  generatedAt: string;
  totals: {
    visitors: number;
    visits: number;
    logins: number;
    orders: number;
    revenue: number;
    avgOrderValue: number;
  };
  previous: {
    visitors: number;
    visits: number;
    logins: number;
    orders: number;
    revenue: number;
  };
  daily: OwnerDailyPoint[];
  orders: OrderRow[];
  cities: CityRow[];
  areas: AreaRow[];
  topPages: PageRow[];
  recentLogins: LoginEventRow[];
  revenueByRestaurant: RestaurantRevenueRow[];
}

export interface AdviceSuggestion {
  title: string;
  detail: string;
  action: string;
  priority: 'high' | 'medium' | 'low';
}

export interface AdviceChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AdviceData {
  headline: string;
  summary: string;
  suggestions: AdviceSuggestion[];
  focus: string;
  days: number;
  generatedAt?: string;
  cached?: boolean;
}

export interface StaffData {
  role: 'staff';
  days: number;
  generatedAt: string;
  previous: { orders: number };
  daily: StaffDailyPoint[];
  orders: OrderRow[];
}
