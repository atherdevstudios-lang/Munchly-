import { ShieldCheck, X } from 'lucide-react';
import { useEffect } from 'react';
import { useApp } from '../context/AppContext';
import Logo from './Logo';
import SocialButtons from './SocialButtons';

export default function AuthModal() {
  const { authModal, closeAuth } = useApp();

  useEffect(() => {
    if (!authModal.open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeAuth();
    };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [authModal.open, closeAuth]);

  if (!authModal.open) return null;

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) closeAuth();
      }}
    >
      <div className="modal-card auth-modal" role="dialog" aria-modal="true" aria-labelledby="auth-modal-title">
        <button type="button" className="modal-close" onClick={closeAuth} aria-label="Close sign-in dialog">
          <X size={19} />
        </button>
        <div className="auth-modal-art">
          <span className="auth-art-badge">One tap away</span>
          <div className="auth-art-plate">
            <img src="/images/biryani.jpg" alt="" />
          </div>
          <div className="auth-art-note">
            <strong>4.7 ★</strong>
            <span>Loved by 10k+ foodies</span>
          </div>
        </div>
        <div className="auth-modal-body">
          <Logo />
          <h2 id="auth-modal-title">Good food is one tap away.</h2>
          <p className="auth-sub">
            {authModal.message ?? 'Sign in to save favourites, track live orders and check out faster.'}
          </p>
          <SocialButtons />
          <div className="auth-divider">
            <span>or</span>
          </div>
          <button type="button" className="btn btn--ghost btn--block" onClick={closeAuth}>
            Continue browsing as guest
          </button>
          <p className="auth-trust">
            <ShieldCheck size={14} />
            No passwords to remember. We never post on your behalf.
          </p>
        </div>
      </div>
    </div>
  );
}
