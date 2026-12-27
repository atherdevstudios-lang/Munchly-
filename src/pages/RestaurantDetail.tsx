import {
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Heart,
  MapPin,
  Search,
  ShoppingBag,
  Star,
  Tag,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import AddButton from '../components/AddButton';
import VegMark from '../components/VegMark';
import { useApp } from '../context/AppContext';
import { useUI } from '../context/UIContext';
import { api } from '../lib/api';
import { applyRestaurantPatch } from '../../shared/site';
import { formatINR } from '../lib/format';
import type { MenuItem, Restaurant } from '../types';

function offerCode(offer: string): string {
  if (offer.toLowerCase().includes('flat')) return 'MUNCH100';
  if (offer.toLowerCase().includes('free delivery')) return 'FREEDEL';
  return 'WELCOME50';
}

export default function RestaurantDetail() {
  const { slug } = useParams<{ slug: string }>();
  const [searchParams] = useSearchParams();
  const highlightId = searchParams.get('item');
  const { cart, isFavorite, toggleFavorite, notify } = useApp();
  const { ui } = useUI();

  const [rawRestaurant, setRawRestaurant] = useState<Restaurant | null>(null);
  // Show the published display overrides for names, prices and pictures.
  const restaurant = useMemo(
    () => (rawRestaurant ? applyRestaurantPatch(rawRestaurant, ui.content) : null),
    [rawRestaurant, ui.content],
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState('All');
  const [menuSearch, setMenuSearch] = useState('');
  const [pulseId, setPulseId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const scrollTimer = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setActiveCategory('All');
    setMenuSearch('');
    api
      .get<{ restaurant: Restaurant }>(`/api/restaurants/${encodeURIComponent(slug ?? '')}`)
      .then((data) => {
        if (active) setRawRestaurant(data.restaurant);
      })
      .catch((err) => {
        if (active) {
          setRawRestaurant(null);
          setError(err instanceof Error ? err.message : 'Could not load this restaurant.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  useEffect(() => {
    if (!restaurant || !highlightId) return;
    setPulseId(highlightId);
    const scrollTimerId = window.setTimeout(() => {
      document.getElementById(`menu-${highlightId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 320);
    const clearTimerId = window.setTimeout(() => setPulseId(null), 3000);
    return () => {
      window.clearTimeout(scrollTimerId);
      window.clearTimeout(clearTimerId);
    };
  }, [restaurant, highlightId]);

  useEffect(
    () => () => {
      if (scrollTimer.current) window.clearTimeout(scrollTimer.current);
    },
    [],
  );

  const menu = restaurant?.menu ?? [];
  const categories = useMemo(() => {
    const seen: string[] = [];
    for (const item of menu) if (!seen.includes(item.category)) seen.push(item.category);
    return seen;
  }, [menu]);

  const groups = useMemo(() => {
    const term = menuSearch.trim().toLowerCase();
    const filtered = menu.filter((item) => {
      const inCategory = activeCategory === 'All' || item.category === activeCategory;
      const inSearch =
        !term ||
        item.name.toLowerCase().includes(term) ||
        item.description.toLowerCase().includes(term) ||
        item.category.toLowerCase().includes(term);
      return inCategory && inSearch;
    });
    const map = new Map<string, MenuItem[]>();
    for (const item of filtered) {
      const list = map.get(item.category) ?? [];
      list.push(item);
      map.set(item.category, list);
    }
    return Array.from(map.entries());
  }, [menu, activeCategory, menuSearch]);

  if (loading) {
    return (
      <div className="container restaurant-detail-page">
        <div className="skeleton skeleton-hero" />
        <div className="skeleton skeleton-card-info" />
        <div className="menu-grid">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="skeleton skeleton-menu-card" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !restaurant) {
    return (
      <div className="container restaurant-detail-page">
        <div className="empty-panel">
          <span className="empty-panel-icon">
            <Search size={28} />
          </span>
          <h3>We could not find that kitchen</h3>
          <p>{error ?? 'It may have moved. Explore other great restaurants nearby.'}</p>
          <Link to="/restaurants" className="btn btn--primary">
            Explore restaurants
          </Link>
        </div>
      </div>
    );
  }

  const favorited = isFavorite('restaurant', restaurant.id);
  const code = offerCode(restaurant.offer);
  const restaurantCartCount =
    cart && cart.restaurantId === restaurant.id ? cart.items.reduce((sum, item) => sum + item.qty, 0) : 0;
  const cartFromThisRestaurant = Boolean(cart && cart.restaurantId === restaurant.id && restaurantCartCount > 0);
  const restaurantLite = { id: restaurant.id, name: restaurant.name, slug: restaurant.slug };

  const copyOfferCode = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      notify(`Code ${code} copied. Apply it in your cart.`);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      notify(`Use code ${code} at checkout.`, 'info');
    }
  };

  return (
    <div className="restaurant-detail-page">
      <div className="container detail-top">
        <Link to="/restaurants" className="back-link">
          <ArrowLeft size={16} />
          All restaurants
        </Link>
      </div>

      <div className="container">
        <div className="rest-cover">
          <img src={restaurant.image} alt={`${restaurant.name} signature dish`} />
          <span className="cover-offer">
            <Tag size={14} />
            {restaurant.offer}
          </span>
        </div>

        <div className="rest-info-card">
          <div className="rest-info-main">
            <span className="open-badge">
              <span className="open-dot" />
              Open now · Delivering to Indiranagar
            </span>
            <h1>{restaurant.name}</h1>
            <p className="rest-tagline">{restaurant.tagline}</p>
            <p className="rest-cuisine-line">
              {restaurant.cuisines.join(' · ')} <span>·</span> <MapPin size={13} /> {restaurant.area}, {restaurant.city}
            </p>
            <div className="rest-stats">
              <div className="rest-stat">
                <span className="stat-rating">
                  <Star size={14} fill="currentColor" strokeWidth={0} />
                  {restaurant.rating.toFixed(1)}
                </span>
                <small>{restaurant.ratingCount} ratings</small>
              </div>
              <div className="rest-stat">
                <span className="stat-plain">
                  <Clock size={15} />
                  {restaurant.deliveryTime} min
                </span>
                <small>{restaurant.distanceKm.toFixed(1)} km away</small>
              </div>
              <div className="rest-stat">
                <span className="stat-plain">{formatINR(restaurant.priceForTwo)}</span>
                <small>for two</small>
              </div>
            </div>
          </div>
          <button
            type="button"
            className={`rest-fav-big ${favorited ? 'is-active' : ''}`}
            onClick={() => void toggleFavorite('restaurant', restaurant.id)}
            aria-pressed={favorited}
          >
            <Heart size={19} fill={favorited ? 'currentColor' : 'none'} />
            {favorited ? 'Saved' : 'Save'}
          </button>
        </div>

        <div className="rest-offer-strip">
          <span className="offer-strip-icon">
            <Tag size={19} />
          </span>
          <div className="offer-strip-copy">
            <strong>{restaurant.offer}</strong>
            <span>
              Use code <b>{code}</b> at checkout · Minimum order applies
            </span>
          </div>
          <button type="button" className="copy-code-btn" onClick={() => void copyOfferCode()}>
            {copied ? <Check size={15} /> : <Copy size={15} />}
            {copied ? 'Copied' : 'Copy code'}
          </button>
        </div>

        <div className="menu-tools">
          <div className="menu-tabs" role="tablist" aria-label="Menu categories">
            <button
              type="button"
              role="tab"
              aria-selected={activeCategory === 'All'}
              className={`menu-tab ${activeCategory === 'All' ? 'is-active' : ''}`}
              onClick={() => setActiveCategory('All')}
            >
              All
              <span>{menu.length}</span>
            </button>
            {categories.map((category) => (
              <button
                key={category}
                type="button"
                role="tab"
                aria-selected={activeCategory === category}
                className={`menu-tab ${activeCategory === category ? 'is-active' : ''}`}
                onClick={() => setActiveCategory(category)}
              >
                {category}
                <span>{menu.filter((item) => item.category === category).length}</span>
              </button>
            ))}
          </div>
          <div className="menu-search">
            <Search size={17} />
            <input
              type="text"
              value={menuSearch}
              onChange={(event) => setMenuSearch(event.target.value)}
              placeholder="Search this menu…"
              aria-label="Search this menu"
            />
            {menuSearch ? (
              <button type="button" onClick={() => setMenuSearch('')} aria-label="Clear menu search">
                <X size={15} />
              </button>
            ) : null}
          </div>
        </div>

        <div className="menu-area">
          {groups.length === 0 ? (
            <div className="empty-panel empty-panel--compact">
              <h3>No dishes match “{menuSearch}”</h3>
              <p>Try another dish name or browse the full menu.</p>
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => {
                  setMenuSearch('');
                  setActiveCategory('All');
                }}
              >
                Show full menu
              </button>
            </div>
          ) : null}

          {groups.map(([category, items]) => (
            <section key={category} className="menu-group" aria-label={category}>
              <div className="menu-group-head">
                <h2>{category}</h2>
                <span>{items.length} dish{items.length === 1 ? '' : 'es'}</span>
              </div>
              <div className="menu-grid">
                {items.map((item) => {
                  const dishFavorited = isFavorite('dish', item.id);
                  return (
                    <article
                      key={item.id}
                      id={`menu-${item.id}`}
                      className={`menu-item ${pulseId === item.id ? 'is-highlighted' : ''}`}
                    >
                      <div className="menu-item-info">
                        <div className="menu-item-flags">
                          <VegMark isVeg={item.isVeg} size="sm" />
                          {item.bestseller ? (
                            <span className="bestseller-flag bestseller-flag--inline">
                              <Star size={10} fill="currentColor" strokeWidth={0} />
                              Bestseller
                            </span>
                          ) : null}
                        </div>
                        <h3>{item.name}</h3>
                        <div className="menu-item-meta">
                          <span className="dish-rating">
                            <Star size={11} fill="currentColor" strokeWidth={0} />
                            {item.rating.toFixed(1)}
                          </span>
                          <span>{item.calories} kcal</span>
                          <span>Serves {item.serves}</span>
                        </div>
                        <p className="menu-item-desc">{item.description}</p>
                        <span className="menu-item-price">{formatINR(item.price)}</span>
                      </div>
                      <div className="menu-item-side">
                        <div className="menu-item-photo">
                          <img src={item.image} alt={item.name} loading="lazy" />
                          <button
                            type="button"
                            className={`heart-btn menu-heart ${dishFavorited ? 'is-active' : ''}`}
                            onClick={() => void toggleFavorite('dish', item.id)}
                            aria-label={
                              dishFavorited ? `Remove ${item.name} from favourites` : `Save ${item.name} to favourites`
                            }
                            aria-pressed={dishFavorited}
                          >
                            <Heart size={15} fill={dishFavorited ? 'currentColor' : 'none'} />
                          </button>
                        </div>
                        <div className="menu-item-add">
                          <AddButton item={item} restaurant={restaurantLite} />
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </div>

      {cartFromThisRestaurant ? (
        <div className="cart-bar-wrap">
          <div className="cart-bar">
            <div className="cart-bar-info">
              <span className="cart-bar-icon">
                <ShoppingBag size={19} />
              </span>
              <div>
                <strong>
                  {restaurantCartCount} item{restaurantCartCount > 1 ? 's' : ''} in cart
                </strong>
                <span>{restaurant.name}</span>
              </div>
            </div>
            <Link to="/cart" className="btn btn--primary cart-bar-btn">
              View cart
              <span className="cart-bar-total">{formatINR(restaurantCartCount > 0 ? (cart?.items ?? []).reduce((sum, item) => sum + item.price * item.qty, 0) : 0)}</span>
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
