import { ShoppingBag, X } from 'lucide-react';
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';

export default function CartConflictModal() {
  const { pendingCart, cart, resolvePendingCart } = useApp();
  const navigate = useNavigate();

  useEffect(() => {
    if (!pendingCart) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') resolvePendingCart(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [pendingCart, resolvePendingCart]);

  if (!pendingCart) return null;

  const handleReplace = () => {
    const goToCart = pendingCart.goToCart;
    resolvePendingCart(true);
    if (goToCart) navigate('/cart');
  };

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) resolvePendingCart(false);
      }}
    >
      <div className="modal-card conflict-modal" role="dialog" aria-modal="true" aria-labelledby="conflict-title">
        <button type="button" className="modal-close" onClick={() => resolvePendingCart(false)} aria-label="Close dialog">
          <X size={19} />
        </button>
        <span className="conflict-icon">
          <ShoppingBag size={26} />
        </span>
        <h2 id="conflict-title">Start a fresh cart?</h2>
        <p>
          Your cart has items from <strong>{cart?.restaurantName ?? 'another restaurant'}</strong>. Adding dishes from{' '}
          <strong>{pendingCart.restaurant.name}</strong> will clear your old cart.
        </p>
        <div className="conflict-actions">
          <button type="button" className="btn btn--ghost" onClick={() => resolvePendingCart(false)}>
            Keep current cart
          </button>
          <button type="button" className="btn btn--primary" onClick={handleReplace}>
            Replace cart
          </button>
        </div>
      </div>
    </div>
  );
}
