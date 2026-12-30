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
 *
 * Square what can be negative by hand: pow() of it is undefined, and draws nothing.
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
  float ahead = (across - x) / width;
  float band = exp(-ahead * ahead);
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
  return shiftHue(uColor, film) * (0.3 + 0.7 * shimmer) * (0.55 + 0.75 * lean);`,

  snow: `
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 6; i++) {
    float k = float(i), near = k / 5.0;
    vec2 q = (p + vec2(0.05 * sin(t * 0.35 + k * 1.9) + k * 3.7, t * mix(0.05, 0.17, near))) * mix(15.0, 5.0, near);
    vec2 cell = floor(q);
    float turn = 6.2831853 * hash(cell + k * 31.0);
    vec2 at = 0.5 + 0.22 * vec2(sin(t * 0.8 + turn), cos(turn * 3.0));
    float r = mix(0.1, 0.2, hash(cell + 7.7));
    float flake = smoothstep(r, r * 0.25, length(fract(q) - at)) * step(0.3, hash(cell + 3.3));
    sum += mix(uColor, vec3(1.0), 0.3 + 0.6 * near) * flake * mix(0.3, 1.0, near);
  }
  return sum;`,

  fireworks: `
  vec3 sum = vec3(0.0);
  // Three skies on top of each other, each cut into fields with one rocket, so that they fill the mask at any size.
  for (int i = 0; i < 3; i++) {
    float k = float(i);
    vec2 q = p + vec2(0.47, 0.39) * k, field = floor(q / 1.2 + 0.5);
    q -= field * 1.2;
    float beat = t * 0.36 + k * 0.37 + hash(field + k * 3.0) * 0.6, n = floor(beat) * 7.0 + k * 13.0 + dot(field, vec2(37.0, 91.0)), age = fract(beat);
    vec2 at = (vec2(hash(vec2(n, 1.0)), hash(vec2(n, 2.0))) - 0.5) * vec2(0.3, 0.2) + vec2(0.0, 0.08);
    vec3 tone = shiftHue(uColor, hash(vec2(n, 3.0)));
    // It climbs first, then it bursts.
    float climb = age / 0.22;
    if (climb < 1.0) {
      vec2 head = vec2(at.x, mix(-0.6, at.y, 1.0 - (1.0 - climb) * (1.0 - climb)));
      vec2 d = q - head;
      sum += mix(tone, vec3(1.0), 0.6) * 0.00025 / (d.x * d.x * 6.0 + (d.y > 0.0 ? d.y * d.y * 6.0 : d.y * d.y * 0.12) + 0.0003) * (1.0 - climb * 0.5);
      continue;
    }
    float life = (age - 0.22) / 0.78, open = 1.0 - exp(-life * 4.5);
    vec2 d = q - at + vec2(0.0, 0.1 * life * life);
    float a = atan(d.y, d.x) / 6.2831853 + 0.5, r = length(d);
    for (int j = 0; j < 3; j++) {
      float count = 13.0 + 5.0 * float(j), spark = floor(a * count), rnd = hash(vec2(spark + n, float(j) + 5.0));
      float way = (spark + 0.3 + 0.4 * rnd) / count, far = (0.14 + 0.1 * float(j)) * (0.8 + 0.4 * rnd) * open;
      float across = (fract(a - way + 0.5) - 0.5) * 6.2831853 * max(r, 0.02), along = far - r;
      float tail = along > 0.0 ? along * along * 0.05 / (0.05 + life * 0.3) : along * along;
      float glint = 0.6 + 0.4 * sin(t * 22.0 + rnd * 40.0) * life;
      sum += mix(tone, vec3(1.0), 0.75 * exp(-life * 5.0)) * 0.00012 / (across * across + tail + 0.00007) * pow(1.0 - life, 1.6) * glint * smoothstep(0.6, 0.45, r);
    }
    sum += tone * exp(-r * r * 34.0) * exp(-life * 12.0) * smoothstep(0.0, 0.05, life) * 0.6;
  }
  return sum;`,

  confetti: `
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 5; i++) {
    float k = float(i), near = k / 4.0;
    vec2 q = (p + vec2(0.04 * sin(t * 0.6 + k * 2.4) + k * 5.3, t * mix(0.09, 0.22, near))) * mix(11.0, 5.0, near);
    vec2 cell = floor(q);
    float a = hash(cell + k * 17.0), b = hash(cell + 5.5), c = hash(cell + 11.1);
    vec2 d = fract(q) - 0.5 - 0.16 * vec2(sin(t + a * 6.3), b - 0.5);
    float turn = a * 6.3 + t * (b - 0.5) * 3.0, flip = cos(t * (1.5 + 2.0 * c) + b * 6.3);
    d = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * d;
    vec2 e = abs(d) - vec2(0.21, 0.13 * abs(flip) + 0.012);
    float paper = (1.0 - smoothstep(-0.02, 0.02, max(e.x, e.y))) * step(0.35, c);
    vec3 tone = shiftHue(uColor, floor(a * 6.0) / 6.0) * (0.45 + 0.55 * abs(flip)) + 0.35 * pow(abs(flip), 12.0);
    sum = mix(sum, tone * mix(0.45, 1.0, near), paper);
  }
  return sum;`,

  embers: `
  vec3 sum = uColor * 0.28 * pow(uv.y, 3.0) * (0.5 + fbm(p * 2.5 - vec2(0.0, t * 0.5)));
  for (int i = 0; i < 6; i++) {
    float k = float(i), near = k / 5.0;
    vec2 q = p + vec2(k * 4.1, -t * mix(0.1, 0.32, near));
    q.x += 0.09 * (noise(vec2(q.y * 3.0, k * 9.0 + t * 0.2)) - 0.5) + 0.03 * sin(q.y * 11.0 + k * 2.0);
    q *= mix(13.0, 5.0, near);
    vec2 cell = floor(q), at = 0.25 + 0.5 * vec2(hash(cell + k), hash(cell + 8.8));
    vec2 d = (fract(q) - at) * vec2(1.0, 0.7);
    float life = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(t * (2.0 + 4.0 * hash(cell + 2.2)) + hash(cell + 4.4) * 40.0), 2.0);
    float dot2 = dot(d, d), glow = 0.004 / (dot2 + 0.002) * smoothstep(0.24, 0.03, dot2 * 4.0) * step(0.45, hash(cell + 6.1));
    sum += mix(uColor, vec3(1.0, 0.9, 0.6), smoothstep(0.012, 0.0, dot2)) * glow * life * mix(0.4, 1.0, near);
  }
  return sum;`,

  aurora: `
  vec3 sum = vec3(0.0);
  // Curtains one above the other, over and over, so that they fill the mask at any size.
  for (int i = -2; i <= 1; i++) {
    float row = floor(p.y / 0.42) + float(i), k = mod(row, 8.0) * 2.4;
    float x = p.x + 0.16 * sin(p.x * 1.9 + t * 0.31 + k) + 0.05 * sin(p.x * 6.3 - t * 0.43 + k * 2.0);
    float up = p.y - row * 0.42 - 0.13 * sin(x * 2.1 + t * 0.27 + k * 1.7) - 0.05 * sin(x * 5.7 - t * 0.36 + k);
    float ray = 0.25 + 0.75 * noise(vec2(x * 11.0 + k * 5.0, t * 0.4)) * (0.45 + 0.55 * noise(vec2(x * 38.0, t * 0.8 + k)));
    float veil = smoothstep(-0.015, 0.035, up) * exp(-max(up, 0.0) * mix(11.0, 3.6, ray)) * smoothstep(0.84, 0.4, up);
    sum += shiftHue(uColor, clamp(up * 0.75, 0.0, 0.36)) * veil * (0.25 + 1.25 * ray);
  }
  return sum;`,

  rain: `
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    float k = float(i), near = k / 3.0;
    float x = (p.x + p.y * 0.06 + k * 2.3) * mix(46.0, 17.0, near), lane = floor(x);
    float y = p.y * mix(1.5, 0.75, near) + t * mix(0.8, 1.25, near) * (0.8 + 0.4 * hash(vec2(lane, k))) + hash(vec2(lane, k + 9.0)) * 19.0;
    float drop = fract(y), on = step(0.4, hash(vec2(lane, floor(y) + k * 5.0)));
    float body = smoothstep(0.0, 0.012, drop) * exp(-drop * mix(16.0, 9.0, near)), thin = abs(fract(x) - 0.5);
    float head = smoothstep(0.035, 0.0, drop);
    sum += (uColor + vec3(0.6) * head) * body * on * smoothstep(0.17, 0.04, thin) * mix(0.35, 1.1, near);
  }
  return sum;`,

  ripples: `
  vec3 sum = uColor * 0.04;
  vec2 q = p * 1.7, home = floor(q);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 cell = home + vec2(i, j);
    float beat = t * 0.33 + hash(cell + 1.7), n = floor(beat), age = fract(beat);
    vec2 at = cell + 0.15 + 0.7 * vec2(hash(cell + n * 3.1), hash(cell + n * 5.3 + 2.0));
    float d = length(q - at), front = age * 1.15, away = d - front, b = away + 0.12, c = away + 0.22;
    float ring = exp(-away * away * 900.0) + 0.55 * exp(-b * b * 1100.0) + 0.3 * exp(-c * c * 1300.0);
    float splash = 0.006 / (d * d + 0.006) * exp(-age * 16.0) * smoothstep(0.0, 0.05, age) * smoothstep(0.6, 0.1, d);
    sum += (shiftHue(uColor, age * 0.12) * ring * step(0.0, front - 0.02) + vec3(splash)) * pow(1.0 - age, 1.4) * 1.3;
  }
  return sum;`,

  bubbles: `
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    float k = float(i), near = k / 3.0;
    vec2 q = (p + vec2(k * 6.1, -t * mix(0.05, 0.13, near))) * mix(9.0, 3.2, near), cell = floor(q);
    float a = hash(cell + k * 3.0), r = mix(0.14, 0.33, hash(cell + 4.6));
    vec2 d = fract(q) - 0.5 - (0.48 - r) * vec2(sin(t * 0.7 + a * 6.3), cos(a * 20.0));
    float l = length(d) / r;
    float skin = smoothstep(1.0, 0.93, l) * pow(min(l, 1.0), 6.0), film = atan(d.y, d.x) * 0.159 + 0.5;
    float shine = smoothstep(0.24, 0.05, length(d / r - vec2(-0.42, 0.45))) + 0.45 * smoothstep(0.12, 0.02, length(d / r - vec2(0.45, -0.5)));
    sum += (shiftHue(uColor, 0.3 * sin(film * 6.2831853 + t * 0.6 + a * 6.0)) * (skin + 0.05 * step(l, 1.0)) + vec3(shine) * step(l, 1.0) * 0.9)
      * step(0.35, hash(cell + 9.2)) * mix(0.35, 1.0, near);
  }
  return sum;`,

  lava: `
  vec2 q = p * vec2(2.3, 1.7), home = floor(q);
  float field = 0.0;
  vec2 slope = vec2(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 cell = home + vec2(i, j);
    float a = hash(cell), b = hash(cell + 3.9);
    vec2 d = q - cell - 0.5 - vec2(0.2 * sin(t * 0.37 * (0.6 + a) + b * 6.3), 0.48 * sin(t * 0.5 * (0.5 + b) + a * 6.3));
    float l = dot(d, d), r = mix(0.07, 0.17, b), part = max(1.0 - l / 1.0, 0.0);
    float f = r / (l + 0.02) * part * part;
    field += f;
    slope += d * f / (l + 0.02);
  }
  float body = smoothstep(0.97, 1.05, field), m = exp(-max(field - 1.0, 0.0) * 1.1);
  vec3 n = vec3(slope / (length(slope) + 1e-3) * m, sqrt(max(1.0 - m * m, 0.0)));
  float light = max(dot(n, normalize(vec3(-0.45, 0.75, 0.6))), 0.0), warm = clamp(0.5 - 0.5 * p.y * uSize, 0.0, 1.0);
  vec3 tone = shiftHue(uColor, 0.09 * warm - 0.03);
  return body * (tone * (0.2 + 0.75 * light + 0.35 * m * m) + mix(uColor, vec3(1.0), 0.7) * pow(light, 22.0) * 0.8) + uColor * 0.2 * smoothstep(0.3, 1.0, field) * (1.0 - body);`,

  hexagons: `
  vec2 s = vec2(1.0, 1.7320508), q = p * 6.5;
  vec2 a = mod(q, s) - s * 0.5, b = mod(q - s * 0.5, s) - s * 0.5;
  vec2 g = dot(a, a) < dot(b, b) ? a : b, id = floor((q - g) * 2.0 + 0.5);
  float side = 0.5 - max(abs(g.x), dot(abs(g), vec2(0.5, 0.8660254)));
  float own = hash(id), beat = pow(0.5 + 0.5 * sin(t * (0.6 + own) + own * 40.0), 5.0);
  float wave = pow(0.5 + 0.5 * sin(dot(id, vec2(0.21, 0.16)) - t * 1.1), 6.0);
  float lit = max(beat, wave), line = smoothstep(0.055, 0.03, abs(side - 0.045));
  float fill = smoothstep(0.08, 0.11, side) * (0.55 + 0.9 * (0.5 - side));
  return shiftHue(uColor, (own - 0.5) * 0.1) * (fill * lit + line * (0.16 + 0.7 * lit)) + vec3(0.25) * fill * pow(lit, 4.0);`,

  glass: `
  vec2 q = p * 3.6, home = floor(q), nearAt = vec2(0.0), nearCell = vec2(0.0);
  float best = 9.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 cell = home + vec2(i, j);
    vec2 d = cell + 0.5 + 0.38 * sin(t * 0.35 + 6.2831853 * vec2(hash(cell), hash(cell + 7.1))) - q;
    float l = dot(d, d);
    if (l < best) { best = l; nearAt = d; nearCell = cell; }
  }
  float side = 9.0;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec2 cell = home + vec2(i, j);
    vec2 d = cell + 0.5 + 0.38 * sin(t * 0.35 + 6.2831853 * vec2(hash(cell), hash(cell + 7.1))) - q;
    if (dot(d - nearAt, d - nearAt) > 1e-4) side = min(side, dot(0.5 * (nearAt + d), normalize(d - nearAt)));
  }
  float own = hash(nearCell + 2.6), glow = 0.45 + 0.55 * pow(0.5 + 0.5 * sin(t * 0.7 + own * 40.0), 2.0);
  float pane = smoothstep(0.02, 0.045, side), grain = 0.75 + 0.5 * noise(q * 5.0 + own * 50.0);
  return shiftHue(uColor, own * 0.75) * pane * glow * grain * (0.75 + 0.6 * exp(-side * 6.0)) + vec3(0.22) * pane * exp(-(side - 0.09) * (side - 0.09) * 900.0) * glow;`,

  loops: `
  vec2 q = p * 5.0, cell = floor(q), f = fract(q);
  float flip = step(0.5, hash(cell)), parity = mod(cell.x + cell.y, 2.0);
  if (flip > 0.5) f.x = 1.0 - f.x;
  vec2 c = f.x + f.y < 1.0 ? f : 1.0 - f;
  float away = abs(length(c) - 0.5), way = atan(c.x, c.y) / 3.14159265;
  // Every arc joins an upright side to a level one, so light that runs the other way in every other cell never breaks off.
  float light = pow(0.5 + 0.5 * cos(6.2831853 * (mix(way, 1.0 - way, parity) - t * 0.35)), 3.0);
  float line = smoothstep(0.085, 0.055, away), glow = max(0.012 / (away * away + 0.02) - 0.09, 0.0);
  vec3 tone = shiftHue(uColor, 0.2 * sin(p.x * 1.7 + t * 0.3) + 0.1 * sin(p.y * 2.3 - t * 0.2));
  return tone * (line * (0.16 + 0.95 * light) + glow * (0.1 + 0.9 * light)) + vec3(0.5) * line * pow(light, 4.0);`,

  blocks: `
  // Pillars that push out of the wall, seen a little from above. Follows the view from pillar to pillar.
  vec2 lean = vec2(-0.55, 0.75), q = p * 5.0, at = q + lean, cell = floor(at);
  float z = 1.0;
  vec3 color = vec3(0.0);
  vec2 through = vec2(0.0);
  for (int i = 0; i < 5; i++) {
    float own = hash(cell), h = 0.08 + 0.87 * pow(0.5 + 0.5 * sin(t * (0.45 + 0.35 * own) + own * 30.0 + dot(cell, vec2(0.5, 0.35))), 1.6);
    vec3 tone = shiftHue(uColor, (own - 0.5) * 0.14);
    if (z <= h) {
      float shade = through.x > 0.5 ? 0.34 : 0.13;
      return tone * shade * (0.35 + 0.65 * z / h);
    }
    vec2 f = at - cell, left = vec2(f.x > 0.0 ? (1.0 - f.x) / 0.55 : 9.0, f.y / 0.75);
    float step_ = min(left.x, left.y), low = z - step_;
    if (low <= h) {
      vec2 top = at - lean * (z - h) - cell, rim = min(top, 1.0 - top);
      float line = smoothstep(0.05, 0.015, min(rim.x, rim.y));
      return tone * (0.12 + 0.85 * h * h) + mix(tone, vec3(1.0), 0.6) * line * (0.1 + 0.7 * h);
    }
    through = left.x < left.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
    at -= lean * step_;
    cell += left.x < left.y ? vec2(1.0, 0.0) : vec2(0.0, -1.0);
    z = low;
  }
  return color;`,

  dots: `
  vec2 q = mat2(0.7071, 0.7071, -0.7071, 0.7071) * p * 13.0, cell = floor(q);
  vec2 at = mat2(0.7071, -0.7071, 0.7071, 0.7071) * (cell + 0.5) / 13.0;
  float wave = sin(length(at - 0.35 * vec2(cos(t * 0.4), sin(t * 0.53))) * 9.0 - t * 1.6) + sin(dot(at, vec2(3.1, 4.7)) + t * 0.9);
  float r = 0.06 + 0.43 * smoothstep(-1.6, 1.8, wave), d = length(fract(q) - 0.5), px = fwidth(q.x) + 1e-4;
  return shiftHue(uColor, wave * 0.07) * (1.0 - smoothstep(r - px, r + px, d)) * (0.45 + 0.6 * smoothstep(-1.5, 1.8, wave));`,

  candy: `
  float q = (p.x + p.y) * 3.2 - t * 0.35, f = fract(q), px = fwidth(q) + 1e-4;
  float wide = smoothstep(0.0, px, f) * (1.0 - smoothstep(0.5 - px, 0.5, f));
  float thin = smoothstep(0.7, 0.7 + px, f) * (1.0 - smoothstep(0.8 - px, 0.8, f));
  float shine = (p.x - p.y) * 1.6 - t * 0.7, gloss = 0.86 + 0.14 * sin(shine * 1.7), glint = pow(0.5 + 0.5 * sin(shine), 24.0);
  // Beside a white stripe the other one is dark.
  float pale = min(uColor.r, min(uColor.g, uColor.b));
  return mix(vec3(0.92) * smoothstep(0.85, 0.5, pale), uColor, max(wide, thin)) * gloss + vec3(0.4) * glint * max(wide, thin);`,

  spiral: `
  float r = length(p) + 1e-3, a = atan(p.y, p.x) / 6.2831853;
  float turn = a * 3.0 + log(r) * 1.9 - t * 0.35, arm = abs(fract(turn) - 0.5) * 2.0, off = (arm - 0.52) * 9.0;
  float body = smoothstep(0.42, 0.62, arm), rim = exp(-off * off);
  float dust = pow(0.5 + 0.5 * sin(log(r) * 16.0 + a * 6.2831853 * 5.0 + t * 1.3), 3.0);
  return shiftHue(uColor, 0.12 * sin(log(r) * 2.0 + t * 0.3)) * (body * (0.35 + 0.6 * dust) + rim * 0.55) * smoothstep(0.0, 0.12, r) + mix(uColor, vec3(1.0), 0.5) * 0.004 / (r * r + 0.004);`,

  tunnel: `
  // As wide and high as the mask, so that its corners run into the mask's corners.
  vec2 q = (uv - 0.5) * 2.0, s = abs(q);
  float far = max(s.x, s.y), z = 1.0 / max(far, 0.02), across = (s.x > s.y ? q.y : q.x) / max(far, 0.02);
  float deep = z * 1.4 / uSize + t * 0.6, rings = abs(fract(deep) - 0.5), lanes = abs(fract(across * 2.0) - 0.5);
  float wz = fwidth(z * 1.4 / uSize) + 0.02, wx = 0.02 * z + 0.02;
  float line = max(smoothstep(0.5 - wz * 1.6, 0.5, rings), smoothstep(0.5 - wx, 0.5, lanes) * 0.7);
  float own = hash(vec2(floor(deep), floor(across * 2.0) + (s.x > s.y ? 10.0 : 0.0) + (s.x > s.y ? sign(q.x) : sign(q.y)) * 3.0));
  float panel = step(0.72, own) * (0.35 + 0.65 * sin(t * 2.0 + own * 60.0) * sin(t * 2.0 + own * 60.0));
  float air = smoothstep(0.03, 0.75, far);
  return shiftHue(uColor, 0.35 * (1.0 - air)) * (line * 1.1 + panel * 0.5 + 0.05) * air;`,

  cracks: `
  vec2 q = p * 2.6;
  q += 0.32 * (vec2(fbm(q * 2.1), fbm(q * 2.1 + 9.0)) - 0.5) + 0.05 * (vec2(noise(q * 14.0), noise(q * 14.0 + 4.0)) - 0.5);
  vec2 home = floor(q), nearAt = vec2(0.0);
  float best = 9.0, side = 9.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 cell = home + vec2(i, j), d = cell + 0.1 + 0.8 * vec2(hash(cell), hash(cell + 7.1)) - q;
    if (dot(d, d) < best) { best = dot(d, d); nearAt = d; }
  }
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
    vec2 cell = home + vec2(i, j), d = cell + 0.1 + 0.8 * vec2(hash(cell), hash(cell + 7.1)) - q;
    if (dot(d - nearAt, d - nearAt) > 1e-4) side = min(side, dot(0.5 * (nearAt + d), normalize(d - nearAt)));
  }
  float breath = 0.5 + 0.5 * sin(t * 0.7 + 3.0 * noise(p * 1.5 + t * 0.1)), open = 0.008 + 0.05 * breath * breath * noise(p * 2.2 + 3.0);
  float heat = 0.6 + 0.4 * noise(p * 6.0 - vec2(0.0, t * 0.8)), core = smoothstep(open + 0.012, open * 0.4, side);
  return mix(uColor, vec3(1.0, 0.93, 0.72), core * 0.75) * core * heat * 1.3 + uColor * exp(-side * mix(26.0, 9.0, breath)) * 0.55 * heat;`,

  code: `
  vec2 q = p * vec2(17.0, 13.0), cell = floor(q), f = fract(q);
  float own = hash(vec2(cell.x, 3.0)), speed = 2.5 + 5.0 * own;
  float fall = (cell.y + t * speed) / (12.0 + 12.0 * hash(vec2(cell.x, 8.0))) + own * 11.0, tail = fract(fall);
  float seed = hash(cell + floor(t * (1.0 + 5.0 * hash(cell)) + own * 9.0) * 0.37);
  // Made-up letters of four by five points.
  vec2 g = floor((f - vec2(0.14, 0.1)) / vec2(0.72, 0.8) * vec2(4.0, 5.0));
  float inside = step(0.0, g.x) * step(g.x, 3.0) * step(0.0, g.y) * step(g.y, 4.0);
  float point = step(0.46, hash(g + seed * 91.0)) * inside;
  float trail = exp(-tail * 4.2) * step(0.15, hash(vec2(cell.x, floor(fall)))), head = smoothstep(0.075, 0.0, tail) * step(0.01, trail);
  return (uColor * trail * 1.1 + vec3(0.75) * head) * point + uColor * trail * 0.07;`,

  lasers: `
  vec3 sum = vec3(0.0);
  vec2 q = (uv - 0.5) * uRoom * vec2(1.0, -1.0);
  float haze = 0.45 + 0.75 * fbm(p * 3.0 + vec2(t * 0.25, -t * 0.1));
  for (int s = 0; s < 2; s++) {
    float side = float(s) * 2.0 - 1.0;
    vec2 d = q - vec2(side * uRoom.x * 0.32, -0.56);
    float a = atan(d.x, d.y), r = length(d);
    for (int i = 0; i < 6; i++) {
      float k = float(i) - 2.5, open = 0.1 + 0.16 * (0.5 + 0.5 * sin(t * 0.7 + side));
      float away = abs(sin(a - (k * open - side * 0.25 + 0.35 * sin(t * 0.5 + side * 1.3)))) * r / uSize;
      sum += shiftHue(uColor, 0.33 * float(s) + 0.02 * k) * (0.0035 / (away + 0.0022) * smoothstep(0.35, 0.0, away)) * step(0.0, d.y);
    }
  }
  return sum * haze * 0.75 + vec3(0.25) * smoothstep(1.2, 3.0, sum.r + sum.g + sum.b);`,

  sequins: `
  // Round sequins in rows, close together, each row lying a little over the one below. Every one is sewn on at its own angle and sways a little.
  vec2 q = p * 13.0;
  float px = fwidth(q.y) + 1e-4, shadow = 1.0, home = floor(q.y / 0.74);
  bool found = false;
  vec3 lampA = normalize(vec3(0.75 * sin(t * 0.53), 0.55 * cos(t * 0.41), 0.75)), lampB = normalize(vec3(0.7 * cos(t * 0.37 + 2.0), 0.6 * sin(t * 0.61), 0.85));
  vec3 color = uColor * 0.03, halo = vec3(0.0);
  for (int j = 1; j >= -1; j--) for (int i = -1; i <= 1; i++) {
    float row = home + float(j), aside = 0.5 * mod(row, 2.0);
    vec2 cell = vec2(floor(q.x - aside) + float(i), row), at = vec2(cell.x + 0.5 + aside, (row + 0.5) * 0.74), rnd = vec2(hash(cell), hash(cell + 17.3)) - 0.5, off = q - at - rnd.yx * 0.07;
    float l = length(off);
    if (l > 1.25) continue;
    // The cloth moves in slow folds.
    vec2 cloth = vec2(sin(at.x * 0.21 + at.y * 0.13 + t * 0.7), cos(at.y * 0.24 - at.x * 0.1 + t * 0.55)) * 0.2;
    vec2 lean = rnd * 0.62 + cloth + 0.09 * sin(t * (1.1 + rnd.yx * 1.4) + rnd * 60.0) + normal.xy * 0.9;
    vec3 back = reflect(vec3(0.0, 0.0, -1.0), normalize(vec3(lean, 1.0)));
    float flash = pow(max(dot(back, lampA), 0.0), 70.0) + 0.7 * pow(max(dot(back, lampB), 0.0), 90.0);
    // The brightest ones throw a small star.
    float star = 0.012 / (abs(off.x * off.y) * 9.0 + l * l * 0.35 + 0.02) * smoothstep(1.1, 0.2, l) * flash * flash;
    halo += mix(uColor, vec3(1.0), 0.45) * (flash * max(0.03 / (l * l + 0.05) - 0.019, 0.0) + star);
    if (found) continue;
    if (l < 0.5) {
      found = true;
      // Flat, so that each one is lit nearly evenly. A trace of a bend lets the light slide across it.
      vec3 r = reflect(vec3(0.0, 0.0, -1.0), normalize(vec3(lean + off * 0.1, 1.0)));
      float room = 0.5 + 0.5 * sin(r.x * 4.0 + r.y * 6.5 + rnd.x * 2.0 + t * 0.25), shine = pow(max(dot(r, lampA), 0.0), 26.0) + 0.6 * pow(max(dot(r, lampB), 0.0), 34.0);
      vec3 tone = shiftHue(uColor, rnd.y * 0.035 + r.x * 0.03);
      color = tone * (0.07 + 0.5 * room * room + 0.9 * shine) + mix(tone, vec3(1.0), 0.75) * (flash * 0.9 + shine * shine * 0.5);
      float rim = 1.0 - smoothstep(0.485 - px, 0.5, l), hole = smoothstep(0.045, 0.055 + px, l);
      color *= mix(0.2, 1.0, rim) * mix(0.15, 1.0, hole);
      color *= shadow;
    } else shadow *= mix(0.6, 1.0, smoothstep(0.5, 0.56, l));
  }
  return color + halo;`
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
  rainbow: '#ff3fa4',
  snow: '#a8d4ff',
  fireworks: '#ffb03a',
  confetti: '#ff4f8b',
  embers: '#ff6a1f',
  aurora: '#2bffa0',
  rain: '#6fb7ff',
  ripples: '#38b6ff',
  bubbles: '#5ad1ff',
  lava: '#ff3d6e',
  hexagons: '#ff9a2e',
  glass: '#ff5a3c',
  loops: '#38f0d0',
  blocks: '#4f8dff',
  dots: '#ff4f6d',
  candy: '#ff1f3d',
  spiral: '#b05cff',
  tunnel: '#3fa9ff',
  cracks: '#ff6b1a',
  code: '#2bff6a',
  lasers: '#38ff5e',
  sequins: '#ffb02e'
}
