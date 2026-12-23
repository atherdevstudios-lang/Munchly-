import { Clock, Heart, Star, Tag } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { formatINR } from '../lib/format';
import type { Restaurant } from '../types';

export default function RestaurantCard({ restaurant, index = 0 }: { restaurant: Restaurant; index?: number }) {
  const { isFavorite, toggleFavorite } = useApp();
  const favorited = isFavorite('restaurant', restaurant.id);

  return (
    <article className="rest-card" style={{ animationDelay: `${Math.min(index, 8) * 45}ms` }}>
      <Link to={`/restaurant/${restaurant.slug}`} className="rest-card-link" aria-label={`View ${restaurant.name}`}>
        <div className="rest-media">
          <img src={restaurant.image} alt={restaurant.name} loading="lazy" />
          <span className="offer-ribbon">
            <Tag size={12} strokeWidth={2.6} />
            {restaurant.offer}
          </span>
          <span className="time-pill">
            <Clock size={13} strokeWidth={2.4} />
            {restaurant.deliveryTime} min
          </span>
        </div>
        <div className="rest-body">
          <div className="rest-title-row">
            <h3>{restaurant.name}</h3>
            <span className="rating-pill">
              <Star size={12} fill="currentColor" strokeWidth={0} />
              {restaurant.rating.toFixed(1)}
            </span>
          </div>
          <p className="rest-cuisines">{restaurant.cuisines.join(' · ')}</p>
          <p className="rest-area">
            {restaurant.area} · {restaurant.distanceKm.toFixed(1)} km
          </p>
          <div className="rest-foot">
            <span>{formatINR(restaurant.priceForTwo)} for two</span>
            <span className="rest-rating-count">{restaurant.ratingCount} ratings</span>
          </div>
        </div>
      </Link>
      <button
        type="button"
        className={`heart-btn rest-heart ${favorited ? 'is-active' : ''}`}
        onClick={() => void toggleFavorite('restaurant', restaurant.id)}
        aria-label={favorited ? `Remove ${restaurant.name} from favourites` : `Save ${restaurant.name} to favourites`}
        aria-pressed={favorited}
        title={favorited ? 'Remove from favourites' : 'Save to favourites'}
      >
        <Heart size={18} fill={favorited ? 'currentColor' : 'none'} strokeWidth={2.2} />
      </button>
    </article>
  );
}
