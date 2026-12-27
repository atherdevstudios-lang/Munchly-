import { Sparkles } from 'lucide-react';
import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import AuthModal from './AuthModal';
import BottomNav from './BottomNav';
import CartConflictModal from './CartConflictModal';
import Navbar from './Navbar';
import Toast from './Toast';
import TrackSheet from './TrackSheet';
import { useUI } from '../context/UIContext';
import { DesktopTrackButton, Footer } from './TrackButtons';

export default function Layout() {
  const location = useLocation();
  const { t } = useUI();
  const isRider = location.pathname.startsWith('/rider');
  const showDesktopTrack =
    !isRider && !location.pathname.startsWith('/checkout') && !location.pathname.startsWith('/order-success');

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [location.pathname]);

  return (
    <div className={`app-shell ${isRider ? 'app-shell--rider' : ''}`}>
      {!isRider ? (
        <div className="top-banner">
          <div className="container top-banner-inner">
            <Sparkles size={14} />
            <span>{t('banner.text')}</span>
            <span className="top-banner-sep">·</span>
            <span className="top-banner-extra">{t('banner.extra')}</span>
          </div>
        </div>
      ) : null}

      <Navbar />

      <main className="main-area">
        <Outlet />
      </main>

      {!isRider ? (
        <>
          <Footer />
          <BottomNav />
          {showDesktopTrack ? <DesktopTrackButton /> : null}
        </>
      ) : null}

      <AuthModal />
      <CartConflictModal />
      <TrackSheet />
      <Toast />
    </div>
  );
}
