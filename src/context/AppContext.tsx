import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { api } from '../lib/api';
import { partyBurst } from '../lib/effects';
import type {
  Address,
  AppConfig,
  CartItem,
  CartState,
  FavoriteRef,
  Order,
  PendingCart,
  RestaurantLite,
  TrackSnapshot,
  User,
} from '../types';

const CART_KEY = 'munchly_cart_v1';
const TRACK_KEY = 'munchly_tracked_order';

type Tone = 'success' | 'error' | 'info';
type Provider = 'google' | 'microsoft' | 'apple';

interface AuthModalState {
  open: boolean;
  message?: string;
}

interface ToastState {
  id: number;
  message: string;
  tone: Tone;
}

interface AppContextValue {
  user: User | null;
  authLoading: boolean;
  config: AppConfig | null;
  favorites: FavoriteRef[];
  addresses: Address[];
  orders: Order[];
  cart: CartState | null;
  cartCount: number;
  cartSubtotal: number;
  liveOrder: TrackSnapshot | null;
  trackedOrderId: string | null;
  trackingOpen: boolean;
  authModal: AuthModalState;
  pendingCart: PendingCart | null;
  toast: ToastState | null;
  notify: (message: string, tone?: Tone) => void;
  dismissToast: () => void;
  openAuth: (message?: string) => void;
  closeAuth: () => void;
  signIn: (provider: Provider) => void;
  signOut: () => Promise<void>;
  isFavorite: (type: 'restaurant' | 'dish', refId: string) => boolean;
  toggleFavorite: (type: 'restaurant' | 'dish', refId: string) => Promise<boolean>;
  addToCart: (item: Omit<CartItem, 'qty'>, restaurant: RestaurantLite, qty?: number, silent?: boolean) => 'added' | 'conflict';
  reorder: (order: Order) => 'added' | 'conflict';
  resolvePendingCart: (replace: boolean) => void;
  updateQty: (itemId: string, nextQty: number) => void;
  clearCart: () => void;
  saveAddress: (payload: Record<string, unknown>) => Promise<Address>;
  removeAddress: (id: string) => Promise<void>;
  refreshOrders: () => Promise<void>;
  orderPlaced: (order: Order) => void;
  trackOrder: (orderId: string) => void;
  openTracking: () => void;
  closeTracking: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function readCart(): CartState | null {
  try {
    const raw = localStorage.getItem(CART_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CartState;
    if (!parsed || !Array.isArray(parsed.items) || parsed.items.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

function readTrackedId(): string | null {
  try {
    return localStorage.getItem(TRACK_KEY);
  } catch {
    return null;
  }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [favorites, setFavorites] = useState<FavoriteRef[]>([]);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [cart, setCart] = useState<CartState | null>(() => readCart());
  const [trackedOrderId, setTrackedOrderId] = useState<string | null>(() => readTrackedId());
  const [liveOrder, setLiveOrder] = useState<TrackSnapshot | null>(null);
  const [trackingOpen, setTrackingOpen] = useState(false);
  const [authModal, setAuthModal] = useState<AuthModalState>({ open: false });
  const [pendingCart, setPendingCart] = useState<PendingCart | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimer = useRef<number | null>(null);
  const toastId = useRef(0);

  const notify = useCallback((message: string, tone: Tone = 'success') => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastId.current += 1;
    setToast({ id: toastId.current, message, tone });
    toastTimer.current = window.setTimeout(() => setToast(null), 3600);
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToast(null);
  }, []);

  useEffect(() => {
    localStorage.setItem(CART_KEY, JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    if (trackedOrderId) localStorage.setItem(TRACK_KEY, trackedOrderId);
    else localStorage.removeItem(TRACK_KEY);
  }, [trackedOrderId]);

  const loadOrders = useCallback(async () => {
    try {
      const data = await api.get<{ orders: Order[] }>('/api/orders');
      setOrders(data.orders);
    } catch {
      setOrders([]);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const me = await api.get<{ user: User | null; favorites: FavoriteRef[]; addresses: Address[] }>('/api/auth/me');
        if (!active) return;
        setUser(me.user);
        setFavorites(me.favorites);
        setAddresses(me.addresses);
        if (me.user) await loadOrders();
      } catch {
        // The app still works as a guest if this request fails.
      } finally {
        if (active) setAuthLoading(false);
      }
      try {
        const cfg = await api.get<AppConfig>('/api/config');
        if (active) setConfig(cfg);
      } catch {
        // Optional config; safe to ignore.
      }
    })();
    return () => {
      active = false;
    };
  }, [loadOrders]);

  // Show welcome or auth error messages after an OAuth/demo redirect, then tidy the URL.
  useEffect(() => {
    if (authLoading) return;
    const params = new URLSearchParams(window.location.search);
    const error = params.get('auth_error');
    const signedIn = params.get('signedin');
    if (!error && !signedIn) return;
    if (error) notify(error, 'error');
    if (signedIn && user) notify(`Welcome, ${user.name.split(' ')[0]}! You are signed in.`);
    params.delete('auth_error');
    params.delete('signedin');
    const qs = params.toString();
    window.history.replaceState({}, '', `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`);
  }, [authLoading, user, notify]);

  // Poll the order the tracker is watching. Polling works on serverless hosts,
  // where a long-lived event stream cannot stay open.
  useEffect(() => {
    if (!trackedOrderId) {
      setLiveOrder(null);
      return;
    }
    let stopped = false;
    let timer: number | null = null;

    const applySnapshot = (snapshot: TrackSnapshot) => {
      setLiveOrder(snapshot);
      setOrders((prev) =>
        prev.map((order) =>
          order.id === snapshot.id
            ? {
                ...order,
                status: snapshot.status,
                etaMinutes: snapshot.etaMinutes,
                progress: snapshot.progress,
                riderLat: snapshot.rider.lat,
                riderLng: snapshot.rider.lng,
                updatedAt: snapshot.updatedAt,
              }
            : order,
        ),
      );
    };

    const poll = async () => {
      try {
        const res = await fetch(`/api/orders/${encodeURIComponent(trackedOrderId)}/public`, {
          credentials: 'same-origin',
          cache: 'no-store',
        });
        if (stopped) return;
        if (res.status === 404) {
          setLiveOrder(null);
          setTrackedOrderId((current) => (current === trackedOrderId ? null : current));
          return;
        }
        if (res.ok) {
          const data = (await res.json()) as { order?: TrackSnapshot };
          if (data.order) {
            applySnapshot(data.order);
            if (data.order.status === 'delivered') return;
          }
        }
      } catch {
        // Network hiccup: try again on the next tick.
      }
      if (!stopped) timer = window.setTimeout(() => void poll(), 3000);
    };

    void poll();
    return () => {
      stopped = true;
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [trackedOrderId]);

  // If the signed-in user has an active order, refresh the list when the page gains focus.
  useEffect(() => {
    const onFocus = () => {
      if (user) void loadOrders();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [loadOrders, user]);

  // If the signed-in user has an active order, watch it automatically.
  useEffect(() => {
    if (!user || orders.length === 0) return;
    const activeOrder = orders.find((order) => order.status !== 'delivered');
    if (activeOrder && activeOrder.id !== trackedOrderId) {
      setTrackedOrderId(activeOrder.id);
    }
  }, [orders, user, trackedOrderId]);

  const openAuth = useCallback((message?: string) => setAuthModal({ open: true, message }), []);
  const closeAuth = useCallback(() => setAuthModal({ open: false }), []);

  const signIn = useCallback((provider: Provider) => {
    const here = `${window.location.pathname}${window.location.search}`;
    const returnTo = here.startsWith('/api') ? '/' : here || '/';
    window.location.href = `/api/auth/${provider}?returnTo=${encodeURIComponent(returnTo)}`;
  }, []);

  const signOut = useCallback(async () => {
    try {
      await api.post('/api/auth/logout');
    } catch {
      // Clear local state even if the request fails.
    }
    setUser(null);
    setFavorites([]);
    setAddresses([]);
    setOrders([]);
    notify('You are signed out.', 'info');
  }, [notify]);

  const isFavorite = useCallback(
    (type: 'restaurant' | 'dish', refId: string) =>
      favorites.some((favorite) => favorite.itemType === type && favorite.refId === refId),
    [favorites],
  );

  const toggleFavorite = useCallback(
    async (type: 'restaurant' | 'dish', refId: string): Promise<boolean> => {
      if (!user) {
        openAuth(type === 'dish' ? 'Sign in to save dishes you love.' : 'Sign in to save your favourite restaurants.');
        return false;
      }
      try {
        const data = await api.post<{ favorited: boolean; favorites: FavoriteRef[] }>('/api/favorites/toggle', {
          itemType: type,
          refId,
        });
        setFavorites(data.favorites);
        notify(data.favorited ? 'Added to your favourites.' : 'Removed from your favourites.', 'success');
        return true;
      } catch (error) {
        notify(error instanceof Error ? error.message : 'Could not update favourites.', 'error');
        return false;
      }
    },
    [notify, openAuth, user],
  );

  const addToCart = useCallback(
    (item: Omit<CartItem, 'qty'>, restaurant: RestaurantLite, qty = 1, silent = false): 'added' | 'conflict' => {
      const newItem: CartItem = { ...item, qty };
      if (!cart || cart.items.length === 0) {
        setCart({ restaurantId: restaurant.id, restaurantName: restaurant.name, restaurantSlug: restaurant.slug, items: [newItem] });
        if (!silent) {
          partyBurst();
          notify(`${item.name} added to cart.`);
        }
        return 'added';
      }
      if (cart.restaurantId !== restaurant.id) {
        setPendingCart({ restaurant, items: [newItem], goToCart: false });
        return 'conflict';
      }
      setCart((prev) => {
        if (!prev) return prev;
        const existing = prev.items.find((i) => i.id === item.id);
        const items = existing
          ? prev.items.map((i) => (i.id === item.id ? { ...i, qty: Math.min(20, i.qty + qty) } : i))
          : [...prev.items, newItem];
        return { ...prev, items };
      });
      if (!silent) {
        partyBurst();
        notify(`${item.name} added to cart.`);
      }
      return 'added';
    },
    [cart, notify],
  );

  const reorder = useCallback(
    (order: Order): 'added' | 'conflict' => {
      const items: CartItem[] = order.items.map((item) => ({
        id: item.id,
        name: item.name,
        price: item.price,
        image: item.image,
        isVeg: item.isVeg,
        qty: item.qty,
      }));
      const restaurant: RestaurantLite = {
        id: order.restaurantId,
        name: order.restaurantName,
        slug: order.restaurantSlug ?? '',
      };
      if (cart && cart.items.length > 0 && cart.restaurantId !== order.restaurantId) {
        setPendingCart({ restaurant, items, goToCart: true });
        return 'conflict';
      }
      setCart({ restaurantId: restaurant.id, restaurantName: restaurant.name, restaurantSlug: restaurant.slug, items });
      partyBurst();
      notify(`Your ${order.restaurantName} favourites are back in the cart.`);
      return 'added';
    },
    [cart, notify],
  );

  const resolvePendingCart = useCallback(
    (replace: boolean) => {
      if (replace && pendingCart) {
        setCart({
          restaurantId: pendingCart.restaurant.id,
          restaurantName: pendingCart.restaurant.name,
          restaurantSlug: pendingCart.restaurant.slug,
          items: pendingCart.items,
        });
        partyBurst();
        notify(`${pendingCart.restaurant.name} is now in your cart.`);
      }
      setPendingCart(null);
    },
    [notify, pendingCart],
  );

  const updateQty = useCallback((itemId: string, nextQty: number) => {
    setCart((prev) => {
      if (!prev) return prev;
      const qty = Math.max(0, Math.min(20, nextQty));
      const items = qty === 0 ? prev.items.filter((i) => i.id !== itemId) : prev.items.map((i) => (i.id === itemId ? { ...i, qty } : i));
      if (items.length === 0) return null;
      return { ...prev, items };
    });
  }, []);

  const clearCart = useCallback(() => setCart(null), []);

  const saveAddress = useCallback(async (payload: Record<string, unknown>) => {
    const data = await api.post<{ address: Address; addresses: Address[] }>('/api/addresses', payload);
    setAddresses(data.addresses);
    return data.address;
  }, []);

  const removeAddress = useCallback(async (id: string) => {
    const data = await api.del<{ addresses: Address[] }>(`/api/addresses/${encodeURIComponent(id)}`);
    setAddresses(data.addresses);
  }, []);

  const trackOrder = useCallback((orderId: string) => {
    setLiveOrder(null);
    setTrackedOrderId(orderId);
  }, []);

  const orderPlaced = useCallback(
    (order: Order) => {
      setOrders((prev) => [order, ...prev.filter((o) => o.id !== order.id)]);
      setCart(null);
      trackOrder(order.id);
    },
    [trackOrder],
  );

  const openTracking = useCallback(() => setTrackingOpen(true), []);
  const closeTracking = useCallback(() => setTrackingOpen(false), []);

  const cartCount = useMemo(() => cart?.items.reduce((n, item) => n + item.qty, 0) ?? 0, [cart]);
  const cartSubtotal = useMemo(() => cart?.items.reduce((n, item) => n + item.price * item.qty, 0) ?? 0, [cart]);

  const value: AppContextValue = {
    user,
    authLoading,
    config,
    favorites,
    addresses,
    orders,
    cart,
    cartCount,
    cartSubtotal,
    liveOrder,
    trackedOrderId,
    trackingOpen,
    authModal,
    pendingCart,
    toast,
    notify,
    dismissToast,
    openAuth,
    closeAuth,
    signIn,
    signOut,
    isFavorite,
    toggleFavorite,
    addToCart,
    reorder,
    resolvePendingCart,
    updateQty,
    clearCart,
    saveAddress,
    removeAddress,
    refreshOrders: loadOrders,
    orderPlaced,
    trackOrder,
    openTracking,
    closeTracking,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used inside AppProvider');
  return context;
}
