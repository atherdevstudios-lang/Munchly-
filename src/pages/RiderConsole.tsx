import {
  Activity,
  AlertCircle,
  ArrowLeft,
  Bike,
  CheckCircle2,
  Info,
  KeyRound,
  MapPin,
  Navigation,
  Radio,
  RefreshCw,
  Send,
  Signal,
  Square,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { STATUS_META, paymentLabel } from '../lib/format';
import type { RiderAssignment, TrackSnapshot } from '../types';

const KEY_STORAGE = 'munchly_rider_key';

interface RiderOrdersResponse {
  orders: RiderAssignment[];
}

interface RiderUpdateResponse {
  ok: boolean;
  tracking: TrackSnapshot;
}

interface LogEntry {
  id: number;
  time: string;
  text: string;
  tone: 'ok' | 'error' | 'info';
}

function initialKey(): string {
  try {
    return sessionStorage.getItem(KEY_STORAGE) || 'rider-demo-key';
  } catch {
    return 'rider-demo-key';
  }
}

function applyTracking(assignment: RiderAssignment, tracking: TrackSnapshot): RiderAssignment {
  return {
    ...assignment,
    status: tracking.status,
    progress: tracking.progress,
    etaMinutes: tracking.etaMinutes,
    riderLat: tracking.rider.lat,
    riderLng: tracking.rider.lng,
    trackingMode: 'rider',
  };
}

export default function RiderConsole() {
  const { notify } = useApp();
  const startKeyRef = useRef(initialKey());
  const [keyInput, setKeyInput] = useState(startKeyRef.current);
  const [activeKey, setActiveKey] = useState(startKeyRef.current);
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [assignments, setAssignments] = useState<RiderAssignment[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [relaying, setRelaying] = useState(false);
  const [log, setLog] = useState<LogEntry[]>([]);

  const watchIdRef = useRef<number | null>(null);
  const lastSentRef = useRef(0);
  const logIdRef = useRef(0);

  const selected = assignments.find((assignment) => assignment.id === selectedId) ?? null;

  const addLog = useCallback((text: string, tone: LogEntry['tone'] = 'info') => {
    logIdRef.current += 1;
    const entry: LogEntry = {
      id: logIdRef.current,
      time: new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', second: '2-digit' }),
      text,
      tone,
    };
    setLog((prev) => [entry, ...prev].slice(0, 12));
  }, []);

  const stopWatch = useCallback(() => {
    if (watchIdRef.current !== null) {
      if ('geolocation' in navigator) navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setRelaying(false);
  }, []);

  const loadAssignments = useCallback(
    async (key: string, manual: boolean) => {
      setLoading(true);
      setError(null);
      try {
        const data = await api.get<RiderOrdersResponse>(`/api/rider/orders?key=${encodeURIComponent(key)}`);
        setAssignments(data.orders);
        setActiveKey(key);
        setConnected(true);
        try {
          sessionStorage.setItem(KEY_STORAGE, key);
        } catch {
          // Session storage is optional.
        }
        setSelectedId((prev) => {
          if (prev && data.orders.some((order) => order.id === prev)) return prev;
          return data.orders[0]?.id ?? null;
        });
        if (manual) notify('Rider console connected.');
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Could not connect to the rider API.';
        setConnected(false);
        setAssignments([]);
        setSelectedId(null);
        setError(message);
        if (manual) notify(message, 'error');
      } finally {
        setLoading(false);
      }
    },
    [notify],
  );

  useEffect(() => {
    void loadAssignments(startKeyRef.current, false);
  }, [loadAssignments]);

  // Clean up GPS watch if the page is closed.
  useEffect(
    () => () => {
      if (watchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    },
    [],
  );

  // Stop sharing when switching to a different delivery.
  useEffect(() => {
    if (watchIdRef.current !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setRelaying(false);
  }, [selectedId]);

  // Refresh assignments in the background while connected.
  useEffect(() => {
    if (!connected) return;
    const tick = () => {
      api
        .get<RiderOrdersResponse>(`/api/rider/orders?key=${encodeURIComponent(activeKey)}`)
        .then((data) => {
          setAssignments(data.orders);
          setSelectedId((prev) => {
            if (prev && data.orders.some((order) => order.id === prev)) return prev;
            return data.orders[0]?.id ?? null;
          });
        })
        .catch(() => {
          // Keep the last known list if a background refresh fails.
        });
    };
    const timer = window.setInterval(tick, 5000);
    return () => window.clearInterval(timer);
  }, [connected, activeKey]);

  const handleConnect = (event: FormEvent) => {
    event.preventDefault();
    const key = keyInput.trim();
    if (!key) {
      setError('Enter the rider access key to connect.');
      notify('Enter the rider access key.', 'error');
      return;
    }
    void loadAssignments(key, true);
  };

  const sendLocation = async (
    assignment: RiderAssignment,
    lat: number,
    lng: number,
    label: string,
    notifySuccess = false,
  ) => {
    try {
      const data = await api.post<RiderUpdateResponse>(
        `/api/rider/orders/${encodeURIComponent(assignment.id)}/location`,
        { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) },
        { 'x-rider-token': assignment.riderToken },
      );
      setAssignments((prev) =>
        prev.map((item) => (item.id === assignment.id ? applyTracking(item, data.tracking) : item)),
      );
      addLog(`${label}: POST location → 200 · ${STATUS_META[data.tracking.status].short}`, 'ok');
      if (notifySuccess) notify('Test location sent. Open the customer tracker to see it move.');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Location update failed.';
      addLog(`${label}: ${message}`, 'error');
      notify(message, 'error');
    }
  };

  const toggleGpsRelay = () => {
    if (!selected) return;
    if (relaying) {
      stopWatch();
      addLog('GPS relay stopped.', 'info');
      return;
    }
    if (!('geolocation' in navigator)) {
      const message = 'This browser does not support geolocation. Use Send test ping instead.';
      addLog(message, 'error');
      notify(message, 'error');
      return;
    }
    lastSentRef.current = 0;
    setRelaying(true);
    addLog('GPS relay started. Waiting for a location fix…', 'info');
    watchIdRef.current = navigator.geolocation.watchPosition(
      (position) => {
        const now = Date.now();
        if (now - lastSentRef.current < 2200) return;
        lastSentRef.current = now;
        void sendLocation(
          selected,
          position.coords.latitude,
          position.coords.longitude,
          `GPS ±${Math.round(position.coords.accuracy)}m`,
        );
      },
      (geoError) => {
        stopWatch();
        const message =
          geoError.code === 1
            ? 'Location permission denied. Allow location access or use Send test ping.'
            : 'Could not get a GPS fix. Use Send test ping instead.';
        addLog(message, 'error');
        notify(message, 'error');
      },
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 12000 },
    );
  };

  const sendTestPing = async () => {
    if (!selected) return;
    const step = 0.22;
    const nextLat = selected.riderLat + (selected.destLat - selected.riderLat) * step;
    const nextLng = selected.riderLng + (selected.destLng - selected.riderLng) * step;
    await sendLocation(selected, nextLat, nextLng, 'Test ping', true);
  };

  const markStatus = async (status: 'picked_up' | 'delivered') => {
    if (!selected) return;
    try {
      const data = await api.post<RiderUpdateResponse>(
        `/api/rider/orders/${encodeURIComponent(selected.id)}/status`,
        { status },
        { 'x-rider-token': selected.riderToken },
      );
      addLog(`POST status → 200 · ${STATUS_META[status].label}`, 'ok');
      notify(`Order marked ${STATUS_META[status].short.toLowerCase()}.`);
      if (status === 'delivered') {
        stopWatch();
        const remaining = assignments.filter((item) => item.id !== selected.id);
        setAssignments(remaining);
        setSelectedId(remaining[0]?.id ?? null);
      } else {
        setAssignments((prev) =>
          prev.map((item) => (item.id === selected.id ? applyTracking(item, data.tracking) : item)),
        );
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not update the order status.';
      addLog(message, 'error');
      notify(message, 'error');
    }
  };

  return (
    <div className="rider-page">
      <section className="rider-hero">
        <div className="container">
          <Link to="/" className="rider-back">
            <ArrowLeft size={16} />
            Back to customer app
          </Link>
          <div className="rider-hero-row">
            <div>
              <span className="eyebrow eyebrow--light">
                <Bike size={14} />
                Munchly rider
              </span>
              <h1>Rider console</h1>
              <p>Send live GPS from this phone. Every update lands on the customer&apos;s map in real time.</p>
            </div>
            <span className={`rider-conn ${connected ? 'is-on' : ''}`}>
              {connected ? <Wifi size={15} /> : <WifiOff size={15} />}
              {connected ? 'API connected' : 'Not connected'}
            </span>
          </div>

          <form className="rider-key-form" onSubmit={handleConnect}>
            <label htmlFor="rider-key">
              <KeyRound size={14} />
              Rider access key
            </label>
            <div className="rider-key-row">
              <input
                id="rider-key"
                type="password"
                value={keyInput}
                onChange={(event) => setKeyInput(event.target.value)}
                placeholder="rider-demo-key"
                autoComplete="off"
              />
              <button type="submit" className="btn btn--light btn--sm" disabled={loading}>
                {loading ? <span className="spinner spinner--dark" /> : <KeyRound size={15} />}
                {loading ? 'Connecting…' : 'Connect'}
              </button>
            </div>
            <p>
              Demo key: <code>rider-demo-key</code>. Set <code>RIDER_KEY</code> on the server to replace it.
            </p>
          </form>
        </div>
      </section>

      <div className="container rider-layout">
        <aside className="rider-assignments">
          <div className="rider-panel-head">
            <div>
              <h2>Active deliveries</h2>
              <span>
                {assignments.length} live order{assignments.length === 1 ? '' : 's'}
              </span>
            </div>
            <button
              type="button"
              className="icon-text-btn"
              onClick={() => void loadAssignments(activeKey, false)}
              disabled={loading}
            >
              <RefreshCw size={14} />
              Refresh
            </button>
          </div>

          {error ? (
            <div className="form-error rider-error" role="alert">
              <AlertCircle size={15} />
              {error}
            </div>
          ) : null}

          {loading && assignments.length === 0 ? (
            <div className="rider-empty">
              <span className="spinner spinner--dark" />
              <p>Looking for active deliveries…</p>
            </div>
          ) : null}

          {!loading && connected && assignments.length === 0 ? (
            <div className="rider-empty">
              <span className="rider-empty-icon">
                <Bike size={28} />
              </span>
              <h3>No active deliveries</h3>
              <p>
                Place an order in the customer app, or press the Track button and start a demo delivery. It will show
                up here within a few seconds.
              </p>
            </div>
          ) : null}

          <div className="assignment-list">
            {assignments.map((assignment) => (
              <button
                key={assignment.id}
                type="button"
                className={`assignment-card ${selectedId === assignment.id ? 'is-active' : ''}`}
                onClick={() => setSelectedId(assignment.id)}
              >
                <span className="assignment-top">
                  <strong>Order #{assignment.id.slice(-6).toUpperCase()}</strong>
                  <span className={`status-badge status-badge--${assignment.status}`}>
                    {STATUS_META[assignment.status].short}
                  </span>
                </span>
                <span className="assignment-route">
                  <Bike size={14} />
                  {assignment.restaurantName} → {assignment.area || 'Customer'}
                </span>
                <span className="assignment-bar">
                  <span style={{ width: `${Math.max(3, Math.min(100, assignment.progress))}%` }} />
                </span>
                <span className="assignment-meta">
                  <span>
                    {assignment.progress}% · {assignment.etaMinutes > 0 ? `${assignment.etaMinutes} min ETA` : 'Arriving now'}
                  </span>
                  <span>{assignment.trackingMode === 'rider' ? 'Rider GPS' : 'Auto route'}</span>
                </span>
              </button>
            ))}
          </div>
        </aside>

        <section className="rider-control">
          {!connected ? (
            <div className="rider-control-empty">
              <span className="rider-empty-icon">
                <KeyRound size={28} />
              </span>
              <h3>Connect to start delivering</h3>
              <p>Enter the rider access key above. With the demo key, active orders appear automatically.</p>
            </div>
          ) : !selected ? (
            <div className="rider-control-empty">
              <span className="rider-empty-icon">
                <Navigation size={28} />
              </span>
              <h3>Select a delivery</h3>
              <p>
                Pick an active order from the list to share its live location. New orders and demo deliveries appear
                here automatically.
              </p>
            </div>
          ) : (
            <>
              <div className="rider-control-head">
                <div>
                  <span className="eyebrow">Now delivering</span>
                  <h2>Order #{selected.id.slice(-6).toUpperCase()}</h2>
                  <p>
                    {selected.restaurantName} <span>→</span> {selected.area || 'Customer'} ·{' '}
                    {paymentLabel(selected.paymentMethod)}{' '}
                    {selected.paymentStatus === 'paid' ? '(paid)' : '(collect cash)'} · ₹{selected.total}
                  </p>
                </div>
                <span className={`status-badge status-badge--${selected.status}`}>
                  {STATUS_META[selected.status].short}
                </span>
              </div>

              <div className="rider-progress-card">
                <div className="rider-progress-top">
                  <div>
                    <strong>{selected.progress}%</strong>
                    <span>of the ride complete</span>
                  </div>
                  <div className="rider-eta-pill">
                    <strong>{selected.etaMinutes > 0 ? selected.etaMinutes : '0'}</strong>
                    <span>min ETA</span>
                  </div>
                </div>
                <div className="active-progress">
                  <span style={{ width: `${Math.max(4, Math.min(100, selected.progress))}%` }} />
                </div>
                <div className="rider-route-points">
                  <span>
                    <MapPin size={14} /> Pickup: {selected.restaurantName} ({selected.restaurantLat.toFixed(4)},{' '}
                    {selected.restaurantLng.toFixed(4)})
                  </span>
                  <span>
                    <Navigation size={14} /> Drop: {selected.area || 'Customer'} ({selected.destLat.toFixed(4)},{' '}
                    {selected.destLng.toFixed(4)})
                  </span>
                </div>
                <div className="rider-current-coords">
                  <span className="live-chip">
                    <span className="pulse-dot" />
                    RIDER GPS
                  </span>
                  <strong>
                    {selected.riderLat.toFixed(5)}, {selected.riderLng.toFixed(5)}
                  </strong>
                </div>
              </div>

              {relaying ? (
                <div className="relay-banner" role="status">
                  <span className="pulse-dot" />
                  <div>
                    <strong>Streaming live GPS</strong>
                    <span>Position is sent every 2.5 seconds. Keep this tab open while riding.</span>
                  </div>
                </div>
              ) : (
                <p className="relay-tip">
                  <Info size={14} />
                  GPS needs location permission and a secure (HTTPS) page. No GPS here? Use Send test ping to move the
                  rider one step.
                </p>
              )}

              <div className="rider-actions">
                <button type="button" className={`btn ${relaying ? 'btn--danger' : 'btn--primary'}`} onClick={toggleGpsRelay}>
                  {relaying ? <Square size={15} fill="currentColor" /> : <Radio size={17} />}
                  {relaying ? 'Stop GPS relay' : 'Start GPS relay'}
                </button>
                <button type="button" className="btn btn--ghost" onClick={() => void sendTestPing()}>
                  <Send size={16} />
                  Send test ping
                </button>
              </div>

              <div className="rider-status-actions">
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => void markStatus('picked_up')}
                  disabled={selected.status === 'picked_up' || selected.status === 'on_the_way'}
                >
                  <CheckCircle2 size={15} />
                  Mark picked up
                </button>
                <button type="button" className="btn btn--dark btn--sm" onClick={() => void markStatus('delivered')}>
                  <CheckCircle2 size={15} />
                  Mark delivered
                </button>
              </div>

              <div className="rider-api-info">
                <h4>
                  <Signal size={16} />
                  How the live link works
                </h4>
                <ol>
                  <li>The rider app posts the phone&apos;s coordinates with the order&apos;s rider token.</li>
                  <li>The server saves the position and publishes it on the order&apos;s event stream.</li>
                  <li>The customer&apos;s browser receives the event and moves the marker on the live map.</li>
                </ol>
                <code>
                  POST /api/rider/orders/{selected.id.slice(-6)}…/location · header x-rider-token
                </code>
              </div>

              <div className="relay-log">
                <h4>
                  <Activity size={16} />
                  API activity
                </h4>
                {log.length === 0 ? (
                  <p className="relay-log-empty">No API calls yet. Start GPS relay or send a test ping.</p>
                ) : (
                  <ul>
                    {log.map((entry) => (
                      <li key={entry.id} className={`log-${entry.tone}`}>
                        {entry.tone === 'ok' ? (
                          <CheckCircle2 size={14} />
                        ) : entry.tone === 'error' ? (
                          <AlertCircle size={14} />
                        ) : (
                          <Info size={14} />
                        )}
                        <span>{entry.text}</span>
                        <time>{entry.time}</time>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
