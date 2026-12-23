import {
  Check,
  ChevronRight,
  Clock,
  Home,
  MapPin,
  Phone,
  Radar,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { STATUS_META, STATUS_STEPS, formatClock, formatCoords, formatINR, initials, statusStepIndex } from '../lib/format';
import type { Order } from '../types';
import LiveMap from './LiveMap';

function headlineFor(status: string): string {
  switch (status) {
    case 'confirmed':
      return 'Order confirmed';
    case 'preparing':
      return 'Freshly being prepared';
    case 'picked_up':
      return 'Rider picked up your order';
    case 'on_the_way':
      return 'Rider is on the way';
    default:
      return 'Delivered';
  }
}

export default function TrackSheet() {
  const { trackingOpen, closeTracking, liveOrder, trackedOrderId, trackOrder, notify, user } = useApp();
  const [demoLoading, setDemoLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!trackingOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeTracking();
    };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [trackingOpen, closeTracking]);

  if (!trackingOpen) return null;

  const startDemo = async () => {
    setError(null);
    setDemoLoading(true);
    try {
      const data = await api.post<{ order: Order }>('/api/orders/demo');
      trackOrder(data.order.id);
      notify('Demo order placed. Your rider is on the way!');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not start the demo delivery.';
      setError(message);
      notify(message, 'error');
    } finally {
      setDemoLoading(false);
    }
  };

  const delivered = liveOrder?.status === 'delivered';
  const currentStep = liveOrder ? statusStepIndex(liveOrder.status) : 0;

  return (
    <div
      className="sheet-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) closeTracking();
      }}
    >
      <section className="track-sheet" role="dialog" aria-modal="true" aria-label="Live rider tracking">
        <div className="sheet-grab" aria-hidden="true">
          <span />
        </div>
        <div className="sheet-topbar">
          <div>
            <span className="sheet-eyebrow">
              <Radar size={15} />
              Rider tracker
            </span>
            {liveOrder ? <span className="sheet-order-id">Order #{liveOrder.id.slice(-6).toUpperCase()}</span> : null}
          </div>
          <button type="button" className="sheet-close" onClick={closeTracking} aria-label="Close live tracking">
            <X size={20} />
          </button>
        </div>

        <div className="sheet-body">
          {!liveOrder && trackedOrderId ? (
            <div className="track-state">
              <div className="radar-loader" aria-hidden="true">
                <Radar size={34} />
              </div>
              <h2>Connecting to your rider…</h2>
              <p>We are opening a live location stream for this order. This takes a moment.</p>
            </div>
          ) : null}

          {!liveOrder && !trackedOrderId ? (
            <div className="track-state track-state--empty">
              <div className="empty-art">
                <span className="empty-art-pin">
                  <MapPin size={30} />
                </span>
                <span className="empty-art-path" />
                <span className="empty-art-rider">🛵</span>
              </div>
              <h2>No live order right now</h2>
              <p>
                Place an order and press this button to watch your rider move on the map in real time. Want to see it
                now? Start a demo delivery.
              </p>
              {error ? <p className="form-error">{error}</p> : null}
              <div className="track-state-actions">
                <button type="button" className="btn btn--primary" onClick={() => void startDemo()} disabled={demoLoading}>
                  {demoLoading ? <span className="spinner spinner--light" /> : <Sparkles size={17} />}
                  {demoLoading ? 'Finding a rider…' : 'Start a demo delivery'}
                </button>
                <Link to="/restaurants" className="btn btn--ghost" onClick={closeTracking}>
                  Browse restaurants
                  <ChevronRight size={16} />
                </Link>
              </div>
              {user ? (
                <p className="track-state-note">
                  Your real orders appear here automatically with live updates from the rider&apos;s phone.
                </p>
              ) : (
                <p className="track-state-note">Sign in at checkout to place a real order with live tracking.</p>
              )}
            </div>
          ) : null}

          {liveOrder && delivered ? (
            <>
              <div className="delivered-banner">
                <span className="delivered-check">
                  <Check size={26} strokeWidth={3} />
                </span>
                <div>
                  <h2>Delivered. Enjoy your meal!</h2>
                  <p>
                    From {liveOrder.restaurantName} · {liveOrder.items.reduce((n, item) => n + item.qty, 0)} items ·{' '}
                    {formatINR(liveOrder.total)}
                  </p>
                </div>
              </div>
              <LiveMap
                pickup={{ lat: liveOrder.restaurant.lat, lng: liveOrder.restaurant.lng }}
                rider={{ lat: liveOrder.rider.lat, lng: liveOrder.rider.lng }}
                destination={{ lat: liveOrder.destination.lat, lng: liveOrder.destination.lng }}
                delivered
              />
              <div className="track-address">
                <span className="track-address-icon">
                  <Home size={18} />
                </span>
                <div>
                  <strong>Delivered to {liveOrder.destination.label}</strong>
                  <span>
                    {liveOrder.destination.line1}, {liveOrder.destination.area}, {liveOrder.destination.city}{' '}
                    {liveOrder.destination.pincode}
                  </span>
                </div>
              </div>
              <div className="delivered-actions">
                {liveOrder.isDemo ? (
                  <button type="button" className="btn btn--primary" onClick={() => void startDemo()} disabled={demoLoading}>
                    {demoLoading ? <span className="spinner spinner--light" /> : <RefreshCw size={16} />}
                    {demoLoading ? 'Finding a rider…' : 'Start another demo delivery'}
                  </button>
                ) : (
                  <Link to="/orders" className="btn btn--primary" onClick={closeTracking}>
                    View all orders
                  </Link>
                )}
                <Link to="/restaurants" className="btn btn--ghost" onClick={closeTracking}>
                  Order something else
                </Link>
              </div>
            </>
          ) : null}

          {liveOrder && !delivered ? (
            <>
              <div className="track-head">
                <div>
                  <span className="live-chip">
                    <span className="pulse-dot" />
                    LIVE
                  </span>
                  <h2>{headlineFor(liveOrder.status)}</h2>
                  <p>{STATUS_META[liveOrder.status].description}</p>
                </div>
                {liveOrder.etaMinutes > 0 ? (
                  <div className="eta-badge">
                    <span>{liveOrder.etaMinutes}</span>
                    <small>min away</small>
                  </div>
                ) : null}
              </div>

              <LiveMap
                pickup={{ lat: liveOrder.restaurant.lat, lng: liveOrder.restaurant.lng }}
                rider={{ lat: liveOrder.rider.lat, lng: liveOrder.rider.lng }}
                destination={{ lat: liveOrder.destination.lat, lng: liveOrder.destination.lng }}
              />

              <div className="track-progress">
                <div className="track-progress-bar">
                  <span style={{ width: `${Math.max(4, Math.min(100, liveOrder.progress))}%` }} />
                </div>
                <div className="track-progress-labels">
                  <span>{liveOrder.restaurantName}</span>
                  <span>{Math.round(liveOrder.progress)}% of the ride done</span>
                </div>
              </div>

              <div className="coords-row">
                <span className="coords-label">
                  <MapPin size={14} />
                  Live location: <strong>{formatCoords(liveOrder.rider.lat, liveOrder.rider.lng)}</strong>
                </span>
                <span className="coords-updated">
                  <Clock size={12} /> {formatClock(liveOrder.updatedAt)}
                </span>
              </div>

              <div className="rider-card">
                <span className="rider-avatar">{initials(liveOrder.rider.name)}</span>
                <div className="rider-info">
                  <strong>{liveOrder.rider.name}</strong>
                  <span>Your delivery partner · 4.8 ★</span>
                </div>
                <a
                  href={`tel:${liveOrder.rider.phone.replace(/\s+/g, '')}`}
                  className="rider-call"
                  aria-label={`Call rider ${liveOrder.rider.name}`}
                >
                  <Phone size={18} />
                </a>
              </div>

              <ol className="status-steps" aria-label="Order progress">
                {STATUS_STEPS.map((step, index) => {
                  const state = index < currentStep ? 'done' : index === currentStep ? 'current' : 'upcoming';
                  return (
                    <li key={step} className={`status-step is-${state}`}>
                      <span className="status-step-dot">{state === 'done' ? <Check size={12} strokeWidth={3} /> : null}</span>
                      <span>{STATUS_META[step].short}</span>
                    </li>
                  );
                })}
              </ol>

              <div className="track-address">
                <span className="track-address-icon">
                  <Home size={18} />
                </span>
                <div>
                  <strong>Delivering to {liveOrder.destination.label}</strong>
                  <span>
                    {liveOrder.destination.line1}, {liveOrder.destination.area}, {liveOrder.destination.city}{' '}
                    {liveOrder.destination.pincode}
                  </span>
                </div>
              </div>

              <div className="track-actions">
                <a href={`tel:${liveOrder.rider.phone.replace(/\s+/g, '')}`} className="btn btn--dark">
                  <Phone size={16} />
                  Call rider
                </a>
                <Link to="/orders" className="btn btn--ghost" onClick={closeTracking}>
                  Order details
                  <ChevronRight size={16} />
                </Link>
              </div>

              <p className="track-source-note">
                {liveOrder.isDemo
                  ? 'Demo delivery: the rider location updates every few seconds.'
                  : "Live updates stream from your rider's phone as the delivery moves."}
              </p>
            </>
          ) : null}
        </div>
      </section>
    </div>
  );
}
