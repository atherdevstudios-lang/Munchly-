import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { fetchAdvice, fetchAnalytics, sendAdviceChat } from './api';
import { changeVsPrevious, TrendChart, type Change, type TrendPoint } from './charts';
import { formatWhen, inr, num, prettyPath } from './format';
import type { AdviceChatMessage, AdviceData, OwnerData, OrderRow, Role, StaffData } from './types';

type Page = 'overview' | 'orders' | 'visitors' | 'logins' | 'locations' | 'revenue' | 'advice';
type Data = OwnerData | StaffData;

const OWNER_PAGES: Array<{ id: Page; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'orders', label: 'Orders' },
  { id: 'visitors', label: 'Visitors' },
  { id: 'logins', label: 'Logins' },
  { id: 'locations', label: 'Locations' },
  { id: 'revenue', label: 'Revenue' },
  { id: 'advice', label: 'AI Advice' },
];

function DeltaBadge({ change }: { change: Change }) {
  const icon = change.dir === 'up' ? '▲' : change.dir === 'down' ? '▼' : '•';
  return (
    <span className={`delta ${change.dir}`}>
      {icon} {change.text}
    </span>
  );
}

function StatCard({ label, value, delta, hint }: { label: string; value: string; delta?: Change; hint?: string }) {
  return (
    <div className="card stat">
      <div className="stat-head">
        <span className="stat-label">{label}</span>
        {delta && <DeltaBadge change={delta} />}
      </div>
      <div className="stat-value">{value}</div>
      {hint && <div className="stat-hint">{hint}</div>}
    </div>
  );
}

interface GraphSpec {
  chartId: string;
  title: string;
  subtitle: string;
  total: string;
  delta: Change;
  points: TrendPoint[];
  color: string;
  money?: boolean;
}

// Lets any graph card open the large graph view.
const OpenGraphContext = createContext<((graph: GraphSpec) => void) | null>(null);

function GraphCard({ chartId, title, subtitle, total, delta, points, color, money = false }: GraphSpec) {
  const openGraph = useContext(OpenGraphContext);
  const spec: GraphSpec = { chartId, title, subtitle, total, delta, points, color, money };

  function open() {
    openGraph?.(spec);
  }

  return (
    <article
      className={`card graph-card ${openGraph ? 'openable' : ''}`}
      role={openGraph ? 'button' : undefined}
      tabIndex={openGraph ? 0 : undefined}
      aria-label={openGraph ? `Open the ${title} graph` : undefined}
      onClick={openGraph ? open : undefined}
      onKeyDown={
        openGraph
          ? (event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                open();
              }
            }
          : undefined
      }
    >
      <div className="graph-head">
        <div>
          <h3>{title}</h3>
          <p>{subtitle}</p>
        </div>
        <div className="graph-head-side">
          <DeltaBadge change={delta} />
          {openGraph && (
            <span className="graph-expand" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5" />
              </svg>
              Open
            </span>
          )}
        </div>
      </div>
      <div className="graph-total">{total}</div>
      <TrendChart chartId={chartId} points={points} color={color} money={money} />
    </article>
  );
}

function GraphModal({ graph, onClose }: { graph: GraphSpec; onClose: () => void }) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  return (
    <div
      className="graph-modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="graph-modal" role="dialog" aria-modal="true" aria-label={`${graph.title} graph`}>
        <div className="graph-modal-head">
          <div>
            <h3>{graph.title}</h3>
            <p>{graph.subtitle}</p>
          </div>
          <button className="graph-modal-close" type="button" onClick={onClose} aria-label="Close graph" autoFocus>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <div className="graph-modal-total">
          <span>{graph.total}</span>
          <DeltaBadge change={graph.delta} />
        </div>
        <TrendChart
          chartId={`${graph.chartId}-big`}
          points={graph.points}
          color={graph.color}
          money={graph.money}
        />
      </div>
    </div>
  );
}

