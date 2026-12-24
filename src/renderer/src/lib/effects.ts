import type { EffectId } from '../../../shared/content'

/**
 * Each effect is the body of
 *
 *   vec3 effect(vec2 uv, vec2 p, float t, float edge)
 *
 * uv    0..1 across the mask, y down. When the effect is turned: across a turned box around the mask
 * p     centred, y up, the mask is 1 high; already turned, and scaled by the Size slider
 * t     seconds, already scaled by the Speed slider
 * edge  distance to the mask's edge as a share of its height, 0 at the edge
 *
 * Effects can also read two things about the object:
 *
 * normal  which way it faces here: x right, y up, z towards the viewer
 * depth   0 at its farthest part, 1 at its nearest
 *
 * uRoom is how wide and high the area that uv runs across is, in heights of the
 * mask. uRelief is how strongly the shape should show: 0 not at all, 1 as it is.
 *
 * uColor is the chosen color. The result is multiplied by Intensity. Dark
 * areas stay truly black, because black is what a projector leaves unlit.
 */
export const EFFECT_SOURCE: Record<EffectId, string> = {
  waves: `
  vec3 sum = vec3(0.0);
  // Lines of six kinds, over and over, so that they fill the mask at any size. Only the nearest ones matter.
  for (int i = -3; i <= 3; i++) {
    float line = floor(p.y / 0.15) + float(i);
    float k = mod(line + 3.0, 6.0);
    float middle = (line + 0.5) * 0.15;
    float away = abs(p.y - middle - 0.11 * sin(p.x * (2.6 + k * 0.7) + t * (0.7 + k * 0.17) + k * 1.3));
    float glow = min(0.008 / (away + 0.004), 1.6) * (1.0 - smoothstep(0.2, 0.4, away));
    sum += shiftHue(uColor, middle * uSize / 3.0) * glow;
  }
  return sum;`,

  flow: `
  vec2 q = p * 1.6;
  for (int i = 1; i < 5; i++) {
    float k = float(i);
    q += vec2(0.7 / k * sin(k * q.y + t * 0.5 + k), 0.7 / k * cos(k * q.x + t * 0.4 + k * 1.7));
  }
  float a = 0.5 + 0.5 * sin(q.x + q.y);
  float b = 0.5 + 0.5 * sin(q.x * 1.3 - t * 0.3);
  return shiftHue(uColor, (a - 0.5) * 0.45) * (0.25 + 0.95 * a * b + 0.2 * b);`,

  smoke: `
  vec2 q = p * 2.2;
  vec2 warp = vec2(fbm(q + t * 0.12), fbm(q + vec2(5.2, 1.3) - t * 0.1));
  float n = fbm(q + warp * 2.2 + vec2(0.0, -t * 0.15));
  return uColor * smoothstep(0.3, 0.85, n) * 1.4;`,

  fire: `
  float up = 1.0 - uv.y;
  float n = fbm(vec2(p.x * 3.2, p.y * 2.0 - t * 1.4) + 0.4 * fbm(p * 5.0 - vec2(0.0, t * 2.0)));
  float heat = clamp(n * 1.75 - up * 1.05 + 0.12, 0.0, 1.0);
  vec3 hot = mix(uColor, vec3(1.0, 0.95, 0.7), smoothstep(0.55, 1.0, heat));
  return hot * smoothstep(0.05, 0.6, heat) * 1.25;`,

  water: `
  vec2 q = p * 4.0;
  q += 0.35 * vec2(sin(q.y * 1.4 + t * 0.8), cos(q.x * 1.2 + t * 0.7));
  float a = 1.0 - abs(2.0 * noise(q + vec2(t * 0.35, t * 0.2)) - 1.0);
  float b = 1.0 - abs(2.0 * noise(q * 1.35 - vec2(t * 0.28, -t * 0.22) + 7.0) - 1.0);
  float light = pow(a * b, 5.0) * 2.2 + pow(max(a, b), 14.0) * 0.35;
  return uColor * (0.16 + 0.12 * a) + mix(uColor, vec3(1.0), 0.6) * light;`,

  lightning: `
  vec3 sum = uColor * 0.03;
  for (int i = 0; i < 3; i++) {
    float k = float(i);
    float beat = t * 0.7 + k * 0.37;
    float seed = floor(beat) * 17.0 + k * 41.0;
    float fade = exp(-fract(beat) * 4.0);
    float path = (hash(vec2(seed, 3.0)) - 0.5) * uRoom.x * 0.7
      + (fbm(vec2(uv.y * 4.0, seed)) - 0.5) * 0.9 + (noise(vec2(uv.y * 26.0, seed)) - 0.5) * 0.06;
    float d = abs((uv.x - 0.5) * uRoom.x - path) / uSize;
    sum += (mix(uColor, vec3(1.0), 0.6) * 0.006 / (d + 0.003) + uColor * 0.02 / (d + 0.04)) * fade;
  }
  return sum;`,

  grid: `
  vec2 q = p * 6.0 + vec2(0.0, t * 0.5);
  vec2 g = abs(fract(q) - 0.5);
  float line = 0.5 - max(g.x, g.y);
  float glow = 0.03 / (line + 0.02);
  float wave = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(length(p) * 6.0 - t * 2.0), 2.0);
  return uColor * min(glow, 1.5) * wave;`,

  stars: `
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 5; i++) {
    float depth = fract(float(i) / 5.0 + t * 0.08);
    vec2 q = p * mix(14.0, 1.0, depth) + float(i) * 23.7;
    vec2 cell = floor(q);
    vec2 at = 0.2 + 0.6 * vec2(hash(cell), hash(cell + 9.1));
    float d = length(fract(q) - at);
    float twinkle = 0.65 + 0.35 * sin(t * 3.0 + hash(cell + 4.0) * 40.0);
    float star = 0.0025 / (d * d + 0.0012) * smoothstep(0.35, 0.05, d);
    sum += mix(vec3(1.0), uColor, 0.7 * hash(cell + 2.0) + 0.2) * star * twinkle * depth * smoothstep(1.0, 0.8, depth);
  }
  return sum;`,

  kaleidoscope: `
  float r = length(p) * 2.4;
  float slice = 3.14159265 / 6.0;
  float a = abs(mod(atan(p.y, p.x) + t * 0.12, 2.0 * slice) - slice);
  vec2 q = r * vec2(cos(a), sin(a));
  q += 0.3 * vec2(sin(t * 0.4 + q.y * 3.0), cos(t * 0.33 + q.x * 3.0));
  float v = sin(q.x * 7.0 + t * 0.6) * cos(q.y * 8.0 - t * 0.5) + sin((q.x + q.y) * 5.0);
  float bands = pow(0.5 + 0.5 * cos(v * 3.0), 2.0);
  return shiftHue(uColor, 0.18 * v + r * 0.12) * (0.08 + bands);`,

  sweep: `
  float across = uv.x + (uv.y - 0.5) * 0.35;
  float x = fract(t * 0.22) * 1.9 - 0.45;
  float width = 0.09 * uSize;
  float band = exp(-pow((across - x) / width, 2.0));
  float behind = (x - across) / width;
  float trail = exp(-max(behind, 0.0) / 4.0) * smoothstep(-1.0, 2.0, behind) * 0.3;
  return uColor * (0.06 + trail) + mix(uColor, vec3(1.0), 0.45 * band) * band * 1.2;`,

  edge: `
  float d = max(edge, 0.0) / uSize;
  float line = exp(-d * 55.0) * 1.3 + exp(-d * 13.0) * 0.35;
  // Following the surface, the edges within the object glow as well.
  line += smoothstep(0.35, 0.85, length(normal.xy)) * 0.9;
  vec2 c = uv - 0.5;
  float runner = pow(0.5 + 0.5 * cos(atan(c.y, c.x) - t * 1.6), 5.0);
  return mix(uColor, vec3(1.0), runner * 0.45) * line * (0.3 + 1.1 * runner);`,

  pulse: `
  float d = max(edge, 0.0) / uSize;
  float ring = pow(0.5 + 0.5 * cos((d + (depth - 0.5) * 0.35 * uRelief) * 48.0 - t * 2.4), 6.0);
  return shiftHue(uColor, d * 0.5) * ring * (0.35 + 0.85 * exp(-d * 3.0));`,

  contours: `
  float d = depth * 9.0 / uSize - dot(normal.xy, vec2(0.35)) - t * 0.35;
  float away = abs(fract(d) - 0.5);
  float width = max(fwidth(d) * 1.2, 0.035);
  float line = 1.0 - smoothstep(0.0, width, away);
  float glow = exp(-away * 9.0) * 0.45;
  return shiftHue(uColor, (depth - 0.5) * 0.35) * (glow + line * 1.1);`,

  scan: `
  float reach = 0.09 * uSize;
  float front = fract(t * 0.2) * (1.0 + 5.0 * reach) - 1.5 * reach;
  float behind = (front - depth - dot(normal.xy, vec2(0.1, 0.16))) / reach;
  float band = exp(-behind * behind);
  float trail = exp(-max(behind, 0.0) * 0.55) * smoothstep(-0.6, 0.6, behind);
  vec2 dots = fract(p * uSize * 42.0) - 0.5;
  float dot_ = 1.0 - smoothstep(0.12, 0.3, length(dots));
  return uColor * trail * (0.18 + 0.75 * dot_) + mix(uColor, vec3(1.0), 0.55) * band * 1.2;`,

  liquid: `
  vec2 way = normal.xy * 1.1 + vec2(0.0, -0.45);
  float height = 0.0;
  vec2 slope = vec2(0.0);
  for (int i = 0; i < 2; i++) {
    float turn = fract(t * 0.16 + float(i) * 0.5);
    float part = 1.0 - abs(2.0 * turn - 1.0);
    vec2 q = p * 5.0 - way * (turn - 0.5) * 2.6 + float(i) * 13.7;
    q += 0.5 * vec2(noise(q * 0.9 + t * 0.1), noise(q * 0.9 + 5.0 - t * 0.1));
    float a = fbm(q), e = 0.09;
    height += part * a;
    slope += part * vec2(fbm(q + vec2(e, 0.0)) - a, fbm(q + vec2(0.0, e)) - a) / e;
  }
  vec3 n = normalize(vec3(normal.xy * 1.2 - slope * 0.45, 1.0));
  float light = pow(max(dot(n, normalize(vec3(-0.35, 0.6, 0.75))), 0.0), 26.0);
  float body = smoothstep(0.3, 0.62, height);
  return shiftHue(uColor, (height - 0.45) * 0.5) * (0.16 + 0.9 * body) + mix(uColor, vec3(1.0), 0.7) * light * 0.9;`,

  chrome: `
  vec2 ripple = vec2(noise(p * 2.4 + t * 0.3), noise(p * 2.4 + 9.0 - t * 0.25)) - 0.5;
  vec3 n = normalize(normal + vec3(ripple * 0.3, 0.0));
  vec3 r = reflect(vec3(0.0, 0.0, -1.0), n);
  vec2 q = r.xy + p * 0.5;
  float sky = (q.y * 1.7 + q.x * 0.5) / uSize + 0.7 * noise(q * 1.7 + vec2(t * 0.22, 0.0));
  float bands = 0.5 + 0.5 * sin(sky * 5.0 - t * 0.8);
  float sharp = smoothstep(0.35, 0.62, bands) * 0.55 + pow(bands, 12.0) * 0.9;
  float rim = pow(1.0 - n.z, 1.5);
  return mix(uColor, vec3(1.0), 0.25 + 0.6 * pow(bands, 6.0)) * sharp + uColor * (0.07 + rim * 0.8);`,

  light: `
  vec3 at = vec3(p, depth * 0.35);
  // A smaller light still travels over the whole mask.
  vec3 lamp = vec3(vec2(cos(t * 0.8) * 0.45, sin(t * 1.1) * 0.4) * uRoom / uSize, 0.6);
  vec3 way = lamp - at;
  float far = dot(way, way);
  vec3 l = normalize(way);
  float lit = pow(max(dot(normal, l), 0.0), 2.0) / (0.5 + far * 2.2);
  float shine = pow(max(dot(normal, normalize(l + vec3(0.0, 0.0, 1.0))), 0.0), 40.0) / (0.4 + far);
  vec3 second = normalize(vec3(-lamp.xy, 0.45) - at);
  float back = pow(max(dot(normal, second), 0.0), 3.0) * 0.22;
  return uColor * lit * 0.8 + mix(uColor, vec3(1.0), 0.6) * shine * 0.45 + shiftHue(uColor, 0.5) * back;`,

  rainbow: `
  float lean = length(normal.xy);
  float film = (depth * 1.4 + dot(normal.xy, vec2(0.55, 0.4))) / uSize + 0.12 * noise(p * 2.5 + t * 0.2) + dot(p, vec2(0.12, 0.2)) - t * 0.1;
  float shimmer = 0.5 + 0.5 * cos(12.566371 * film);
  return shiftHue(uColor, film) * (0.3 + 0.7 * shimmer) * (0.55 + 0.75 * lean);`
}

/** Colors that suit each effect, used when it is first picked. */
export const EFFECT_COLOR: Record<EffectId, string> = {
  waves: '#35c8ff',
  flow: '#7a5cff',
  smoke: '#b8c4ff',
  fire: '#ff5a14',
  water: '#1e9bff',
  lightning: '#7fa8ff',
  grid: '#ff3fa4',
  stars: '#9fc6ff',
  kaleidoscope: '#ff4f7b',
  sweep: '#ffc46b',
  edge: '#35ffd0',
  pulse: '#5cf08a',
  contours: '#35e0ff',
  scan: '#3dff8f',
  liquid: '#ff4a2e',
  chrome: '#a9c4ff',
  light: '#ffb45c',
  rainbow: '#ff3fa4'
}
