import { useEffect } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import Layout from './components/Layout';
import Cart from './pages/Cart';
import Checkout from './pages/Checkout';
import Editor from './pages/Editor';
import Favorites from './pages/Favorites';
import Home from './pages/Home';
import NotFound from './pages/NotFound';
import OrderSuccess from './pages/OrderSuccess';
import Orders from './pages/Orders';
import Profile from './pages/Profile';
import RestaurantDetail from './pages/RestaurantDetail';
import Restaurants from './pages/Restaurants';
import Reviews from './pages/Reviews';
import RiderConsole from './pages/RiderConsole';

// First-party visitor tracking. Each page view is sent to the Munchly API so the
// Insights dashboard can show visitors and their approximate location.
let lastVisitKey = '';

function makeId(prefix: string) {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${random}`;
}

function getStoredId(storage: Storage, key: string, prefix: string) {
  try {
    const existing = storage.getItem(key);
    if (existing) return existing;
    const id = makeId(prefix);
    storage.setItem(key, id);
    return id;
  } catch {
    return makeId(prefix);
  }
}

function useVisitTracking() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (pathname.startsWith('/editor') || pathname.startsWith('/rider') || pathname.startsWith('/api')) return;
    const visitorId = getStoredId(window.localStorage, 'munchly_visitor_id', 'v');
    const sessionId = getStoredId(window.sessionStorage, 'munchly_visit_session', 's');
    const visitKey = `${sessionId}:${pathname}`;
    if (visitKey === lastVisitKey) return;
    lastVisitKey = visitKey;
    void fetch('/api/analytics/visit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitorId, sessionId, path: pathname }),
      keepalive: true,
    }).catch(() => {
      // Visitor tracking must never break the page.
    });
  }, [pathname]);
}

export default function App() {
  useVisitTracking();
  return (
    <Routes>
      <Route path="/editor" element={<Editor />} />
      <Route element={<Layout />}>
        <Route path="/" element={<Home />} />
        <Route path="/home" element={<Home />} />
        <Route path="/restaurants" element={<Restaurants />} />
        <Route path="/restaurant/:slug" element={<RestaurantDetail />} />
        <Route path="/reviews" element={<Reviews />} />
        <Route path="/favorites" element={<Favorites />} />
        <Route path="/cart" element={<Cart />} />
        <Route path="/checkout" element={<Checkout />} />
        <Route path="/order-success/:id" element={<OrderSuccess />} />
        <Route path="/orders" element={<Orders />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/rider" element={<RiderConsole />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
