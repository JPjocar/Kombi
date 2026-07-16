/**
 * Google Maps JavaScript API embedded in the WebView.
 *
 * SECURITY: the API key ships to the client (unavoidable for front-end Maps).
 * In production the key MUST be restricted in Google Cloud Console to
 * specific HTTP referrers / bundle IDs.
 *
 * RN -> Web messages (via window.handleMessage):
 *   setView { center, zoom }
 *   fitTo { points, padding }
 *   setUser { location }
 *   setMarkers { markers }                  // replaces all
 *   upsertMarker { marker }                 // add or update one
 *   removeMarker { id }
 *   animateMarker { id, to, durationMs }
 *   setMarkerPosition { id, location }     // instant snap, cancels animation
 *   setPadding { top, right, bottom, left } // visible-area inset used by fit/setView
 *   setPolyline { points, color }          // single-polyline shortcut (default id)
 *   upsertPolyline { id, points, color }   // multi-polyline: add or replace one
 *   removePolyline { id }                  // multi-polyline: remove one
 *   setInteractive { enabled }
 *   setCenterPin { visible, color, label }
 *   computeDirections { requestId, waypoints }
 *
 * Web -> RN messages:
 *   { type: 'ready' }
 *   { type: 'press', latitude, longitude }
 *   { type: 'markerPress', id }
 *   { type: 'idle', latitude, longitude, zoom }
 *   { type: 'directions', requestId, path: LatLng[] | null, error? }
 */

const GOOGLE_MAPS_API_KEY = 'AIzaSyA8b6svSIlYuI8BTgRO4uSrb6rUci61PyE';

