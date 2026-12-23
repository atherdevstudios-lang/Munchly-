import { Bike, Check, Compass, Heart, Home, Radar, ReceiptText } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { useApp } from '../context/AppContext';

const tabs = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/restaurants', label: 'Explore', icon: Compass, end: false },
  { to: '/favorites', label: 'Favourites', icon: Heart, end: false },
  { to: '/orders', label: 'Orders', icon: ReceiptText, end: false },
];

export default function BottomNav() {
  const { liveOrder, openTracking } = useApp();
  const isLive = Boolean(liveOrder && liveOrder.status !== 'delivered');
  const isDelivered = Boolean(liveOrder && liveOrder.status === 'delivered');
  const trackLabel = isDelivered
    ? 'Delivered'
    : isLive
      ? liveOrder && liveOrder.etaMinutes > 0
        ? `${liveOrder.etaMinutes} min`
        : 'Live'
      : 'Track';

  const tabClass = ({ isActive }: { isActive: boolean }) => `bn-item ${isActive ? 'is-active' : ''}`;

  return (
    <nav className="bottom-nav" aria-label="Mobile navigation">
      <NavLink to={tabs[0].to} end={tabs[0].end} className={tabClass}>
        <Home size={21} strokeWidth={2.1} />
        <span>{tabs[0].label}</span>
      </NavLink>
      <NavLink to={tabs[1].to} end={tabs[1].end} className={tabClass}>
        <Compass size={21} strokeWidth={2.1} />
        <span>{tabs[1].label}</span>
      </NavLink>

      <button
        type="button"
        className={`bn-track ${isLive ? 'is-live' : ''} ${isDelivered ? 'is-done' : ''}`}
        onClick={openTracking}
        aria-label={isLive ? `Track live order, arriving in ${liveOrder?.etaMinutes ?? 0} minutes` : 'Track live order'}
      >
        <span className="bn-track-circle">
          {isDelivered ? (
            <Check size={27} strokeWidth={2.8} />
          ) : isLive ? (
            <Bike size={27} strokeWidth={2.3} />
          ) : (
            <Radar size={26} strokeWidth={2.2} />
          )}
          {isLive ? <span className="bn-track-pulse" /> : null}
        </span>
        <span className="bn-track-label">{trackLabel}</span>
      </button>

      <NavLink to={tabs[2].to} end={tabs[2].end} className={tabClass}>
        <Heart size={21} strokeWidth={2.1} />
        <span>{tabs[2].label}</span>
      </NavLink>
      <NavLink to={tabs[3].to} end={tabs[3].end} className={tabClass}>
        <ReceiptText size={21} strokeWidth={2.1} />
        <span>{tabs[3].label}</span>
      </NavLink>
    </nav>
  );
}
