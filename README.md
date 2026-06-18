<div align="center">

# 🚐 Kombi

**App de combis para Arequipa** — planea tu viaje, ve las rutas reales sobre el mapa y sigue las combis en tiempo real.

[![Expo SDK](https://img.shields.io/badge/Expo%20SDK-55-000020?logo=expo&logoColor=white)](https://docs.expo.dev/versions/v55.0.0/)
[![React Native](https://img.shields.io/badge/React%20Native-0.83-61DAFB?logo=react&logoColor=white)](https://reactnative.dev/)
[![React](https://img.shields.io/badge/React-19.2-61DAFB?logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%2B%20PostGIS-3FCF8E?logo=supabase&logoColor=white)](https://supabase.com/)
[![License](https://img.shields.io/badge/license-MIT-blue.svg)](#-licencia)

[Funcionalidades](#-funcionalidades) ·
[Stack](#-stack-técnico) ·
[Empezar](#-empezar) ·
[Estructura](#-estructura-del-proyecto) ·
[Arquitectura](#-arquitectura) ·
[Roadmap](#-roadmap)

</div>

---

## 📋 Tabla de contenidos

- [Sobre el proyecto](#-sobre-el-proyecto)
- [Funcionalidades](#-funcionalidades)
- [Capturas](#-capturas)
- [Stack técnico](#-stack-técnico)
- [Empezar](#-empezar)
  - [Prerrequisitos](#prerrequisitos)
  - [Instalación](#instalación)
  - [Configuración](#configuración)
  - [Ejecutar](#ejecutar)
- [Scripts disponibles](#-scripts-disponibles)
- [Estructura del proyecto](#-estructura-del-proyecto)
- [Arquitectura](#-arquitectura)
- [Esquema de base de datos](#-esquema-de-base-de-datos)
- [Pantallas](#-pantallas)
- [Roadmap](#-roadmap)
- [Contribuir](#-contribuir)
- [Licencia](#-licencia)
- [Agradecimientos](#-agradecimientos)

---

## 🚀 Sobre el proyecto

**Kombi** es una aplicación móvil + web para los pasajeros de las _combis_
(mini-buses semi-formales) de Arequipa, Perú. A diferencia de los buses
formales, las combis no tienen paraderos fijos: paran donde el pasajero
las flagua. Esa peculiaridad la incorporamos al diseño:

- No existe una tabla de paraderos. El punto de abordaje y bajada se
  calcula dinámicamente como el punto más cercano del recorrido al
  origen/destino del usuario (_paradero virtual_).
- Las rutas se cargan desde Supabase con recorridos pre-computados como
  **geometrías `LINESTRING` (PostGIS)** que siguen las calles reales, no
  líneas rectas entre puntos.
- Se simulan 3 combis por ruta moviéndose en vivo sobre el polyline,
  con ETA al paradero virtual del usuario.

El proyecto incluye un **panel de administración web** para gestionar el
catálogo de rutas (alta vía upload de KML, edición, eliminación) con
un mapa en vivo lateral para auditar visualmente hasta 5 rutas en
simultáneo.

---

## ✨ Funcionalidades

### Para el pasajero
- 🗺️ **Mapa de Arequipa con Google Maps JS API** embebido vía WebView
  (mismo flujo en Android, iOS y Web).
- 🔍 **Búsqueda con autocompletado** usando Google Places API (New),
  sesgada a un radio de 25 km alrededor de la Plaza de Armas.
- 📍 **Historial persistente** de orígenes y destinos (listas separadas,
  máx. 8 cada una, deduplicadas).
- 🎯 **Refinamiento por arrastre del mapa**: ajusta el punto de origen o
  destino moviendo el mapa antes de confirmar.
- 🛣️ **Snap automático del origen a la calle** más cercana donde pase una
  combi (usando el catálogo en caché y Directions API como fallback).
- 🚐 **Opciones de combi en tiempo real**: el bottom sheet lista las
  rutas que sirven al viaje, ordenadas por ETA total. Al seleccionar
  una, el mapa muestra inmediatamente:
  - Polyline real del recorrido
  - Marcadores `INICIO` / `FINAL` o `TERMINAL`
  - 3 combis simuladas avanzando con timing realista
  - Cuenta atrás hasta la próxima llegada y barra de progreso
- 🔄 **Distinción entre rutas circulares (unidireccionales) y lineales
  (ida + vuelta)** en la lógica de matching y simulación.
- 🌗 **Light / Dark mode** automático según el sistema.

### Para el administrador (web)
- 📊 **Dashboard** con estadísticas, tabla ordenable, búsqueda.
- 🗺️ **Mapa en vivo lateral (sticky)** con hasta 5 rutas activas en
  simultáneo. Click en una fila → toggle FIFO (la 6ª evicta a la 1ª).
- ✏️ **Crear / editar rutas** con upload de `.kml`. El KML se parsea en
  cliente, se extrae la `LineString` más larga, y se convierte a
  `EWKT (SRID=4326;LINESTRING(...))` para guardar como `geometry` en
  Supabase.
- 🗑️ **Eliminar rutas** con confirmación.

---

## 📸 Capturas

> _Próximamente._ Mientras tanto, puedes ver el detalle de cada pantalla
> en la sección [Pantallas](#-pantallas) y en
> [`RESUMEN_PROYECTO.txt`](./RESUMEN_PROYECTO.txt).

---

## 🛠️ Stack técnico

| Capa | Tecnología |
| --- | --- |
| **Framework** | Expo SDK 55, React Native 0.83, React 19.2 |
| **Routing** | `expo-router` (file-based) con `typedRoutes` |
| **Lenguaje** | TypeScript 5.9 (`strict: true`) |
| **Mapas** | Google Maps JavaScript API embebida en WebView / iframe |
| **APIs externas** | Google Directions, Google Places (New) |
| **Backend** | Supabase (PostgreSQL + PostGIS + PostgREST) |
| **Estado** | Stores propios con `useSyncExternalStore` |
| **Persistencia** | `@react-native-async-storage/async-storage` |
| **Animaciones** | `react-native-reanimated`, `react-native-gesture-handler` |
| **Plataformas** | Android, iOS, Web |

---

## 🚦 Empezar

### Prerrequisitos

- **Node.js** ≥ 20
- **npm** ≥ 10 (o `pnpm` / `yarn`)
- Para correr en dispositivos físicos: la app
  [Expo Go](https://expo.dev/go) instalada.
- Para Android emulator: Android Studio.
- Para iOS simulator: macOS + Xcode.
- Una cuenta de **Supabase** (gratuita).
- Una llave de **Google Cloud** con Maps JavaScript API, Directions API
  y Places API (New) habilitadas.

### Instalación

```bash
git clone https://github.com/<tu-usuario>/kombi.git
cd kombi
npm install
```

### Configuración

> ⚠️ **Heads-up**: actualmente las llaves de servicios externos están
> _hardcoded_ en el código (clientes públicos del lado del navegador).
> Antes de publicar el repo, reemplaza estos valores con los tuyos y
> **restringe** la llave de Google en GCP por referer / bundle ID.

**1) Supabase** — edita [`src/lib/supabase.ts`](src/lib/supabase.ts):

```ts
const SUPABASE_URL = 'https://<tu-proyecto>.supabase.co';
const SUPABASE_ANON_KEY = '<tu-anon-key>';
```

Aplica el esquema con el script semilla incluido:

```bash
psql "$DATABASE_URL" -f supabase/seed.sql
# o pega el contenido en el SQL Editor del dashboard de Supabase
```

El script crea las tablas (`empresas_transporte`, `rutas` con extensión
PostGIS habilitada) y siembra 4 rutas reales de Arequipa con sus
recorridos precomputados.

**2) Google Cloud** — edita
[`src/components/map/map-html.ts`](src/components/map/map-html.ts),
[`src/utils/directions-service.ts`](src/utils/directions-service.ts) y
[`src/utils/places-service.ts`](src/utils/places-service.ts):

```ts
const GOOGLE_MAPS_API_KEY = '<tu-key-de-Maps-JS>';
const GOOGLE_DIRECTIONS_PLACES_KEY = '<tu-key-de-Directions-y-Places>';
```

Habilita en GCP:
- Maps JavaScript API
- Directions API
- Places API (New)

Y restringe la llave a tus dominios / bundle IDs.

### Ejecutar

```bash
# Servidor de desarrollo de Expo (elige plataforma desde el menú)
npm start

# Atajos por plataforma
npm run android
npm run ios
npm run web
```

El admin solo es accesible vía web:

```
http://localhost:8081/admin
```

---

## 📜 Scripts disponibles

| Script | Descripción |
| --- | --- |
| `npm start` | Inicia Metro / Expo dev server. |
| `npm run android` | Ejecuta en emulador / dispositivo Android. |
| `npm run ios` | Ejecuta en simulador iOS (requiere macOS). |
| `npm run web` | Ejecuta la build web en `localhost`. |
| `npm run lint` | Lint con `expo lint`. |
| `npm run reset-project` | Reset al template inicial de Expo. |

Para precomputar las rutas (opcional, requiere Directions API key):

```bash
node scripts/generate-routes-sql.mjs > supabase/seed.sql
```

---

## 📁 Estructura del proyecto

```
kombi/
├── assets/                       # Iconos, splash, imágenes
├── scripts/
│   ├── generate-routes-sql.mjs   # Precomputa rutas vía Directions API
│   └── reset-project.js
├── supabase/
│   └── seed.sql                  # DDL + INSERTs con rutas reales
├── src/
│   ├── app/                      # Rutas (expo-router, file-based)
│   │   ├── _layout.tsx
│   │   ├── index.tsx             # Home — planificador de viaje
│   │   ├── route-options.tsx     # Opciones + live tracking
│   │   └── admin/
│   │       ├── _layout.tsx
│   │       ├── index.web.tsx     # Dashboard
│   │       ├── new-route.web.tsx
│   │       └── edit-route/[id].web.tsx
│   ├── components/
│   │   ├── bottom-sheet.tsx
│   │   ├── bus-visual.tsx
│   │   ├── destination-picker.tsx
│   │   ├── route-card.tsx
│   │   ├── themed-text.tsx
│   │   ├── themed-view.tsx
│   │   ├── admin/
│   │   │   ├── admin-live-map.tsx
│   │   │   └── route-form.tsx
│   │   └── map/
│   │       ├── kombi-map.tsx     # Native (react-native-webview)
│   │       ├── kombi-map.web.tsx # Web (iframe)
│   │       └── map-html.ts       # Google Maps embebido
│   ├── constants/theme.ts        # Design system
│   ├── data/
│   │   ├── routes-repository.ts  # Supabase fetcher + caché
│   │   └── types.ts
│   ├── hooks/
│   │   ├── use-bus-simulation.ts
│   │   ├── use-multi-bus-simulation.ts
│   │   ├── use-places-search.ts
│   │   └── use-theme.ts
│   ├── lib/supabase.ts
│   ├── state/trip-store.ts
│   └── utils/
│       ├── directions-service.ts
│       ├── geo.ts
│       ├── kml-parser.ts
│       ├── places-service.ts
│       ├── route-colors.ts
│       ├── route-matching.ts
│       ├── search-history.ts
│       └── street-snap.ts
├── app.json
├── package.json
├── tsconfig.json
├── README.md
└── RESUMEN_PROYECTO.txt          # Doc detallado de todo el proyecto
```

> Las pantallas del admin usan el sufijo `.web.tsx` para que **solo** se
> compilen en web. En Android / iOS hay placeholders nativos para
> mantener la convención de rutas de `expo-router`.

---

## 🏗️ Arquitectura

### Mapa universal (RN + Web)

`KombiMap` envuelve Google Maps JS API en un `WebView` (native) o un
`<iframe>` (web). El mismo HTML (`map-html.ts`) corre en ambos. La
comunicación es bidireccional vía un bridge que expone:

- **API imperativa** (`KombiMapHandle`): `fitTo`, `setView`,
  `animateMarker`, `setMarkerPosition`, `upsertMarker`, `removeMarker`,
  `upsertPolyline`, `removePolyline`, `setMapPadding`, `fetchDirections`.
- **Props declarativas**: `markers` (diff-based sync), `polyline`,
  `userLocation`, `centerPin`, callbacks (`onIdle`, `onMapPress`, etc.).

Para markers tipo `bus` se excluye `location` de la firma del diff —
así las posiciones cambiantes pasan por `animateMarker` (suave) sin que
el sync declarativo las pise con un `upsert` (snap).

### Simulación "virtual cycle"

Cada combi avanza sobre un valor escalar `cycleDistanceM`. La distancia
recorrida se traduce a coordenada según el tipo de ruta:

- **Loop / circular** (unidireccional, va de A a B y vuelve sin
  pasajeros): `cycleLength = total`. Al cruzarlo, teletransporte (snap).
- **Lineal** (bouncing en la misma vía): `cycleLength = 2 × total`. La
  segunda mitad se "pliega" (`2·total − cycleDist`) para que el bus
  visualmente rebote en el extremo.

Los buses se inicializan equiespaciados sobre el ciclo, así el gap
entre llegadas al paradero virtual queda uniforme.

### Matching de rutas

`findRouteMatches(origin, destination)` para cada ruta:
1. Calcula `boardPoint` y `exitPoint` como los puntos del polyline más
   cercanos a origen y destino.
2. Calcula `rawForward = exit.arc − board.arc`.
3. **Loops**: solo aceptan `rawForward >= 500m` (si el destino queda
   "atrás" en sentido de marcha, la ruta se descarta — el combi no
   recoge en la vuelta deadhead).
4. **Lineales**: aceptan `abs(rawForward) >= 500m` (cualquier dirección).
5. Compone score con caminata, ETA del bus y `directness`.
6. Si nada cumple el presupuesto de caminata, relaja la restricción y
   devuelve las mejores opciones igualmente.

### Estado

Stores ligeros con `useSyncExternalStore` (estilo Zustand sin la
librería):

- `tripStore`: `origin`, `destination`, `userLocation`.

Sin Redux, sin Context API global.

---

## 🗄️ Esquema de base de datos

```sql
-- Tablas principales
empresas_transporte (id_empresa, nombre UNIQUE)

rutas (
  id_ruta            SERIAL PK,
  id_empresa         FK,
  codigo             VARCHAR(10) UNIQUE,    -- "L-3", "COT-B"
  nombre_ruta        TEXT,
  color_hex          VARCHAR(7),            -- cuerpo del bus
  color_franja       VARCHAR(7),            -- franja pintada
  descripcion_visual TEXT,
  tarifa             NUMERIC(4,2),
  velocidad_kmh      NUMERIC(4,1),
  es_circular        BOOLEAN,               -- true → unidireccional
  recorrido          geometry(LINESTRING, 4326)
)
```

PostGIS sirve el `recorrido` como GeoJSON parseado automáticamente vía
PostgREST — el cliente no necesita decodificar WKB.

**No existe** tabla de paraderos por decisión de producto (las combis
de Arequipa paran donde se las flagua).

Ver [`supabase/seed.sql`](./supabase/seed.sql) para el DDL completo y
las 4 rutas semilla:

| Código | Nombre | Empresa | Puntos |
| --- | --- | --- | --- |
| L-3 | Socabaya – Cayma | COTASPA – EMARSISTRAN S.A. | 249 |
| L-14 | Mariano Melgar – Tiabaya | Servis 14 | 292 |
| L-8 | Cono Norte – Paucarpata | Transportes 8 SRL | 324 |
| COT-B | Pachacutec – Porongoche | COTUM Express | 336 |

---

## 📱 Pantallas

| Ruta | Plataforma | Descripción |
| --- | --- | --- |
| `/` | Mobile + Web | **Home** — Planificador de viaje con mapa de fondo y bottom sheet. |
| `/route-options` | Mobile + Web | **Opciones + Live tracking** fusionados: cards de opciones y combis en vivo simultáneamente. |
| `/admin` | Web only | **Dashboard** con tabla, stats y mapa en vivo lateral. |
| `/admin/new-route` | Web only | **Crear ruta** con upload de KML. |
| `/admin/edit-route/[id]` | Web only | **Editar / Eliminar ruta**. |

Detalles completos de cada pantalla en
[`RESUMEN_PROYECTO.txt`](./RESUMEN_PROYECTO.txt).

---

## 🗺️ Roadmap

- [ ] Autenticación con Supabase Auth (login + register).
- [ ] Notificaciones push cuando la combi esté próxima al paradero.
- [ ] Tracking real con GPS de combis reales (en lugar de simulación).
- [ ] Soporte multi-idioma (i18n).
- [ ] Tests de integración con Jest + React Native Testing Library.
- [ ] Mover las llaves de servicios externos a variables de entorno
      (`expo-constants` + `app.config.ts`).
- [ ] Pipeline de CI (GitHub Actions: typecheck + lint).

---

## 🤝 Contribuir

Las contribuciones son bienvenidas. Si quieres aportar:

1. Haz un **fork** del repositorio.
2. Crea una rama: `git checkout -b feature/nombre-corto`.
3. Mantén `npx tsc --noEmit` limpio.
4. Sigue las convenciones del codebase (componentes funcionales,
   `StyleSheet.create`, comentarios solo donde el _por qué_ no sea
   obvio).
5. Abre un **Pull Request** con descripción clara y, si aplica,
   capturas.

### Convenciones de commit

Se sugiere [Conventional Commits](https://www.conventionalcommits.org/):

```
feat: agrega filtro de rutas por empresa
fix: corrige snap del origen cuando el GPS está fuera de Arequipa
docs: actualiza README con esquema de base de datos
refactor: extrae cálculo de ETA a util compartido
```

---

## 📄 Licencia

Este proyecto se distribuye bajo licencia **MIT** — consulta el archivo
[`LICENSE`](./LICENSE) (si aún no existe, crea uno con la plantilla
estándar de MIT).

---

## 🙏 Agradecimientos

- [Expo](https://expo.dev/) y la comunidad de Expo Router.
- [Supabase](https://supabase.com/) por el stack Postgres + PostGIS +
  PostgREST.
- [Google Maps Platform](https://mapsplatform.google.com/) por las APIs
  de Maps, Directions y Places.
- A los conductores de combis de Arequipa, cuya tarea inspiró este
  proyecto.

---

<div align="center">

Hecho con 🧡 en Arequipa, Perú.

</div>
