/// <reference types="google.maps" />
// Note: Uses Google Maps Platform React (@vis.gl/react-google-maps) when VITE_GOOGLE_MAPS_API_KEY is available,
// and seamlessly provides a full live OpenStreetMap + Nominatim + OSRM map when no API key is configured.
import React, { useState, useEffect, useCallback, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
  InfoWindow,
  useMap,
  useMapsLibrary,
  useApiLoadingStatus,
  APILoadingStatus,
} from '@vis.gl/react-google-maps';
import {
  Search,
  Navigation,
  LocateFixed,
  Layers,
  X,
  Loader2,
  Car,
  Footprints,
  TrainFront,
  Bike,
} from 'lucide-react';
import { useDevice } from '../core/DeviceContext';
import { logger, monitoredFetch } from '../core/logger';

const DEFAULT_US_CENTER = { lat: 40.7128, lng: -74.006 }; // New York, NY

interface SelectedPlaceInfo {
  id: string;
  name: string;
  address: string;
  location: { lat: number; lng: number };
  rating?: number;
}

type TravelModeType = 'DRIVING' | 'WALKING' | 'TRANSIT' | 'BICYCLING';

// Zero-API-Key Live Interactive OpenStreetMap + Nominatim + OSRM Map
const OpenMapsEngine: React.FC<{ onSwitchToGoogle?: () => void; hasGoogleKey?: boolean }> = ({
  onSwitchToGoogle,
  hasGoogleKey,
}) => {
  const { prefs, showToast } = useDevice();
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const leafletMapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markerRef = useRef<L.CircleMarker | null>(null);
  const userMarkerRef = useRef<L.CircleMarker | null>(null);
  const routeLineRef = useRef<L.Polyline | null>(null);

  const [layerStyle, setLayerStyle] = useState<'street' | 'topo'>('street');
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState<Array<{ id: string; name: string; address: string; lat: number; lng: number }>>([]);
  const [selectedPlace, setSelectedPlace] = useState<SelectedPlaceInfo | null>(null);
  const [directionsOpen, setDirectionsOpen] = useState(false);
  const [originText, setOriginText] = useState('');
  const [destText, setDestText] = useState('');
  const [travelMode, setTravelMode] = useState<TravelModeType>('DRIVING');
  const [routeSummary, setRouteSummary] = useState<{ distance: string; duration: string } | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);

  // Initialize Leaflet map
  useEffect(() => {
    if (!mapContainerRef.current || leafletMapRef.current) return;
    const initialLat = prefs.region.weatherLat || DEFAULT_US_CENTER.lat;
    const initialLng = prefs.region.weatherLon || DEFAULT_US_CENTER.lng;

    const map = L.map(mapContainerRef.current, {
      center: [initialLat, initialLng],
      zoom: 12,
      zoomControl: false,
      attributionControl: true,
    });

    const tile = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap',
    }).addTo(map);

    leafletMapRef.current = map;
    tileLayerRef.current = tile;

    return () => {
      map.remove();
      leafletMapRef.current = null;
      tileLayerRef.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Swap tile layer style
  useEffect(() => {
    const map = leafletMapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const url =
      layerStyle === 'topo'
        ? 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png'
        : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
    tileLayerRef.current = L.tileLayer(url, {
      maxZoom: layerStyle === 'topo' ? 17 : 19,
      attribution: layerStyle === 'topo' ? '&copy; OpenTopoMap' : '&copy; OpenStreetMap',
    }).addTo(map);
  }, [layerStyle]);

  // Nominatim search autocomplete (Zero API Key)
  useEffect(() => {
    if (!searchQuery.trim()) {
      setSuggestions([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const cc = (prefs.region.countryCode || 'US').toLowerCase();
        const res = await monitoredFetch(
          `/api/maps/search?q=${encodeURIComponent(searchQuery.trim())}&countryCode=${encodeURIComponent(cc)}`
        );
        const data = await res.json();
        setSuggestions(Array.isArray(data.results) ? data.results : []);
      } catch {
        setSuggestions([]);
      }
    }, 320);
    return () => window.clearTimeout(timer);
  }, [searchQuery, prefs.region.countryCode]);

  const selectResult = (item: { id: string; name: string; address: string; lat: number; lng: number }) => {
    setSuggestions([]);
    setSelectedPlace({
      id: item.id,
      name: item.name,
      address: item.address,
      location: { lat: item.lat, lng: item.lng },
    });
    setDestText(item.address);

    const map = leafletMapRef.current;
    if (map) {
      map.setView([item.lat, item.lng], 14, { animate: true });
      if (markerRef.current) map.removeLayer(markerRef.current);
      markerRef.current = L.circleMarker([item.lat, item.lng], {
        radius: 9,
        color: '#ffffff',
        weight: 2.5,
        fillColor: '#ea4335',
        fillOpacity: 1,
      })
        .addTo(map)
        .bindPopup(`<b>${item.name}</b><br/>${item.address}`)
        .openPopup();
    }
  };

  const handleLocateMe = () => {
    if (!prefs.locationEnabled) {
      showToast('Device Location is disabled in Settings');
      return;
    }
    if (!navigator.geolocation) {
      showToast('Browser geolocation is unavailable');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        setOriginText(`${latitude.toFixed(5)}, ${longitude.toFixed(5)}`);
        const map = leafletMapRef.current;
        if (map) {
          map.setView([latitude, longitude], 14, { animate: true });
          if (userMarkerRef.current) map.removeLayer(userMarkerRef.current);
          userMarkerRef.current = L.circleMarker([latitude, longitude], {
            radius: 8,
            color: '#ffffff',
            weight: 2.5,
            fillColor: '#0284c7',
            fillOpacity: 1,
          }).addTo(map);
        }
        showToast('Centered on browser GPS location');
      },
      (err) => showToast(`Location error: ${err.message}`),
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const computeRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    const orig = originText.trim() || `${prefs.region.weatherLat},${prefs.region.weatherLon}`;
    const dest = destText.trim();
    if (!orig || !dest) {
      setRouteError('Enter both origin and destination.');
      return;
    }
    setRouteLoading(true);
    setRouteError(null);
    setRouteSummary(null);

    try {
      const modeParam = travelMode === 'WALKING' ? 'walking' : travelMode === 'BICYCLING' ? 'bicycling' : 'driving';
      const res = await monitoredFetch(
        `/api/maps/route?origin=${encodeURIComponent(orig)}&destination=${encodeURIComponent(dest)}&mode=${modeParam}`
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Routing failed');

      const map = leafletMapRef.current;
      if (map && Array.isArray(data.coordinates)) {
        if (routeLineRef.current) map.removeLayer(routeLineRef.current);
        routeLineRef.current = L.polyline(data.coordinates, { color: '#0284c7', weight: 5 }).addTo(map);
        map.fitBounds(routeLineRef.current.getBounds(), { padding: [36, 36] });
      }

      const meters = Number(data.distanceMeters || 0);
      const mins = Math.round(Number(data.durationSeconds || 0) / 60);
      const distanceStr =
        prefs.region.measurementSystem === 'us_customary'
          ? `${(meters / 1609.344).toFixed(1)} mi`
          : `${(meters / 1000).toFixed(1)} km`;
      const durationStr = mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins} min`;
      setRouteSummary({ distance: distanceStr, duration: durationStr });
    } catch (err) {
      setRouteError(err instanceof Error ? err.message : 'Unable to compute route');
    } finally {
      setRouteLoading(false);
    }
  };

  return (
    <div className="relative h-full w-full flex flex-col overflow-hidden bg-slate-950">
      {/* Top Floating Search Bar */}
      <div className="absolute top-2.5 left-2.5 right-2.5 z-[500] space-y-1.5">
        <div className="flex items-center gap-1.5 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-2xl shadow-lg border border-slate-200 dark:border-slate-700 px-3 py-2">
          <Search className="w-4 h-4 text-emerald-500 shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search places in USA (OpenStreetMap)..."
            className="flex-1 bg-transparent text-xs focus:outline-none min-w-0"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSuggestions([]);
              }}
              className="text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setDirectionsOpen(!directionsOpen)}
            className={`p-1.5 rounded-xl transition-colors cursor-pointer ${
              directionsOpen ? 'bg-sky-600 text-white' : 'bg-sky-500/15 text-sky-500'
            }`}
            title="Directions"
          >
            <Navigation className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center justify-between px-2 py-1 rounded-xl bg-slate-900/85 backdrop-blur-md text-[10px] text-slate-300 border border-slate-700/70">
          <span>OpenStreetMap · Live Search &amp; Routing (No API Key)</span>
          {hasGoogleKey && onSwitchToGoogle && (
            <button type="button" onClick={onSwitchToGoogle} className="text-sky-400 hover:underline cursor-pointer">
              Use Google Maps
            </button>
          )}
        </div>

        {suggestions.length > 0 && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl overflow-hidden max-h-48 overflow-y-auto">
            {suggestions.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => selectResult(s)}
                className="w-full px-3 py-2 text-left text-xs text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 border-b last:border-b-0 border-slate-100 dark:border-slate-800 cursor-pointer"
              >
                <div className="font-semibold truncate">{s.name}</div>
                <div className="text-[10px] text-slate-400 truncate">{s.address}</div>
              </button>
            ))}
          </div>
        )}

        {directionsOpen && (
          <form
            onSubmit={computeRoute}
            className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-2xl p-3 shadow-xl space-y-2"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">Route Planner (OSRM)</span>
              <button
                type="button"
                onClick={() => {
                  setDirectionsOpen(false);
                  if (routeLineRef.current && leafletMapRef.current) {
                    leafletMapRef.current.removeLayer(routeLineRef.current);
                    routeLineRef.current = null;
                  }
                  setRouteSummary(null);
                }}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <input
              type="text"
              value={originText}
              onChange={(e) => setOriginText(e.target.value)}
              placeholder={`Origin (default: ${prefs.region.weatherCity})`}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs focus:outline-none"
            />
            <input
              type="text"
              value={destText}
              onChange={(e) => setDestText(e.target.value)}
              placeholder="Destination (e.g. Central Park, New York)"
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs focus:outline-none"
            />
            <div className="flex items-center justify-between gap-1">
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'DRIVING', icon: Car },
                    { id: 'WALKING', icon: Footprints },
                    { id: 'BICYCLING', icon: Bike },
                  ] as const
                ).map((m) => {
                  const Icon = m.icon;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setTravelMode(m.id)}
                      className={`p-1.5 rounded-lg cursor-pointer ${
                        travelMode === m.id ? 'bg-sky-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </button>
                  );
                })}
              </div>
              <button
                type="submit"
                disabled={routeLoading}
                className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                {routeLoading && <Loader2 className="w-3 h-3 animate-spin" />}
                Go
              </button>
            </div>
            {routeError && <p className="text-[11px] text-rose-400">{routeError}</p>}
            {routeSummary && (
              <div className="text-xs font-medium text-emerald-500 flex items-center justify-between pt-1 border-t border-slate-800">
                <span>ETA: {routeSummary.duration}</span>
                <span>Distance: {routeSummary.distance}</span>
              </div>
            )}
          </form>
        )}
      </div>

      {/* Leaflet Interactive Map Canvas */}
      <div ref={mapContainerRef} className="flex-1 w-full h-full z-0" />

      {/* Bottom Selected Place Pill */}
      {selectedPlace && !directionsOpen && (
        <div className="absolute bottom-3 left-2.5 right-16 z-[500] bg-slate-900/95 border border-slate-700 rounded-2xl p-2.5 text-white shadow-xl flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold truncate">{selectedPlace.name}</div>
            <div className="text-[10px] text-slate-400 truncate">{selectedPlace.address}</div>
          </div>
          <button
            type="button"
            onClick={() => setDirectionsOpen(true)}
            className="px-2.5 py-1 rounded-xl bg-sky-600 text-[11px] font-semibold shrink-0 cursor-pointer"
          >
            Route
          </button>
        </div>
      )}

      {/* Right Floating Map Controls */}
      <div className="absolute right-2.5 bottom-4 z-[500] flex flex-col gap-2">
        <button
          type="button"
          onClick={() => setLayerStyle((s) => (s === 'street' ? 'topo' : 'street'))}
          className="w-10 h-10 rounded-full bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center cursor-pointer"
          title={`Layer: ${layerStyle}`}
        >
          <Layers className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={handleLocateMe}
          className="w-10 h-10 rounded-full bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center cursor-pointer"
          title="Center on my location"
        >
          <LocateFixed className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

