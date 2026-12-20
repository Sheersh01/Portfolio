// When the fire reaches a point: 0 at the burger, about 1 in the far corner.
// p is in viewport heights. Shared by the fire and by the embers it throws.
float burnField(vec2 p) {
  float away = length(p - uOrigin) / uReach;
  float ragged = noise(p * 2.1 + 11.0) * 0.6 + noise(p * 5.3 + 3.0) * 0.4;
  // Lights at once under the finger, and gets ragged as it spreads
  return away * 0.74 + ragged * 0.26 * smoothstep(0.0, 0.3, away);
}
