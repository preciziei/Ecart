/** A place returned by the geocoder. Shared so the app and the worker agree. */
export interface GeocodeResult {
  name: string;
  label: string;
  lat: number;
  lon: number;
}
