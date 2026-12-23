import { Sparkles } from 'lucide-react';
import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import AuthModal from './AuthModal';
import BottomNav from './BottomNav';
import CartConflictModal from './CartConflictModal';
import Navbar from './Navbar';
import Toast from './Toast';
import TrackSheet from './TrackSheet';
import { DesktopTrackButton, Footer } from './TrackButtons';

export default function Layout() {
  const location = useLocation();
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
            <span>
              Get <strong>50% OFF up to ₹100</strong> on your feast with code <strong>WELCOME50</strong>
            </span>
            <span className="top-banner-sep">·</span>
            <span className="top-banner-extra">Free delivery above ₹499</span>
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