/** Subtle, modern Google Maps style — clean roads, soft labels. */
const LIGHT_STYLE = JSON.stringify([
  { elementType: 'geometry', stylers: [{ color: '#f5f7fb' }] },
  { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#5a6478' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#ffffff' }] },
  { featureType: 'administrative', elementType: 'geometry', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#ffffff' }] },
  { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#e3e7f0' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#ffe9df' }] },
  { featureType: 'road.highway', elementType: 'geometry.stroke', stylers: [{ color: '#ffb89c' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#cbe4f0' }] },
]);

const DARK_STYLE = JSON.stringify([
  { elementType: 'geometry', stylers: [{ color: '#0f1525' }] },
  { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#b0b8cc' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#0b1020' }] },
  { featureType: 'administrative', elementType: 'geometry', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#1a223a' }] },
  { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#222b43' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#3a2418' }] },
  { featureType: 'road.highway', elementType: 'geometry.stroke', stylers: [{ color: '#FF6A3D' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0b1830' }] },
]);

export function buildMapHtml(opts: {
  initialCenter: { latitude: number; longitude: number };
  initialZoom: number;
  isDark: boolean;
}): string {
  const bg = opts.isDark ? '#0B1020' : '#F5F7FB';
  const mapStyle = opts.isDark ? DARK_STYLE : LIGHT_STYLE;

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <style>
    html, body, #map { margin: 0; padding: 0; height: 100%; width: 100%; background: ${bg}; }
    .gm-style-cc, .gm-style-mtc, .gm-bundled-control, .gmnoprint { display: none !important; }
    .gm-style a[href*="maps.google.com"] { display: none !important; }
    #center-pin {
      position: absolute; left: 50%; top: 50%;
      transform: translate(-50%, -100%); pointer-events: none;
      display: none; z-index: 10;
      animation: pinDrop 0.32s ease-out;
    }
    @keyframes pinDrop {
      from { transform: translate(-50%, -130%); opacity: 0; }
      to { transform: translate(-50%, -100%); opacity: 1; }
    }
    #center-pin svg { display: block; filter: drop-shadow(0 4px 8px rgba(0,0,0,0.25)); }
    #center-pin .pulse {
      position: absolute; left: 50%; bottom: -6px;
      transform: translateX(-50%); width: 14px; height: 6px;
      background: rgba(0,0,0,0.18); border-radius: 50%; filter: blur(2px);
    }
    #user-dot {
      width: 18px; height: 18px; border-radius: 50%;
      background: #3478F6; border: 3px solid white;
      box-shadow: 0 0 0 6px rgba(52,120,246,0.18), 0 4px 12px rgba(0,0,0,0.25);
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <div id="center-pin"></div>
  <script>
    (function() {
      var post = function(msg) {
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(JSON.stringify(msg));
        }
      };

      var map;
      var markersById = {};
      // Polylines are now keyed by id so the admin map can render several
      // routes simultaneously. The single-polyline setPolyline shortcut
      // (used by mobile screens) routes through the same map using the
      // reserved id below.
      var polylinesById = {};
      var DEFAULT_POLY_ID = '__default__';
      var userMarker = null;
      var animations = {};
      /**
       * Visible-area inset, kept in sync with the on-screen UI chrome
       * (top bar height, bottom-sheet current height, side margins).
       * fitTo/setView use it so the "center" the user perceives stays
       * inside the un-occluded portion of the map.
       */
      var currentPadding = { top: 80, right: 40, bottom: 80, left: 40 };

      function svgUrl(svg) { return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg); }

      function originPinSvg(color) {
        return '<svg xmlns="http://www.w3.org/2000/svg" width="44" height="56" viewBox="0 0 44 56">' +
          '<defs><filter id="s" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="2" stdDeviation="2" flood-opacity="0.25"/></filter></defs>' +
          '<g filter="url(#s)">' +
            '<path d="M22 0C9.8 0 0 9.8 0 22c0 14 16 28 20 32a3 3 0 0 0 4 0c4-4 20-18 20-32C44 9.8 34.2 0 22 0z" fill="' + color + '"/>' +
            '<circle cx="22" cy="22" r="11" fill="#fff"/>' +
            '<circle cx="22" cy="19" r="4" fill="' + color + '"/>' +
            '<path d="M14 30c0-4 3.5-7 8-7s8 3 8 7" fill="' + color + '"/>' +
          '</g></svg>';
      }

      function destPinSvg(color) {
        return '<svg xmlns="http://www.w3.org/2000/svg" width="44" height="56" viewBox="0 0 44 56">' +
          '<defs><filter id="s" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="2" stdDeviation="2" flood-opacity="0.25"/></filter></defs>' +
          '<g filter="url(#s)">' +
            '<path d="M22 0C9.8 0 0 9.8 0 22c0 14 16 28 20 32a3 3 0 0 0 4 0c4-4 20-18 20-32C44 9.8 34.2 0 22 0z" fill="' + color + '"/>' +
            '<circle cx="22" cy="22" r="11" fill="#fff"/>' +
            '<path d="M15 14h3l1 2h10v8h-9l-1-2h-4z" fill="' + color + '"/>' +
            '<rect x="14" y="14" width="2" height="16" fill="' + color + '"/>' +
          '</g></svg>';
      }

      function stopSvg(color, active) {
        var r = active ? 9 : 6, ring = active ? 4 : 3, sz = (r + ring) * 2;
        return '<svg xmlns="http://www.w3.org/2000/svg" width="' + sz + '" height="' + sz + '" viewBox="0 0 ' + sz + ' ' + sz + '">' +
          '<circle cx="' + (r + ring) + '" cy="' + (r + ring) + '" r="' + (r + ring - 1) + '" fill="#fff"/>' +
          '<circle cx="' + (r + ring) + '" cy="' + (r + ring) + '" r="' + r + '" fill="' + color + '"/></svg>';
      }

      function busSvg(body, stripe, label, labelColor) {
        var safe = (label || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        return '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="48" viewBox="0 0 64 48">' +
          '<defs><filter id="b" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="3" stdDeviation="3" flood-opacity="0.32"/></filter></defs>' +
          '<g filter="url(#b)">' +
            '<rect x="3" y="3" width="58" height="34" rx="9" fill="#fff"/>' +
            '<rect x="5" y="5" width="54" height="30" rx="7" fill="' + body + '"/>' +
            '<rect x="5" y="16" width="54" height="8" fill="' + stripe + '"/>' +
            '<rect x="9" y="8" width="10" height="6" rx="1.5" fill="rgba(255,255,255,0.85)"/>' +
            '<rect x="45" y="8" width="10" height="6" rx="1.5" fill="rgba(255,255,255,0.85)"/>' +
            '<text x="32" y="22.5" text-anchor="middle" font-family="Arial,sans-serif" font-weight="800" font-size="11" fill="' + labelColor + '">' + safe + '</text>' +
            '<circle cx="16" cy="40" r="6" fill="#1a1f2e"/><circle cx="16" cy="40" r="2.4" fill="#dde3ef"/>' +
            '<circle cx="48" cy="40" r="6" fill="#1a1f2e"/><circle cx="48" cy="40" r="2.4" fill="#dde3ef"/>' +
          '</g></svg>';
      }

      function _lum(hex) {
        var c = hex.replace('#', '');
        var r = parseInt(c.substring(0, 2), 16);
        var g = parseInt(c.substring(2, 4), 16);
        var b = parseInt(c.substring(4, 6), 16);
        return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      }
      function _contrast(hex) { return _lum(hex) > 0.6 ? '#0F1623' : '#FFFFFF'; }

      function terminusSvg(color, endpoint) {
        // 56x68: circular badge + label tag underneath. Text & glyph use a
        // contrasting color so light franjas (e.g. white) remain readable.
        // Three endpoint variants:
        //   start → INICIO + play-arrow glyph
        //   end   → FINAL + stop-square glyph
        //   loop  → TERMINAL + circular-arrow glyph (closed-loop route)
        var label = endpoint === 'start' ? 'INICIO'
                  : endpoint === 'loop' ? 'TERMINAL'
                  : 'FINAL';
        var labelW = endpoint === 'loop' ? 48 : endpoint === 'start' ? 36 : 32;
        var labelX = 28 - labelW / 2;
        var fg = _contrast(color);
        var needsStroke = _lum(color) > 0.85;
        var circleStroke = needsStroke ? ' stroke="' + fg + '" stroke-width="1.2"' : '';
        var rectStroke = needsStroke ? ' stroke="' + fg + '" stroke-width="0.9"' : '';
        var glyph;
        if (endpoint === 'start') {
          glyph = '<polygon points="22,16 36,24 22,32" fill="' + fg + '"/>';
        } else if (endpoint === 'loop') {
          // Circular arrow: a 3/4 arc with an arrowhead, conveying "loop"
          glyph = '<path d="M28 14 a10 10 0 1 0 10 10" fill="none" stroke="' + fg + '" stroke-width="2.4" stroke-linecap="round"/>' +
                  '<polygon points="36,18 41,21 36,26" fill="' + fg + '"/>';
        } else {
          glyph = '<rect x="20" y="16" width="16" height="16" rx="2" fill="' + fg + '"/>';
        }
        return '<svg xmlns="http://www.w3.org/2000/svg" width="56" height="68" viewBox="0 0 56 68">' +
          '<defs><filter id="t" x="-50%" y="-50%" width="200%" height="200%">' +
            '<feDropShadow dx="0" dy="3" stdDeviation="3" flood-opacity="0.3"/></filter></defs>' +
          '<g filter="url(#t)">' +
            '<circle cx="28" cy="24" r="22" fill="#fff"/>' +
            '<circle cx="28" cy="24" r="18" fill="' + color + '"' + circleStroke + '/>' +
            glyph +
            '<rect x="' + labelX + '" y="48" width="' + labelW + '" height="16" rx="3" fill="' + color + '"' + rectStroke + '/>' +
            '<text x="28" y="59.5" text-anchor="middle" font-family="Arial,sans-serif" font-weight="800" font-size="9" fill="' + fg + '" letter-spacing="0.5">' + label + '</text>' +
          '</g></svg>';
      }

      function iconFor(m) {
        if (m.type === 'origin') {
          return { url: svgUrl(originPinSvg(m.color || '#2BC4B4')),
                   scaledSize: new google.maps.Size(44, 56), anchor: new google.maps.Point(22, 54) };
        }
        if (m.type === 'destination') {
          return { url: svgUrl(destPinSvg(m.color || '#FF6A3D')),
                   scaledSize: new google.maps.Size(44, 56), anchor: new google.maps.Point(22, 54) };
        }
        if (m.type === 'stop') {
          var r = m.active ? 9 : 6, ring = m.active ? 4 : 3, sz = (r + ring) * 2;
          return { url: svgUrl(stopSvg(m.color || '#1F2A44', !!m.active)),
                   scaledSize: new google.maps.Size(sz, sz), anchor: new google.maps.Point(sz / 2, sz / 2) };
        }
        if (m.type === 'bus') {
          return { url: svgUrl(busSvg(m.color || '#FF6A3D', m.stripeColor || '#FFFFFF', m.label || 'BUS', m.labelColor || '#0F1623')),
                   scaledSize: new google.maps.Size(64, 48), anchor: new google.maps.Point(32, 38) };
        }
        if (m.type === 'terminus') {
          var ep = m.endpoint === 'start' ? 'start'
                 : m.endpoint === 'loop' ? 'loop'
                 : 'end';
          return { url: svgUrl(terminusSvg(m.color || '#1F2A44', ep)),
                   scaledSize: new google.maps.Size(56, 68), anchor: new google.maps.Point(28, 24) };
        }
        return null;
      }

      function makeMarker(m) {
        var mk = new google.maps.Marker({
          position: { lat: m.location.latitude, lng: m.location.longitude },
          map: map,
          icon: iconFor(m),
          zIndex: m.type === 'bus' ? 800
                 : (m.type === 'destination' || m.type === 'origin') ? 700
                 : m.type === 'terminus' ? 600
                 : 400,
          optimized: false,
        });
        mk.addListener('click', function() { post({ type: 'markerPress', id: m.id }); });
        return mk;
      }

      function setMarkers(markers) {
        Object.keys(markersById).forEach(function(k) { markersById[k].setMap(null); });
        markersById = {};
        (markers || []).forEach(function(m) { markersById[m.id] = makeMarker(m); });
      }

      function upsertMarker(m) {
        if (markersById[m.id]) {
          markersById[m.id].setPosition({ lat: m.location.latitude, lng: m.location.longitude });
          markersById[m.id].setIcon(iconFor(m));
        } else {
          markersById[m.id] = makeMarker(m);
        }
      }

      function removeMarker(id) {
        if (markersById[id]) { markersById[id].setMap(null); delete markersById[id]; }
      }

      function setUser(loc) {
        if (userMarker) { userMarker.setMap(null); userMarker = null; }
        if (!loc) return;
        var div = document.createElement('div'); div.id = 'user-dot';
        userMarker = new google.maps.OverlayView();
        userMarker.onAdd = function() { this.getPanes().overlayMouseTarget.appendChild(div); };
        userMarker.draw = function() {
          var pos = this.getProjection().fromLatLngToDivPixel(new google.maps.LatLng(loc.latitude, loc.longitude));
          if (!pos) return;
          div.style.position = 'absolute';
          div.style.left = (pos.x - 12) + 'px';
          div.style.top = (pos.y - 12) + 'px';
        };
        userMarker.onRemove = function() { if (div.parentNode) div.parentNode.removeChild(div); };
        userMarker.setMap(map);
      }

      function upsertPolyline(id, points, color, options) {
        var existing = polylinesById[id];
        if (existing) { existing.setMap(null); delete polylinesById[id]; }
        if (!points || !points.length) return;
        var path = points.map(function(p) { return { lat: p.latitude, lng: p.longitude }; });
        options = options || {};
        var isDashed = !!options.dashed;
        var polyOpts = {
          path: path,
          strokeColor: color || '#FF6A3D',
          strokeOpacity: isDashed ? 0 : (options.opacity != null ? options.opacity : 0.95),
          strokeWeight: options.weight || 6,
          geodesic: false,
          map: map,
          zIndex: options.zIndex || 1,
        };
        if (isDashed) {
          polyOpts.icons = [{
            icon: {
              path: 'M 0,-1 0,1',
              strokeOpacity: 1,
              strokeColor: color || '#FF6A3D',
              scale: options.weight ? options.weight / 2 : 3,
            },
            offset: '0',
            repeat: '14px',
          }];
        }
        polylinesById[id] = new google.maps.Polyline(polyOpts);
      }

      function removePolyline(id) {
        var existing = polylinesById[id];
        if (!existing) return;
        existing.setMap(null);
        delete polylinesById[id];
      }

      function setPolyline(points, color) {
        // Backward-compat single-polyline path used by mobile screens.
        upsertPolyline(DEFAULT_POLY_ID, points, color);
      }

      function setMarkerPosition(id, location) {
        var mk = markersById[id];
        if (!mk || !location) return;
        if (animations[id]) {
          cancelAnimationFrame(animations[id]);
          delete animations[id];
        }
        mk.setPosition({ lat: location.latitude, lng: location.longitude });
      }

      function animateMarker(id, to, durationMs) {
        var mk = markersById[id];
        if (!mk) return;
        if (animations[id]) cancelAnimationFrame(animations[id]);
        var start = mk.getPosition();
        var t0 = performance.now();
        function tick(now) {
          var t = Math.min(1, (now - t0) / Math.max(1, durationMs));
          var lat = start.lat() + (to.latitude - start.lat()) * t;
          var lng = start.lng() + (to.longitude - start.lng()) * t;
          mk.setPosition({ lat: lat, lng: lng });
          if (t < 1) animations[id] = requestAnimationFrame(tick);
          else delete animations[id];
        }
        animations[id] = requestAnimationFrame(tick);
      }

      function resolvePadding(padding) {
        if (Array.isArray(padding) && padding.length >= 2) {
          return { top: padding[0], bottom: padding[0], left: padding[1], right: padding[1] };
        }
        if (padding && typeof padding === 'object') {
          return {
            top: padding.top != null ? padding.top : currentPadding.top,
            bottom: padding.bottom != null ? padding.bottom : currentPadding.bottom,
            left: padding.left != null ? padding.left : currentPadding.left,
            right: padding.right != null ? padding.right : currentPadding.right,
          };
        }
        return currentPadding;
      }

      function fitTo(points, padding) {
        if (!points || !points.length) return;
        var bounds = new google.maps.LatLngBounds();
        points.forEach(function(p) { bounds.extend({ lat: p.latitude, lng: p.longitude }); });
        map.fitBounds(bounds, resolvePadding(padding));
      }

      function setView(center, zoom) {
        if (zoom != null) map.setZoom(zoom);
        var offX = (currentPadding.left - currentPadding.right) / 2;
        var offY = (currentPadding.top - currentPadding.bottom) / 2;
        var proj = map.getProjection();
        if (proj && (offX !== 0 || offY !== 0)) {
          // Single-shot center compute: place the GEOGRAPHIC center so the
          // target lands at the visual center on screen. In world coords
          // (256x256 tile space) pixels scale by 2^zoom.
          var scale = Math.pow(2, map.getZoom());
          var targetWorld = proj.fromLatLngToPoint(
            new google.maps.LatLng(center.latitude, center.longitude)
          );
          var geomCenterWorld = new google.maps.Point(
            targetWorld.x - offX / scale,
            targetWorld.y - offY / scale
          );
          map.panTo(proj.fromPointToLatLng(geomCenterWorld));
        } else {
          map.panTo({ lat: center.latitude, lng: center.longitude });
        }
      }

      function setPadding(p) {
        currentPadding = {
          top: (p && p.top != null) ? p.top : currentPadding.top,
          right: (p && p.right != null) ? p.right : currentPadding.right,
          bottom: (p && p.bottom != null) ? p.bottom : currentPadding.bottom,
          left: (p && p.left != null) ? p.left : currentPadding.left,
        };
      }

      function setInteractive(enabled) {
        map.setOptions({
          draggable: enabled,
          scrollwheel: enabled,
          disableDoubleClickZoom: !enabled,
          gestureHandling: enabled ? 'greedy' : 'none',
        });
      }

      var directionsService = null;
      function computeDirections(requestId, waypoints) {
        if (!waypoints || waypoints.length < 2) {
          post({ type: 'directions', requestId: requestId, path: null });
          return;
        }
        if (!directionsService) {
          try { directionsService = new google.maps.DirectionsService(); }
          catch (e) {
            post({ type: 'directions', requestId: requestId, path: null, error: 'service-unavailable' });
            return;
          }
        }
        var origin = { lat: waypoints[0].latitude, lng: waypoints[0].longitude };
        var destination = { lat: waypoints[waypoints.length - 1].latitude, lng: waypoints[waypoints.length - 1].longitude };
        // DirectionsService caps waypoints at ~25; we keep stopovers off so
        // the routing engine sticks to streets but can re-order if needed.
        var middle = waypoints.slice(1, -1).slice(0, 23).map(function(p) {
          return { location: { lat: p.latitude, lng: p.longitude }, stopover: false };
        });
        directionsService.route({
          origin: origin,
          destination: destination,
          waypoints: middle,
          travelMode: google.maps.TravelMode.DRIVING,
          optimizeWaypoints: false,
        }, function(result, status) {
          if (status === 'OK' && result && result.routes && result.routes[0]) {
            var path = result.routes[0].overview_path.map(function(p) {
              return { latitude: p.lat(), longitude: p.lng() };
            });
            post({ type: 'directions', requestId: requestId, path: path });
          } else {
            post({ type: 'directions', requestId: requestId, path: null, error: String(status) });
          }
        });
      }

      function setCenterPin(visible, color, label) {
        var el = document.getElementById('center-pin');
        if (!visible) { el.style.display = 'none'; el.innerHTML = ''; return; }
        var pinColor = color || '#FF6A3D';
        var letter = (label || '').toString().charAt(0).toUpperCase();
        el.innerHTML =
          '<svg width="40" height="50" viewBox="0 0 44 56" xmlns="http://www.w3.org/2000/svg">' +
            '<path d="M22 0C9.8 0 0 9.8 0 22c0 14 16 28 20 32a3 3 0 0 0 4 0c4-4 20-18 20-32C44 9.8 34.2 0 22 0z" fill="' + pinColor + '"/>' +
            '<circle cx="22" cy="22" r="11" fill="#fff"/>' +
            (letter ? '<text x="22" y="27" text-anchor="middle" font-family="Arial,sans-serif" font-weight="800" font-size="14" fill="' + pinColor + '">' + letter + '</text>' : '') +
          '</svg>' +
          '<div class="pulse"></div>';
        el.style.display = 'block';
      }

      function init() {
        map = new google.maps.Map(document.getElementById('map'), {
          center: { lat: ${opts.initialCenter.latitude}, lng: ${opts.initialCenter.longitude} },
          zoom: ${opts.initialZoom},
          disableDefaultUI: true,
          gestureHandling: 'greedy',
          clickableIcons: false,
          backgroundColor: '${bg}',
          styles: ${mapStyle},
        });

        map.addListener('click', function(e) {
          post({ type: 'press', latitude: e.latLng.lat(), longitude: e.latLng.lng() });
        });

        // Defer the ready signal until the first idle event: by then
        // projection() is available, tiles have loaded and the map has
        // real dimensions, so queued fitTo / setView calls land correctly.
        var readyPosted = false;
        map.addListener('idle', function() {
          var c = map.getCenter();
          if (!readyPosted) {
            readyPosted = true;
            post({ type: 'ready' });
          }
          post({ type: 'idle', latitude: c.lat(), longitude: c.lng(), zoom: map.getZoom() });
        });

        window.handleMessage = function(payload) {
          try {
            var data = typeof payload === 'string' ? JSON.parse(payload) : payload;
            switch (data.type) {
              case 'setView': return setView(data.center, data.zoom);
              case 'fitTo': return fitTo(data.points, data.padding);
              case 'setUser': return setUser(data.location);
              case 'setMarkers': return setMarkers(data.markers);
              case 'upsertMarker': return upsertMarker(data.marker);
              case 'removeMarker': return removeMarker(data.id);
              case 'setPolyline': return setPolyline(data.points, data.color);
              case 'upsertPolyline': return upsertPolyline(data.id, data.points, data.color, data.options);
              case 'removePolyline': return removePolyline(data.id);
              case 'animateMarker': return animateMarker(data.id, data.to, data.durationMs);
              case 'setMarkerPosition': return setMarkerPosition(data.id, data.location);
              case 'setPadding': return setPadding(data.padding);
              case 'setInteractive': return setInteractive(data.enabled);
              case 'setCenterPin': return setCenterPin(data.visible, data.color, data.label);
              case 'computeDirections': return computeDirections(data.requestId, data.waypoints);
            }
          } catch (err) {}
        };

        // ready will be posted from the first idle listener above so the
        // queue only drains once the map projection is available.
      }

      window.__kombiInit = init;
    })();
  </script>
  <script async defer src="https://maps.googleapis.com/maps/api/js?key=${GOOGLE_MAPS_API_KEY}&libraries=geometry&callback=__kombiInit"></script>
</body>
</html>`;
}
