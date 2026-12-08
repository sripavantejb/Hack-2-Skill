import { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import type * as Leaflet from 'leaflet';
import type { FeatureGroup, LeafletMouseEvent, Map as LeafletMap } from 'leaflet';
import { campusCenter, osmConfig } from '../config';
import type { CampusLocation, Point } from '../domain/types';
import type { LiveFix } from '../hooks/useLiveLocation';
import { isOnCampus } from '../domain/campus';
import 'leaflet/dist/leaflet.css';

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

type MapLayers = { map: LeafletMap; library: typeof Leaflet; reports: FeatureGroup; location: FeatureGroup };
const latLng = (point: Point): [number, number] => [point.lat, point.lng];

/** Renders an OpenStreetMap map with campus pins, route, density and opt-in live position. */
export function CampusMap({ pins, route, density, onPick, label = 'Campus map', fix, follow }: Options): ReactElement {
  const host = useRef<HTMLDivElement>(null);
  const picker = useRef(onPick);
  picker.current = onPick;
  const [layers, setLayers] = useState<MapLayers>();
  const [status, setStatus] = useState('');
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let alive = true;
    let map: LeafletMap | undefined;
    void import('leaflet').then((library) => {
      if (!alive) return;
      const created = library.map(element, { scrollWheelZoom: false, maxZoom: 19 })
        .setView(latLng(campusCenter), 16);
      map = created;
      const tiles = library.tileLayer(osmConfig.tiles, {
        maxNativeZoom: 19, keepBuffer: 1,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(created);
      created.attributionControl.setPrefix(false);
      tiles.on('tileerror', () => setStatus('Some OpenStreetMap tiles could not load. The location controls remain available.'));
      tiles.on('tileload', () => setStatus(''));
      created.on('click', (event: LeafletMouseEvent) => picker.current?.(event.latlng));
      setLayers({ map: created, library, reports: library.featureGroup().addTo(created), location: library.featureGroup().addTo(created) });
    }).catch(() => { if (alive) setStatus('The map could not open. Use the campus location controls.'); });
    return () => { alive = false; map?.remove(); };
  }, []);

  useEffect(() => {
    if (!layers) return;
    const { library, map, reports } = layers;
    reports.clearLayers();
    for (const pin of pins) {
      if (density && pin.count) {
        const weight = 20 + Math.min(44, pin.count * 6);
        for (const [scale, opacity] of [[1, .13], [.7, .2], [.4, .32]] as const) {
          library.circleMarker(latLng(pin), {
            radius: weight * scale, stroke: false, fillColor: '#d36a12', fillOpacity: opacity, interactive: false,
          }).addTo(reports);
        }
      }
      const title = document.createElement('span');
      title.textContent = pin.count === undefined ? pin.name : `${pin.name} · ${pin.count} reports`;
      library.circleMarker(latLng(pin), {
        radius: 6, color: '#fff', weight: 2, fillColor: '#a14c0a', fillOpacity: 1, interactive: true,
      }).addTo(reports).bindTooltip(title, { direction: 'top' });
    }
    if (route && route.length > 1) {
      const line = library.polyline(route.map(latLng), { color: '#aa5108', weight: 4, dashArray: '5 7', interactive: false }).addTo(reports);
      if (!follow) map.fitBounds(line.getBounds(), { padding: [35, 35], maxZoom: 17 });
    } else if (!follow && pins.length === 1 && pins[0]) {
      map.panTo(latLng(pins[0]));
    }
  }, [layers, pins, route, density, follow]);

  useEffect(() => {
    if (!layers) return;
    const { library, map, location } = layers;
    location.clearLayers();
    if (!fix) return;
    const point = latLng(fix);
    library.circle(point, {
      radius: Math.min(fix.accuracy, 1000), color: '#1d70cb', weight: 1, fillOpacity: .18, interactive: false,
    }).addTo(location);
    library.circleMarker(point, { radius: 8, color: '#fff', weight: 3, fillColor: '#1372d2', fillOpacity: 1,
      interactive: false }).addTo(location);
    if (follow && isOnCampus(fix)) map.panTo(point, { animate: false });
  }, [layers, fix, follow]);

  return <section aria-label={label} className="campus-map">
    <div className="map-surface map-osm" ref={host} />
    {status && <p role="status">{status}</p>}
  </section>;
}
