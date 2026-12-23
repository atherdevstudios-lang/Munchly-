import L from 'leaflet';
import { useEffect, useRef } from 'react';

interface LiveMapProps {
  pickup: { lat: number; lng: number };
  rider: { lat: number; lng: number };
  destination: { lat: number; lng: number };
  delivered?: boolean;
}

function riderIcon(delivered: boolean) {
  return L.divIcon({
    className: 'leaflet-custom-icon',
    html: `<div class="map-rider ${delivered ? 'is-done' : ''}"><span>${delivered ? '✓' : '🛵'}</span></div>`,
    iconSize: [46, 46],
    iconAnchor: [23, 23],
  });
}

export default function LiveMap({ pickup, rider, destination, delivered = false }: LiveMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const riderMarkerRef = useRef<L.Marker | null>(null);
  const riderLineRef = useRef<L.Polyline | null>(null);
  const hasFitRef = useRef(false);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      zoomControl: false,
      scrollWheelZoom: false,
      attributionControl: true,
    });
    mapRef.current = map;
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap',
    }).addTo(map);
    L.control.zoom({ position: 'bottomright' }).addTo(map);

    const storeIcon = L.divIcon({
      className: 'leaflet-custom-icon',
      html: '<div class="map-pin map-pin--store"><span>🍽</span></div>',
      iconSize: [36, 36],
      iconAnchor: [18, 18],
    });
    const homeIcon = L.divIcon({
      className: 'leaflet-custom-icon',
      html: '<div class="map-pin map-pin--home"><span>🏠</span></div>',
      iconSize: [36, 36],
      iconAnchor: [18, 36],
    });

    L.marker([pickup.lat, pickup.lng], { icon: storeIcon, interactive: false }).addTo(map);
    L.marker([destination.lat, destination.lng], { icon: homeIcon, interactive: false }).addTo(map);
    L.polyline(
      [
        [pickup.lat, pickup.lng],
        [destination.lat, destination.lng],
      ],
      { color: '#ff532e', weight: 4, opacity: 0.55, dashArray: '7 10', lineCap: 'round' },
    ).addTo(map);
    riderLineRef.current = L.polyline(
      [
        [rider.lat, rider.lng],
        [destination.lat, destination.lng],
      ],
      { color: '#1b7a56', weight: 4, opacity: 0.85, lineCap: 'round' },
    ).addTo(map);
    riderMarkerRef.current = L.marker([rider.lat, rider.lng], {
      icon: riderIcon(delivered),
      zIndexOffset: 1000,
      interactive: false,
    }).addTo(map);

    const bounds = L.latLngBounds([
      [pickup.lat, pickup.lng],
      [destination.lat, destination.lng],
      [rider.lat, rider.lng],
    ]);
    map.fitBounds(bounds, { padding: [42, 42], maxZoom: 15 });
    hasFitRef.current = true;

    const t1 = window.setTimeout(() => map.invalidateSize(), 180);
    const t2 = window.setTimeout(() => map.invalidateSize(), 480);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      map.remove();
      mapRef.current = null;
      riderMarkerRef.current = null;
      riderLineRef.current = null;
      hasFitRef.current = false;
    };
    // The map is created once. The next effect streams position updates into it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    riderMarkerRef.current?.setLatLng([rider.lat, rider.lng]);
    riderMarkerRef.current?.setIcon(riderIcon(delivered));
    riderLineRef.current?.setLatLngs([
      [rider.lat, rider.lng],
      [destination.lat, destination.lng],
    ]);
  }, [rider.lat, rider.lng, destination.lat, destination.lng, delivered]);

  return <div ref={containerRef} className="live-map" aria-label="Live map showing the rider's position" />;
}
