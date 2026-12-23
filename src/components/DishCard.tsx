import { Heart, Sparkles, Star } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { formatINR } from '../lib/format';
import type { MenuItem } from '../types';
import AddButton from './AddButton';
import VegMark from './VegMark';

export default function DishCard({ item, index = 0 }: { item: MenuItem; index?: number }) {
  const { isFavorite, toggleFavorite } = useApp();
  const favorited = isFavorite('dish', item.id);
  const slug = item.restaurantSlug ?? '';
  const to = `/restaurant/${slug}?item=${encodeURIComponent(item.id)}`;

  return (
    <article className="dish-card" style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }}>
      <div className="dish-media">
        <Link to={to} aria-label={`View ${item.name}`}>
          <img src={item.image} alt={item.name} loading="lazy" />
        </Link>
        <span className="dish-veg">
          <VegMark isVeg={item.isVeg} size="sm" />
        </span>
        {item.bestseller ? <span className="bestseller-flag">★ Bestseller</span> : null}
        <button
          type="button"
          className={`heart-btn dish-heart ${favorited ? 'is-active' : ''}`}
          onClick={() => void toggleFavorite('dish', item.id)}
          aria-label={favorited ? `Remove ${item.name} from favourites` : `Save ${item.name} to favourites`}
          aria-pressed={favorited}
          title={favorited ? 'Remove from favourites' : 'Save to favourites'}
        >
          <Heart size={16} fill={favorited ? 'currentColor' : 'none'} strokeWidth={2.2} />
        </button>
      </div>
      <div className="dish-body">
        {item.reason ? (
          <p className="dish-reason">
            <Sparkles size={12} />
            {item.reason}
          </p>
        ) : (
          <p className="dish-from">
            {item.restaurantName}
            {item.restaurantArea ? ` · ${item.restaurantArea}` : ''}
          </p>
        )}
        <Link to={to} className="dish-name">
          {item.name}
        </Link>
        <div className="dish-meta">
          <span className="dish-rating">
            <Star size={11} fill="currentColor" strokeWidth={0} />
            {item.rating.toFixed(1)}
          </span>
          <span>{item.calories} kcal</span>
        </div>
        <div className="dish-foot">
          <span className="price">{formatINR(item.price)}</span>
          <AddButton
            item={item}
            restaurant={{ id: item.restaurantId, name: item.restaurantName ?? '', slug }}
          />
        </div>
      </div>
    </article>
  );
}
