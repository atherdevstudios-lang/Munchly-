import { Minus, Plus } from 'lucide-react';
import { partyBurst } from '../lib/effects';

export default function QuantityStepper({
  qty,
  onChange,
  compact = false,
  ariaLabel,
}: {
  qty: number;
  onChange: (next: number) => void;
  compact?: boolean;
  ariaLabel?: string;
}) {
  return (
    <div className={`stepper ${compact ? 'stepper--compact' : ''}`} role="group" aria-label={ariaLabel ?? 'Quantity'}>
      <button
        type="button"
        className="stepper-btn"
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onChange(qty - 1);
        }}
        aria-label={qty <= 1 ? 'Remove item' : 'Decrease quantity'}
      >
        <Minus size={compact ? 13 : 15} strokeWidth={2.6} />
      </button>
      <span className="stepper-qty" aria-live="polite">{qty}</span>
      <button
        type="button"
        className="stepper-btn"
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (qty < 20) partyBurst();
          onChange(qty + 1);
        }}
        aria-label="Increase quantity"
        disabled={qty >= 20}
      >
        <Plus size={compact ? 13 : 15} strokeWidth={2.6} />
      </button>
    </div>
  );
}
