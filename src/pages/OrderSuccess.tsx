import { ArrowRight, Check, Clock, Home, Navigation, ReceiptText, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { STATUS_META, formatINR } from '../lib/format';

export default function OrderSuccess() {
  const { id } = useParams<{ id: string }>();
  const { liveOrder, trackedOrderId, trackOrder, openTracking } = useApp();
  const [notFound, setNotFound] = useState(false);
  const attemptedRef = useRef<string | null>(null);

  const order = liveOrder && liveOrder.id === id ? liveOrder : null;

  useEffect(() => {
    if (!id) return;
    if (trackedOrderId === id) return;
    if (attemptedRef.current === id) return;
    attemptedRef.current = id;
    trackOrder(id);
  }, [id, trackedOrderId, trackOrder]);

  useEffect(() => {
    if (order) {
      setNotFound(false);
      return;
    }
    const timer = window.setTimeout(() => setNotFound(true), 6500);
    return () => window.clearTimeout(timer);
  }, [order, id]);

  if (!id || notFound) {
    return (
      <div className="container success-page">
        <div className="empty-panel">
          <span className="empty-panel-icon">
            <ReceiptText size={28} />
          </span>
          <h3>We could not find that order</h3>
          <p>It may have expired or the link is incomplete. Your order history is always available in Orders.</p>
          <Link to="/orders" className="btn btn--primary">
            View my orders
          </Link>
        </div>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="container success-page">
        <div className="checkout-loading">
          <span className="spinner spinner--dark" />
          Confirming your order…
        </div>
      </div>
    );
  }

  const isCod = order.paymentMethod === 'cod';
  const itemCount = order.items.reduce((sum, item) => sum + item.qty, 0);
  const statusLabel = order.status === 'delivered' ? 'Delivered' : STATUS_META[order.status].label;

  return (
    <div className="container success-page">
      <div className="success-confetti" aria-hidden="true">
        {Array.from({ length: 14 }).map((_, index) => (
          <span key={index} />
        ))}
      </div>

      <section className="success-hero">
        <span className="success-check" aria-hidden="true">
          <Check size={34} strokeWidth={3} />
        </span>
        <span className="eyebrow eyebrow--spark">
          <Sparkles size={14} />
          Order #{order.id.slice(-6).toUpperCase()}
        </span>
        <h1>{isCod ? 'Order placed. Let’s get cooking!' : 'Payment successful. Order placed!'}</h1>
        <p>
          {isCod
            ? `Keep ${formatINR(order.total)} ready in cash. We have sent your order to ${order.restaurantName}.`
            : `Your payment is confirmed. ${order.restaurantName} is firing up the kitchen for you.`}
        </p>
      </section>

      <div className="success-layout">
        <div className="success-main">
          <div className="success-live-card">
            <div className="success-live-head">
              <div>
                <span className={`status-badge status-badge--${order.status}`}>{statusLabel}</span>
                <h2>
                  {order.status === 'delivered'
                    ? 'Delivered. Enjoy your meal!'
                    : order.etaMinutes > 0
                      ? `Arriving in about ${order.etaMinutes} minutes`
                      : 'Your order is almost there'}
                </h2>
                <p>{STATUS_META[order.status].description}</p>
              </div>
              {order.etaMinutes > 0 ? (
                <div className="success-eta">
                  <Clock size={15} />
                  <strong>{order.etaMinutes}</strong>
                  <span>min</span>
                </div>
              ) : null}
            </div>
            <div className="success-progress">
              <span style={{ width: `${Math.max(5, Math.min(100, order.progress))}%` }} />
            </div>
            <div className="success-live-foot">
              <span>
                <strong>{order.rider.name}</strong> is your delivery partner
              </span>
              <button type="button" className="btn btn--primary" onClick={openTracking}>
                <Navigation size={16} />
                Track live order
              </button>
            </div>
          </div>

          <div className="success-items-card">
            <div className="success-card-head">
              <h3>Your order</h3>
              <span>
                {itemCount} item{itemCount === 1 ? '' : 's'} from {order.restaurantName}
              </span>
            </div>
            <ul className="success-items">
              {order.items.map((item) => (
                <li key={item.id}>
                  <img src={item.image} alt="" />
                  <span className={`success-veg ${item.isVeg ? 'is-veg' : 'is-nonveg'}`} />
                  <span className="success-item-name">
                    {item.name}
                    <small>{item.qty} × {formatINR(item.price)}</small>
                  </span>
                  <strong>{formatINR(item.price * item.qty)}</strong>
                </li>
              ))}
            </ul>
            <div className="success-bill">
              <div className="bill-row">
                <span>Item total</span>
                <span>{formatINR(order.subtotal)}</span>
              </div>
              <div className="bill-row">
                <span>Delivery fee</span>
                {order.deliveryFee === 0 ? <span className="bill-free">FREE</span> : <span>{formatINR(order.deliveryFee)}</span>}
              </div>
              <div className="bill-row">
                <span>Platform fee</span>
                <span>{formatINR(order.platformFee)}</span>
              </div>
              <div className="bill-row">
                <span>GST (5%)</span>
                <span>{formatINR(order.gst)}</span>
              </div>
              {order.discount > 0 ? (
                <div className="bill-row bill-row--discount">
                  <span>Discount {order.coupon ? `(${order.coupon})` : ''}</span>
                  <span>-{formatINR(order.discount)}</span>
                </div>
              ) : null}
              <div className="bill-total">
                <span>Total {isCod ? 'to pay in cash' : 'paid'}</span>
                <strong>{formatINR(order.total)}</strong>
              </div>
            </div>
          </div>
        </div>

        <aside className="success-side">
          <div className="success-info-card">
            <h3>Delivering to</h3>
            <div className="success-address">
              <span className="track-address-icon">
                <Home size={17} />
              </span>
              <div>
                <strong>{order.destination.label}</strong>
                <span>
                  {order.destination.line1}, {order.destination.area}, {order.destination.city} —{' '}
                  {order.destination.pincode}
                </span>
              </div>
            </div>
          </div>

          <div className="success-info-card">
            <h3>Payment</h3>
            <div className="success-payment-row">
              <span>
                <strong>{order.paymentDetail ?? (isCod ? 'Cash on delivery' : 'Paid online')}</strong>
                <small>{order.paymentStatus === 'paid' ? 'Payment received' : 'Pay on delivery'}</small>
              </span>
              <span className={`pay-status ${order.paymentStatus === 'paid' ? 'is-paid' : 'is-pending'}`}>
                {order.paymentStatus === 'paid' ? 'Paid' : 'Due'}
              </span>
            </div>
          </div>

          <div className="success-actions">
            <button type="button" className="btn btn--primary btn--block btn--lg" onClick={openTracking}>
              <Navigation size={17} />
              Track live order
              <ArrowRight size={16} />
            </button>
            <Link to="/orders" className="btn btn--ghost btn--block">
              View my orders
            </Link>
            <Link to="/restaurants" className="btn btn--ghost btn--block">
              Keep exploring
            </Link>
          </div>
        </aside>
      </div>
    </div>
  );
}
