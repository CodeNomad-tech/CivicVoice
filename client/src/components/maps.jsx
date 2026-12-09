import { useEffect, useState } from 'react';
import { MapContainer, TileLayer, CircleMarker, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';

export const PILOT_CENTRE = [-15.4167, 28.2833]; // Lusaka pilot area
const TILES = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

function ClickToPlace({ onPick }) {
  useMapEvents({ click: (e) => onPick({ lat: e.latlng.lat, lng: e.latlng.lng, source: 'map' }) });
  return null;
}
function FlyTo({ point }) {
  const map = useMap();
  useEffect(() => { if (point) map.flyTo([point.lat, point.lng], Math.max(map.getZoom(), 15), { duration: 0.6 }); }, [point, map]);
  return null;
}

/**
 * Location input with three options (FR3): GPS (only after the user asks and the browser grants
 * permission), clicking the map to drop a pin, or typing the area name.
 */
export function LocationPicker({ value, onChange }) {
  const [gpsState, setGpsState] = useState({ busy: false, message: '' });

  const useGps = () => {
    if (!('geolocation' in navigator)) { setGpsState({ busy: false, message: 'Your browser does not support location. Drop a pin on the map instead.' }); return; }
    setGpsState({ busy: true, message: 'Requesting your location…' });
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onChange({ lat: pos.coords.latitude, lng: pos.coords.longitude, source: 'gps' });
        setGpsState({ busy: false, message: `Location captured (accuracy about ${Math.round(pos.coords.accuracy)} m). You can move the pin if needed.` });
      },
      (err) => setGpsState({ busy: false, message: err.code === 1 ? 'Location permission was declined. That is fine — drop a pin or type the area instead.' : 'Could not get your location. Drop a pin or type the area instead.' }),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  };

  return (
    <div className="location-picker">
      <div className="location-actions">
        <button type="button" className="btn btn-secondary" onClick={useGps} disabled={gpsState.busy}>
          {gpsState.busy ? 'Locating…' : 'Use my current location'}
        </button>
        {value && <button type="button" className="btn btn-link" onClick={() => onChange(null)}>Clear pin</button>}
      </div>
      <p className="hint">Your location is only used to route and map this report. It is never shown publicly. You can also tap the map to drop a pin.</p>
      {gpsState.message && <p className="hint" aria-live="polite">{gpsState.message}</p>}
      <div className="map map-picker">
        <MapContainer center={PILOT_CENTRE} zoom={12} scrollWheelZoom={false}>
          <TileLayer url={TILES} attribution={ATTRIBUTION} />
          <ClickToPlace onPick={onChange} />
          {value && <CircleMarker center={[value.lat, value.lng]} radius={10} pathOptions={{ color: '#0b6e4f', fillColor: '#0b6e4f', fillOpacity: 0.6 }} />}
          <FlyTo point={value} />
        </MapContainer>
      </div>
      {value && <p className="hint">Pin: {value.lat.toFixed(5)}, {value.lng.toFixed(5)} ({value.source === 'gps' ? 'from GPS' : 'placed on map'})</p>}
    </div>
  );
}

// Links that open a point in Google Maps (new tab). Uses the public Maps URLs,
// so no API key is needed.
export const googleMapsUrl = (lat, lng) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
export const googleDirectionsUrl = (lat, lng) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;

export function PointMap({ lat, lng }) {
  return (
    <>
      <div className="map map-small">
        <MapContainer center={[lat, lng]} zoom={15} scrollWheelZoom={false}>
          <TileLayer url={TILES} attribution={ATTRIBUTION} />
          <CircleMarker center={[lat, lng]} radius={10} pathOptions={{ color: '#0b6e4f', fillColor: '#0b6e4f', fillOpacity: 0.6 }} />
        </MapContainer>
      </div>
      <div className="map-links">
        <a href={googleMapsUrl(lat, lng)} target="_blank" rel="noopener noreferrer" className="btn btn-secondary">View in Google Maps ↗</a>
        <a href={googleDirectionsUrl(lat, lng)} target="_blank" rel="noopener noreferrer" className="btn btn-ghost">Get directions ↗</a>
        <span className="small muted">{lat.toFixed(5)}, {lng.toFixed(5)}</span>
      </div>
    </>
  );
}

export function HotspotMap({ points = [], hotspots = [] }) {
  return (
    <div className="map map-large">
      <MapContainer center={PILOT_CENTRE} zoom={12} scrollWheelZoom={false}>
        <TileLayer url={TILES} attribution={ATTRIBUTION} />
        {points.map((p, i) => (
          <CircleMarker key={`p${i}`} center={[p.lat, p.lng]} radius={4} pathOptions={{ color: '#41566b', weight: 1, fillOpacity: 0.5 }} />
        ))}
        {hotspots.map((h) => (
          <CircleMarker key={`${h.lat},${h.lng}`} center={[h.lat, h.lng]} radius={8 + Math.sqrt(h.count) * 5}
            pathOptions={{ color: '#c2410c', fillColor: '#ea580c', fillOpacity: 0.35, weight: 2 }}>
            <Tooltip>{h.count} reports · mostly {h.topCategory}</Tooltip>
          </CircleMarker>
        ))}
      </MapContainer>
    </div>
  );
}
