import {
  ArrowRight,
  Bike,
  Briefcase,
  CalendarDays,
  Heart,
  Home,
  LogOut,
  MapPin,
  Navigation,
  ReceiptText,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  UserRound,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import SocialButtons from '../components/SocialButtons';
import { useApp } from '../context/AppContext';
import { initials, providerLabel } from '../lib/format';
import type { Address } from '../types';

function addressIcon(label: string) {
  if (label === 'Home') return Home;
  if (label === 'Work') return Briefcase;
  return MapPin;
}

export default function Profile() {
  const {
    user,
    authLoading,
    favorites,
    addresses,
    orders,
    removeAddress,
    signOut,
    notify,
    openTracking,
  } = useApp();
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);

  if (authLoading) {
    return (
      <div className="container profile-page">
        <div className="checkout-loading">
          <span className="spinner spinner--dark" />
          Loading your profile…
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="container profile-page">
        <div className="page-heading">
          <div>
            <span className="eyebrow">Your corner of Munchly</span>
            <h1>Your profile</h1>
          </div>
        </div>
        <div className="signin-gate">
          <span className="gate-icon">
            <UserRound size={26} />
          </span>
          <h2>Sign in to make Munchly yours</h2>
          <p>Save favourites, keep addresses ready and track every order from one place.</p>
          <SocialButtons />
        </div>
      </div>
    );
  }

  const handleSignOut = async () => {
    setSigningOut(true);
    await signOut();
    setSigningOut(false);
    navigate('/');
  };

  const handleDeleteAddress = async (address: Address) => {
    try {
      await removeAddress(address.id);
      notify('Address removed.', 'info');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not remove the address.', 'error');
    }
  };

  const memberSince = new Date(user.createdAt).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  const provider = providerLabel(user.provider);

  return (
    <div className="container profile-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">Your corner of Munchly</span>
          <h1>Your profile</h1>
          <p>Everything about your account, addresses and food favourites.</p>
        </div>
      </div>

      <div className="profile-layout">
        <div className="profile-main">
          <section className="profile-card">
            <div className="profile-head">
              <span className="profile-avatar">
                {user.avatar ? <img src={user.avatar} alt="" referrerPolicy="no-referrer" /> : <span>{initials(user.name)}</span>}
              </span>
              <div className="profile-identity">
                <span className="provider-pill">
                  <ShieldCheck size={13} />
                  Signed in with {provider}
                </span>
                <h2>{user.name}</h2>
                <p>{user.email}</p>
                {user.phone ? <p className="profile-phone">+91 {user.phone.replace(/\D/g, '').slice(-10)}</p> : null}
              </div>
            </div>
            <div className="profile-stats">
              <Link to="/orders" className="profile-stat">
                <span className="stat-icon stat-icon--orange">
                  <ReceiptText size={18} />
                </span>
                <strong>{orders.length}</strong>
                <small>Order{orders.length === 1 ? '' : 's'}</small>
              </Link>
              <Link to="/favorites" className="profile-stat">
                <span className="stat-icon stat-icon--rose">
                  <Heart size={18} />
                </span>
                <strong>{favorites.length}</strong>
                <small>Favourite{favorites.length === 1 ? '' : 's'}</small>
              </Link>
              <div className="profile-stat">
                <span className="stat-icon stat-icon--green">
                  <Home size={18} />
                </span>
                <strong>{addresses.length}</strong>
                <small>Address{addresses.length === 1 ? '' : 'es'}</small>
              </div>
              <div className="profile-stat">
                <span className="stat-icon stat-icon--blue">
                  <CalendarDays size={18} />
                </span>
                <strong className="profile-stat-text">{memberSince.split(' ')[0]}</strong>
                <small>{memberSince.split(' ')[1]}</small>
              </div>
            </div>
          </section>

          <section className="profile-section">
            <div className="profile-section-head">
              <div>
                <h2>Saved addresses</h2>
                <p>Pick one at checkout for a faster order.</p>
              </div>
              <Link to="/cart" className="text-link">
                Go to cart
                <ArrowRight size={14} />
              </Link>
            </div>
            {addresses.length === 0 ? (
              <div className="profile-empty-note">
                <MapPin size={18} />
                <span>No addresses saved yet. You can add one during checkout.</span>
              </div>
            ) : (
              <div className="profile-address-list">
                {addresses.map((address) => {
                  const Icon = addressIcon(address.label);
                  return (
                    <div className="profile-address" key={address.id}>
                      <span className="profile-address-icon">
                        <Icon size={17} />
                      </span>
                      <div>
                        <strong>
                          {address.label}
                          {address.isDefault ? <em>Default</em> : null}
                        </strong>
                        <span>
                          {address.line1}, {address.area}, {address.city} — {address.pincode}
                        </span>
                        <small>
                          {address.name} · {address.phone}
                        </small>
                      </div>
                      <button
                        type="button"
                        className="address-delete"
                        onClick={() => void handleDeleteAddress(address)}
                        aria-label={`Delete ${address.label} address`}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="rider-cta-card">
            <span className="rider-cta-icon">
              <Bike size={26} />
            </span>
            <div>
              <span className="eyebrow eyebrow--light">For delivery partners</span>
              <h2>Rider console</h2>
              <p>
                Step into the rider&apos;s seat. Send live GPS updates from this phone and watch them appear on the
                customer&apos;s map instantly.
              </p>
            </div>
            <Link to="/rider" className="btn btn--light">
              Open rider console
              <ArrowRight size={16} />
            </Link>
          </section>
        </div>

        <aside className="profile-side">
          <section className="profile-side-card account-card">
            <h3>Account</h3>
            <div className="account-row">
              <span className="account-icon">
                <ShieldCheck size={17} />
              </span>
              <div>
                <strong>{provider} sign-in</strong>
                <small>{user.email}</small>
              </div>
            </div>
            <p className="account-note">
              You are securely signed in with {provider}. Munchly never sees or stores your {provider} password.
            </p>
            <button type="button" className="btn btn--ghost btn--block signout-btn" onClick={() => void handleSignOut()} disabled={signingOut}>
              {signingOut ? <span className="spinner spinner--dark" /> : <LogOut size={16} />}
              {signingOut ? 'Signing out…' : 'Sign out'}
            </button>
          </section>

          <section className="profile-side-card">
            <h3>Quick links</h3>
            <div className="quick-links">
              <Link to="/orders">
                <span>
                  <ReceiptText size={17} />
                  Your orders
                </span>
                <ArrowRight size={15} />
              </Link>
              <Link to="/favorites">
                <span>
                  <Heart size={17} />
                  Favourites
                </span>
                <ArrowRight size={15} />
              </Link>
              <Link to="/cart">
                <span>
                  <ShoppingBag size={17} />
                  Your cart
                </span>
                <ArrowRight size={15} />
              </Link>
              <button type="button" onClick={openTracking}>
                <span>
                  <Navigation size={17} />
                  Track live order
                </span>
                <ArrowRight size={15} />
              </button>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
