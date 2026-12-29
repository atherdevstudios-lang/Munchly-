import { ArrowRight, Clock, Heart, MapPin, Navigation, Search, ShoppingBag, Sparkles, Star, Tag, X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import DishCard from '../components/DishCard';
import RestaurantCard from '../components/RestaurantCard';
import { useApp } from '../context/AppContext';
import { useUI } from '../context/UIContext';
import { api } from '../lib/api';
import { applyDishPatch, applyRestaurantPatch, imageSrc } from '../../shared/site';
import type { MenuItem, Restaurant } from '../types';

const CATEGORIES = [
  { label: 'Biryani', emoji: '🍛', tone: 'peach' },
  { label: 'Pizza', emoji: '🍕', tone: 'butter' },
  { label: 'Burgers', emoji: '🍔', tone: 'rose' },
  { label: 'South Indian', emoji: '🥞', tone: 'mint' },
  { label: 'Chinese', emoji: '🍜', tone: 'sky' },
  { label: 'North Indian', emoji: '🍲', tone: 'lilac' },
  { label: 'Rolls', emoji: '🌯', tone: 'peach' },
  { label: 'Desserts', emoji: '🍰', tone: 'rose' },
];

const OFFERS = [
  { code: 'WELCOME50', title: '50% OFF', sub: 'up to ₹100 on orders above ₹199', tone: 'orange' },
  { code: 'MUNCH100', title: 'Flat ₹100 OFF', sub: 'on big, happy orders above ₹599', tone: 'green' },
  { code: 'FREEDEL', title: 'FREE delivery', sub: 'on orders above ₹299. No catch.', tone: 'plum' },
];

interface SuggestionsResponse {
  title: string;
  subtitle: string;
  personalized: boolean;
  items: MenuItem[];
}

interface SearchResponse {
  restaurants: Restaurant[];
  dishes: MenuItem[];
}

export default function Home() {
  const navigate = useNavigate();
  const { user, notify, openTracking } = useApp();
  const { t, ui } = useUI();
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResponse | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const searchWrapRef = useRef<HTMLDivElement>(null);

  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [suggestions, setSuggestions] = useState<SuggestionsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    Promise.all([
      api.get<{ restaurants: Restaurant[] }>('/api/restaurants'),
      api.get<SuggestionsResponse>('/api/suggestions'),
    ])
      .then(([restaurantData, suggestionData]) => {
        if (!active) return;
        setRestaurants(restaurantData.restaurants);
        setSuggestions(suggestionData);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not load the menu. Please try again.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user?.id, reloadKey]);

  useEffect(() => {
    const term = query.trim();
    if (!term) {
      setSearchResults(null);
      setSearching(false);
      return;
    }
    setSearching(true);
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: controller.signal })
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Search failed'))))
        .then((data: SearchResponse) => {
          setSearchResults(data);
          setSearching(false);
        })
        .catch((err: unknown) => {
          if ((err as { name?: string })?.name !== 'AbortError') {
            setSearchResults({ restaurants: [], dishes: [] });
            setSearching(false);
          }
        });
    }, 220);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(event.target as Node)) setSearchOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, []);

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    const term = query.trim();
    setSearchOpen(false);
    navigate(term ? `/restaurants?q=${encodeURIComponent(term)}` : '/restaurants');
  };

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      notify(`Code ${code} copied. Apply it in your cart.`);
    } catch {
      notify(`Use code ${code} at checkout.`, 'info');
    }
  };

  const hasSearchResults = Boolean(
    searchResults && (searchResults.restaurants.length > 0 || searchResults.dishes.length > 0),
  );

  return (
    <div className="home-page">
      <section className="hero">
        <div className="container hero-grid">
          <div className="hero-copy">
            <span className="hero-badge">
              <span className="pulse-dot" />
              {t('home.badge')}
            </span>
            <h1>
              {t('home.hero.title1')} <em>{t('home.hero.em')}</em>
              <br />
              {t('home.hero.title2')}
            </h1>
            <p className="hero-lead">{t('home.hero.lead')}</p>

            <div className="hero-search-wrap" ref={searchWrapRef}>
              <form className="hero-search" onSubmit={submitSearch} role="search">
                <span className="hero-search-icon">
                  <Search size={20} />
                </span>
                <input
                  type="text"
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setSearchOpen(true);
                  }}
                  onFocus={() => setSearchOpen(true)}
                  placeholder={t('home.searchPlaceholder')}
                  aria-label="Search dishes and restaurants"
                  autoComplete="off"
                />
                {query ? (
                  <button
                    type="button"
                    className="hero-search-clear"
                    onClick={() => {
                      setQuery('');
                      setSearchResults(null);
                    }}
                    aria-label="Clear search"
                  >
                    <X size={16} />
                  </button>
                ) : null}
                <button type="submit" className="btn btn--primary hero-search-btn">
                  {t('btn.findFood')}
                  <ArrowRight size={17} />
                </button>
              </form>

              {searchOpen && query.trim() ? (
                <div className="search-dropdown" role="listbox" aria-label="Search suggestions">
                  {searching && !searchResults ? (
                    <div className="search-dropdown-state">
                      <span className="spinner spinner--dark" />
                      Searching kitchens near you…
                    </div>
                  ) : null}
                  {!searching && searchResults && !hasSearchResults ? (
                    <div className="search-dropdown-state">
                      No matches for <strong>“{query.trim()}”</strong>. Try “pizza” or “biryani”.
                    </div>
                  ) : null}
                  {searchResults && searchResults.restaurants.length > 0 ? (
                    <div className="search-group">
                      <span className="search-group-label">Restaurants</span>
                      {searchResults.restaurants.map((restaurant) => {
                        const shown = applyRestaurantPatch(restaurant, ui.content);
                        return (
                          <button
                            type="button"
                            key={shown.id}
                            className="search-row"
                            onClick={() => {
                              setSearchOpen(false);
                              navigate(`/restaurant/${shown.slug}`);
                            }}
                          >
                            <img src={shown.image} alt="" />
                            <span>
                              <strong>{shown.name}</strong>
                              <small>
                                {shown.cuisines.join(' · ')} · {shown.area}
                              </small>
                            </span>
                            <span className="search-row-rating">
                              <Star size={11} fill="currentColor" strokeWidth={0} />
                              {shown.rating.toFixed(1)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                  {searchResults && searchResults.dishes.length > 0 ? (
                    <div className="search-group">
                      <span className="search-group-label">Dishes</span>
                      {searchResults.dishes.slice(0, 5).map((dish) => {
                        const shown = applyDishPatch(dish, ui.content);
                        return (
                          <button
                            type="button"
                            key={shown.id}
                            className="search-row"
                            onClick={() => {
                              setSearchOpen(false);
                              navigate(
                                `/restaurant/${shown.restaurantSlug}?item=${encodeURIComponent(shown.id)}`,
                              );
                            }}
                          >
                            <img src={shown.image} alt="" />
                            <span>
                              <strong>{shown.name}</strong>
                              <small>
                                {shown.restaurantName} · ₹{shown.price}
                              </small>
                            </span>
                            <ArrowRight size={15} />
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                  {hasSearchResults ? (
                    <button type="button" className="search-all" onClick={submitSearch}>
                      See all results for “{query.trim()}”
                      <ArrowRight size={14} />
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="hero-tags">
              <span>{t('home.popular')}</span>
              {['Biryani', 'Pizza', 'Burger', 'Dosa'].map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => navigate(`/restaurants?q=${encodeURIComponent(tag)}`)}
                >
                  {tag}
                </button>
              ))}
            </div>

            <div className="hero-actions">
              <Link to="/restaurants" className="hero-action hero-action--primary">
                <ShoppingBag size={15} />
                Order now
              </Link>
              <button type="button" className="hero-action" onClick={openTracking}>
                <Navigation size={15} />
                Track delivery
              </button>
              <Link to="/reviews" className="hero-action">
                <Star size={15} />
                Reviews
              </Link>
            </div>

            <div className="hero-proof">
              <div className="proof-avatars" aria-hidden="true">
                <span>AS</span>
                <span>MN</span>
                <span>KV</span>
                <span>+</span>
              </div>
              <p>
                <strong>{t('home.proofTitle')}</strong>
                <span>{t('home.proofSub')}</span>
              </p>
            </div>
          </div>

          <div className="hero-visual">
            <div className="hero-blob" aria-hidden="true" />
            <div className="hero-photo">
              <img src={imageSrc(ui.content, 'hero')} alt="A table full of freshly prepared dishes" />
            </div>
            <div className="float-card float-card--rating">
              <span className="float-icon float-icon--sun">
                <Star size={18} fill="currentColor" strokeWidth={0} />
              </span>
              <div>
                <strong>{t('home.floatRatingTitle')}</strong>
                <span>{t('home.floatRatingSub')}</span>
              </div>
            </div>
            <div className="float-card float-card--delivery">
              <span className="float-icon float-icon--green">
                <Clock size={18} />
              </span>
              <div>
                <strong>{t('home.floatDeliveryTitle')}</strong>
                <span>{t('home.floatDeliverySub')}</span>
              </div>
            </div>
            <div className="float-offer">
              <span>{t('home.offerNum')}</span>
              <small>{t('home.offerText')}</small>
            </div>
            <div className="float-pill">
              <MapPin size={14} />
              {t('home.floatPill')}
            </div>
          </div>
        </div>
      </section>

      <section className="container categories-section" aria-label="Browse by craving">
        <div className="category-row">
          {CATEGORIES.map((category) => (
            <button
              key={category.label}
              type="button"
              className={`category-tile category-tile--${category.tone}`}
              onClick={() => navigate(`/restaurants?cuisine=${encodeURIComponent(category.label)}`)}
            >
              <span aria-hidden="true">{category.emoji}</span>
              <strong>{category.label}</strong>
            </button>
          ))}
        </div>
      </section>

      <section className="container section offers-section">
        <div className="section-head">
          <div>
            <span className="eyebrow">{t('home.offersEyebrow')}</span>
            <h2>{t('home.offersTitle')}</h2>
          </div>
          <p>{t('home.offersSub')}</p>
        </div>
        <div className="offers-grid">
          {OFFERS.map((offer) => (
            <button
              key={offer.code}
              type="button"
              className={`offer-card offer-card--${offer.tone}`}
              onClick={() => void copyCode(offer.code)}
            >
              <span className="offer-card-icon">
                <Tag size={20} />
              </span>
              <span className="offer-card-copy">
                <strong>{offer.title}</strong>
                <span>{offer.sub}</span>
              </span>
              <span className="offer-code">
                {offer.code}
                <small>Tap to copy</small>
              </span>
            </button>
          ))}
        </div>
      </section>

      {error ? (
        <div className="container">
          <div className="error-panel">
            <h3>We could not load the menu.</h3>
            <p>{error}</p>
            <button type="button" className="btn btn--primary" onClick={() => setReloadKey((key) => key + 1)}>
              {t('btn.tryAgain')}
            </button>
          </div>
        </div>
      ) : null}

      {!error ? (
        <>
          <section className="container section suggestions-section">
            <div className="section-head">
              <div>
                <span className="eyebrow eyebrow--spark">
                  <Sparkles size={14} />
                  {suggestions?.personalized ? 'Made for you' : t('home.suggestionsEyebrow')}
                </span>
                <h2>{suggestions?.title ?? 'Suggested for you'}</h2>
                <p className="section-sub">
                  {suggestions?.subtitle ?? t('home.suggestionsFallbackSub')}
                </p>
              </div>
              {suggestions?.personalized ? (
                <span className="personalized-pill">
                  <Heart size={13} fill="currentColor" />
                  {t('home.personalizedPill')}
                </span>
              ) : (
                <Link to="/restaurants" className="text-link">
                  {t('btn.exploreAll')}
                  <ArrowRight size={15} />
                </Link>
              )}
            </div>

            <div className="dish-scroller">
              {loading
                ? Array.from({ length: 4 }).map((_, index) => <div key={index} className="dish-card skeleton-card" />)
                : suggestions?.items.map((item, index) => {
                    const shown = applyDishPatch(item, ui.content);
                    return (
                      <div className="dish-scroll-item" key={shown.id}>
                        <DishCard item={shown} index={index} />
                      </div>
                    );
                  })}
            </div>
          </section>

          <section className="container section restaurants-section">
            <div className="section-head">
              <div>
                <span className="eyebrow">{t('home.restaurantsEyebrow')}</span>
                <h2>{t('home.restaurantsTitle')}</h2>
              </div>
              <Link to="/restaurants" className="text-link">
                {t('btn.seeAllRestaurants')}
                <ArrowRight size={15} />
              </Link>
            </div>
            <div className="restaurants-grid">
              {loading
                ? Array.from({ length: 4 }).map((_, index) => <div key={index} className="rest-card skeleton-card" />)
                : restaurants.slice(0, 8).map((restaurant, index) => {
                    const shown = applyRestaurantPatch(restaurant, ui.content);
                    return <RestaurantCard key={shown.id} restaurant={shown} index={index} />;
                  })}
            </div>
          </section>

          <section className="container section">
            <div className="favourites-cta">
              <span className="favourites-cta-art" aria-hidden="true">
                <span>🍕</span>
                <span>❤️</span>
                <span>🍰</span>
              </span>
              <div>
                <span className="eyebrow eyebrow--light">{t('home.favouritesEyebrow')}</span>
                <h2>{t('home.favouritesTitle')}</h2>
                <p>{t('home.favouritesText')}</p>
              </div>
              <Link to="/favorites" className="btn btn--light">
                <Heart size={16} />
                {t('btn.seeFavourites')}
              </Link>
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