function OrdersTable({ orders }: { orders: OrderRow[] }) {
  if (orders.length === 0) return <div className="empty">No orders in this period yet.</div>;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Order</th>
            <th>Time</th>
            <th>Restaurant</th>
            <th>Customer</th>
            <th>Location</th>
            <th>Items</th>
            <th>Total</th>
            <th>Payment</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => (
            <tr key={order.id}>
              <td className="mono">#{order.id.slice(-6)}</td>
              <td>{formatWhen(order.createdAt)}</td>
              <td>{order.restaurantName}</td>
              <td>{order.customerName}</td>
              <td>
                {order.area}
                {order.city ? `, ${order.city}` : ''}
              </td>
              <td className="items-cell">{order.items.map((item) => `${item.qty}× ${item.name}`).join(', ')}</td>
              <td className="amount">{inr(order.total)}</td>
              <td>
                <span className="capitalize">{order.paymentMethod}</span>{' '}
                <span className="muted">· {order.paymentStatus}</span>
              </td>
              <td>
                <span className={`status status-${order.status}`}>{order.status.replace(/_/g, ' ')}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function OrdersPage({ data, prevLabel, staff }: { data: Data; prevLabel: string; staff: boolean }) {
  const ordersDaily: Array<{ date: string; orders: number }> = data.daily;
  const totalOrders = data.orders.length;
  return (
    <div className="page-stack">
      <div className="graph-grid single">
        <GraphCard
          chartId="orders"
          title="Orders"
          subtitle="Orders placed each day"
          total={num(totalOrders)}
          delta={changeVsPrevious(totalOrders, data.previous.orders)}
          points={ordersDaily.map((day) => ({ date: day.date, value: day.orders }))}
          color="#6d3bd4"
        />
      </div>
      <div className="card">
        <div className="card-head">
          <h3>Order list</h3>
          <span className="muted">
            {totalOrders} {totalOrders === 1 ? 'order' : 'orders'} · {prevLabel}
          </span>
        </div>
        <OrdersTable orders={data.orders} />
      </div>
      {staff && <p className="info-note">Staff sign-in shows orders only. Revenue, visitors, logins and locations are hidden.</p>}
    </div>
  );
}

function OwnerOverview({ owner, prevLabel }: { owner: OwnerData; prevLabel: string }) {
  const totals = owner.totals;
  const previous = owner.previous;
  return (
    <div className="page-stack">
      <div className="stat-grid">
        <StatCard
          label="Visitors"
          value={num(totals.visitors)}
          delta={changeVsPrevious(totals.visitors, previous.visitors)}
          hint={`Unique visitors · ${prevLabel}`}
        />
        <StatCard
          label="Orders"
          value={num(totals.orders)}
          delta={changeVsPrevious(totals.orders, previous.orders)}
          hint={`Orders placed · ${prevLabel}`}
        />
        <StatCard
          label="Logins"
          value={num(totals.logins)}
          delta={changeVsPrevious(totals.logins, previous.logins)}
          hint={`Website sign-ins · ${prevLabel}`}
        />
        <StatCard
          label="Revenue"
          value={inr(totals.revenue)}
          delta={changeVsPrevious(totals.revenue, previous.revenue)}
          hint={`Order value · ${prevLabel}`}
        />
      </div>
      <div className="graph-grid">
        <GraphCard
          chartId="visitors"
          title="Visitors"
          subtitle="Unique visitors each day"
          total={num(totals.visitors)}
          delta={changeVsPrevious(totals.visitors, previous.visitors)}
          points={owner.daily.map((day) => ({ date: day.date, value: day.visitors }))}
          color="#ff532e"
        />
        <GraphCard
          chartId="orders"
          title="Orders"
          subtitle="Orders placed each day"
          total={num(totals.orders)}
          delta={changeVsPrevious(totals.orders, previous.orders)}
          points={owner.daily.map((day) => ({ date: day.date, value: day.orders }))}
          color="#6d3bd4"
        />
        <GraphCard
          chartId="logins"
          title="Logins"
          subtitle="Website sign-ins each day"
          total={num(totals.logins)}
          delta={changeVsPrevious(totals.logins, previous.logins)}
          points={owner.daily.map((day) => ({ date: day.date, value: day.logins }))}
          color="#0f8a4e"
        />
      </div>
      <div className="two-col">
        <div className="card">
          <div className="card-head">
            <h3>Top cities</h3>
            <span className="muted">Visitors and logins</span>
          </div>
          {owner.cities.length === 0 ? (
            <div className="empty">No location data yet.</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>City</th>
                    <th>Visits</th>
                    <th>Logins</th>
                  </tr>
                </thead>
                <tbody>
                  {owner.cities.slice(0, 6).map((city) => (
                    <tr key={city.city}>
                      <td>{city.city}</td>
                      <td>{num(city.visits)}</td>
                      <td>{num(city.logins)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="card">
          <div className="card-head">
            <h3>Latest orders</h3>
            <span className="muted">{prevLabel}</span>
          </div>
          {owner.orders.length === 0 ? (
            <div className="empty">No orders in this period yet.</div>
          ) : (
            <ul className="plain-list">
              {owner.orders.slice(0, 5).map((order) => (
                <li key={order.id}>
                  <div>
                    <strong>{order.restaurantName}</strong>
                    <small>
                      {order.customerName} · {order.area}
                    </small>
                  </div>
                  <span className="amount">{inr(order.total)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

function VisitorsPage({ owner, prevLabel }: { owner: OwnerData; prevLabel: string }) {
  const totals = owner.totals;
  const previous = owner.previous;
  return (
    <div className="page-stack">
      <div className="stat-grid two">
        <StatCard
          label="Unique visitors"
          value={num(totals.visitors)}
          delta={changeVsPrevious(totals.visitors, previous.visitors)}
          hint={`People who opened the site · ${prevLabel}`}
        />
        <StatCard
          label="Page views"
          value={num(totals.visits)}
          delta={changeVsPrevious(totals.visits, previous.visits)}
          hint={`Pages opened on the site · ${prevLabel}`}
        />
      </div>
      <div className="graph-grid single">
        <GraphCard
          chartId="visitors"
          title="Visitors"
          subtitle="Unique visitors each day"
          total={num(totals.visitors)}
          delta={changeVsPrevious(totals.visitors, previous.visitors)}
          points={owner.daily.map((day) => ({ date: day.date, value: day.visitors }))}
          color="#ff532e"
        />
      </div>
      <div className="card">
        <div className="card-head">
          <h3>Most visited pages</h3>
          <span className="muted">{prevLabel}</span>
        </div>
        {owner.topPages.length === 0 ? (
          <div className="empty">No page views in this period yet.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Page</th>
                  <th>Path</th>
                  <th>Views</th>
                </tr>
              </thead>
              <tbody>
                {owner.topPages.map((page) => (
                  <tr key={page.path}>
                    <td>{prettyPath(page.path)}</td>
                    <td className="mono">{page.path}</td>
                    <td>{num(page.visits)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function LoginsPage({ owner, prevLabel }: { owner: OwnerData; prevLabel: string }) {
  const totals = owner.totals;
  const previous = owner.previous;
  return (
    <div className="page-stack">
      <div className="stat-grid two">
        <StatCard
          label="Logins"
          value={num(totals.logins)}
          delta={changeVsPrevious(totals.logins, previous.logins)}
          hint={`Sign-ins on the website · ${prevLabel}`}
        />
      </div>
      <div className="graph-grid single">
        <GraphCard
          chartId="logins"
          title="Logins"
          subtitle="Website sign-ins each day"
          total={num(totals.logins)}
          delta={changeVsPrevious(totals.logins, previous.logins)}
          points={owner.daily.map((day) => ({ date: day.date, value: day.logins }))}
          color="#0f8a4e"
        />
      </div>
      <div className="card">
        <div className="card-head">
          <h3>Recent logins</h3>
          <span className="muted">{prevLabel}</span>
        </div>
        {owner.recentLogins.length === 0 ? (
          <div className="empty">No logins in this period yet.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Method</th>
                  <th>City</th>
                  <th>Time</th>
                </tr>
              </thead>
              <tbody>
                {owner.recentLogins.map((login) => (
                  <tr key={login.id}>
                    <td>{login.name}</td>
                    <td>{login.email || '—'}</td>
                    <td className="capitalize">{login.provider}</td>
                    <td>
                      {login.city}
                      {login.country ? `, ${login.country}` : ''}
                    </td>
                    <td>{formatWhen(login.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function LocationsPage({ owner, prevLabel }: { owner: OwnerData; prevLabel: string }) {
  return (
    <div className="page-stack">
      <div className="card">
        <div className="card-head">
          <h3>Visitors by city</h3>
          <span className="muted">{prevLabel}</span>
        </div>
        <p className="info-note">City comes from the visitor's network location on the website.</p>
        {owner.cities.length === 0 ? (
          <div className="empty">No visitor location data yet.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>City</th>
                  <th>Visits</th>
                  <th>Logins</th>
                </tr>
              </thead>
              <tbody>
                {owner.cities.map((city) => (
                  <tr key={city.city}>
                    <td>{city.city}</td>
                    <td>{num(city.visits)}</td>
                    <td>{num(city.logins)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <div className="card">
        <div className="card-head">
          <h3>Orders by area</h3>
          <span className="muted">{prevLabel}</span>
        </div>
        <p className="info-note">Area comes from the delivery address on each order.</p>
        {owner.areas.length === 0 ? (
          <div className="empty">No orders in this period yet.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Area</th>
                  <th>City</th>
                  <th>Orders</th>
                  <th>Revenue</th>
                </tr>
              </thead>
              <tbody>
                {owner.areas.map((area) => (
                  <tr key={`${area.area}-${area.city}`}>
                    <td>{area.area}</td>
                    <td>{area.city || '—'}</td>
                    <td>{num(area.orders)}</td>
                    <td className="amount">{inr(area.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function RevenuePage({ owner, prevLabel }: { owner: OwnerData; prevLabel: string }) {
  const totals = owner.totals;
  const previous = owner.previous;
  const maxRevenue = Math.max(...owner.revenueByRestaurant.map((item) => item.revenue), 1);
  return (
    <div className="page-stack">
      <div className="stat-grid">
        <StatCard
          label="Total revenue"
          value={inr(totals.revenue)}
          delta={changeVsPrevious(totals.revenue, previous.revenue)}
          hint={`Order value · ${prevLabel}`}
        />
        <StatCard
          label="Orders"
          value={num(totals.orders)}
          delta={changeVsPrevious(totals.orders, previous.orders)}
          hint={`Orders placed · ${prevLabel}`}
        />
        <StatCard label="Average order value" value={inr(totals.avgOrderValue)} hint="Revenue divided by orders" />
      </div>
      <div className="graph-grid single">
        <GraphCard
          chartId="revenue"
          title="Revenue"
          subtitle="Order revenue each day"
          total={inr(totals.revenue)}
          delta={changeVsPrevious(totals.revenue, previous.revenue)}
          points={owner.daily.map((day) => ({ date: day.date, value: day.revenue }))}
          color="#f08c00"
          money
        />
      </div>
      <div className="card">
        <div className="card-head">
          <h3>Revenue by restaurant</h3>
          <span className="muted">{prevLabel}</span>
        </div>
        {owner.revenueByRestaurant.length === 0 ? (
          <div className="empty">No revenue in this period yet.</div>
        ) : (
          <div className="bar-list">
            {owner.revenueByRestaurant.map((item) => (
              <div className="bar-row" key={item.restaurant}>
                <div className="bar-top">
                  <strong>{item.restaurant}</strong>
                  <span>
                    {inr(item.revenue)}{' '}
                    <span className="muted">
                      · {item.orders} {item.orders === 1 ? 'order' : 'orders'}
                    </span>
                  </span>
                </div>
                <div className="bar-track">
                  <div
                    className="bar-fill"
                    style={{ width: `${Math.max(4, Math.round((item.revenue / maxRevenue) * 100))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// Opens Munchly Studio on the website with the advice ready in the AI box.
function studioLink(baseUrl: string, prompt: string) {
  return `${baseUrl}/editor?prompt=${encodeURIComponent(prompt.replace(/\s+/g, ' ').trim().slice(0, 600))}`;
}

function AdvicePage({ baseUrl, password, days }: { baseUrl: string; password: string; days: number }) {
  const [advice, setAdvice] = useState<AdviceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [chat, setChat] = useState<AdviceChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [chatError, setChatError] = useState('');

  const load = useCallback(
    async (refresh: boolean) => {
      setLoading(true);
      setError('');
      try {
        const result = await fetchAdvice(baseUrl, password, days, refresh);
        setAdvice(result);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'The AI could not analyse the data. Try again.');
      } finally {
        setLoading(false);
      }
    },
    [baseUrl, password, days],
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  const sendChat = useCallback(async () => {
    const text = chatInput.trim();
    if (!text || chatBusy) return;
    const next: AdviceChatMessage[] = [...chat, { role: 'user', content: text.slice(0, 1200) }];
    setChat(next);
    setChatInput('');
    setChatBusy(true);
    setChatError('');
    try {
      const reply = await sendAdviceChat(baseUrl, password, days, next.slice(-12));
      setChat((prev) => [...prev, { role: 'assistant', content: reply }]);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'The AI could not answer. Try again.');
    } finally {
      setChatBusy(false);
    }
  }, [baseUrl, password, days, chat, chatInput, chatBusy]);

  return (
    <div className="page-stack">
      <div className="card advice-hero">
        <div className="advice-hero-text">
          <span className="ai-tag">AI</span>
          <h2>AI website advisor</h2>
          <p>
            It reads your visitors, orders, logins and revenue for the last {days} days. Then it tells you what to
            improve on your website.
          </p>
        </div>
        <button className="btn primary" type="button" onClick={() => void load(true)} disabled={loading}>
          {loading ? 'Analysing…' : advice ? 'Analyse again' : 'Analyse my website'}
        </button>
      </div>

      {loading && !advice && (
        <div className="card state-card">AI is reading your website data… This can take a few seconds.</div>
      )}

      {error && (
        <div className="card state-card error-state" role="alert">
          <p>{error}</p>
          <button className="btn primary small" type="button" onClick={() => void load(true)} disabled={loading}>
            Try again
          </button>
        </div>
      )}

      {!error && advice && (
        <>
          {loading && <div className="refresh-note">Getting fresh advice…</div>}
          <div className="card advice-result">
            <div className="advice-result-head">
              <div>
                <span className="stat-label">Main finding · last {days} days</span>
                <h2>{advice.headline}</h2>
              </div>
              {advice.generatedAt && <span className="muted">Made {formatWhen(advice.generatedAt)}</span>}
            </div>
            {advice.summary && <p className="advice-summary">{advice.summary}</p>}
            {advice.focus && (
              <div className="advice-focus">
                <strong>Start here:</strong> {advice.focus}
              </div>
            )}
          </div>
          <div className="advice-list">
            {advice.suggestions.map((item, index) => (
              <article className={`card advice-card priority-${item.priority}`} key={`${item.title}-${index}`}>
                <div className="advice-card-head">
                  <span className="advice-num">{index + 1}</span>
                  <h3>{item.title}</h3>
                  <span className={`priority ${item.priority}`}>{item.priority} priority</span>
                </div>
                <p className="advice-detail">{item.detail}</p>
                <div className="advice-action">
                  <strong>Do this:</strong> {item.action}
                </div>
                <a
                  className="btn primary small apply-btn"
                  href={studioLink(baseUrl, `Apply this advice to my Munchly website: ${item.title}. ${item.action}`)}
                  target="_blank"
                  rel="noreferrer"
                >
                  Apply in Munchly Studio →
                </a>
              </article>
            ))}
          </div>
          <p className="info-note">
            The AI only reads your dashboard numbers. It does not change your website by itself. Click Apply in
            Munchly Studio to open the editor with the advice ready. Sign in to Studio and publish to make it live.
          </p>
        </>
      )}

      <div className="card advice-chat">
        <div className="card-head">
          <h3>Ask the AI</h3>
          <span className="muted">Uses the last {days} days</span>
        </div>
        <p className="info-note">
          Type a question about your website numbers. Ask for more ideas, a plan for a page, or why a number
          changed.
        </p>
        {chat.length > 0 && (
          <div className="chat-list" aria-live="polite">
            {chat.map((message, index) => (
              <div className={`chat-msg ${message.role}`} key={index}>
                <span className="chat-who">{message.role === 'user' ? 'You' : 'AI'}</span>
                <p>{message.content}</p>
                {message.role === 'assistant' && (
                  <a
                    className="chat-apply"
                    href={studioLink(baseUrl, message.content)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Apply in Munchly Studio →
                  </a>
                )}
              </div>
            ))}
            {chatBusy && (
              <div className="chat-msg assistant">
                <span className="chat-who">AI</span>
                <p>Thinking…</p>
              </div>
            )}
          </div>
        )}
        {chatError && (
          <div className="form-error" role="alert">
            {chatError}
          </div>
        )}
        <form
          className="chat-form"
          onSubmit={(event) => {
            event.preventDefault();
            void sendChat();
          }}
        >
          <textarea
            className="chat-input"
            value={chatInput}
            onChange={(event) => setChatInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                void sendChat();
              }
            }}
            placeholder="Ask the AI, for example: How can I get more first orders?"
            rows={2}
            maxLength={1200}
            aria-label="Ask the AI"
          />
          <button className="btn primary" type="submit" disabled={chatBusy || !chatInput.trim()}>
            {chatBusy ? 'Sending…' : 'Ask AI'}
          </button>
        </form>
      </div>
    </div>
  );
}

function renderOwnerPage(
  page: Page,
  owner: OwnerData,
  prevLabel: string,
  ctx: { baseUrl: string; password: string; days: number },
) {
  if (page === 'overview') return <OwnerOverview owner={owner} prevLabel={prevLabel} />;
  if (page === 'orders') return <OrdersPage data={owner} prevLabel={prevLabel} staff={false} />;
  if (page === 'visitors') return <VisitorsPage owner={owner} prevLabel={prevLabel} />;
  if (page === 'logins') return <LoginsPage owner={owner} prevLabel={prevLabel} />;
  if (page === 'locations') return <LocationsPage owner={owner} prevLabel={prevLabel} />;
  if (page === 'advice') {
    return <AdvicePage key={ctx.days} baseUrl={ctx.baseUrl} password={ctx.password} days={ctx.days} />;
  }
  return <RevenuePage owner={owner} prevLabel={prevLabel} />;
}

interface DashboardProps {
  baseUrl: string;
  role: Role;
  password: string;
  onSignOut: () => void;
  onChangeWebsite: () => void;
}

export default function Dashboard({ baseUrl, role, password, onSignOut, onChangeWebsite }: DashboardProps) {
  const [days, setDays] = useState(14);
  const [page, setPage] = useState<Page>(() => (role === 'owner' ? 'overview' : 'orders'));
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [openGraph, setOpenGraph] = useState<GraphSpec | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await fetchAnalytics(baseUrl, password, role, days);
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load dashboard data. Try again.');
    } finally {
      setLoading(false);
    }
  }, [baseUrl, password, role, days]);

  useEffect(() => {
    void load();
  }, [load]);

  const navPages = role === 'owner' ? OWNER_PAGES : OWNER_PAGES.filter((item) => item.id === 'orders');
  const activePage: Page = navPages.some((item) => item.id === page) ? page : 'orders';
  const prevLabel = `vs previous ${days} days`;
  const host = baseUrl.replace(/^https?:\/\//, '');

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">M</span>
          <div className="brand-text">
            <strong>Munchly Insights</strong>
            <span title={baseUrl}>{host}</span>
          </div>
        </div>
        <div className="top-actions">
          <span className={`role-badge ${role}`}>{role === 'owner' ? 'Owner' : 'Staff'}</span>
          <button className="btn ghost small" type="button" onClick={onChangeWebsite}>
            Change website
          </button>
          <button className="btn ghost small" type="button" onClick={onSignOut}>
            Sign out
          </button>
        </div>
      </header>

      <nav className="tabs" aria-label="Dashboard pages">
        {navPages.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`tab ${activePage === item.id ? 'active' : ''}`}
            onClick={() => setPage(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>

      <div className="toolbar">
        <p className="toolbar-note">
          {role === 'owner'
            ? 'Owner view: orders, visitors, logins, locations and revenue.'
            : 'Staff view: you can see orders only.'}
        </p>
        <div className="range" role="group" aria-label="Time range">
          {[7, 14, 30].map((value) => (
            <button
              key={value}
              type="button"
              className={`range-btn ${days === value ? 'active' : ''}`}
              onClick={() => setDays(value)}
            >
              {value} days
            </button>
          ))}
        </div>
      </div>

      {loading && !data && <div className="card state-card">Loading dashboard…</div>}

      {error && (
        <div className="card state-card error-state" role="alert">
          <p>{error}</p>
          <button className="btn primary small" type="button" onClick={() => void load()}>
            Try again
          </button>
        </div>
      )}

      {!error && data && (
        <>
          {loading && <div className="refresh-note">Updating…</div>}
          <OpenGraphContext.Provider value={setOpenGraph}>
            <div className="page-stage" key={`${role}-${activePage}`}>
              {role === 'owner' && data.role === 'owner' &&
                renderOwnerPage(activePage, data, prevLabel, { baseUrl, password, days })}
              {role === 'staff' && data.role === 'staff' && <OrdersPage data={data} prevLabel={prevLabel} staff />}
            </div>
          </OpenGraphContext.Provider>
        </>
      )}

      {openGraph && <GraphModal graph={openGraph} onClose={() => setOpenGraph(null)} />}
    </div>
  );
}
