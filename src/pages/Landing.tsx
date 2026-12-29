import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import '../styles/landing.css';

// Munchly landing page. This copies the layout, styles and sections of the
// Kesar Palace concept site, with Munchly branding and food delivery content.

const CRAVINGS = ['Biryani', 'Pizza', 'Burgers', 'South Indian', 'Chinese', 'North Indian', 'Rolls', 'Desserts'];

function prettyDate(value: string) {
  if (!value) return '';
  const parts = value.split('-');
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  return d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

function todayIso() {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
}

export default function Landing() {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [craving, setCraving] = useState(CRAVINGS[0]);
  const [date, setDate] = useState('');
  const [people, setPeople] = useState('');
  const [note, setNote] = useState('');

  const messageLines = ['Hi Munchly, I would like to order.'];
  messageLines.push(`Craving: ${craving}`);
  messageLines.push(`Date: ${prettyDate(date) || '(today)'}`);
  if (people) messageLines.push(`People: approx. ${people}`);
  if (note.trim()) messageLines.push(`Note: ${note.trim()}`);
  messageLines.push('Please show me the best kitchens for this.');
  if (name.trim()) messageLines.push(`— ${name.trim()}`);
  const previewText = messageLines.join('\n');

  const submitOrder = (event: FormEvent) => {
    event.preventDefault();
    navigate(`/restaurants?cuisine=${encodeURIComponent(craving)}`);
  };

  return (
    <div className="mc">
      <div className="demo-bar">
        <strong>Munchly</strong> — hot food from the best kitchens near you. Tracked live, at your door.
      </div>

      <header className="nav">
        <div className="nav-inner">
          <Link className="brand" to="/">
            Munchly<small>Food delivery</small>
          </Link>
          <nav className="links" aria-label="Page sections">
            <a href="#menu">Menu</a>
            <a href="#order">Find Food</a>
            <a href="#faq">FAQs</a>
            <a href="#visit">Get Started</a>
            <Link className="nav-call" to="/restaurants">
              Order Now
            </Link>
          </nav>
        </div>
      </header>

      <main id="top">
        {/* Hero */}
        <div className="hero">
          <img className="bg" src="/images/hero.jpg" alt="A table full of freshly prepared dishes" />
          <div className="hero-content">
            <div className="hero-inner">
              <h1>Where cravings become happy meals</h1>
              <p className="lede">
                Munchly brings the best kitchens in Indiranagar, Bengaluru to your door — biryani, pizza,
                burgers, desserts and more. Tell us what you are craving, and we will take it from there.
              </p>
              <div className="cta-row">
                <Link className="btn btn-saffron" to="/restaurants">
                  Order Now
                </Link>
                <Link className="btn btn-ghost" to="/orders">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 7v5l3 2" />
                  </svg>
                  Track Your Order
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* Info strip */}
        <div className="strip">
          <div className="strip-inner">
            <div className="strip-item">
              <div className="k">Service</div>
              <div className="v">Food delivery, tracked live</div>
            </div>
            <div className="strip-item">
              <div className="k">Location</div>
              <div className="v">Indiranagar, Bengaluru</div>
            </div>
            <div className="strip-item">
              <div className="k">Order</div>
              <div className="v">
                <Link to="/restaurants">Start an order</Link>
              </div>
            </div>
          </div>
        </div>

        {/* Menu cards */}
        <section id="menu">
          <div className="wrap">
            <div className="sec-head">
              <div className="rule"></div>
              <h2>One app, every craving</h2>
              <p>
                From a slow-cooked biryani to a late-night cheesecake, Munchly brings the full spread of your
                city&rsquo;s best kitchens to one place — hot, fresh and tracked live to your door.
              </p>
            </div>
            <div className="cards">
              <article className="card">
                <img src="/images/biryani.jpg" alt="Biryani served in copper bowls" />
                <div className="card-body">
                  <h3>Biryani &amp; North Indian</h3>
                  <p>
                    Slow-cooked biryani, rich curries and fresh naans from kitchens that treat every plate like
                    a celebration.
                  </p>
                  <Link className="more" to="/restaurants?cuisine=Biryani">
                    Order Biryani &rarr;
                  </Link>
                </div>
              </article>
              <article className="card">
                <img src="/images/pizza.jpg" alt="Pizza slices with onions and fresh herbs" />
                <div className="card-body">
                  <h3>Pizza, Burgers &amp; More</h3>
                  <p>
                    Wood-fired pizzas, loaded burgers and street-food rolls for the nights you want something
                    quick and happy.
                  </p>
                  <Link className="more" to="/restaurants?cuisine=Pizza">
                    Order Pizza &amp; Burgers &rarr;
                  </Link>
                </div>
              </article>
              <article className="card">
                <img src="/images/cheesecake.jpg" alt="A slice of blueberry cheesecake" />
                <div className="card-body">
                  <h3>Desserts &amp; Drinks</h3>
                  <p>
                    Cheesecakes, brownies, waffles and cold coffee — the sweet finish to every order, delivered
                    right behind the main course.
                  </p>
                  <Link className="more" to="/restaurants?cuisine=Desserts">
                    Order Desserts &rarr;
                  </Link>
                </div>
              </article>
            </div>
            <p className="note">
              Photographs shown are from Munchly kitchens. New dishes and offers are added often.
            </p>
          </div>
        </section>

        {/* Steps */}
        <section className="steps-sec" id="steps">
          <div className="wrap">
            <div className="sec-head">
              <div className="rule"></div>
              <h2>Ordering, in three simple steps</h2>
              <p>
                No long calls or waiting on hold — your whole order goes from craving to doorstep inside one
                app.
              </p>
            </div>
            <div className="steps">
              <div className="step">
                <div className="num">01</div>
                <h3>Tell us your craving</h3>
                <p>
                  Pick a craving or browse the kitchens below. Choose your dishes, customise them and add them
                  to your cart.
                </p>
              </div>
              <div className="step">
                <div className="num">02</div>
                <h3>We cook &amp; ride</h3>
                <p>
                  The kitchen starts cooking the moment you pay. A Munchly rider picks up your order and heads
                  your way.
                </p>
              </div>
              <div className="step">
                <div className="num">03</div>
                <h3>Track it live</h3>
                <p>
                  Follow your rider on the live map and meet your food at the door — with help just a tap away.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Order builder */}
        <section id="order">
          <div className="wrap enquiry-grid">
            <div className="enquiry-copy">
              <div className="rule"></div>
              <h2>Find your next meal</h2>
              <p>
                Dinner ideas in Indiranagar run out fast. Tell us what you feel like eating and Munchly will
                open the right kitchens — with live offers, honest ratings and delivery times up front.
              </p>
              <div className="contact-lines">
                <Link to="/restaurants">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M4 3v7a2 2 0 0 0 2 2h0a2 2 0 0 0 2-2V3" />
                    <path d="M6 12v9" />
                    <path d="M17 3c-1.7 1.5-2.5 3.5-2.5 6s.8 4.5 2.5 6v6" />
                    <path d="M17 3v8" />
                  </svg>
                  <span>
                    Browse all kitchens
                    <small>See who is cooking near you</small>
                  </span>
                </Link>
                <Link to="/orders">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M6 2h12l1 20H5L6 2Z" />
                    <path d="M9 9h6M9 13h6M9 17h4" />
                  </svg>
                  <span>
                    Your orders
                    <small>Track a live order or see past ones</small>
                  </span>
                </Link>
              </div>
            </div>

            <form className="builder" id="enquiryForm" onSubmit={submitOrder}>
              <h3>Plan your order</h3>
              <p className="sub">Fill this in and jump straight to the right kitchens on Munchly.</p>
              <div className="field">
                <label htmlFor="fName">Your name</label>
                <input
                  id="fName"
                  type="text"
                  autoComplete="name"
                  placeholder="e.g. Rakesh Sharma"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </div>
              <div className="two">
                <div className="field">
                  <label htmlFor="fEvent">Craving</label>
                  <select id="fEvent" value={craving} onChange={(event) => setCraving(event.target.value)}>
                    {CRAVINGS.map((item) => (
                      <option key={item}>{item}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="fDate">Delivery date</label>
                  <input
                    id="fDate"
                    type="date"
                    min={todayIso()}
                    value={date}
                    onChange={(event) => setDate(event.target.value)}
                  />
                </div>
              </div>
              <div className="field">
                <label htmlFor="fGuests">People (approx.)</label>
                <input
                  id="fGuests"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  placeholder="e.g. 4"
                  value={people}
                  onChange={(event) => setPeople(event.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="fNote">Anything else? (optional)</label>
                <textarea
                  id="fNote"
                  placeholder="e.g. Less spicy, no onion."
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                ></textarea>
              </div>
              <div className="preview" aria-live="polite">
                <span className="pk">Your order idea</span>
                <span id="previewText">{previewText}</span>
              </div>
              <button type="submit" className="btn btn-wa">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M3 11h18l-2 8H5l-2-8Z" />
                  <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                </svg>
                Find this food on Munchly
              </button>
              <p className="form-note">Opens the menu filtered to your craving — pick dishes and check out.</p>
            </form>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" style={{ paddingTop: 8 }}>
          <div className="wrap">
            <div className="sec-head">
              <div className="rule"></div>
              <h2>Questions food lovers ask</h2>
            </div>
            <div className="faq">
              <details>
                <summary>How do I track my order?</summary>
                <p>
                  Open <Link to="/orders">your Orders page</Link>, or tap the track button at the bottom of the
                  screen. You can follow your rider on the live map and see the latest delivery status.
                </p>
              </details>
              <details>
                <summary>What can I order on Munchly?</summary>
                <p>
                  Munchly brings together eight kitchens in Indiranagar, Bengaluru — biryani, North Indian,
                  South Indian, pizza, burgers, Chinese, rolls, desserts and drinks. New dishes and offers are
                  added often.
                </p>
              </details>
              <details>
                <summary>How do delivery charges and offers work?</summary>
                <p>
                  Delivery, taxes and any offer are shown in your cart before you pay. Use WELCOME50 for 50% off
                  up to &#8377;100, MUNCH100 for flat &#8377;100 off above &#8377;599, or FREEDEL for free
                  delivery above &#8377;299.
                </p>
              </details>
              <details>
                <summary>Where does Munchly deliver?</summary>
                <p>
                  Munchly currently delivers in and around Indiranagar, Bengaluru. Check your address at
                  checkout and we will confirm if a kitchen serves you.
                </p>
              </details>
              <details>
                <summary>Can I order for a group?</summary>
                <p>
                  Yes — add as many dishes as you like to one cart. The bill shows every item, tax, delivery and
                  any offer before you pay. Pay by UPI, Paytm, card or cash on delivery.
                </p>
              </details>
            </div>
          </div>
        </section>

        {/* Visit */}
        <section className="visit" id="visit">
          <div className="wrap visit-grid">
            <div>
              <div className="rule"></div>
              <h2>Munchly, at your door</h2>
              <p>
                No queues and no waiting for a table. Open the menu, pick your dishes, and let the kitchen and a
                rider do the rest — from the first craving to the last bite.
              </p>
              <div className="cta-row" style={{ marginTop: 22 }}>
                <Link className="btn btn-maroon" to="/restaurants">
                  Order Now
                </Link>
                <Link className="btn btn-outline" to="/orders">
                  View Your Orders
                </Link>
              </div>
            </div>
            <div className="visit-card">
              <dl>
                <div>
                  <dt>Service</dt>
                  <dd>Food delivery, tracked live</dd>
                </div>
                <div>
                  <dt>Delivery area</dt>
                  <dd>Indiranagar, Bengaluru</dd>
                </div>
                <div>
                  <dt>Payments</dt>
                  <dd>UPI, Paytm, card or cash on delivery</dd>
                </div>
              </dl>
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <div className="wrap">
          <Link className="brand" to="/">
            Munchly<small>Food delivery</small>
          </Link>
          <p style={{ marginTop: 16 }}>
            Biryani, pizza, burgers, desserts and more from the best kitchens in Indiranagar, Bengaluru — cooked
            fresh and tracked live to your door. Crave it, tap it, track it.
          </p>
          <p className="fine">
            <strong>Munchly</strong> — crave it, tap it, track it. Menu, prices and offers are shown in Indian
            rupees (&#8377;).
          </p>
        </div>
      </footer>

      <div className="action-bar">
        <Link className="btn btn-maroon" to="/orders">
          View Orders
        </Link>
        <Link className="btn btn-wa" to="/restaurants">
          Order Now
        </Link>
      </div>
    </div>
  );
}
