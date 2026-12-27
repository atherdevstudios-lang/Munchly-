import { Leaf, RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import RestaurantCard from '../components/RestaurantCard';
import { useUI } from '../context/UIContext';
import { api } from '../lib/api';
import { applyRestaurantPatch } from '../../shared/site';
import type { Restaurant } from '../types';

interface RestaurantsResponse {
  restaurants: Restaurant[];
  cuisines: string[];
}

export default function Restaurants() {
  const { t, ui } = useUI();
  const [searchParams, setSearchParams] = useSearchParams();
  const q = searchParams.get('q') ?? '';
  const cuisine = searchParams.get('cuisine') ?? 'All';
  const sort = searchParams.get('sort') ?? 'relevance';
  const vegOnly = searchParams.get('veg') === '1';

  const [searchInput, setSearchInput] = useState(q);
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [cuisines, setCuisines] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const updateParams = useCallback(
    (changes: Record<string, string | null>) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [key, value] of Object.entries(changes)) {
            const isDefault =
              value === null ||
              value === '' ||
              (key === 'cuisine' && value === 'All') ||
              (key === 'sort' && value === 'relevance') ||
              (key === 'veg' && value !== '1');
            if (isDefault) next.delete(key);
            else next.set(key, value);
          }
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  useEffect(() => {
    setSearchInput(q);
  }, [q]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (searchInput.trim() !== q) updateParams({ q: searchInput.trim() || null });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput, q, updateParams]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (cuisine !== 'All') params.set('cuisine', cuisine);
    if (sort !== 'relevance') params.set('sort', sort);
    if (vegOnly) params.set('veg', '1');
    const queryString = params.toString();

    api
      .get<RestaurantsResponse>(`/api/restaurants${queryString ? `?${queryString}` : ''}`)
      .then((data) => {
        if (!active) return;
        setRestaurants(data.restaurants);
        setCuisines(data.cuisines);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not load restaurants.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [q, cuisine, sort, vegOnly, reloadKey]);

  const hasFilters = Boolean(q || cuisine !== 'All' || sort !== 'relevance' || vegOnly);

  const resetFilters = () => {
    setSearchInput('');
    setSearchParams({}, { replace: true });
  };

  const clearSearch = () => {
    setSearchInput('');
    updateParams({ q: null });
  };

  return (
    <div className="restaurants-page">
      <section className="page-hero page-hero--explore">
        <div className="container">
          <span className="eyebrow eyebrow--light">{t('restaurants.eyebrow')}</span>
          <h1>{t('restaurants.title')}</h1>
          <p>{t('restaurants.subtitle')}</p>
        </div>
      </section>

      <section className="container restaurants-layout">
        <div className="filter-panel">
          <div className="filter-search">
            <Search size={19} />
            <input
              type="text"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder={t('restaurants.searchPlaceholder')}
              aria-label="Search restaurants"
            />
            {searchInput ? (
              <button type="button" onClick={clearSearch} aria-label="Clear search">
                <X size={16} />
              </button>
            ) : null}
          </div>

          <div className="filter-controls">
            <label className="sort-select">
              <SlidersHorizontal size={16} />
              <span className="sr-only">Sort restaurants</span>
              <select value={sort} onChange={(event) => updateParams({ sort: event.target.value })} aria-label="Sort restaurants">
                <option value="relevance">Sort: Recommended</option>
                <option value="rating">Top rated first</option>
                <option value="delivery">Fastest delivery</option>
                <option value="cost-low">Cost: low to high</option>
                <option value="cost-high">Cost: high to low</option>
              </select>
            </label>

            <button
              type="button"
              className={`veg-toggle ${vegOnly ? 'is-active' : ''}`}
              onClick={() => updateParams({ veg: vegOnly ? null : '1' })}
              aria-pressed={vegOnly}
            >
              <Leaf size={15} />
              Pure veg only
            </button>

            {hasFilters ? (
              <button type="button" className="reset-filters" onClick={resetFilters}>
                <RotateCcw size={14} />
                Reset
              </button>
            ) : null}
          </div>

          <div className="cuisine-chips" aria-label="Filter by cuisine">
            <button
              type="button"
              className={`chip ${cuisine === 'All' ? 'is-active' : ''}`}
              onClick={() => updateParams({ cuisine: null })}
            >
              All
            </button>
            {cuisines.map((item) => (
              <button
                key={item}
                type="button"
                className={`chip ${cuisine.toLowerCase() === item.toLowerCase() ? 'is-active' : ''}`}
                onClick={() => updateParams({ cuisine: item })}
              >
                {item}
              </button>
            ))}
          </div>
        </div>

        <div className="results-head">
          <h2>
            {loading ? 'Finding kitchens…' : `${restaurants.length} kitchen${restaurants.length === 1 ? '' : 's'} near you`}
            {q ? (
              <>
                {' '}
                for <span>“{q}”</span>
              </>
            ) : null}
          </h2>
          <span>{cuisine !== 'All' ? `${cuisine} · ` : ''}{vegOnly ? 'Pure veg · ' : ''}Delivering to Indiranagar</span>
        </div>

        {error ? (
          <div className="error-panel">
            <h3>Could not load restaurants.</h3>
            <p>{error}</p>
            <button type="button" className="btn btn--primary" onClick={() => setReloadKey((key) => key + 1)}>
              {t('btn.tryAgain')}
            </button>
          </div>
        ) : null}

        {loading && !error ? (
          <div className="restaurants-grid restaurants-grid--explore">
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="rest-card skeleton-card" />
            ))}
          </div>
        ) : null}

        {!loading && !error && restaurants.length === 0 ? (
          <div className="empty-panel">
            <span className="empty-panel-icon">
              <Search size={28} />
            </span>
            <h3>No kitchens match those filters</h3>
            <p>Try a different cuisine, turn off the veg filter, or clear your search.</p>
            <button type="button" className="btn btn--primary" onClick={resetFilters}>
              <RotateCcw size={15} />
              Clear all filters
            </button>
          </div>
        ) : null}

        {!loading && !error && restaurants.length > 0 ? (
          <div className="restaurants-grid restaurants-grid--explore">
            {restaurants.map((restaurant, index) => {
              const shown = applyRestaurantPatch(restaurant, ui.content);
              return <RestaurantCard key={shown.id} restaurant={shown} index={index} />;
            })}
          </div>
        ) : null}
      </section>
    </div>
  );
}
