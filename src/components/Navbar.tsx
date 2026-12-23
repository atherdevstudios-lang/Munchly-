import { MapPin, ShoppingBag } from 'lucide-react';
import { Link, NavLink } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { formatINR, initials } from '../lib/format';
import Logo from './Logo';

export default function Navbar() {
  const { user, cartCount, cartSubtotal, openAuth, authLoading } = useApp();

  return (
    <header className="navbar">
      <div className="container nav-inner">
        <Logo />

        <div className="nav-location" aria-label="Current delivery location">
          <span className="nav-location-icon">
            <MapPin size={17} strokeWidth={2.4} />
          </span>
          <span>
            <small>Delivering to</small>
            <strong>Indiranagar, Bengaluru</strong>
          </span>
        </div>

        <nav className="nav-links" aria-label="Primary">
          <NavLink to="/" end className={({ isActive }) => (isActive ? 'is-active' : '')}>
            Home
          </NavLink>
          <NavLink to="/restaurants" className={({ isActive }) => (isActive ? 'is-active' : '')}>
            Restaurants
          </NavLink>
          <NavLink to="/favorites" className={({ isActive }) => (isActive ? 'is-active' : '')}>
            Favourites
          </NavLink>
          <NavLink to="/orders" className={({ isActive }) => (isActive ? 'is-active' : '')}>
            Orders
          </NavLink>
        </nav>

        <div className="nav-actions">
          <Link to="/cart" className="nav-cart" aria-label={`Cart, ${cartCount} items`}>
            <ShoppingBag size={18} strokeWidth={2.3} />
            <span className="nav-cart-text">
              <small>Your cart</small>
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
              Sign in
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
