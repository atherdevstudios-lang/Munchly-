import { MapPin, ShoppingBag } from 'lucide-react';
import { Link, NavLink } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { useUI } from '../context/UIContext';
import { formatINR, initials } from '../lib/format';
import Logo from './Logo';
import { TrackButton } from './TrackButtons';

export default function Navbar() {
  const { user, cartCount, cartSubtotal, openAuth, authLoading } = useApp();
  const { t } = useUI();

  return (
    <header className="navbar">
      <div className="container nav-inner">
        <Logo />

        <div className="nav-location" aria-label="Current delivery location">
          <span className="nav-location-icon">
            <MapPin size={17} strokeWidth={2.4} />
          </span>
          <span>
            <small>{t('nav.deliveringTo')}</small>
            <strong>{t('nav.location')}</strong>
          </span>
        </div>

        <nav className="nav-links" aria-label="Primary">
          <NavLink to="/" end className={({ isActive }) => (isActive ? 'is-active' : '')}>
            {t('nav.home')}
          </NavLink>
          <NavLink to="/restaurants" className={({ isActive }) => (isActive ? 'is-active' : '')}>
            {t('nav.restaurants')}
          </NavLink>
          <NavLink to="/reviews" className={({ isActive }) => (isActive ? 'is-active' : '')}>
            Reviews
          </NavLink>
          <NavLink to="/favorites" className={({ isActive }) => (isActive ? 'is-active' : '')}>
            {t('nav.favourites')}
          </NavLink>
          <NavLink to="/orders" className={({ isActive }) => (isActive ? 'is-active' : '')}>
            {t('nav.orders')}
          </NavLink>
        </nav>

        <div className="nav-actions">
          <TrackButton />
          <Link to="/cart" className="nav-cart" aria-label={`Cart, ${cartCount} items`}>
            <ShoppingBag size={18} strokeWidth={2.3} />
            <span className="nav-cart-text">
              <small>{t('nav.cartLabel')}</small>
              <strong>{cartCount > 0 ? `${cartCount} item${cartCount > 1 ? 's' : ''} · ${formatINR(cartSubtotal)}` : 'Empty'}</strong>
            </span>
            {cartCount > 0 ? <span className="nav-cart-badge">{cartCount}</span> : null}
          </Link>

          {authLoading ? (
            <span className="avatar-skeleton" aria-hidden="true" />
          ) : user ? (
            <Link to="/profile" className="avatar-btn" aria-label={`Open ${user.name}'s profile`} title="Your profile">
              {user.avatar ? (
                <img src={user.avatar} alt="" referrerPolicy="no-referrer" />
              ) : (
                <span>{initials(user.name)}</span>
              )}
            </Link>
          ) : (
            <button type="button" className="btn btn--dark btn--sm nav-signin" onClick={() => openAuth()}>
              {t('btn.signIn')}
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
