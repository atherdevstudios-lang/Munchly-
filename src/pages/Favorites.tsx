import { ArrowRight, Heart, RefreshCw, Utensils } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import DishCard from '../components/DishCard';
import RestaurantCard from '../components/RestaurantCard';
import SocialButtons from '../components/SocialButtons';
import { useApp } from '../context/AppContext';
import { useUI } from '../context/UIContext';
import { api } from '../lib/api';
import { applyDishPatch, applyRestaurantPatch } from '../../shared/site';
import type { MenuItem, Restaurant } from '../types';

type Tab = 'dishes' | 'restaurants';

export default function Favorites() {
  const { user, authLoading, favorites } = useApp();
  const { ui } = useUI();
  const [tab, setTab] = useState<Tab>('dishes');
  const [dishes, setDishes] = useState<MenuItem[]>([]);
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const dishCount = favorites.filter((favorite) => favorite.itemType === 'dish').length;
  const restaurantCount = favorites.filter((favorite) => favorite.itemType === 'restaurant').length;

  useEffect(() => {
    if (!user) {
      setDishes([]);
      setRestaurants([]);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    api
      .get<{ dishes: MenuItem[]; restaurants: Restaurant[] }>('/api/favorites')
      .then((data) => {
        if (!active) return;
        setDishes(data.dishes);
        setRestaurants(data.restaurants);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not load favourites.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user, favorites, reloadKey]);

  useEffect(() => {
    if (tab === 'dishes' && dishCount === 0 && restaurantCount > 0) setTab('restaurants');
    if (tab === 'restaurants' && restaurantCount === 0 && dishCount > 0) setTab('dishes');
  }, [tab, dishCount, restaurantCount]);

  if (!user && !authLoading) {
    return (
      <div className="container favorites-page">
        <div className="page-heading">
          <div>
            <span className="eyebrow">Saved with love</span>
            <h1>Your favourites</h1>
          </div>
        </div>
        <div className="signin-gate">
          <span className="gate-icon">
            <Heart size={26} />
          </span>
          <h2>Sign in to see your favourites</h2>
          <p>Tap the heart on any dish or restaurant and it will wait for you right here.</p>
          <SocialButtons />
        </div>
      </div>
    );
  }

  const items = tab === 'dishes' ? dishes : restaurants;
  const totalSaved = dishCount + restaurantCount;

  return (
    <div className="container favorites-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">Saved with love</span>
          <h1>Your favourites</h1>
          <p>
            {totalSaved > 0
              ? `${totalSaved} saved item${totalSaved === 1 ? '' : 's'}, ready whenever the craving hits.`
              : 'Your saved kitchens and dishes live here.'}
          </p>
        </div>
        <Link to="/restaurants" className="btn btn--ghost btn--sm">
          <Utensils size={15} />
          Find more to love
        </Link>
      </div>

      <div className="fav-tabs" role="tablist" aria-label="Favourites">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'dishes'}
          className={`fav-tab ${tab === 'dishes' ? 'is-active' : ''}`}
          onClick={() => setTab('dishes')}
        >
          Dishes
          <span>{dishCount}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'restaurants'}
          className={`fav-tab ${tab === 'restaurants' ? 'is-active' : ''}`}
          onClick={() => setTab('restaurants')}
        >
          Restaurants
          <span>{restaurantCount}</span>
        </button>
      </div>

      {loading && authLoading ? null : loading ? (
        <div className={tab === 'dishes' ? 'favorites-dish-grid' : 'restaurants-grid'}>
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className={tab === 'dishes' ? 'dish-card skeleton-card' : 'rest-card skeleton-card'} />
          ))}
        </div>
      ) : null}

      {error ? (
        <div className="error-panel">
          <h3>Could not load favourites.</h3>
          <p>{error}</p>
          <button type="button" className="btn btn--primary" onClick={() => setReloadKey((key) => key + 1)}>
            <RefreshCw size={15} />
            Try again
          </button>
        </div>
      ) : null}

      {!loading && !error && totalSaved === 0 ? (
        <div className="empty-panel">
          <span className="empty-panel-icon">
            <Heart size={28} />
          </span>
          <h3>No favourites yet</h3>
          <p>Tap the heart on a dish or a kitchen and it will show up here for your next craving.</p>
          <Link to="/restaurants" className="btn btn--primary">
            Explore restaurants
            <ArrowRight size={16} />
          </Link>
        </div>
      ) : null}

      {!loading && !error && totalSaved > 0 && items.length === 0 ? (
        <div className="empty-panel">
          <span className="empty-panel-icon">
            {tab === 'dishes' ? <Utensils size={28} /> : <Heart size={28} />}
          </span>
          <h3>No favourite {tab} yet</h3>
          <p>
            {tab === 'dishes'
              ? 'Tap the heart on any dish to keep it here for later.'
              : 'Save a kitchen with the heart button to find it faster next time.'}
          </p>
          {tab === 'dishes' && restaurantCount > 0 ? (
            <button type="button" className="btn btn--primary" onClick={() => setTab('restaurants')}>
              See favourite restaurants
            </button>
          ) : (
            <Link to="/restaurants" className="btn btn--primary">
              Find something to love
            </Link>
          )}
        </div>
      ) : null}

      {!loading && !error && items.length > 0 ? (
        tab === 'dishes' ? (
          <div className="favorites-dish-grid">
            {dishes.map((dish, index) => {
              const shown = applyDishPatch(dish, ui.content);
              return <DishCard key={shown.id} item={shown} index={index} />;
            })}
          </div>
        ) : (
          <div className="restaurants-grid">
            {restaurants.map((restaurant, index) => {
              const shown = applyRestaurantPatch(restaurant, ui.content);
              return <RestaurantCard key={shown.id} restaurant={shown} index={index} />;
            })}
          </div>
        )
      ) : null}
    </div>
  );
}
