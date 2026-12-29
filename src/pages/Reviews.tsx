import { CheckCircle2, MessageSquare, Send, Star, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';

const STORE_KEY = 'munchly_reviews_v1';

interface Review {
  id: string;
  name: string;
  rating: number;
  text: string;
  dish: string;
  createdAt: string;
}

const SEED_REVIEWS: Review[] = [
  {
    id: 'seed-1',
    name: 'Ananya Rao',
    rating: 5,
    text: 'The biryani reached hot and the rider was on time. Watching the delivery on the map is so smooth.',
    dish: 'Biryani',
    createdAt: '2026-12-20T19:10:00.000Z',
  },
  {
    id: 'seed-2',
    name: 'Rahul Menon',
    rating: 4,
    text: 'Great pizzas and quick delivery in Indiranagar. The offers in the cart saved me a good amount.',
    dish: 'Pizza',
    createdAt: '2026-12-18T13:40:00.000Z',
  },
  {
    id: 'seed-3',
    name: 'Meera Iyer',
    rating: 5,
    text: 'Loved the filter coffee and dosa combo. Packing was neat and the food was still warm.',
    dish: 'Dosa',
    createdAt: '2026-12-15T09:20:00.000Z',
  },
  {
    id: 'seed-4',
    name: 'Karan Shah',
    rating: 4,
    text: 'Smooth checkout and easy UPI payment. I could pick my saved address without any extra steps.',
    dish: 'Burgers',
    createdAt: '2026-12-12T21:05:00.000Z',
  },
];

function readReviews(): Review[] {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is Review =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as Review).id === 'string' &&
        typeof (item as Review).name === 'string' &&
        typeof (item as Review).text === 'string' &&
        typeof (item as Review).rating === 'number',
    );
  } catch {
    return [];
  }
}

