// One-shot script: fetches Directions for the 4 routes and prints a
// complete SQL migration (ALTER TABLE + seed inserts) ready to paste
// into Supabase SQL Editor.
//
// Run from the repo root:   node scripts/generate-routes-sql.mjs > seed.sql

const API_KEY = 'AIzaSyD0nnpD1OufRCp3CZ9psdN0AMjTSjOb87w';

const ROUTES = [
  {
    code: 'L-3',
    nombre: 'Socabaya – Cayma (circular)',
    operator: 'COTASPA – EMARSISTRAN S.A.',
    colorPrincipal: '#FFFFFF',
    colorFranja: '#1E5AE6',
    descripcion: 'Combi blanca con franja azul medio en el medio. Operada por COTASPA. Horario aprox. Lun-Vie 5:00am - 6:00pm, Sab hasta el mediodia.',
    tarifa: 1.3,
    velocidadKmh: 22,
    esCircular: true,
    waypoints: [
      [-16.4524, -71.534],
      [-16.4067, -71.5278],
      [-16.3989, -71.5358],
      [-16.3935, -71.541],
      [-16.378, -71.567],
    ],
  },
  {
    code: 'L-14',
    nombre: 'Mariano Melgar – Tiabaya (circular)',
    operator: 'Empresa de Transportes Servis 14',
    colorPrincipal: '#E74C5E',
    colorFranja: '#F2C744',
    descripcion: 'Combi roja con franja amarilla horizontal. Cruza el centro de este a oeste.',
    tarifa: 1.3,
    velocidadKmh: 24,
    esCircular: true,
    waypoints: [
      [-16.4134, -71.5045],
      [-16.4022, -71.5285],
      [-16.3989, -71.5358],
      [-16.4096, -71.5527],
      [-16.4458, -71.5852],
    ],
  },
  {
    code: 'L-8',
    nombre: 'Cono Norte – Paucarpata (circular)',
    operator: 'Empresa de Transportes 8 SRL',
    colorPrincipal: '#2BC4B4',
    colorFranja: '#FFFFFF',
    descripcion: 'Combi color turquesa con franja blanca. Conecta el norte (Zamacola, Cerro Colorado) con el sur-este (Mall Aventura, Paucarpata).',
    tarifa: 1.3,
    velocidadKmh: 26,
    esCircular: true,
    waypoints: [
      [-16.3552, -71.58],
      [-16.372, -71.5775],
      [-16.3989, -71.5358],
      [-16.4239, -71.5048],
      [-16.43, -71.501],
    ],
  },
  {
    code: 'COT-B',
    nombre: 'Pachacutec – Porongoche (circular)',
    operator: 'COTUM Express S.A.C.',
    colorPrincipal: '#FFFFFF',
    colorFranja: '#0B3D91',
    descripcion: 'Combi blanca con franja azul cobalto (mas oscura que la L-3). Operada por COTUM. Lun-Dom 6am-10pm, frecuencia ~3 min.',
    tarifa: 1.3,
    velocidadKmh: 24,
    esCircular: true,
    waypoints: [
      [-16.347, -71.602],
      [-16.3893, -71.5614],
      [-16.4067, -71.5278],
      [-16.4239, -71.5048],
    ],
  },
];

// Google's polyline encoding decoder
function decodePolyline(encoded) {
  const points = [];
  let index = 0;
  const len = encoded.length;
  let lat = 0;
  let lng = 0;
  while (index < len) {
    let b;
    let shift = 0;
    let result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;
    shift = 0;
    result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    lng += result & 1 ? ~(result >> 1) : result >> 1;
    points.push([lat / 1e5, lng / 1e5]);
  }
  return points;
}

async function fetchDirections(waypoints) {
  const fmt = (p) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`;
  const origin = fmt(waypoints[0]);
  const destination = fmt(waypoints[waypoints.length - 1]);
  const middle = waypoints
    .slice(1, -1)
    .map((p) => `via:${fmt(p)}`)
    .join('|');
  const url =
    `https://maps.googleapis.com/maps/api/directions/json` +
    `?origin=${origin}&destination=${destination}` +
    (middle ? `&waypoints=${encodeURIComponent(middle)}` : '') +
    `&mode=driving&key=${API_KEY}`;
  const res = await fetch(url);
  const data = await res.json();
  if (data.status !== 'OK') {
    throw new Error(`Directions ${data.status}: ${data.error_message || ''}`);
  }
  return decodePolyline(data.routes[0].overview_polyline.points);
}

