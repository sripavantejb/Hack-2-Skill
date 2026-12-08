import type { LiveFix } from '../hooks/useLiveLocation';
import { isOnCampus } from '../domain/campus';
import { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { campusCenter, mapsConfig } from '../config';
import type { CampusLocation, Point } from '../domain/types';
import { mapLibraries } from '../services/maps';

export interface CampusPin extends CampusLocation { id: string; count?: number }

interface Options {
  pins: readonly CampusPin[];
  route?: readonly CampusLocation[];
  density?: boolean;
  onPick?: (point: Point) => void;
  label?: string;
  fix?: LiveFix;
  follow?: boolean;
}

/** Displays live Google Maps pins, a walking-route sketch, and optional report density. */
export function GoogleCampusMap({ pins, route, density, onPick, label = 'Campus map', fix, follow }: Options): ReactElement {
  const surface = useRef<HTMLDivElement>(null);
  const pick = useRef(onPick);
  pick.current = onPick;
  const [active, setActive] = useState<{
    map: google.maps.Map;
    maps: google.maps.MapsLibrary;
    markers: google.maps.MarkerLibrary;
    visualization?: google.maps.VisualizationLibrary;
  }>();
  const [error, setError] = useState('');
  useEffect(() => {
    const host = surface.current;
    if (!mapsConfig.key || !host) return;
    let alive = true;
    let click: google.maps.MapsEventListener | undefined;
    function unavailable(): void {
      if (alive) setError('Google Maps is unavailable. Use the location list below.');
    }
    window.addEventListener('sherlost-maps-auth-error', unavailable);
    void mapLibraries().then(({ map: maps, marker: markers, visualization }) => {
      if (!alive) return;
      const map = new maps.Map(host, {
        center: campusCenter, zoom: 16, mapId: mapsConfig.mapId,
        mapTypeControl: false, fullscreenControl: false, streetViewControl: false,
        gestureHandling: 'cooperative', clickableIcons: false,
      });
      click = map.addListener('click', (event: google.maps.MapMouseEvent) => {
        const point = event.latLng?.toJSON();
        if (point) pick.current?.(point);
      });
      setActive({ map, maps, markers, visualization });
    }).catch(unavailable);
    return () => {
      alive = false;
      click?.remove();
      window.removeEventListener('sherlost-maps-auth-error', unavailable);
      host.replaceChildren();
    };
  }, []);

  useEffect(() => {
    if (!active) return;
    const { map, maps, markers, visualization } = active;
    const line = route && route.length > 1 ? new maps.Polyline({
      map, path: [...route], strokeColor: '#b35d06', strokeOpacity: 1, strokeWeight: 4,
    }) : undefined;
    const spots = pins.map((pin) => new markers.AdvancedMarkerElement({
      map, position: pin, title: pin.count ? `${pin.name}, ${pin.count} reports` : pin.name,
    }));
    const weighted = pins.filter(({ count }) => count).map((pin) => ({
      location: new google.maps.LatLng(pin.lat, pin.lng), weight: pin.count ?? 1,
    }));
    const heatmap = density && visualization && weighted.length > 0 ? new visualization.HeatmapLayer({
      data: weighted, map, radius: 42,
    }) : undefined;
    const glow = density && !heatmap ? densityOverlay(maps, map, pins) : undefined;
    if (!follow && pins.length === 1 && pins[0]) map.panTo(pins[0]);
    if (!follow && route && route.length > 1) {
      const bounds = new google.maps.LatLngBounds();
      for (const point of route) bounds.extend(point);
      map.fitBounds(bounds, 44);
    }
    return () => {
      line?.setMap(null);
      heatmap?.setMap(null);
      glow?.setMap(null);
      for (const spot of spots) spot.map = null;
    };
  }, [active, pins, route, density, follow]);

  useEffect(() => {
    if (!active || !fix) return;
    const marker = new active.markers.AdvancedMarkerElement({
      map: active.map, position: fix, title: 'Your live location',
    });
    const radius = new active.maps.Circle({
      map: active.map, center: fix, radius: Math.min(1000, fix.accuracy), clickable: false,
      fillColor: '#1372d2', fillOpacity: .18, strokeColor: '#1372d2', strokeWeight: 1,
    });
    if (follow && isOnCampus(fix)) active.map.panTo(fix);
    return () => { marker.map = null; radius.setMap(null); };
  }, [active, fix, follow]);

  return <section aria-label={label} className="campus-map">
    {mapsConfig.key && <div className="map-surface" ref={surface} hidden={Boolean(error)} />}
    {error && <p role="status">{error}</p>}
    {!mapsConfig.key && <p>Google Maps is unavailable in this setup. Campus locations and directions remain available below.</p>}
    {mapsConfig.key && !active && !error && <p role="status">Loading Google Maps…</p>}
  </section>;
}

function densityOverlay(
  maps: google.maps.MapsLibrary, map: google.maps.Map, nodes: readonly CampusPin[],
): google.maps.OverlayView {
  const overlay = new maps.OverlayView();
  const container = document.createElement('div');
  container.className = 'map-density';
  const dots = nodes.filter(({ count }) => count).map((node) => {
    const dot = document.createElement('span');
    dot.className = 'map-density-dot';
    container.append(dot);
    return { node, dot };
  });
  overlay.onAdd = () => { overlay.getPanes()?.overlayLayer.append(container); };
  overlay.onRemove = () => { container.remove(); };
  overlay.draw = () => {
    const projection = overlay.getProjection();
    for (const { node, dot } of dots) {
      const pixel = projection.fromLatLngToDivPixel(new google.maps.LatLng(node.lat, node.lng));
      if (!pixel) continue;
      const width = 52 + Math.min(140, (node.count ?? 0) * 13);
      dot.style.width = `${width}px`;
      dot.style.height = `${width}px`;
      dot.style.left = `${pixel.x}px`;
      dot.style.top = `${pixel.y}px`;
    }
  };
  overlay.setMap(map);
  return overlay;
}
