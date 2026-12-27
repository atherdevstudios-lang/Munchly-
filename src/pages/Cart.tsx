import { ArrowLeft, ArrowRight, Check, Store, Tag, Trash2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import QuantityStepper from '../components/QuantityStepper';
import VegMark from '../components/VegMark';
import { useApp } from '../context/AppContext';
import { useUI } from '../context/UIContext';
import { formatINR } from '../lib/format';
import { COUPONS, computeBill } from '../../shared/pricing';

export default function Cart() {
  const { cart, cartCount, cartSubtotal, updateQty, notify } = useApp();
  const { t } = useUI();
  const [couponInput, setCouponInput] = useState('');
  const [appliedCode, setAppliedCode] = useState<string | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);

  const bill = useMemo(() => computeBill(cartSubtotal, appliedCode), [cartSubtotal, appliedCode]);

  const applyCode = (raw: string) => {
    const code = raw.trim().toUpperCase();
    if (!code) {
      setCouponError('Enter a coupon code first.');
      return;
    }
    const result = computeBill(cartSubtotal, code);
    setCouponInput(code);
    if (result.coupon) {
      setAppliedCode(result.coupon.code);
      setCouponError(null);
      notify(`${result.coupon.code} applied. You saved ${formatINR(result.discount)}.`);
    } else {
      setAppliedCode(null);
      setCouponError(result.couponError ?? 'That coupon code is not valid.');
    }
  };

  const removeCoupon = () => {
    setAppliedCode(null);
    setCouponInput('');
    setCouponError(null);
  };

  if (!cart || cart.items.length === 0) {
    return (
      <div className="container cart-page">
        <div className="empty-panel cart-empty">
          <div className="cart-empty-art" aria-hidden="true">
            <span>🛍️</span>
            <span>🍜</span>
            <span>🍰</span>
          </div>
          <h1>Your cart is feeling a little empty</h1>
          <p>Good news: hundreds of delicious dishes are just a tap away.</p>
          <Link to="/restaurants" className="btn btn--primary btn--lg">
            {t('btn.browseRestaurants')}
            <ArrowRight size={17} />
          </Link>
        </div>
      </div>
    );
  }

  const checkoutHref = bill.coupon ? `/checkout?coupon=${encodeURIComponent(bill.coupon.code)}` : '/checkout';
  const meterPct = Math.min(100, Math.round((cartSubtotal / 499) * 100));
  const restaurantImage = cart.items[0]?.image;

  return (
    <div className="container cart-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">Almost there</span>
          <h1>Your cart</h1>
          <p>
            {cartCount} item{cartCount > 1 ? 's' : ''} from {cart.restaurantName}
          </p>
        </div>
        <Link to={cart.restaurantSlug ? `/restaurant/${cart.restaurantSlug}` : '/restaurants'} className="back-link">
          <ArrowLeft size={16} />
          Add more items
        </Link>
      </div>

      <div className="cart-layout">
        <div className="cart-main">
          <div className="cart-restaurant-card">
            <span className="cart-restaurant-thumb">
              {restaurantImage ? <img src={restaurantImage} alt="" /> : <Store size={22} />}
            </span>
            <div>
              <strong>{cart.restaurantName}</strong>
              <span>Freshly prepared · Arriving in about 30 minutes</span>
            </div>
            <span className="cart-restaurant-tag">
              <Store size={14} />
              Kitchen partner
            </span>
          </div>

          <div className="cart-items-card">
            {cart.items.map((item) => (
              <div className="cart-item" key={item.id}>
                <span className="cart-item-thumb">
                  <img src={item.image} alt={item.name} />
                  <VegMark isVeg={item.isVeg} size="sm" />
                </span>
                <div className="cart-item-info">
                  <strong>{item.name}</strong>
                  <span>{formatINR(item.price)} each</span>
                </div>
                <QuantityStepper
                  qty={item.qty}
                  onChange={(next) => updateQty(item.id, next)}
                  compact
                  ariaLabel={`Quantity for ${item.name}`}
                />
                <span className="cart-item-total">{formatINR(item.price * item.qty)}</span>
                <button
                  type="button"
                  className="cart-item-remove"
                  onClick={() => {
                    updateQty(item.id, 0);
                    notify(`${item.name} removed from cart.`, 'info');
                  }}
                  aria-label={`Remove ${item.name} from cart`}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
          </div>

          <div className="delivery-meter-card">
            {bill.freeDeliveryGap > 0 ? (
              <p>
                Add <strong>{formatINR(bill.freeDeliveryGap)}</strong> more to unlock <strong>FREE delivery</strong>.
              </p>
            ) : (
              <p className="is-unlocked">
                <Check size={15} />
                Yay! You have unlocked <strong>FREE delivery</strong>.
              </p>
            )}
            <div className="meter-track">
              <span style={{ width: `${meterPct}%` }} />
            </div>
            <div className="meter-labels">
              <span>{formatINR(cartSubtotal)}</span>
              <span>₹499 for free delivery</span>
            </div>
          </div>
        </div>

        <aside className="cart-side">
          <div className="coupon-card">
            <h3>
              <Tag size={17} />
              Apply a coupon
            </h3>
            <div className="coupon-chips">
              {COUPONS.map((coupon) => (
                <button
                  key={coupon.code}
                  type="button"
                  className={`coupon-chip ${appliedCode === coupon.code && bill.coupon ? 'is-active' : ''}`}
                  onClick={() => applyCode(coupon.code)}
                >
                  <strong>{coupon.code}</strong>
                  <span>{coupon.label}</span>
                </button>
              ))}
            </div>
            <div className="coupon-input-row">
              <input
                type="text"
                value={couponInput}
                onChange={(event) => setCouponInput(event.target.value.toUpperCase())}
                placeholder="Enter coupon code"
                aria-label="Coupon code"
                onKeyDown={(event) => {
                  if (event.key === 'Enter') applyCode(couponInput);
                }}
              />
              {appliedCode && bill.coupon ? (
                <button type="button" className="btn btn--ghost btn--sm" onClick={removeCoupon}>
                  <X size={14} />
                  Remove
                </button>
              ) : (
                <button type="button" className="btn btn--dark btn--sm" onClick={() => applyCode(couponInput)}>
                  Apply
                </button>
              )}
            </div>
            {couponError ? <p className="form-error">{couponError}</p> : null}
            {appliedCode && bill.couponError ? <p className="form-error">{bill.couponError}</p> : null}
            {appliedCode && bill.coupon ? (
              <p className="coupon-success">
                <Check size={14} />
                {bill.coupon.code} applied. You saved {formatINR(bill.discount)}.
              </p>
            ) : null}
          </div>

          <div className="bill-card">
            <h3>Bill details</h3>
            <div className="bill-row">
              <span>Item total</span>
              <span>{formatINR(bill.subtotal)}</span>
            </div>
            <div className="bill-row">
              <span>Delivery fee</span>
              {bill.deliveryFee === 0 ? <span className="bill-free">FREE</span> : <span>{formatINR(bill.deliveryFee)}</span>}
            </div>
            <div className="bill-row">
              <span>Platform fee</span>
              <span>{formatINR(bill.platformFee)}</span>
            </div>
            <div className="bill-row">
              <span>GST (5%)</span>
              <span>{formatINR(bill.gst)}</span>
            </div>
            {bill.discount > 0 ? (
              <div className="bill-row bill-row--discount">
                <span>Discount {bill.coupon ? `(${bill.coupon.code})` : ''}</span>
                <span>-{formatINR(bill.discount)}</span>
              </div>
            ) : null}
            <div className="bill-total">
              <span>To pay</span>
              <strong>{formatINR(bill.total)}</strong>
            </div>
            {bill.discount > 0 ? <p className="bill-saving-note">You are saving {formatINR(bill.discount)} on this order.</p> : null}
            <Link to={checkoutHref} className="btn btn--primary btn--block btn--lg">
              {t('btn.checkout')}
              <ArrowRight size={17} />
            </Link>
            <p className="bill-trust">Pay with Paytm, UPI, card or cash on delivery.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
