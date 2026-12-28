export function num(value: number): string {
  return Math.round(value).toLocaleString('en-IN');
}

export function inr(value: number): string {
  return `₹${Math.round(value).toLocaleString('en-IN')}`;
}

export function formatDayShort(date: string): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return date;
  return parsed.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

export function formatWhen(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function prettyPath(path: string): string {
  if (path === '/') return 'Home';
  if (path === '/restaurants') return 'Restaurants';
  if (path === '/favorites') return 'Favorites';
  if (path === '/cart') return 'Cart';
  if (path === '/checkout') return 'Checkout';
  if (path === '/orders') return 'My orders';
  if (path === '/profile') return 'Profile';
  if (path.startsWith('/restaurant/')) {
    const slug = path.slice('/restaurant/'.length);
    try {
      return `Menu · ${decodeURIComponent(slug)}`;
    } catch {
      return `Menu · ${slug}`;
    }
  }
  if (path.startsWith('/order-success/')) return 'Order placed';
  return path;
}
