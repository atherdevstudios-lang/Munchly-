import { UtensilsCrossed } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useUI } from '../context/UIContext';

export default function Logo({ light = false }: { light?: boolean }) {
  const { ui } = useUI();
  const name = ui.brand.name || 'munchly';
  // Keep the last two letters in the accent colour, like the original "munchly" wordmark.
  const cut = name.length > 3 ? name.length - 2 : name.length;
  return (
    <Link to="/" className={`logo ${light ? 'logo--light' : ''}`} aria-label={`${name} home`}>
      <span className="logo-mark">
        <UtensilsCrossed size={19} strokeWidth={2.5} />
      </span>
      <span className="logo-word">
        {name.slice(0, cut)}
        {cut < name.length ? <span>{name.slice(cut)}</span> : null}
      </span>
    </Link>
  );
}
