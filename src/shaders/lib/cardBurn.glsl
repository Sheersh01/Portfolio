// How far a burning card still is from the fire here, below 0 it is ash
float cardBurn(vec2 p) {
  float ragged = noise(p * 7.0 + uSeed) * 0.6 + noise(p * 21.0 + uSeed) * 0.4;
  return ragged * 0.45 + (p.y + 0.5) * 0.55 - uBurn * 1.12 + 0.06;
}
