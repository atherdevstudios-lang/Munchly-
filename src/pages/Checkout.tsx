import {
  ArrowLeft,
  Banknote,
  Briefcase,
  Check,
  Clock,
  CreditCard,
  Home,
  LocateFixed,
  LockKeyhole,
  MapPin,
  Plus,
  ShieldCheck,
  Smartphone,
  Tag,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import SocialButtons from '../components/SocialButtons';
import { useApp } from '../context/AppContext';
import { useUI } from '../context/UIContext';
import { ApiError, api } from '../lib/api';
import { formatINR } from '../lib/format';
import type { Address, Order } from '../types';
import { computeBill, type BillLine } from '../../shared/pricing';

type PaymentMethod = 'paytm' | 'upi' | 'card' | 'cod';

interface AddressForm {
  label: 'Home' | 'Work' | 'Other';
  name: string;
  phone: string;
  line1: string;
  area: string;
  city: string;
  pincode: string;
}

const PAYMENT_OPTIONS: Array<{
  id: PaymentMethod;
  name: string;
  sub: string;
  icon: typeof Wallet;
}> = [
  { id: 'paytm', name: 'Paytm', sub: 'Wallet or Paytm UPI', icon: Wallet },
  { id: 'upi', name: 'UPI', sub: 'GPay, PhonePe, BHIM & more', icon: Smartphone },
  { id: 'card', name: 'Credit / Debit Card', sub: 'Visa, Mastercard, RuPay', icon: CreditCard },
  { id: 'cod', name: 'Cash on Delivery', sub: 'Pay when it arrives', icon: Banknote },
];

function luhnValid(digits: string) {
  if (!/^\d{13,19}$/.test(digits)) return false;
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let d = Number(digits[i]);
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

function formatCardNumber(value: string) {
  return value
    .replace(/\D/g, '')
    .slice(0, 19)
    .replace(/(.{4})/g, '$1 ')
    .trim();
}

function formatExpiry(value: string) {
  const digits = value.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

function BillRows({ bill }: { bill: BillLine }) {
  return (
    <div className="bill-rows">
      <div className="bill-row">
        <span>Item total</span>
        <span>{formatINR(bill.subtotal)}</span>
      </div>
      <div className="bill-row">
        <span>Delivery fee</span>
        {bill.deliveryFee === 0 ? <span className="bill-free">FREE</span> : <span>{formatINR(bill.deliveryFee)}</span>}
      </div>
      <div className="bill-row">
        <span>Platform fee</span>
        <span>{formatINR(bill.platformFee)}</span>
      </div>
      <div className="bill-row">
        <span>GST (5%)</span>
        <span>{formatINR(bill.gst)}</span>
      </div>
      {bill.discount > 0 ? (
        <div className="bill-row bill-row--discount">
          <span>Discount {bill.coupon ? `(${bill.coupon.code})` : ''}</span>
          <span>-{formatINR(bill.discount)}</span>
        </div>
      ) : null}
      <div className="bill-total">
        <span>To pay</span>
        <strong>{formatINR(bill.total)}</strong>
      </div>
    </div>
  );
}

export default function Checkout() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const couponParam = searchParams.get('coupon');
  const {
    cart,
    cartSubtotal,
    user,
    authLoading,
    addresses,
    saveAddress,
    removeAddress,
    config,
    orderPlaced,
    notify,
  } = useApp();
  const { t } = useUI();

  const bill = useMemo(() => computeBill(cartSubtotal, couponParam), [cartSubtotal, couponParam]);

  const [selectedAddressId, setSelectedAddressId] = useState<string>(() => {
    return addresses.find((address) => address.isDefault)?.id ?? addresses[0]?.id ?? '';
  });
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<AddressForm>({
    label: 'Home',
    name: user?.name ?? '',
    phone: user?.phone ?? '',
    line1: '',
    area: '',
    city: 'Bengaluru',
    pincode: '',
  });
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [savingAddress, setSavingAddress] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [method, setMethod] = useState<PaymentMethod>('upi');
  const [paytmPhone, setPaytmPhone] = useState('');
  const [upiId, setUpiId] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [cardName, setCardName] = useState('');
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);
  const [payLocation, setPayLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [locationPromptOpen, setLocationPromptOpen] = useState(false);
  const [locationAsking, setLocationAsking] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const resumePayRef = useRef(false);

  useEffect(() => {
    if (addresses.length === 0) {
      setSelectedAddressId('');
      return;
    }
    if (!addresses.some((address) => address.id === selectedAddressId)) {
      setSelectedAddressId(addresses.find((address) => address.isDefault)?.id ?? addresses[0].id);
    }
  }, [addresses, selectedAddressId]);

  // Open the address form automatically only when a signed-in user has no saved address yet.
  useEffect(() => {
    if (authLoading || !user) return;
    if (addresses.length === 0) setShowForm(true);
  }, [authLoading, user, addresses.length]);

  useEffect(() => {
    if (!user) return;
    setForm((prev) => ({
      ...prev,
      name: prev.name || user.name,
      phone: prev.phone || (user.phone ?? ''),
      cardName: cardName || user.name,
    }));
    // Only fill defaults when the signed-in user becomes available.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  if (!cart || cart.items.length === 0) {
    return (
      <div className="container checkout-page">
        <div className="empty-panel">
          <span className="empty-panel-icon">
            <ShoppingBagIcon />
          </span>
          <h3>Your cart is empty</h3>
          <p>Add a few dishes before heading to checkout.</p>
          <Link to="/restaurants" className="btn btn--primary">
            {t('btn.browseRestaurants')}
          </Link>
        </div>
      </div>
    );
  }

  if (authLoading) {
    return (
      <div className="container checkout-page">
        <div className="checkout-loading">
          <span className="spinner spinner--dark" />
          Preparing checkout…
        </div>
      </div>
    );
  }

  const setField = (key: keyof AddressForm, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setFormError(null);
  };

  const useMyLocation = () => {
    if (!('geolocation' in navigator)) {
      setFormError('Your browser does not support location access. We will use your PIN code instead.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCoords({ lat: position.coords.latitude, lng: position.coords.longitude });
        setLocating(false);
        notify('Current location pinned for this address.');
      },
      () => {
        setLocating(false);
        setFormError('Could not read your location. Allow location access or continue with your PIN code.');
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const handleSaveAddress = async () => {
    setFormError(null);
    const phoneDigits = form.phone.replace(/\D/g, '');
    if (form.name.trim().length < 2) return setFormError('Please enter the recipient name.');
    if (phoneDigits.length < 10 || phoneDigits.length > 13) return setFormError('Enter a valid phone number.');
    if (form.line1.trim().length < 4) return setFormError('Please enter a complete street address.');
    if (form.area.trim().length < 2) return setFormError('Please enter your locality or area.');
    if (!/^\d{6}$/.test(form.pincode.trim())) return setFormError('Enter a valid 6-digit PIN code.');
    setSavingAddress(true);
    try {
      const saved: Address = await saveAddress({
        ...form,
        name: form.name.trim(),
        phone: form.phone.trim(),
        line1: form.line1.trim(),
        area: form.area.trim(),
        city: form.city.trim() || 'Bengaluru',
        pincode: form.pincode.trim(),
        lat: coords?.lat,
        lng: coords?.lng,
        isDefault: addresses.length === 0,
      });
      setSelectedAddressId(saved.id);
      setShowForm(false);
      setCoords(null);
      setForm((prev) => ({ ...prev, line1: '', area: '', pincode: '' }));
      notify('Address saved.');
    } catch (error) {
      setFormError(error instanceof ApiError ? error.message : 'Could not save the address. Please try again.');
    } finally {
      setSavingAddress(false);
    }
  };

  const handleRemoveAddress = async (address: Address) => {
    try {
      await removeAddress(address.id);
      if (addresses.length <= 1) setShowForm(true);
      notify('Address removed.', 'info');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not remove the address.', 'error');
    }
  };

  const validatePaymentFields = (): string | null => {
    if (method === 'paytm') {
      if (!/^[6-9]\d{9}$/.test(paytmPhone)) return 'Enter a valid 10-digit Paytm mobile number.';
    }
    if (method === 'upi') {
      if (!/^[a-zA-Z0-9._-]{2,}@[a-zA-Z]{2,}$/.test(upiId.trim())) {
        return 'Enter a valid UPI ID, for example yourname@okhdfcbank.';
      }
    }
    if (method === 'card') {
      const digits = cardNumber.replace(/\s/g, '');
      if (!luhnValid(digits)) return 'Enter a valid card number. Test card: 4111 1111 1111 1111.';
      const match = /^(0[1-9]|1[0-2])\/(\d{2})$/.exec(cardExpiry);
      if (!match) return 'Enter the card expiry as MM/YY.';
      const expiryEnd = new Date(2000 + Number(match[2]), Number(match[1]), 1);
      if (expiryEnd.getTime() <= Date.now()) return 'This card has expired. Please use another card.';
      if (!/^\d{3,4}$/.test(cardCvv)) return 'Enter a valid 3 or 4 digit CVV.';
      if (cardName.trim().length < 2) return 'Enter the name on the card.';
    }
    return null;
  };

  const submitOrder = async (location: { lat: number; lng: number }) => {
    setPlacing(true);
    try {
      const paymentDetails =
        method === 'paytm'
          ? { phone: paytmPhone }
          : method === 'upi'
            ? { vpa: upiId.trim() }
            : method === 'card'
              ? { number: cardNumber.replace(/\s/g, ''), expiry: cardExpiry, cvv: cardCvv, name: cardName.trim() }
              : undefined;
      const data = await api.post<{ order: Order }>('/api/orders', {
        restaurantId: cart.restaurantId,
        items: cart.items.map((item) => ({ id: item.id, qty: item.qty })),
        addressId: selectedAddressId,
        paymentMethod: method,
        paymentDetails,
        location,
        coupon: bill.coupon?.code ?? null,
      });
      orderPlaced(data.order);
      notify(method === 'cod' ? 'Order placed. Pay cash when it arrives.' : 'Payment successful. Your order is placed!');
      navigate(`/order-success/${data.order.id}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not place your order. Please try again.';
      setPaymentError(message);
      notify(message, 'error');
    } finally {
      setPlacing(false);
    }
  };

  const startLocationRequest = () => {
    if (!('geolocation' in navigator)) {
      setLocationError('This browser cannot share location. Open the app in Chrome, Safari or Edge and try again.');
      return;
    }
    setLocationAsking(true);
    setLocationError(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const location = {
          lat: Number(position.coords.latitude.toFixed(6)),
          lng: Number(position.coords.longitude.toFixed(6)),
        };
        setPayLocation(location);
        setLocationAsking(false);
        setLocationPromptOpen(false);
        notify('Location shared. Continue with your payment.');
        if (resumePayRef.current) {
          resumePayRef.current = false;
          void submitOrder(location);
        }
      },
      (error) => {
        setLocationAsking(false);
        setLocationError(
          error.code === error.PERMISSION_DENIED
            ? 'Location access is blocked. Allow location for this site in your browser settings, then try again.'
            : 'Could not read your location. Turn on location on your device and try again.',
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  };

  const updateLocationBeforePay = () => {
    resumePayRef.current = false;
    setLocationError(null);
    setLocationPromptOpen(true);
    startLocationRequest();
  };

  const closeLocationPrompt = () => {
    resumePayRef.current = false;
    setLocationPromptOpen(false);
    setLocationError(null);
  };

  const handlePlaceOrder = async () => {
    setPaymentError(null);
    setGeneralError(null);
    if (!selectedAddressId) {
      setGeneralError('Choose a delivery address before placing your order.');
      notify('Choose a delivery address first.', 'error');
      return;
    }
    const localError = validatePaymentFields();
    if (localError) {
      setPaymentError(localError);
      notify(localError, 'error');
      return;
    }
    if (!payLocation) {
      resumePayRef.current = true;
      setLocationError(null);
      setLocationPromptOpen(true);
      return;
    }
    await submitOrder(payLocation);
  };

  const payButtonLabel =
    method === 'cod'
      ? `${t('btn.placeOrder')} · ${formatINR(bill.total)}`
      : `${t('btn.pay')} ${formatINR(bill.total)}`;
  const selectedAddress = addresses.find((address) => address.id === selectedAddressId) ?? null;
  const isDemoPayments = !config || config.paymentMode === 'demo';

  const summaryCard = (
    <div className="checkout-summary">
      <div className="summary-head">
        <h3>Order summary</h3>
        <span>{cart.restaurantName}</span>
      </div>
      <div className="summary-eta">
        <Clock size={15} />
        Arriving in about 30 minutes
      </div>
      <ul className="summary-items">
        {cart.items.map((item) => (
          <li key={item.id}>
            <span className="summary-qty">{item.qty} ×</span>
            <span className="summary-name">{item.name}</span>
            <span className="summary-price">{formatINR(item.price * item.qty)}</span>
          </li>
        ))}
      </ul>
      {bill.coupon ? (
        <div className="summary-coupon">
          <Tag size={14} />
          <span>
            <strong>{bill.coupon.code}</strong> applied
          </span>
          <Link to="/cart">Change</Link>
        </div>
      ) : null}
      <div className="summary-divider" />
      <BillRows bill={bill} />
      {couponParam && bill.couponError ? (
        <p className="form-error">
          {bill.couponError} You can continue without the coupon or <Link to="/cart">edit your cart</Link>.
        </p>
      ) : null}
    </div>
  );

  const locationPrompt = locationPromptOpen ? (
    <div className="location-modal-backdrop" role="presentation" onClick={closeLocationPrompt}>
      <div
        className="location-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="location-modal-title"
        onClick={(event) => event.stopPropagation()}
      >
        <span className="location-modal-icon">
          <LocateFixed size={24} />
        </span>
        <h2 id="location-modal-title">Share your location before payment</h2>
        <p>
          Munchly needs your current location to send the rider to your door. Your browser will ask for permission
          now. Choose <strong>Allow</strong> to continue.
        </p>
        {locationError ? (
          <p className="form-error" role="alert">
            {locationError}
          </p>
        ) : null}
        <div className="location-modal-actions">
          <button
            type="button"
            className="btn btn--primary btn--block"
            onClick={startLocationRequest}
            disabled={locationAsking}
          >
            {locationAsking ? <span className="spinner spinner--light" /> : <MapPin size={16} />}
            {locationAsking ? 'Waiting for location…' : locationError ? 'Try again' : 'Allow location & pay'}
          </button>
          <button type="button" className="btn btn--ghost btn--block" onClick={closeLocationPrompt}>
            Not now
          </button>
        </div>
        <p className="location-modal-note">Payment starts only after your location is shared.</p>
      </div>
    </div>
  ) : null;

  if (!user) {
    return (
      <div className="container checkout-page">
        <div className="checkout-top">
          <Link to="/cart" className="back-link">
            <ArrowLeft size={16} />
            Back to cart
          </Link>
        </div>
        <div className="page-heading">
          <div>
            <span className="eyebrow">One last step</span>
            <h1>Checkout</h1>
          </div>
        </div>
        <div className="checkout-layout">
          <div className="checkout-main">
            <div className="checkout-card signin-gate">
              <span className="gate-icon">
                <LockKeyhole size={26} />
              </span>
              <h2>Sign in to place your order</h2>
              <p>
                Your cart is saved. Sign in with one tap using Google, Microsoft or Apple to continue to delivery and
                payment.
              </p>
              <SocialButtons />
              <div className="gate-perks">
                <span>
                  <Check size={14} /> Order updates and live rider tracking
                </span>
                <span>
                  <Check size={14} /> Saved addresses for faster checkout
                </span>
                <span>
                  <HeartMini /> Favourites and personalised suggestions
                </span>
              </div>
            </div>
          </div>
          <aside className="checkout-side">
            <div className="checkout-card summary-card">
              {summaryCard}
              <div className="checkout-locked-note">
                <LockKeyhole size={14} />
                Sign in above to choose a payment method and place your order.
              </div>
            </div>
          </aside>
        </div>
      </div>
    );
  }

  return (
    <div className="container checkout-page">
      <div className="checkout-top">
        <Link to="/cart" className="back-link">
          <ArrowLeft size={16} />
          Back to cart
        </Link>
      </div>
      <div className="page-heading">
        <div>
          <span className="eyebrow">One last step</span>
          <h1>Checkout</h1>
          <p>Almost there, {user.name.split(' ')[0]}. Choose where and how.</p>
        </div>
      </div>

      <div className="checkout-layout">
        <div className="checkout-main">
          <section className="checkout-card" aria-labelledby="address-heading">
            <div className="checkout-card-head">
              <span className="step-badge">1</span>
              <div>
                <h2 id="address-heading">Delivery address</h2>
                <p>Where should we bring your order?</p>
              </div>
            </div>

            {addresses.length > 0 ? (
              <div className="address-list">
                {addresses.map((address) => {
                  const selected = address.id === selectedAddressId;
                  const Icon = address.label === 'Home' ? Home : address.label === 'Work' ? Briefcase : MapPin;
                  return (
                    <div
                      key={address.id}
                      className={`address-option ${selected ? 'is-selected' : ''}`}
                      onClick={() => setSelectedAddressId(address.id)}
                      role="radio"
                      aria-checked={selected}
                      tabIndex={0}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          setSelectedAddressId(address.id);
                        }
                      }}
                    >
                      <span className="address-radio">{selected ? <span /> : null}</span>
                      <span className="address-icon">
                        <Icon size={17} />
                      </span>
                      <div className="address-copy">
                        <strong>
                          {address.label}
                          {address.isDefault ? <em>Default</em> : null}
                        </strong>
                        <span>
                          {address.line1}, {address.area}, {address.city} — {address.pincode}
                        </span>
                        <small>
                          {address.name} · {address.phone}
                        </small>
                      </div>
                      <button
                        type="button"
                        className="address-delete"
                        onClick={(event) => {
                          event.stopPropagation();
                          void handleRemoveAddress(address);
                        }}
                        aria-label={`Delete ${address.label} address`}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="address-empty-note">No saved address yet. Add one below to continue.</p>
            )}

            {!showForm ? (
              <button type="button" className="add-address-btn" onClick={() => setShowForm(true)}>
                <Plus size={16} />
                Add a new address
              </button>
            ) : (
              <div className="address-form">
                <div className="address-form-head">
                  <h3>{addresses.length === 0 ? 'Add a delivery address' : 'New address'}</h3>
                  {addresses.length > 0 ? (
                    <button type="button" className="icon-text-btn" onClick={() => setShowForm(false)}>
                      <X size={14} />
                      Cancel
                    </button>
                  ) : null}
                </div>

                <div className="label-picker" role="group" aria-label="Address type">
                  {(['Home', 'Work', 'Other'] as const).map((label) => {
                    const Icon = label === 'Home' ? Home : label === 'Work' ? Briefcase : MapPin;
                    return (
                      <button
                        key={label}
                        type="button"
                        className={`label-option ${form.label === label ? 'is-active' : ''}`}
                        onClick={() => setField('label', label)}
                        aria-pressed={form.label === label}
                      >
                        <Icon size={15} />
                        {label}
                      </button>
                    );
                  })}
                </div>

                <div className="form-grid form-grid--2">
                  <label className="field">
                    <span>Recipient name</span>
                    <input
                      type="text"
                      value={form.name}
                      onChange={(event) => setField('name', event.target.value)}
                      placeholder="Full name"
                      autoComplete="name"
                    />
                  </label>
                  <label className="field">
                    <span>Phone number</span>
                    <input
                      type="tel"
                      value={form.phone}
                      onChange={(event) => setField('phone', event.target.value.replace(/[^\d+\s-]/g, '').slice(0, 16))}
                      placeholder="10-digit mobile number"
                      autoComplete="tel"
                    />
                  </label>
                </div>
                <label className="field">
                  <span>Flat, house no., building, street</span>
                  <input
                    type="text"
                    value={form.line1}
                    onChange={(event) => setField('line1', event.target.value)}
                    placeholder="e.g. 42, 12th Main Road, near Metro Station"
                    autoComplete="address-line1"
                  />
                </label>
                <div className="form-grid form-grid--3">
                  <label className="field">
                    <span>Area / locality</span>
                    <input
                      type="text"
                      value={form.area}
                      onChange={(event) => setField('area', event.target.value)}
                      placeholder="Indiranagar"
                    />
                  </label>
                  <label className="field">
                    <span>City</span>
                    <input type="text" value={form.city} onChange={(event) => setField('city', event.target.value)} />
                  </label>
                  <label className="field">
                    <span>PIN code</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={form.pincode}
                      onChange={(event) => setField('pincode', event.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="560038"
                      autoComplete="postal-code"
                    />
                  </label>
                </div>

                <div className="form-location-row">
                  <button type="button" className="locate-btn" onClick={useMyLocation} disabled={locating}>
                    <LocateFixed size={15} />
                    {locating ? 'Finding your location…' : coords ? 'Location pinned · update' : 'Use my current location'}
                  </button>
                  {coords ? (
                    <span className="coords-ok">
                      <Check size={13} />
                      {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}
                    </span>
                  ) : (
                    <span className="locate-hint">Optional. We use your PIN code if location is off.</span>
                  )}
                </div>

                {formError ? <p className="form-error">{formError}</p> : null}

                <button type="button" className="btn btn--dark save-address-btn" onClick={() => void handleSaveAddress()} disabled={savingAddress}>
                  {savingAddress ? <span className="spinner spinner--light" /> : <MapPin size={16} />}
                  {savingAddress ? 'Saving address…' : 'Save address & deliver here'}
                </button>
              </div>
            )}
          </section>

          <section className="checkout-card" aria-labelledby="payment-heading">
            <div className="checkout-card-head">
              <span className="step-badge">2</span>
              <div>
                <h2 id="payment-heading">Payment method</h2>
                <p>Choose how you would like to pay.</p>
              </div>
            </div>

            <div className="pay-options" role="radiogroup" aria-label="Payment method">
              {PAYMENT_OPTIONS.map((option) => {
                const Icon = option.icon;
                const selected = method === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    className={`pay-option pay-option--${option.id} ${selected ? 'is-active' : ''}`}
                    onClick={() => {
                      setMethod(option.id);
                      setPaymentError(null);
                    }}
                  >
                    <span className="pay-logo">
                      <Icon size={20} />
                    </span>
                    <span className="pay-option-copy">
                      <strong>{option.name}</strong>
                      <small>{option.sub}</small>
                    </span>
                    <span className="pay-radio">{selected ? <Check size={13} strokeWidth={3} /> : null}</span>
                  </button>
                );
              })}
            </div>

            <div className="payment-fields">
              {method === 'paytm' ? (
                <div className="pay-panel">
                  <label className="field" htmlFor="paytm-phone">
                    <span>Paytm mobile number</span>
                    <div className="input-prefix">
                      <span>+91</span>
                      <input
                        id="paytm-phone"
                        type="tel"
                        inputMode="numeric"
                        value={paytmPhone}
                        onChange={(event) => {
                          setPaytmPhone(event.target.value.replace(/\D/g, '').slice(0, 10));
                          setPaymentError(null);
                        }}
                        placeholder="98765 43210"
                        autoComplete="tel"
                      />
                    </div>
                  </label>
                  <p className="pay-hint">
                    <Wallet size={14} />
                    A Paytm payment request is sent to this number. Approve it in your Paytm app.
                  </p>
                  <p className="pay-test-note">Test mode: any valid 10-digit mobile number works.</p>
                </div>
              ) : null}

              {method === 'upi' ? (
                <div className="pay-panel">
                  <label className="field" htmlFor="upi-id">
                    <span>UPI ID</span>
                    <div className="input-prefix">
                      <span>UPI</span>
                      <input
                        id="upi-id"
                        type="text"
                        value={upiId}
                        onChange={(event) => {
                          setUpiId(event.target.value.trim());
                          setPaymentError(null);
                        }}
                        placeholder="yourname@okhdfcbank"
                        autoComplete="off"
                        spellCheck={false}
                      />
                    </div>
                  </label>
                  <div className="upi-quick">
                    <span>Try a test UPI ID:</span>
                    {['aarav@okhdfcbank', 'meera@ybl'].map((id) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          setUpiId(id);
                          setPaymentError(null);
                        }}
                      >
                        {id}
                      </button>
                    ))}
                  </div>
                  <p className="pay-hint">
                    <Smartphone size={14} />
                    Pay from GPay, PhonePe, BHIM or any UPI app using your UPI ID.
                  </p>
                </div>
              ) : null}

              {method === 'card' ? (
                <div className="pay-panel">
                  <label className="field" htmlFor="card-number">
                    <span>Card number</span>
                    <input
                      id="card-number"
                      type="text"
                      inputMode="numeric"
                      value={cardNumber}
                      onChange={(event) => {
                        setCardNumber(formatCardNumber(event.target.value));
                        setPaymentError(null);
                      }}
                      placeholder="1234 5678 9012 3456"
                      autoComplete="cc-number"
                    />
                  </label>
                  <div className="form-grid form-grid--2">
                    <label className="field" htmlFor="card-expiry">
                      <span>Expiry (MM/YY)</span>
                      <input
                        id="card-expiry"
                        type="text"
                        inputMode="numeric"
                        value={cardExpiry}
                        onChange={(event) => {
                          setCardExpiry(formatExpiry(event.target.value));
                          setPaymentError(null);
                        }}
                        placeholder="MM/YY"
                        autoComplete="cc-exp"
                      />
                    </label>
                    <label className="field" htmlFor="card-cvv">
                      <span>CVV</span>
                      <input
                        id="card-cvv"
                        type="password"
                        inputMode="numeric"
                        value={cardCvv}
                        onChange={(event) => {
                          setCardCvv(event.target.value.replace(/\D/g, '').slice(0, 4));
                          setPaymentError(null);
                        }}
                        placeholder="•••"
                        autoComplete="cc-csc"
                      />
                    </label>
                  </div>
                  <label className="field" htmlFor="card-name">
                    <span>Name on card</span>
                    <input
                      id="card-name"
                      type="text"
                      value={cardName}
                      onChange={(event) => {
                        setCardName(event.target.value);
                        setPaymentError(null);
                      }}
                      placeholder="Name as printed on the card"
                      autoComplete="cc-name"
                    />
                  </label>
                  <div className="card-test-row">
                    <p className="pay-test-note">
                      Test card: <strong>4111 1111 1111 1111</strong> · any future expiry · any 3-digit CVV
                    </p>
                    <button
                      type="button"
                      className="fill-test-btn"
                      onClick={() => {
                        const now = new Date();
                        const month = String(now.getMonth() + 1).padStart(2, '0');
                        const year = String((now.getFullYear() + 2) % 100).padStart(2, '0');
                        setCardNumber('4111 1111 1111 1111');
                        setCardExpiry(`${month}/${year}`);
                        setCardCvv('123');
                        setCardName(user.name);
                        setPaymentError(null);
                        notify('Test card filled in.', 'info');
                      }}
                    >
                      Fill test card
                    </button>
                  </div>
                </div>
              ) : null}

              {method === 'cod' ? (
                <div className="pay-panel pay-panel--cod">
                  <span className="cod-icon">
                    <Banknote size={22} />
                  </span>
                  <div>
                    <strong>Pay {formatINR(bill.total)} in cash at your door.</strong>
                    <p>Keep exact change handy if you can. Your rider will collect the cash when your order arrives.</p>
                  </div>
                </div>
              ) : null}
            </div>

            {paymentError ? (
              <p className="form-error" role="alert">
                {paymentError}
              </p>
            ) : null}
            {generalError ? (
              <p className="form-error" role="alert">
                {generalError}
              </p>
            ) : null}

            <div className="payment-security">
              <ShieldCheck size={17} />
              <p>
                {isDemoPayments
                  ? 'Test mode: no real money is charged. Payments are simulated and full card details are never stored.'
                  : 'Your payment details are encrypted and processed securely. Full card details are never stored.'}
              </p>
            </div>
          </section>
        </div>

        <aside className="checkout-side">
          <div className="checkout-card summary-card">
            {summaryCard}
            <div className="summary-address-line">
              <MapPin size={14} />
              {selectedAddress ? (
                <span>
                  Delivering to <strong>{selectedAddress.label}</strong> · {selectedAddress.area}
                </span>
              ) : (
                <span>Add a delivery address above</span>
              )}
            </div>
            <div className={`summary-location-line ${payLocation ? 'is-pinned' : ''}`}>
              {payLocation ? <LocateFixed size={14} /> : <MapPin size={14} />}
              {payLocation ? (
                <span>
                  Location pinned ·{' '}
                  <strong>
                    {payLocation.lat.toFixed(4)}, {payLocation.lng.toFixed(4)}
                  </strong>
                  <button type="button" className="summary-location-update" onClick={updateLocationBeforePay}>
                    Update
                  </button>
                </span>
              ) : (
                <span>Location is needed before payment</span>
              )}
            </div>
            <button
              type="button"
              className="btn btn--primary btn--block btn--lg place-order-btn"
              onClick={() => void handlePlaceOrder()}
              disabled={placing}
            >
              {placing ? <span className="spinner spinner--light" /> : method === 'cod' ? <Banknote size={18} /> : <LockKeyhole size={17} />}
              {placing ? 'Processing…' : payButtonLabel}
            </button>
            <p className="checkout-secure">
              <LockKeyhole size={13} />
              Safe and secure checkout
            </p>
            {placing ? (
              <div className="payment-overlay" role="status" aria-live="polite">
                <span className="spinner spinner--light" />
                <strong>{method === 'cod' ? 'Placing your order…' : 'Confirming your payment…'}</strong>
                <span>Please do not close this page.</span>
              </div>
            ) : null}
          </div>
        </aside>
      </div>
      {locationPrompt}
    </div>
  );
}

function ShoppingBagIcon() {
  return (
    <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
      <path d="M3 6h18" />
      <path d="M16 10a4 4 0 0 1-8 0" />
    </svg>
  );
}

function HeartMini() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
      <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.6l-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21.2l7.8-7.8 1-1a5.5 5.5 0 0 0 0-7.8Z" />
    </svg>
  );
}
