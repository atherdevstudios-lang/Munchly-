import { Check, ChevronRight, Navigation } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { useUI } from '../context/UIContext';
import Logo from './Logo';

export function DesktopTrackButton() {
  const { liveOrder, trackedOrderId, openTracking } = useApp();
  const isLive = Boolean(liveOrder && liveOrder.status !== 'delivered');
  const isDelivered = Boolean(liveOrder && liveOrder.status === 'delivered');
  const loading = Boolean(trackedOrderId && !liveOrder);

  let label = 'Track live delivery';
  if (isDelivered) label = 'Order delivered · View route';
  else if (isLive && liveOrder) {
    label = liveOrder.etaMinutes > 0 ? `Live · Rider arriving in ${liveOrder.etaMinutes} min` : 'Live · Rider arriving now';
  } else if (loading) label = 'Connecting to your rider…';

  return (
    <button
      type="button"
      className={`desktop-track ${isLive ? 'is-live' : ''} ${isDelivered ? 'is-done' : ''}`}
      onClick={openTracking}
      aria-label={label}
    >
      <span className={`dt-icon ${isLive ? 'is-live' : ''}`}>
        {isDelivered ? <Check size={16} strokeWidth={2.8} /> : <Navigation size={16} strokeWidth={2.4} />}
      </span>
      <span className="dt-label">{label}</span>
      {isLive ? (
        <span className="dt-live-tag">
          <span className="pulse-dot" />
          LIVE
        </span>
      ) : null}
      <ChevronRight size={16} strokeWidth={2.4} />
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
