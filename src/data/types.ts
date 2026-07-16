export type LatLng = {
  latitude: number;
  longitude: number;
};

export type Place = {
  id: string;
  name: string;
  hint?: string;
  location: LatLng;
};

export type CombiRoute = {
  id: string;
  /** Short identifier shown to the user (e.g. "L-3", "COT-B"). */
  code: string;
  name: string;
  operator: string;
  /** Body / main color used for marker fills and rendering. */
  colorPrincipal: string;
  /** Painted stripe color — used for the polyline and bus stripe accent. */
  colorFranja: string;
  /** Rich free-text description of the bus appearance & operator details. */
  descripcionVisual?: string;
  /** Bus fare in Peruvian Soles. */
  fare: number;
  /**
   * Road-following polyline (pre-computed by Directions API and stored
   * as PostGIS LineString in `rutas.recorrido`). Each point is an actual
   * coordinate along a real Arequipa street.
   */
  polyline: LatLng[];
  /** Average speed in km/h used for ETA estimates. */
  avgSpeedKmh: number;
  /**
   * True when the route is a closed loop (the combi returns to its
   * starting terminal via a different street corridor — typical of
   * most Arequipa combis).
   */
  isLoop?: boolean;
};

/**
 * Combi individual asignada a una ruta.
 * Solo se anima en el mapa cuando `operativa === true`.
 */
export type Combi = {
  id: number;
  routeId: string;
  placa: string;
  operativa: boolean;
  createdAt: string;
};

export type RouteMatch = {
  route: CombiRoute;
  /**
   * Closest point on the route polyline to the user's origin.
   * This is the "paradero virtual" — combis in Arequipa stop wherever
   * you flag them along the route, so any point along the polyline is
   * a viable boarding spot.
   */
  boardPoint: LatLng;
  /** Closest point on the route polyline to the user's destination. */
  exitPoint: LatLng;
  /** Walking distance from origin to boardPoint in meters. */
  walkToBoardM: number;
  /** Walking distance from exitPoint to destination in meters. */
  walkFromExitM: number;
  /** In-bus distance from board to exit along the polyline, in meters. */
  inBusDistanceM: number;
  /** Total estimated time in minutes. */
  totalEtaMin: number;
  /** Walking time in minutes (origin->board + exit->destination). */
  walkMin: number;
  /** Bus travel time in minutes. */
  busMin: number;
  /** Waiting time at the stop in minutes. */
  waitMin: number;
  /** Quality score, higher is better. */
  score: number;
};
