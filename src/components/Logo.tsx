import { UtensilsCrossed } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function Logo({ light = false }: { light?: boolean }) {
  return (
    <Link to="/" className={`logo ${light ? 'logo--light' : ''}`} aria-label="Munchly home">
      <span className="logo-mark">
        <UtensilsCrossed size={19} strokeWidth={2.5} />
      </span>
      <span className="logo-word">
        munch<span>ly</span>
      </span>
    </Link>
  );
}
