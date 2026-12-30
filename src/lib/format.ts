import type { OrderStatus } from '../types';

export function formatINR(value: number): string {
  return `₹${Math.round(value).toLocaleString('en-IN')}`;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function providerLabel(provider: string): string {
  if (provider === 'google') return 'Google';
  if (provider === 'microsoft') return 'Microsoft';
  if (provider === 'apple') return 'Apple';
  return 'Email';
}

export function paymentLabel(method: string): string {
  switch (method) {
    case 'paytm':
      return 'Paytm';
    case 'upi':
      return 'UPI';
    case 'card':
      return 'Card';
    case 'cod':
      return 'Cash on Delivery';
    default:
      return method;
  }
}

export const STATUS_META: Record<OrderStatus, { label: string; short: string; description: string }> = {
  confirmed: {
    label: 'Order confirmed',
    short: 'Confirmed',
    description: 'The kitchen has received your order.',
  },
  preparing: {
    label: 'Being prepared',
    short: 'Preparing',
    description: 'Your food is being freshly cooked.',
  },
  picked_up: {
    label: 'Picked up by rider',
    short: 'Picked up',
    description: 'Your rider has collected the order.',
  },
  on_the_way: {
    label: 'On the way',
    short: 'On the way',
    description: 'Your rider is heading to your doorstep.',
  },
  delivered: {
    label: 'Delivered',
    short: 'Delivered',
    description: 'Delivered. Enjoy your meal!',
  },
};

export const STATUS_STEPS: OrderStatus[] = ['confirmed', 'preparing', 'picked_up', 'on_the_way', 'delivered'];

export function statusStepIndex(status: OrderStatus): number {
  return Math.max(0, STATUS_STEPS.indexOf(status));
}

export function formatOrderDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatClock(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', second: '2-digit' });
}

export function formatCoords(lat: number, lng: number): string {
  return `${Math.abs(lat).toFixed(4)}° ${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lng).toFixed(4)}° ${lng >= 0 ? 'E' : 'W'}`;
}

export function dateShort(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

// Freebuff studio commit check.
