// PJM geographic constants.

export const PJM_STATES = [
  "NJ", "PA", "VA", "MD", "DE", "OH", "WV", "KY", "NC", "DC", "IL", "IN", "MI"
] as const;

// Approximate bounding box over PJM states (MapLibre initial viewport).
export const PJM_BBOX: [number, number, number, number] = [
  -91.5, // minLng (western IL)
  34.0,  // minLat (southern NC)
  -74.5, // maxLng (NJ coast)
  43.5   // maxLat (northern MI)
];

export const PJM_CENTER = { lng: -80.5, lat: 39.5 };

// Approximate state centroids — used when HIFLD data is unavailable to seed
// demo parcels across the territory.
export const STATE_CENTROIDS: Record<string, { lat: number; lng: number }> = {
  NJ: { lat: 40.22, lng: -74.76 },
  PA: { lat: 40.91, lng: -77.21 },
  VA: { lat: 37.77, lng: -78.17 },
  MD: { lat: 39.06, lng: -76.8 },
  DE: { lat: 39.32, lng: -75.51 },
  OH: { lat: 40.39, lng: -82.76 },
  WV: { lat: 38.49, lng: -80.95 },
  KY: { lat: 37.67, lng: -84.67 },
  NC: { lat: 35.63, lng: -79.81 },
  DC: { lat: 38.9, lng: -77.03 },
  IL: { lat: 40.35, lng: -88.99 },
  IN: { lat: 39.85, lng: -86.26 },
  MI: { lat: 43.35, lng: -84.54 }
};

// Major PJM peering metros for the network score proxy.
export const PJM_PEERING_METROS: { name: string; lat: number; lng: number }[] = [
  { name: "Ashburn, VA",       lat: 39.0437, lng: -77.4875 },
  { name: "Reston, VA",        lat: 38.9586, lng: -77.3570 },
  { name: "Manassas, VA",      lat: 38.7509, lng: -77.4753 },
  { name: "Washington, DC",    lat: 38.9072, lng: -77.0369 },
  { name: "Newark, NJ",        lat: 40.7357, lng: -74.1724 },
  { name: "Piscataway, NJ",    lat: 40.5549, lng: -74.4660 },
  { name: "Philadelphia, PA",  lat: 39.9526, lng: -75.1652 },
  { name: "Pittsburgh, PA",    lat: 40.4406, lng: -79.9959 },
  { name: "Columbus, OH",      lat: 39.9612, lng: -82.9988 },
  { name: "Cleveland, OH",     lat: 41.4993, lng: -81.6944 },
  { name: "Chicago, IL",       lat: 41.8781, lng: -87.6298 },
  { name: "Indianapolis, IN",  lat: 39.7684, lng: -86.1581 },
  { name: "Detroit, MI",       lat: 42.3314, lng: -83.0458 },
  { name: "Charlotte, NC",     lat: 35.2271, lng: -80.8431 },
  { name: "Richmond, VA",      lat: 37.5407, lng: -77.4360 }
];