function prettyDate(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export default function Reviews() {
  const { user, notify } = useApp();
  const [mine, setMine] = useState<Review[]>(() => readReviews());
  const [name, setName] = useState(user?.name ?? '');
  const [rating, setRating] = useState(5);
  const [hover, setHover] = useState(0);
  const [dish, setDish] = useState('');
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);

  useEffect(() => {
    if (user?.name) setName((current) => current || user.name);
  }, [user]);

  useEffect(() => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(mine));
    } catch {
      // The reviews still show for this visit if storage is blocked.
    }
  }, [mine]);

  const allReviews = useMemo(
    () =>
      [...mine, ...SEED_REVIEWS].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      ),
    [mine],
  );

  const average = useMemo(() => {
    if (allReviews.length === 0) return 0;
    return allReviews.reduce((sum, review) => sum + review.rating, 0) / allReviews.length;
  }, [allReviews]);

  const submitReview = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (name.trim().length < 2) {
      setError('Please enter your name.');
      return;
    }
    if (rating < 1 || rating > 5) {
      setError('Pick a star rating from 1 to 5.');
      return;
    }
    if (text.trim().length < 4) {
      setError('Tell us a little more about your order.');
      return;
    }
    const review: Review = {
      id: `rev_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      name: name.trim().slice(0, 60),
      rating,
      text: text.trim().slice(0, 600),
      dish: dish.trim().slice(0, 80),
      createdAt: new Date().toISOString(),
    };
    setMine((prev) => [review, ...prev]);
    setDish('');
    setText('');
    setJustSaved(true);
    notify('Thanks! Your review is posted.');
    window.setTimeout(() => setJustSaved(false), 2600);
  };

  const removeReview = (id: string) => {
    setMine((prev) => prev.filter((review) => review.id !== id));
    notify('Review removed.', 'info');
  };

  return (
    <div className="container reviews-page">
      <section className="reviews-hero">
        <span className="eyebrow eyebrow--spark">
          <MessageSquare size={14} />
          Foodie reviews
        </span>
        <h1>
          What Munchly <em>fans</em> say
        </h1>
        <p>
          Real words from hungry people in Indiranagar. Share your own review and help others pick their next
          meal.
        </p>
        <div className="reviews-hero-actions">
          <a href="#write-review" className="btn btn--primary">
            <Send size={16} />
            Write a review
          </a>
          <Link to="/restaurants" className="btn btn--ghost">
            Order food
          </Link>
        </div>
      </section>

      <section className="reviews-summary" aria-label="Review summary">
        <div className="reviews-score">
          <strong>{average.toFixed(1)}</strong>
          <span className="reviews-score-stars" aria-hidden="true">
            {[1, 2, 3, 4, 5].map((value) => (
              <Star
                key={value}
                size={17}
                fill={value <= Math.round(average) ? 'currentColor' : 'none'}
                strokeWidth={1.8}
              />
            ))}
          </span>
          <small>
            {allReviews.length} review{allReviews.length === 1 ? '' : 's'}
          </small>
        </div>
        <div className="reviews-bars">
          {[5, 4, 3, 2, 1].map((star) => {
            const count = allReviews.filter((review) => Math.round(review.rating) === star).length;
            const percent = allReviews.length ? Math.round((count / allReviews.length) * 100) : 0;
            return (
              <div className="reviews-bar-row" key={star}>
                <span>
                  {star} <Star size={11} fill="currentColor" strokeWidth={0} />
                </span>
                <span className="reviews-bar-track">
                  <span style={{ width: `${percent}%` }} />
                </span>
                <small>{count}</small>
              </div>
            );
          })}
        </div>
      </section>

      <div className="reviews-layout">
        <form className="review-form-card" id="write-review" onSubmit={submitReview}>
          <h2>Write a review</h2>
          <p className="review-form-sub">Loved your meal? Tell the world in a few words.</p>

          <label className="field" htmlFor="review-name">
            <span>Your name</span>
            <input
              id="review-name"
              type="text"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setError(null);
              }}
              placeholder="e.g. Priya Sharma"
              autoComplete="name"
              maxLength={60}
            />
          </label>

          <div className="field">
            <span id="rating-label">Your rating</span>
            <div className="rating-picker" role="radiogroup" aria-labelledby="rating-label">
              {[1, 2, 3, 4, 5].map((value) => {
                const active = value <= (hover || rating);
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={rating === value}
                    aria-label={`${value} star${value > 1 ? 's' : ''}`}
                    className={`rating-star ${active ? 'is-active' : ''}`}
                    onClick={() => {
                      setRating(value);
                      setError(null);
                    }}
                    onMouseEnter={() => setHover(value)}
                    onMouseLeave={() => setHover(0)}
                    onFocus={() => setHover(value)}
                    onBlur={() => setHover(0)}
                  >
                    <Star size={22} fill={active ? 'currentColor' : 'none'} strokeWidth={1.8} />
                  </button>
                );
              })}
              <small>{rating} / 5</small>
            </div>
          </div>

          <label className="field" htmlFor="review-dish">
            <span>What did you order? (optional)</span>
            <input
              id="review-dish"
              type="text"
              value={dish}
              onChange={(event) => setDish(event.target.value)}
              placeholder="e.g. Hyderabadi Dum Biryani"
              maxLength={80}
            />
          </label>

          <label className="field" htmlFor="review-text">
            <span>Your review</span>
            <textarea
              id="review-text"
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                setError(null);
              }}
              placeholder="How was the food, the packing and the delivery?"
              rows={4}
              maxLength={600}
            />
          </label>

          {error ? (
            <p className="form-error" role="alert">
              {error}
            </p>
          ) : null}

          <button type="submit" className="btn btn--primary btn--block">
            {justSaved ? <CheckCircle2 size={17} /> : <Send size={16} />}
            {justSaved ? 'Review posted!' : 'Post review'}
          </button>
        </form>

        <div className="reviews-list">
          <div className="section-head section-head--tight">
            <div>
              <span className="eyebrow">Straight from the table</span>
              <h2>Latest reviews</h2>
            </div>
          </div>
          {allReviews.map((review, index) => (
            <article
              className="review-card"
              key={review.id}
              style={{ animationDelay: `${Math.min(index, 6) * 0.05}s` }}
            >
              <header className="review-card-head">
                <span className="review-avatar" aria-hidden="true">
                  {initials(review.name) || 'M'}
                </span>
                <div className="review-who">
                  <strong>{review.name}</strong>
                  <small>
                    {prettyDate(review.createdAt)}
                    {review.dish ? ` · ${review.dish}` : ''}
                  </small>
                </div>
                <span className="review-stars" aria-label={`${review.rating} out of 5 stars`}>
                  {[1, 2, 3, 4, 5].map((value) => (
                    <Star
                      key={value}
                      size={13}
                      fill={value <= review.rating ? 'currentColor' : 'none'}
                      strokeWidth={1.6}
                    />
                  ))}
                </span>
              </header>
              <p>{review.text}</p>
              {review.id.startsWith('rev_') ? (
                <button
                  type="button"
                  className="review-delete"
                  onClick={() => removeReview(review.id)}
                  aria-label={`Delete review by ${review.name}`}
                >
                  <Trash2 size={13} />
                  Delete my review
                </button>
              ) : null}
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