const GoogleMapsInner: React.FC<{ onFallbackToOpenMaps: () => void }> = ({ onFallbackToOpenMaps }) => {
  const { prefs, showToast } = useDevice();
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const routesLib = useMapsLibrary('routes');
  const apiStatus = useApiLoadingStatus();

  const [center, setCenter] = useState<google.maps.LatLngLiteral>({
    lat: prefs.region.weatherLat || DEFAULT_US_CENTER.lat,
    lng: prefs.region.weatherLon || DEFAULT_US_CENTER.lng,
  });
  const [zoom, setZoom] = useState(12);
  const [mapTypeId, setMapTypeId] = useState<'roadmap' | 'satellite' | 'hybrid' | 'terrain'>('roadmap');
  const [showTraffic, setShowTraffic] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [selectedPlace, setSelectedPlace] = useState<SelectedPlaceInfo | null>(null);
  const [userLocation, setUserLocation] = useState<google.maps.LatLngLiteral | null>(null);

  const [directionsOpen, setDirectionsOpen] = useState(false);
  const [originText, setOriginText] = useState('');
  const [destText, setDestText] = useState('');
  const [travelMode, setTravelMode] = useState<TravelModeType>('DRIVING');
  const [routeSummary, setRouteSummary] = useState<{ distance: string; duration: string } | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);

  const [markerEl, setMarkerEl] = useState<google.maps.marker.AdvancedMarkerElement | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);

  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const trafficLayerRef = useRef<google.maps.TrafficLayer | null>(null);

  // Auto-fallback to OpenStreetMap if Google Maps fails auth/loading
  useEffect(() => {
    if (apiStatus === APILoadingStatus.AUTH_FAILURE || apiStatus === APILoadingStatus.FAILED) {
      onFallbackToOpenMaps();
    }
  }, [apiStatus, onFallbackToOpenMaps]);

  useEffect(() => {
    if (!map) return;
    if (showTraffic) {
      if (!trafficLayerRef.current) {
        trafficLayerRef.current = new google.maps.TrafficLayer();
      }
      trafficLayerRef.current.setMap(map);
    } else if (trafficLayerRef.current) {
      trafficLayerRef.current.setMap(null);
    }
    return () => {
      if (trafficLayerRef.current) trafficLayerRef.current.setMap(null);
    };
  }, [map, showTraffic]);

  useEffect(() => {
    if (!placesLib || !searchQuery.trim()) {
      setSuggestions([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        if (!sessionTokenRef.current) {
          sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
        }
        const res = await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: searchQuery.trim(),
          sessionToken: sessionTokenRef.current,
          region: (prefs.region.countryCode || 'US').toLowerCase(),
        });
        setSuggestions(res.suggestions || []);
      } catch (err: any) {
        if (String(err?.message || '').includes('RESOURCE_EXHAUSTED') || err?.status === 429) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setSuggestions([]);
      }
    }, 260);
    return () => window.clearTimeout(timer);
  }, [placesLib, searchQuery, prefs.region.countryCode]);

  const handleSelectSuggestion = async (suggestion: google.maps.places.AutocompleteSuggestion) => {
    if (!placesLib || !suggestion.placePrediction) return;
    try {
      const place = suggestion.placePrediction.toPlace();
      await place.fetchFields({
        fields: ['id', 'displayName', 'formattedAddress', 'location', 'viewport', 'rating'],
      });
      sessionTokenRef.current = null;
      setSuggestions([]);
      if (place.location) {
        const loc = { lat: place.location.lat(), lng: place.location.lng() };
        const info: SelectedPlaceInfo = {
          id: place.id || `${loc.lat},${loc.lng}`,
          name: place.displayName || suggestion.placePrediction.text.text,
          address: place.formattedAddress || '',
          location: loc,
          rating: place.rating ?? undefined,
        };
        setSelectedPlace(info);
        setDestText(info.address || info.name);
        setInfoOpen(true);
        if (map) {
          if (place.viewport) map.fitBounds(place.viewport);
          else {
            map.panTo(loc);
            map.setZoom(15);
          }
        }
      }
    } catch (err: any) {
      if (String(err?.message || '').includes('RESOURCE_EXHAUSTED')) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      logger.log({
        level: 'error',
        category: 'network',
        component: 'GoogleMaps',
        message: err instanceof Error ? err.message : 'Failed to fetch place details',
      });
    }
  };

  const handleLocateMe = () => {
    if (!prefs.locationEnabled) {
      showToast('Device Location is disabled in Settings');
      return;
    }
    if (!navigator.geolocation) {
      showToast('Browser geolocation is unavailable');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserLocation(coords);
        setOriginText(`${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`);
        if (map) {
          map.panTo(coords);
          map.setZoom(14);
        }
        showToast('Centered on browser GPS location');
      },
      (err) => {
        showToast(`Location permission error: ${err.message}`);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const clearPolylines = useCallback(() => {
    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];
  }, []);

  const computeRoute = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!routesLib || !map) {
      setRouteError('Maps Routes library is still loading.');
      return;
    }
    const orig = originText.trim() || (userLocation ? `${userLocation.lat},${userLocation.lng}` : `${center.lat},${center.lng}`);
    const dest = destText.trim() || (selectedPlace ? selectedPlace.address || `${selectedPlace.location.lat},${selectedPlace.location.lng}` : '');
    if (!orig || !dest) {
      setRouteError('Enter both origin and destination.');
      return;
    }

    clearPolylines();
    setRouteLoading(true);
    setRouteError(null);
    setRouteSummary(null);

    try {
      const request = {
        origin: orig,
        destination: dest,
        travelMode: travelMode,
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      };
      const { routes } = await (routesLib.Route as any).computeRoutes(request);
      if (!routes || routes.length === 0) {
        setRouteError('No route found between those locations.');
        return;
      }
      const primary = routes[0];
      const lines = primary.createPolylines();
      lines.forEach((p: google.maps.Polyline) => {
        p.setOptions({ strokeColor: '#0284c7', strokeWeight: 5 });
        p.setMap(map);
      });
      polylinesRef.current = lines;
      if (primary.viewport) map.fitBounds(primary.viewport);

      const meters = primary.distanceMeters || 0;
      const mins = Math.round((primary.durationMillis || 0) / 60000);
      const distanceStr =
        prefs.region.measurementSystem === 'us_customary'
          ? `${(meters / 1609.344).toFixed(1)} mi`
          : `${(meters / 1000).toFixed(1)} km`;
      const durationStr = mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins} min`;
      setRouteSummary({ distance: distanceStr, duration: durationStr });
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : 'Unable to compute route.';
      if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('OVER_QUERY_LIMIT')) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      setRouteError(msg);
    } finally {
      setRouteLoading(false);
    }
  };

  useEffect(() => clearPolylines, [clearPolylines]);

  return (
    <div className="relative h-full w-full flex flex-col overflow-hidden bg-slate-950">
      <div className="absolute top-2.5 left-2.5 right-2.5 z-10 space-y-1.5">
        <div className="flex items-center gap-1.5 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-2xl shadow-lg border border-slate-200 dark:border-slate-700 px-3 py-2">
          <Search className="w-4 h-4 text-emerald-500 shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search places in USA..."
            className="flex-1 bg-transparent text-xs focus:outline-none min-w-0"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSuggestions([]);
              }}
              className="text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setDirectionsOpen(!directionsOpen)}
            className={`p-1.5 rounded-xl transition-colors cursor-pointer ${
              directionsOpen ? 'bg-sky-600 text-white' : 'bg-sky-500/15 text-sky-500'
            }`}
            title="Directions"
          >
            <Navigation className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={onFallbackToOpenMaps}
            className="px-2 py-0.5 rounded-lg bg-slate-900/80 text-[10px] text-slate-300 hover:text-white border border-slate-700 cursor-pointer"
          >
            Switch to Standard Map (No API Key)
          </button>
        </div>

        {suggestions.length > 0 && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl overflow-hidden max-h-48 overflow-y-auto">
            {suggestions.map((s, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleSelectSuggestion(s)}
                className="w-full px-3 py-2.5 text-left text-xs text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 border-b last:border-b-0 border-slate-100 dark:border-slate-800 cursor-pointer"
              >
                {s.placePrediction?.text.text}
              </button>
            ))}
          </div>
        )}

        {directionsOpen && (
          <form
            onSubmit={computeRoute}
            className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-2xl p-3 shadow-xl space-y-2"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">Route Planner</span>
              <button
                type="button"
                onClick={() => {
                  setDirectionsOpen(false);
                  clearPolylines();
                  setRouteSummary(null);
                }}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <input
              type="text"
              value={originText}
              onChange={(e) => setOriginText(e.target.value)}
              placeholder="Origin (e.g. Times Square, NY or current loc)"
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs focus:outline-none"
            />
            <input
              type="text"
              value={destText}
              onChange={(e) => setDestText(e.target.value)}
              placeholder="Destination (e.g. Central Park, NY)"
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs focus:outline-none"
            />
            <div className="flex items-center justify-between gap-1">
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'DRIVING', icon: Car },
                    { id: 'WALKING', icon: Footprints },
                    { id: 'TRANSIT', icon: TrainFront },
                    { id: 'BICYCLING', icon: Bike },
                  ] as const
                ).map((m) => {
                  const Icon = m.icon;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setTravelMode(m.id)}
                      className={`p-1.5 rounded-lg cursor-pointer ${
                        travelMode === m.id ? 'bg-sky-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </button>
                  );
                })}
              </div>
              <button
                type="submit"
                disabled={routeLoading}
                className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                {routeLoading && <Loader2 className="w-3 h-3 animate-spin" />}
                Go
              </button>
            </div>
            {routeError && <p className="text-[11px] text-rose-400">{routeError}</p>}
            {routeSummary && (
              <div className="text-xs font-medium text-emerald-500 flex items-center justify-between pt-1 border-t border-slate-800">
                <span>ETA: {routeSummary.duration}</span>
                <span>Distance: {routeSummary.distance}</span>
              </div>
            )}
          </form>
        )}
      </div>

      <div className="flex-1 w-full h-full">
        <GoogleMap
          mapId="DEMO_MAP_ID"
          center={center}
          zoom={zoom}
          mapTypeId={mapTypeId}
          gestureHandling="greedy"
          disableDefaultUI={true}
          onCameraChanged={(ev) => {
            setCenter(ev.detail.center);
            setZoom(ev.detail.zoom);
          }}
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          style={{ width: '100%', height: '100%' }}
        >
          {userLocation && (
            <AdvancedMarker position={userLocation} title="Your Location">
              <div className="w-4 h-4 rounded-full bg-sky-500 border-2 border-white shadow-md" />
            </AdvancedMarker>
          )}

          {selectedPlace && (
            <>
              <AdvancedMarker
                ref={(m) => setMarkerEl(m)}
                position={selectedPlace.location}
                onClick={() => setInfoOpen(true)}
                title={selectedPlace.name}
              >
                <Pin background="#ea4335" borderColor="#b91c1c" glyphColor="#ffffff" />
              </AdvancedMarker>
              {infoOpen && markerEl && (
                <InfoWindow anchor={markerEl} onCloseClick={() => setInfoOpen(false)} maxWidth={220}>
                  <div className="text-slate-900 text-xs space-y-1 p-0.5">
                    <div className="font-bold">{selectedPlace.name}</div>
                    <div className="text-slate-600 text-[11px]">{selectedPlace.address}</div>
                    {selectedPlace.rating && (
                      <div className="text-amber-600 font-medium text-[11px]">Rating: {selectedPlace.rating} / 5</div>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setDirectionsOpen(true);
                        setDestText(selectedPlace.address || selectedPlace.name);
                      }}
                      className="mt-1 px-2.5 py-1 rounded bg-sky-600 text-white text-[11px] font-medium cursor-pointer"
                    >
                      Directions
                    </button>
                  </div>
                </InfoWindow>
              )}
            </>
          )}
        </GoogleMap>
      </div>

      <div className="absolute right-2.5 bottom-4 z-10 flex flex-col gap-2">
        <button
          type="button"
          onClick={() =>
            setMapTypeId((m) =>
              m === 'roadmap' ? 'hybrid' : m === 'hybrid' ? 'terrain' : 'roadmap'
            )
          }
          className="w-10 h-10 rounded-full bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center cursor-pointer"
          title={`Map type: ${mapTypeId}`}
        >
          <Layers className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setShowTraffic(!showTraffic)}
          className={`w-10 h-10 rounded-full shadow-lg border flex items-center justify-center text-[10px] font-bold cursor-pointer ${
            showTraffic
              ? 'bg-emerald-600 text-white border-emerald-500'
              : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 border-slate-200 dark:border-slate-700'
          }`}
          title="Toggle live traffic"
        >
          TRF
        </button>
        <button
          type="button"
          onClick={handleLocateMe}
          className="w-10 h-10 rounded-full bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center cursor-pointer"
          title="Center on my location"
        >
          <LocateFixed className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

export const MapsApp: React.FC = () => {
  const { prefs } = useDevice();
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
  const [useOpenMaps, setUseOpenMaps] = useState(!apiKey);

  if (!apiKey || useOpenMaps) {
    return (
      <OpenMapsEngine
        hasGoogleKey={Boolean(apiKey)}
        onSwitchToGoogle={() => setUseOpenMaps(false)}
      />
    );
  }

  return (
    <APIProvider
      apiKey={apiKey}
      language="en"
      region={prefs.region.countryCode || 'US'}
    >
      <GoogleMapsInner onFallbackToOpenMaps={() => setUseOpenMaps(true)} />
    </APIProvider>
  );
};
