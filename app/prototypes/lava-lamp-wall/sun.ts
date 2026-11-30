/**
 * Where the sun is in the sky for a place and moment (NOAA solar position
 * equations; accurate to well under a degree, plenty for lighting).
 * Returns compass azimuth (0 = north, 90 = east) and elevation in degrees.
 */
export function sunPosition(date: Date, lat: number, lon: number) {
  const rad = Math.PI / 180;
  const jd = date.getTime() / 86400000 + 2440587.5;
  const t = (jd - 2451545) / 36525;

  const l0 = (280.46646 + t * (36000.76983 + t * 0.0003032)) % 360;
  const m = 357.52911 + t * (35999.05029 - 0.0001537 * t);
  const e = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
  const c =
    Math.sin(m * rad) * (1.914602 - t * (0.004817 + 0.000014 * t)) +
    Math.sin(2 * m * rad) * (0.019993 - 0.000101 * t) +
    Math.sin(3 * m * rad) * 0.000289;
  const trueLong = l0 + c;
  const omega = 125.04 - 1934.136 * t;
  const lambda = trueLong - 0.00569 - 0.00478 * Math.sin(omega * rad);
  const eps0 = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60;
  const eps = eps0 + 0.00256 * Math.cos(omega * rad);
  const decl = Math.asin(Math.sin(eps * rad) * Math.sin(lambda * rad));

  const y = Math.tan((eps / 2) * rad) ** 2;
  const eqTime =
    (4 / rad) *
    (y * Math.sin(2 * l0 * rad) -
      2 * e * Math.sin(m * rad) +
      4 * e * y * Math.sin(m * rad) * Math.cos(2 * l0 * rad) -
      0.5 * y * y * Math.sin(4 * l0 * rad) -
      1.25 * e * e * Math.sin(2 * m * rad));

  const utcMinutes =
    date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60;
  const trueSolar = (((utcMinutes + eqTime + 4 * lon) % 1440) + 1440) % 1440;
  const hourAngle = trueSolar / 4 < 0 ? trueSolar / 4 + 180 : trueSolar / 4 - 180;

  const cosZen =
    Math.sin(lat * rad) * Math.sin(decl) +
    Math.cos(lat * rad) * Math.cos(decl) * Math.cos(hourAngle * rad);
  const zenith = Math.acos(Math.min(1, Math.max(-1, cosZen)));
  const elevation = 90 - zenith / rad;

  const azDen = Math.cos(lat * rad) * Math.sin(zenith);
  let azimuth = 0;
  if (Math.abs(azDen) > 1e-6) {
    const cosAz = (Math.sin(lat * rad) * Math.cos(zenith) - Math.sin(decl)) / azDen;
    const a = Math.acos(Math.min(1, Math.max(-1, cosAz))) / rad;
    azimuth = hourAngle > 0 ? (a + 180) % 360 : (540 - a) % 360;
  }
  return { azimuth, elevation };
}

/**
 * Turn a compass bearing + elevation into a scene direction. The room is
 * aligned with the street grid, so "uptown" (scene −z) is `gridBearing`.
 */
export function sceneDirection(azimuth: number, elevation: number, gridBearing: number) {
  const rad = Math.PI / 180;
  const a = (azimuth - gridBearing) * rad;
  const e = elevation * rad;
  return { x: Math.sin(a) * Math.cos(e), y: Math.sin(e), z: -Math.cos(a) * Math.cos(e) };
}
