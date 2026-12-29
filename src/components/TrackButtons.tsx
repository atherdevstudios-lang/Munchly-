import { Check, Navigation } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { useUI } from '../context/UIContext';
import Logo from './Logo';

// Top-right delivery button. It stays in the navbar and shows the live order status.
export function TrackButton() {
  const { liveOrder, trackedOrderId, openTracking } = useApp();
  const isLive = Boolean(liveOrder && liveOrder.status !== 'delivered');
  const isDelivered = Boolean(liveOrder && liveOrder.status === 'delivered');
  const loading = Boolean(trackedOrderId && !liveOrder);

  let label = 'Track delivery';
  let short = 'Track';
  if (isDelivered) {
    label = 'Order delivered · View route';
    short = 'Delivered';
  } else if (isLive && liveOrder) {
    const eta = liveOrder.etaMinutes;
    label = eta > 0 ? `Live · Rider arriving in ${eta} min` : 'Live · Rider arriving now';
    short = eta > 0 ? `${eta} min` : 'Live';
  } else if (loading) {
    label = 'Connecting to your rider…';
    short = 'Live';
  }

  return (
    <button
      type="button"
      className={`track-btn ${isLive ? 'is-live' : ''} ${isDelivered ? 'is-done' : ''}`}
      onClick={openTracking}
      aria-label={label}
      title={label}
    >
      <span className={`track-btn-icon ${isLive ? 'is-live' : ''}`}>
        {isDelivered ? <Check size={15} strokeWidth={2.8} /> : <Navigation size={15} strokeWidth={2.4} />}
      </span>
      <span className="track-btn-text">{label}</span>
      <span className="track-btn-short">{short}</span>
      {isLive ? <span className="track-btn-ping" aria-hidden="true" /> : null}
    </button>
  );
}

export function Footer() {
  const { ui, t } = useUI();
  return (
    <footer className="footer">
      <div className="container footer-grid">
        <div className="footer-brand">
          <Logo light />
          <p>{t('footer.tagline')}</p>
          <span className="footer-city">{t('footer.city')}</span>
        </div>
        <div className="footer-col">
          <h4>Explore</h4>
          <Link to="/">Home</Link>
          <Link to="/restaurants">Restaurants</Link>
          <Link to="/reviews">Reviews</Link>
          <Link to="/favorites">Favourites</Link>
          <Link to="/orders">Your orders</Link>
        </div>
        <div className="footer-col">
          <h4>Your account</h4>
          <Link to="/profile">Profile</Link>
          <Link to="/cart">Cart</Link>
          <Link to="/checkout">Checkout</Link>
          <Link to="/rider">Rider console</Link>
        </div>
        <div className="footer-col footer-pay">
          <h4>Payment options</h4>
          <div className="pay-chips">
            <span>Paytm</span>
            <span>UPI</span>
            <span>Cards</span>
            <span>Cash on delivery</span>
          </div>
          <p className="footer-small">Payments run in secure test mode in this demo. No real money is charged.</p>
        </div>
      </div>
      <div className="container footer-bottom">
        <span>
          © {new Date().getFullYear()} {ui.brand.name}. {t('footer.copyright')}
        </span>
        <span>Live rider tracking · Social sign-in · Four ways to pay</span>
      </div>
    </footer>
  );
}
