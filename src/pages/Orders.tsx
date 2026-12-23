import {
  ArrowRight,
  Bike,
  Check,
  Clock,
  Heart,
  MapPin,
  Navigation,
  ReceiptText,
  RotateCcw,
  ShoppingBag,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import SocialButtons from '../components/SocialButtons';
import { useApp } from '../context/AppContext';
import {
  STATUS_META,
  formatINR,
  formatOrderDate,
  paymentLabel,
  statusStepIndex,
} from '../lib/format';
import type { Order } from '../types';

export default function Orders() {
  const { user, orders, liveOrder, openTracking, trackOrder, reorder } = useApp();
  const navigate = useNavigate();

  const activeOrder = orders.find((order) => order.status !== 'delivered') ?? null;
  const pastOrders = orders.filter((order) => order.id !== activeOrder?.id);
  const activeLive = activeOrder && liveOrder?.id === activeOrder.id ? liveOrder : null;
  const activeStatus = activeLive?.status ?? activeOrder?.status ?? 'confirmed';
  const activeEta = activeLive?.etaMinutes ?? activeOrder?.etaMinutes ?? 0;
  const activeProgress = activeLive?.progress ?? activeOrder?.progress ?? 0;

  const handleReorder = (order: Order) => {
    const result = reorder(order);
    if (result === 'added') navigate('/cart');
  };

  const viewRoute = (order: Order) => {
    if (liveOrder?.id !== order.id) trackOrder(order.id);
    openTracking();
  };

  if (!user) {
    return (
      <div className="container orders-page">
        <div className="page-heading">
          <div>
            <span className="eyebrow">Your cravings, remembered</span>
            <h1>Your orders</h1>
          </div>
        </div>
        <div className="signin-gate orders-gate">
          <span className="gate-icon">
            <ReceiptText size={26} />
          </span>
          <h2>Sign in to see your past orders</h2>
          <p>Reorder your favourites in one tap and keep every live delivery in one place.</p>
          <SocialButtons />
        </div>

        {liveOrder ? (
          <div className="active-order-card active-order-card--demo">
            <div className="active-order-top">
              <span className={`live-chip ${liveOrder.status === 'delivered' ? 'live-chip--done' : ''}`}>
                {liveOrder.status === 'delivered' ? <Check size={13} /> : <span className="pulse-dot" />}
                {liveOrder.status === 'delivered' ? 'DELIVERED' : 'LIVE DEMO'}
              </span>
              <span className="active-order-id">Order #{liveOrder.id.slice(-6).toUpperCase()}</span>
            </div>
            <div className="active-order-main">
              <div>
                <h2>{liveOrder.restaurantName}</h2>
                <p>
                  {liveOrder.status === 'delivered'
                    ? 'Your demo delivery is complete.'
                    : `${STATUS_META[liveOrder.status].label} · arriving in about ${liveOrder.etaMinutes} min`}
                </p>
              </div>
              <div className="active-eta">
                <strong>{liveOrder.status === 'delivered' ? '✓' : liveOrder.etaMinutes}</strong>
                <span>{liveOrder.status === 'delivered' ? 'Done' : 'min'}</span>
              </div>
            </div>
            <div className="active-progress">
              <span style={{ width: `${Math.max(4, Math.min(100, liveOrder.progress))}%` }} />
            </div>
            <div className="active-order-foot">
              <span>
                <MapPin size={15} /> {liveOrder.destination.line1}, {liveOrder.destination.area}
              </span>
              <button type="button" className="btn btn--light" onClick={openTracking}>
                <Navigation size={16} />
                View live map
              </button>
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="container orders-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">From kitchen to doorstep</span>
          <h1>Your orders</h1>
          <p>Track live deliveries, revisit past meals and reorder your favourites.</p>
        </div>
        <Link to="/restaurants" className="btn btn--ghost btn--sm">
          <ShoppingBag size={15} />
          Order something new
        </Link>
      </div>

      {activeOrder ? (
        <section className="active-order-card" aria-label="Active order">
          <div className="active-order-top">
            <span className="live-chip">
              <span className="pulse-dot" />
              LIVE ORDER
            </span>
            <span className="active-order-id">
              Order #{activeOrder.id.slice(-6).toUpperCase()} · {formatOrderDate(activeOrder.createdAt)}
            </span>
          </div>
          <div className="active-order-main">
            <div>
              <h2>{activeOrder.restaurantName}</h2>
              <p>
                {STATUS_META[activeStatus].description} · {activeOrder.items.reduce((n, item) => n + item.qty, 0)} items
              </p>
            </div>
            <div className="active-eta">
              <strong>{activeEta}</strong>
              <span>min away</span>
            </div>
          </div>
          <div className="active-progress">
            <span style={{ width: `${Math.max(4, Math.min(100, activeProgress))}%` }} />
          </div>
          <div className="active-order-steps">
            {['Confirmed', 'Preparing', 'Picked up', 'On the way', 'Delivered'].map((label, index) => {
              const current = statusStepIndex(activeStatus);
              const state = index < current ? 'done' : index === current ? 'current' : 'upcoming';
              return (
                <span key={label} className={`active-step is-${state}`}>
                  <span className="active-step-dot">{index < current ? <Check size={10} strokeWidth={3} /> : null}</span>
                  {label}
                </span>
              );
            })}
          </div>
          <div className="active-order-foot">
            <span>
              <Bike size={16} /> {activeLive?.rider.name ?? activeOrder.riderName} is your delivery partner
            </span>
            <button type="button" className="btn btn--light" onClick={openTracking}>
              <Navigation size={16} />
              Track live rider
              <ArrowRight size={15} />
            </button>
          </div>
        </section>
      ) : null}

      {orders.length === 0 ? (
        <div className="empty-panel orders-empty">
          <span className="empty-panel-icon">
            <ReceiptText size={28} />
          </span>
          <h3>No orders yet. Your first feast is waiting.</h3>
          <p>Browse kitchens, add something delicious to your cart and we will bring it right to your door.</p>
          <div className="empty-actions">
            <Link to="/restaurants" className="btn btn--primary">
              Explore restaurants
              <ArrowRight size={16} />
            </Link>
            <button type="button" className="btn btn--ghost" onClick={openTracking}>
              <Navigation size={15} />
              Try live demo tracking
            </button>
          </div>
        </div>
      ) : null}

      {pastOrders.length > 0 ? (
        <section className="order-history" aria-label="Order history">
          <div className="section-head section-head--tight">
            <div>
              <span className="eyebrow">{activeOrder ? 'Past orders' : 'Order history'}</span>
              <h2>{activeOrder ? 'Your earlier cravings' : 'All your orders'}</h2>
            </div>
            <span className="order-count-pill">{pastOrders.length} order{pastOrders.length === 1 ? '' : 's'}</span>
          </div>

          <div className="order-list">
            {pastOrders.map((order) => {
              const delivered = order.status === 'delivered';
              const itemSummary = order.items
                .map((item) => `${item.qty} × ${item.name}`)
                .slice(0, 3)
                .join(', ');
              const extraItems = order.items.length > 3 ? ` +${order.items.length - 3} more` : '';
              return (
                <article className="order-card" key={order.id}>
                  <div className="order-card-main">
                    <div className="order-rest">
                      <span className="order-rest-thumb">
                        <img src={order.restaurantImage ?? order.items[0]?.image ?? '/images/dosa.png'} alt="" />
                      </span>
                      <div>
                        <div className="order-title-row">
                          <h3>{order.restaurantName}</h3>
                          <span className={`status-badge status-badge--${order.status}`}>{STATUS_META[order.status].short}</span>
                        </div>
                        <p className="order-date">
                          <Clock size={13} />
                          {formatOrderDate(order.createdAt)} · Order #{order.id.slice(-6).toUpperCase()}
                        </p>
                      </div>
                    </div>
                    <p className="order-items-summary">
                      {itemSummary}
                      {extraItems}
                    </p>
                    <div className="order-meta-row">
                      <span className="order-total">{formatINR(order.total)}</span>
                      <span className="order-pay">
                        {paymentLabel(order.paymentMethod)} ·{' '}
                        {order.paymentStatus === 'paid' ? 'Paid' : 'Pay on delivery'}
                      </span>
                      {order.discount > 0 ? <span className="order-saved">Saved {formatINR(order.discount)}</span> : null}
                    </div>
                  </div>
                  <div className="order-card-actions">
                    <button type="button" className="btn btn--primary btn--sm" onClick={() => handleReorder(order)}>
                      <RotateCcw size={15} />
                      Reorder
                    </button>
                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => viewRoute(order)}>
                      <Navigation size={15} />
                      {delivered ? 'View route' : 'Track live'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ) : null}

      {activeOrder && pastOrders.length === 0 ? (
        <div className="orders-tip">
          <Heart size={17} />
          <span>While you wait, explore more kitchens and save new favourites for next time.</span>
          <Link to="/restaurants" className="text-link">
            Explore
            <ArrowRight size={14} />
          </Link>
        </div>
      ) : null}
    </div>
  );
}
