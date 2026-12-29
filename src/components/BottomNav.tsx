import { Compass, Heart, Home, MessageSquare, ReceiptText } from 'lucide-react';
import { NavLink } from 'react-router-dom';

const tabs = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/restaurants', label: 'Explore', icon: Compass, end: false },
  { to: '/reviews', label: 'Reviews', icon: MessageSquare, end: false },
  { to: '/favorites', label: 'Favourites', icon: Heart, end: false },
  { to: '/orders', label: 'Orders', icon: ReceiptText, end: false },
];

export default function BottomNav() {
  return (
    <nav className="bottom-nav" aria-label="Mobile navigation">
      {tabs.map((tab) => {
        const Icon = tab.icon;
        return (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={tab.end}
            className={({ isActive }) => `bn-item ${isActive ? 'is-active' : ''}`}
          >
            <Icon size={21} strokeWidth={2.1} />
            <span>{tab.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );
}