function esc(s) {
  return s.replace(/'/g, "''");
}

function pointsToLinestringWKT(points) {
  return (
    'LINESTRING(' +
    points.map(([lat, lng]) => `${lng.toFixed(6)} ${lat.toFixed(6)}`).join(', ') +
    ')'
  );
}

const operators = [...new Set(ROUTES.map((r) => r.operator))];

const out = [];
out.push('-- =====================================================');
out.push('-- Kombi seed migration (DDL + data) for Supabase');
out.push('-- Generated from scripts/generate-routes-sql.mjs');
out.push('-- =====================================================');
out.push('');
out.push('-- 1. Extend rutas with the columns the app needs');
out.push('ALTER TABLE rutas');
out.push("  ADD COLUMN IF NOT EXISTS codigo VARCHAR(10) UNIQUE,");
out.push("  ADD COLUMN IF NOT EXISTS tarifa NUMERIC(4,2) NOT NULL DEFAULT 1.30,");
out.push("  ADD COLUMN IF NOT EXISTS velocidad_kmh NUMERIC(4,1) NOT NULL DEFAULT 22.0,");
out.push("  ADD COLUMN IF NOT EXISTS es_circular BOOLEAN NOT NULL DEFAULT TRUE,");
out.push("  ADD COLUMN IF NOT EXISTS color_franja VARCHAR(7) NOT NULL DEFAULT '#000000',");
out.push("  ADD COLUMN IF NOT EXISTS descripcion_visual TEXT;");
out.push('');
out.push('-- 2. Seed transport companies');
out.push('INSERT INTO empresas_transporte (nombre) VALUES');
out.push(
  operators.map((o) => `  ('${esc(o)}')`).join(',\n') +
    ' ON CONFLICT (nombre) DO NOTHING;',
);
out.push('');
out.push('-- 3. Seed routes with pre-computed road-following polylines');

async function main() {
  for (const route of ROUTES) {
    const path = await fetchDirections(route.waypoints);
    const wkt = pointsToLinestringWKT(path);
    out.push('');
    out.push(`-- Route ${route.code} — ${path.length} points`);
    out.push('INSERT INTO rutas (');
    out.push('  id_empresa, codigo, nombre_ruta, color_hex, color_franja,');
    out.push('  descripcion_visual, tarifa, velocidad_kmh, es_circular, recorrido');
    out.push(') SELECT');
    out.push(
      `  e.id_empresa, '${esc(route.code)}', '${esc(route.nombre)}',`,
    );
    out.push(
      `  '${esc(route.colorPrincipal)}', '${esc(route.colorFranja)}',`,
    );
    out.push(`  '${esc(route.descripcion)}',`);
    out.push(
      `  ${route.tarifa}, ${route.velocidadKmh}, ${route.esCircular},`,
    );
    out.push(`  ST_GeomFromText('${wkt}', 4326)`);
    out.push(`FROM empresas_transporte e`);
    out.push(`WHERE e.nombre = '${esc(route.operator)}'`);
    out.push(`ON CONFLICT (codigo) DO UPDATE SET`);
    out.push(
      `  nombre_ruta = EXCLUDED.nombre_ruta,`,
    );
    out.push(`  color_hex = EXCLUDED.color_hex,`);
    out.push(`  color_franja = EXCLUDED.color_franja,`);
    out.push(`  descripcion_visual = EXCLUDED.descripcion_visual,`);
    out.push(`  tarifa = EXCLUDED.tarifa,`);
    out.push(`  velocidad_kmh = EXCLUDED.velocidad_kmh,`);
    out.push(`  es_circular = EXCLUDED.es_circular,`);
    out.push(`  recorrido = EXCLUDED.recorrido;`);
  }

  console.log(out.join('\n'));
}

main().catch((e) => {
  console.error('FAILED:', e.message);
  process.exit(1);
});
