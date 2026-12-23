export const FREE_DELIVERY_THRESHOLD = 499;
export const DELIVERY_FEE =100;
export const PLATFORM_FEE = 6;
export const GST_RATE = 0.05;

export type CouponType = 'percent' | 'flat' | 'delivery';

export interface Coupon {
  code: string;
  type: CouponType;
  value: number;
  maxDiscount?: number;
  minOrder: number;
  label: string;
  description: string;
}

export const COUPONS: Coupon[] = [
  {
    code: 'WELCOME50',
    type: 'percent',
    value: 50,
    maxDiscount: 250,
    minOrder: 400,
    label: '50% OFF up to ₹250',
    description: 'On your first-style feast. Minimum order ₹199.',
  },
  {
    code: 'MUNCH100',
    type: 'flat',
    value: 100,
    minOrder: 599,
    label: 'Flat ₹100 OFF',
    description: 'On orders above ₹599. No upper limit on appetite.',
  },
  {
    code: 'FREEDEL',
    type: 'delivery',
    value: DELIVERY_FEE,
    minOrder: 299,
    label: 'Free delivery',
    description: 'Delivery fee waived on orders above ₹299.',
  },
];

export interface BillLine {
  subtotal: number;
  deliveryFee: number;
  platformFee: number;
  gst: number;
  discount: number;
  total: number;
  coupon: Coupon | null;
  couponError: string | null;
  freeDeliveryGap: number;
}

export function findCoupon(code: string | null | undefined): Coupon | null {
  if (!code) return null;
  const clean = code.trim().toUpperCase();
  return COUPONS.find((c) => c.code === clean) ?? null;
}

export function computeBill(subtotal: number, couponCode?: string | null): BillLine {
  const baseDelivery = subtotal >= FREE_DELIVERY_THRESHOLD ? 0 : DELIVERY_FEE;
  const platformFee = subtotal > 0 ? PLATFORM_FEE : 0;
  let coupon: Coupon | null = null;
  let couponError: string | null = null;
  let discount = 0;

  if (couponCode && couponCode.trim()) {
    const found = findCoupon(couponCode);
    if (!found) {
      couponError = 'That coupon code is not valid.';
    } else if (subtotal < found.minOrder) {
      couponError = `Add ₹${found.minOrder - subtotal} more to use ${found.code}.`;
    } else {
      coupon = found;
      if (found.type === 'percent') {
        discount = Math.min(Math.round((subtotal * found.value) / 100), found.maxDiscount ?? Infinity);
      } else if (found.type === 'flat') {
        discount = Math.min(found.value, subtotal);
      } else {
        discount = baseDelivery;
      }
    }
  }

  const gst = Math.round((subtotal - discount) * GST_RATE);
  const total = Math.max(0, subtotal + baseDelivery + platformFee + gst - discount);

  return {
    subtotal,
    deliveryFee: baseDelivery,
    platformFee,
    gst,
    discount,
    total,
    coupon,
    couponError,
    freeDeliveryGap: Math.max(0, FREE_DELIVERY_THRESHOLD - subtotal),
  };
}
