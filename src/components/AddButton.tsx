import { Plus } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useUI } from '../context/UIContext';
import type { MenuItem, RestaurantLite } from '../types';
import QuantityStepper from './QuantityStepper';

export default function AddButton({
  item,
  restaurant,
  block = false,
  label,
}: {
  item: MenuItem;
  restaurant: RestaurantLite;
  block?: boolean;
  label?: string;
}) {
  const { cart, addToCart, updateQty } = useApp();
  const { t } = useUI();
  const qty =
    cart && cart.restaurantId === restaurant.id
      ? cart.items.find((cartItem) => cartItem.id === item.id)?.qty ?? 0
      : 0;

  if (qty > 0) {
    return (
      <QuantityStepper
        qty={qty}
        onChange={(next) => updateQty(item.id, next)}
        compact={!block}
        ariaLabel={`Quantity for ${item.name}`}
      />
    );
  }

  return (
    <button
      type="button"
      className={`add-btn ${block ? 'add-btn--block' : ''}`}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        addToCart(
          { id: item.id, name: item.name, price: item.price, image: item.image, isVeg: item.isVeg },
          restaurant,
        );
      }}
      aria-label={`Add ${item.name} to cart`}
    >
      <Plus size={15} strokeWidth={2.9} />
      <span>{label ?? t('btn.add')}</span>
    </button>
  );
}
