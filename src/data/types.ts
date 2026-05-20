export type LatLng = {
  latitude: number;
  longitude: number;
};

export type Paradero = {
  id: string;
  name: string;
  location: LatLng;
};

export type Place = {
  id: string;
  name: string;
  hint?: string;
  location: LatLng;
};

export type CombiRoute = {
  id: string;
  code: string;
  name: string;
  operator: string;
  /** Visual identification of the bus */
  colorPrincipal: string;
  colorFranja: string;
  /** Bus fare in Peruvian Soles */
  fare: number;
  /** Ordered list of stops along the route */
  paraderos: Paradero[];
  /**
   * Sparse, road-aligned anchor points used to query Directions API.
   * Should contain origin + 2–3 corridor anchors + destination, placed
   * on real avenues so the API returns a clean continuous route.
   * If omitted, falls back to all paradero locations (may produce
   * branches when paraderos are off-street or too close together).
   */
  corridorWaypoints?: LatLng[];
  /** Polyline for drawing the route on the map */
  polyline: LatLng[];
  /** Average speed in km/h used for ETA estimates */
  avgSpeedKmh: number;
};

export type RouteMatch = {
  route: CombiRoute;
  /** Closest paradero to the user origin */
  boardStop: Paradero;
  /** Closest paradero to the destination */
  exitStop: Paradero;
  /** Walking distance from origin to board stop in meters */
  walkToBoardM: number;
  /** Walking distance from exit stop to destination in meters */
  walkFromExitM: number;
  /** In-bus distance from board to exit in meters */
  inBusDistanceM: number;
  /** Total estimated time in minutes */
  totalEtaMin: number;
  /** Walking time in minutes (origin->board + exit->destination) */
  walkMin: number;
  /** Bus travel time in minutes */
  busMin: number;
  /** Waiting time at the stop in minutes */
  waitMin: number;
  /** Quality score, higher is better */
  score: number;
};
