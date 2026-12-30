import { MAX_BOARDS } from '../../../shared/board'
import type { KINDS } from '../../../shared/content'

/** How many cells fit from side to side at the narrowest, for games that need a walk through every cell of their board. */
export const CELLS: Partial<Record<string, number>> = { maze: 8, snake: 10 }

/** What the games know about their boards: one for each part of the mask, or a single one where someone placed them. */
export const GAME_TOOLS = `
uniform highp sampler2D uWalks;
uniform vec4 uPlaces[${MAX_BOARDS}], uBoards[${MAX_BOARDS}];
uniform int uCount;
vec4 walkAt(float i) {
  int n = int(i + 0.5);
  return texelFetch(uWalks, ivec2(n % 256, n / 256), 0);
}
// At which step the walk comes past a cell, or -1 where it does not.
float stepAt(int id, vec2 cell) {
  vec4 b = uBoards[id];
  if (cell.x < 0.0 || cell.y < 0.0 || cell.x >= b.x || cell.y >= b.y) return -1.0;
  return walkAt(b.z + cell.y * b.x + cell.x).x;
}
vec2 cellAt(int id, float n) { return walkAt(uBoards[id].z + mod(n, uBoards[id].w)).yz; }
// The board with a cell at this spot, or -1. Says where in the board that is, counted in cells, and how large these are.
int walkedBoard(vec2 uv, out vec2 f, out vec2 s) {
  for (int i = 0; i < uCount; i++) {
    vec2 at = (uv - uPlaces[i].xy) / uPlaces[i].zw;
    if (at.x < 0.0 || at.y < 0.0 || at.x > 1.0 || at.y > 1.0) continue;
    f = vec2(at.x, 1.0 - at.y) * uBoards[i].xy;
    if (stepAt(i, min(floor(f), uBoards[i].xy - 1.0)) < 0.0) continue;
    s = uPlaces[i].zw * uRoom / uBoards[i].xy;
    s /= min(s.x, s.y);
    return i;
  }
  return -1;
}
// The same for games that only need a rectangle: p counts from its middle, in its heights. In a narrow one everything
// gets smaller, so that nothing is cut off.
int plainBoard(vec2 uv, out vec2 p, out vec2 room) {
  for (int i = 0; i < uCount; i++) {
    vec2 at = (uv - uPlaces[i].xy) / uPlaces[i].zw;
    if (at.x < 0.0 || at.y < 0.0 || at.x > 1.0 || at.y > 1.0) continue;
    room = uPlaces[i].zw * uRoom;
    room /= min(room.y, room.x / 0.61);
    p = (at - 0.5) * vec2(1.0, -1.0) * room;
    return i;
  }
  return -1;
}
`

/**
 * Small games that play themselves, in the form `EFFECT_SOURCE` describes. A shader remembers nothing from one frame to
 * the next, so all moves are either worked out beforehand and kept in a table or a texture, or follow from the time.
 */
export const GAME_SOURCE: Record<(typeof KINDS)['games'][number], string> = {
  blocks: `
  // One whole game, worked out beforehand: forty pieces that leave nothing behind, so that it can start over. For each of
  // them the ten lowest rows before it lands, three bits for a cell; its four cells where it lands; its kind, the rows it
  // fills, and how it is turned and how far it stands aside high up.
  const uint ROWS[400] = uint[400](0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 4718592u, 4718592u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 4720344u, 4718784u,
    0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 4941528u, 4743360u, 24576u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 1061906136u, 944267456u, 939548672u, 0u, 0u, 0u, 0u,
    0u, 0u, 0u, 1061906136u, 944267480u, 939548888u, 24u, 0u, 0u, 0u, 0u, 0u, 0u, 1061906136u, 944267480u, 939548888u, 280u, 288u, 32u, 0u, 0u,
    0u, 0u, 1061906136u, 944365784u, 940433624u, 98584u, 288u, 32u, 0u, 0u, 0u, 0u, 1061906136u, 944366296u, 940434136u, 99096u, 800u, 32u, 0u,
    0u, 0u, 0u, 1061906136u, 944366296u, 940434136u, 123672u, 25376u, 27680u, 0u, 0u, 0u, 0u, 1061906136u, 944366296u, 942531288u, 2220824u,
    2122528u, 2124832u, 0u, 0u, 0u, 0u, 1061906136u, 944366296u, 942531288u, 3269400u, 3302176u, 2255904u, 0u, 0u, 0u, 0u, 944366297u, 942531289u,
    3269401u, 3302176u, 2255904u, 0u, 0u, 0u, 0u, 0u, 944366297u, 942531289u, 3269401u, 3302183u, 2255911u, 63u, 0u, 0u, 0u, 0u, 944366297u,
    942531289u, 3269401u, 3302183u, 2256231u, 2943u, 2560u, 0u, 0u, 0u, 944366297u, 942531289u, 3269401u, 3302183u, 2256231u, 27519u, 27136u,
    27648u, 0u, 0u, 20046617u, 20079399u, 2256231u, 27519u, 27136u, 27648u, 0u, 0u, 0u, 0u, 20046617u, 20079399u, 52587879u, 56650623u, 50358784u,
    27648u, 0u, 0u, 0u, 0u, 186805607u, 190868351u, 50358784u, 27648u, 0u, 0u, 0u, 0u, 0u, 0u, 192703359u, 66873856u, 27648u, 0u, 0u, 0u, 0u, 0u,
    0u, 0u, 192703359u, 603744768u, 604007424u, 67108864u, 0u, 0u, 0u, 0u, 0u, 0u, 603777536u, 604040192u, 67141632u, 0u, 0u, 0u, 0u, 0u, 0u, 0u,
    603777536u, 620555264u, 81821696u, 14680064u, 0u, 0u, 0u, 0u, 0u, 0u, 603777536u, 620555264u, 618692608u, 618659840u, 67108864u, 0u, 0u, 0u,
    0u, 0u, 603778040u, 620555712u, 618693056u, 618659840u, 67108864u, 0u, 0u, 0u, 0u, 0u, 603778040u, 620555712u, 618702272u, 618669056u,
    67108864u, 0u, 0u, 0u, 0u, 0u, 618702275u, 618669056u, 67108864u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 619750851u, 619848704u, 67239936u, 0u, 0u, 0u,
    0u, 0u, 0u, 0u, 619750851u, 619848704u, 79036416u, 1474560u, 0u, 0u, 0u, 0u, 0u, 0u, 619750851u, 619848704u, 79036416u, 39223296u, 37748736u,
    0u, 0u, 0u, 0u, 0u, 619849064u, 79036736u, 39223296u, 37748736u, 0u, 0u, 0u, 0u, 0u, 0u, 619849064u, 79064384u, 39226368u, 37751808u, 0u, 0u,
    0u, 0u, 0u, 0u, 79064411u, 39226371u, 37751808u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 79064411u, 39246851u, 37936128u, 163840u, 0u, 0u, 0u, 0u, 0u, 0u,
    173464579u, 172153856u, 134381568u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 173464579u, 172153856u, 134400000u, 147456u, 0u, 0u, 0u, 0u, 0u, 0u,
    173464579u, 172940288u, 141477888u, 933888u, 0u, 0u, 0u, 0u, 0u, 0u, 173464611u, 172940324u, 141477892u, 933888u, 0u, 0u, 0u, 0u, 0u, 0u,
    141478324u, 933888u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 141478324u, 934473u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u);
  const uint MOVE[40] = uint[40](387319558u, 50401794u, 604308500u, 688392473u, 823206433u, 1362248002u, 890578469u, 1125331747u, 877876292u,
    1462191927u, 1429620038u, 805314576u, 810635328u, 1665291090u, 1416852580u, 940058648u, 1210595128u, 956901657u, 103228950u, 941172777u,
    889529621u, 924194599u, 1210660921u, 570491410u, 875766819u, 536875280u, 621155606u, 891762214u, 1212626999u, 570495505u, 856953635u,
    536875280u, 890512676u, 956901657u, 891499556u, 907421478u, 536940561u, 35725842u, 319820305u, 420939800u);
  const int KIND[40] = int[40](32769, 122882, 40965, 98310, 180226, 122883, 106498, 122880, 57349, 40960, 106499, 131080, 229382, 212996, 172037,
    81944, 98306, 131096, 49166, 98307, 114696, 188422, 98307, 237574, 229377, 163866, 114691, 172036, 163841, 221196, 245765, 196618, 81924,
    98312, 57347, 212994, 180227, 81949, 188416, 90138);
  // Games of ten columns, side by side. A wide place has at least so many that there is room to fall.
  vec2 room;
  int id = plainBoard(uv, p, room);
  if (id < 0) return vec3(0.0);
  float games = max(round(room.x * 1.2), max(ceil(room.x / room.y - 0.05), 1.0)), size = room.x / (games * 10.5);
  vec2 q = (p + 0.5 * room) / size;
  float game = floor(q.x / 10.5);
  q.x -= game * 10.5 + 0.25;
  game += float(id) * 5.0;
  if (q.x < 0.0 || q.x > 10.0 || q.y < 0.0) return vec3(0.0);
  float clock = t * 1.25 + game * 17.0 + hash(vec2(game, 2.0)) * 6.0, u = fract(clock), bright = 1.0;
  int n = int(mod(floor(clock), 40.0)), lines = (KIND[n] >> 3) & 1023, found = -1;
  vec2 g = fract(q), cell = floor(q);
  // What has landed. Full rows blink and go, from the middle out, and everything above them comes down.
  bool going = lines != 0 && u < 0.6667;
  if (cell.y < 10.0) {
    found = int((ROWS[(going ? n : (n + 1) % 40) * 10 + int(cell.y)] >> uint(int(cell.x) * 3)) & 7u) - 1;
    for (int i = 0; i < 4; i++) {
      uint one = MOVE[n] >> uint(i * 8);
      if ((lines == 0 || going) && ivec2(one & 15u, (one >> 4u) & 15u) == ivec2(cell)) {
        found = KIND[n] & 7;
        bright = 1.0 + 0.9 * (1.0 - smoothstep(0.0, 0.3, u));
      }
    }
    if (going && ((lines >> int(cell.y)) & 1) == 1) {
      bright = 1.8;
      if (abs(q.x - 5.0) < (u - 0.16) / 0.48 * 5.0) found = -1;
    }
  }
  // The next ones are on their way, three rows apart and one row at a time. High up they are turned and stand aside.
  int first = max(1, int(floor((cell.y - 9.0) / 3.0 + u)));
  for (int j = first; j < first + 5; j++) {
    int k = (n + j) % 40, high = int(ceil((float(j) - u) * 3.0)), aside = ((KIND[k] >> 15) & 15) - 4;
    int turns = min((KIND[k] >> 13) & 3, int(high >= 4) + int(high >= 6) + int(high >= 8));
    ivec2 mid = ivec2(MOVE[k] & 15u, (MOVE[k] >> 4u) & 15u), to = mid + ivec2(sign(aside) * min(abs(aside), max(high - 4, 0)), high);
    for (int i = 0; i < 4; i++) {
      uint one = MOVE[k] >> uint(i * 8);
      ivec2 c = ivec2(one & 15u, (one >> 4u) & 15u) - mid;
      for (int r = 0; r < turns; r++) c = ivec2(-c.y, c.x);
      if (to + c == ivec2(cell)) found = KIND[k] & 7;
    }
  }
  if (found < 0) return vec3(0.0);
  // Every block is a cube of colored glass, lit from inside: a front, and a smaller back seen through it.
  vec2 c = g - 0.5, lean = (q - vec2(5.0, 0.5 * room.y / size)) * vec2(0.02, 0.013), back = c + lean, corner = vec2(c.x < 0.0 ? -1.0 : 1.0,
    c.y < 0.0 ? -1.0 : 1.0);
  float front = max(abs(c.x), abs(c.y)), inside = 1.0 - smoothstep(0.43, 0.45, front);
  // Its colors wander over the whole picture, like on foil that is tilted.
  float wander = sin(q.x * 0.6 + q.y * 0.45 - t * 1.3) + 0.6 * sin(q.x * 0.35 - q.y * 0.8 + t * 0.8), foil = 0.055 * wander + 0.16 * (c.x + c.y);
  vec3 tone = shiftHue(uColor, float(found) * 0.085 - 0.14 + foil), other = shiftHue(tone, 0.2);
  // Red, green and blue lie a little apart at the edges.
  vec3 rim;
  for (int i = 0; i < 3; i++) {
    vec2 e = abs(c + vec2(0.016 * float(i - 1), 0.0)) - 0.37;
    float d = abs(length(max(e, 0.0)) + min(max(e.x, e.y), 0.0) - 0.06);
    rim[i] = exp(-d * d * 2200.0) + 0.35 * exp(-d * 14.0);
  }
  vec2 e = abs(back) - 0.22, from = corner * 0.41, along = corner * 0.22 - lean - from;
  float d = abs(max(e.x, e.y)), way = length(c - from - along * clamp(dot(c - from, along) / dot(along, along), 0.0, 1.0));
  float wires = max(exp(-d * d * 2600.0), 0.7 * exp(-way * way * 3500.0)) * inside;
  // The back is brighter than the sides, and of these the upper one is.
  float glass = max(e.x, e.y) < 0.0 ? 0.82 : e.y > e.x ? (back.y > 0.0 ? 0.74 : 0.34) : 0.52;
  // Fine lines run through the picture, and a bright band now and then.
  float scan = 0.8 + 0.2 * sin((q.y + t * 0.35) * 31.4159), band = fract((q.y + 0.5 * q.x) * 0.05 - t * 0.2) - 0.5;
  band = exp(-band * band * 90.0);
  vec3 sum = (mix(tone, vec3(1.0), 0.18) * glass * scan + other * wires * 0.55) * inside + mix(tone, vec3(1.0), 0.45) * rim;
  sum += mix(other, vec3(1.0), 0.45) * band * (0.42 * inside + 0.4 * rim);
  sum = mix(sum, max(vec3(inside), rim), clamp((bright - 1.0) * 1.1, 0.0, 0.9));
  return sum * (1.0 - smoothstep(0.47, 0.5, front));`,

  maze: `
  // One endless walk through a maze, which comes past every cell once.
  vec2 f, s;
  int id = walkedBoard(uv, f, s);
  if (id < 0) return vec3(0.0);
  float all1 = uBoards[id].w;
  vec2 cell = min(floor(f), uBoards[id].xy - 1.0), g = (f - cell - 0.5) * s;
  float step1 = stepAt(id, cell);
  // Walls stand wherever the walk does not go on, but for a few openings.
  float wall = length(abs(g) - 0.5 * s);
  for (int i = 0; i < 4; i++) {
    vec2 way = i == 0 ? vec2(1, 0) : i == 1 ? vec2(-1, 0) : i == 2 ? vec2(0, 1) : vec2(0, -1), next = cell + way;
    float step2 = stepAt(id, next), gap = abs(step2 - step1);
    bool open = step2 >= 0.0 && (gap == 1.0 || gap == all1 - 1.0 || hash(min(cell, next) * 3.0 + abs(way) * 7.0 + float(id)) < 0.2);
    if (!open) wall = min(wall, 0.5 * dot(s, abs(way)) - dot(g, way));
  }
  vec3 sum = mix(uColor, vec3(1.0), 0.25) * smoothstep(0.075, 0.045, abs(wall - 0.07)) + uColor * 0.10 * smoothstep(0.4, 0.0, wall);
  sum *= step(0.03, wall) * 0.9 + 0.1;
  float head = mod(t * 4.4 + hash(vec2(float(id), 3.0)) * all1, all1);
  // What was eaten comes back when two thirds of the walk are done again.
  float since = mod(head - step1, all1);
  bool big = mod(step1, 16.0) == 5.0;
  float grain = big ? 0.17 * (0.8 + 0.2 * sin(t * 6.0)) : 0.075;
  sum += vec3(1.0, 0.86, 0.66) * smoothstep(grain, grain - 0.035, length(g)) * step(0.66 * all1, since);
  for (int i = 0; i < 4; i++) {
    float k = float(i), along = mod(head - (i == 0 ? 0.0 : 3.6 + 2.6 * k + 0.7 * sin(t * 0.7 + k * 2.0)), all1);
    vec2 a = cellAt(id, floor(along)), b = cellAt(id, floor(along) + 1.0), way = b - a;
    vec2 d = (f - 0.5 - mix(a, b, fract(along))) * s;
    float r = length(d);
    if (r > 0.6) continue;
    if (i == 0) {
      // The runner, with a mouth that opens towards where it goes.
      vec2 to2 = vec2(dot(d, way), dot(d, vec2(-way.y, way.x)));
      float jaw = abs(atan(to2.y, to2.x)) - 0.85 * abs(sin(t * 9.0));
      vec2 eye = d - (way.x != 0.0 ? vec2(way.x * 0.02, 0.2) : vec2(0.2, way.y * 0.02));
      float body = smoothstep(0.38, 0.345, r) * smoothstep(-0.02, 0.08, jaw * r + 0.02);
      sum = mix(sum, vec3(1.0, 0.8, 0.12) * smoothstep(0.045, 0.07, length(eye)), body);
    } else {
      // The blobs behind it, on three wobbly feet, each with one big eye.
      float feet = -0.25 - 0.07 * sin(d.x * 24.0 + t * 12.0);
      float half1 = d.y > 0.02 ? r : max(abs(d.x), 0.0);
      float body = smoothstep(0.36, 0.325, half1) * smoothstep(feet - 0.03, feet, d.y);
      vec3 tone = shiftHue(vec3(1.0, 0.25, 0.3), k * 0.27 - 0.27);
      float white = smoothstep(0.19, 0.16, length(d - vec2(0.0, 0.06))), dark = smoothstep(0.1, 0.075, length(d - vec2(0.0, 0.06) - way * 0.075));
      sum = mix(sum, mix(mix(tone, vec3(1.0), white), vec3(0.02, 0.03, 0.1), dark), body);
    }
  }
  return sum;`,

  invaders: `
  // Three kinds of visitors, two pictures each. Only their left half, as they are the same on both sides.
  const uint LOOK[12] = uint[12](317701681u, 0u, 1156562482u, 0u, 632266732u, 0u, 2595201004u, 0u, 1692393282u, 0u, 317710148u, 0u);
  // Everything stands on a grid of coarse pixels.
  vec2 room;
  int id = plainBoard(uv, p, room);
  if (id < 0) return vec3(0.0);
  room *= 92.0;
  vec2 q = p * 92.0 + 0.5 * room, dot1 = floor(q) + 0.5;
  float wide = room.x, part = float(id);
  float columns = max(3.0, floor((wide - 22.0) / 11.0)), rows = clamp(floor(room.y * 0.5 / 11.0), 1.0, 14.0), all1 = columns * rows;
  float each = max(0.42, 20.0 / all1), length1 = all1 * each + 1.5, clock = t + part * 7.3, wave = floor(clock / length1), now = mod(clock, length1);
  vec3 sum = vec3(0.0);
  // A few stars.
  sum += uColor * 0.5 * step(0.9965, hash(dot1 + part * 91.0)) * (0.4 + 0.6 * sin(t * 2.0 + dot1.x));
  float free = max(floor((wide - columns * 11.0) * 0.5 / 2.0) - 1.0, 1.0);
  // Where the rows are: they go from side to side in jerks, and come down a little at each end.
  float jerk = floor(now * 2.4), turn = mod(jerk + free, 4.0 * free), aside = 2.0 * (abs(turn - 2.0 * free) - free) * -1.0;
  float down = 3.0 * min(floor((jerk + free) / (2.0 * free)), 5.0), top = room.y - 5.0 - down;
  vec2 corner = vec2((wide - columns * 11.0) * 0.5 + aside, top - rows * 11.0);
  vec2 slot = floor((dot1 - corner) / 11.0), in1 = dot1 - corner - slot * 11.0;
  if (slot.x >= 0.0 && slot.x < columns && slot.y >= 0.0 && slot.y < rows) {
    // Shot one after the other from the lowest row up. Neighbours swap, so that it does not look like a list.
    float c = mod(slot.y, 2.0) > 0.5 ? columns - 1.0 - slot.x : slot.x, other = c + 1.0 - 2.0 * mod(c, 2.0);
    c = other < columns ? other : c;
    float hit = (slot.y * columns + c + 1.0) * each;
    vec2 px = floor(in1) - vec2(1.0, 1.0);
    if (now < hit) {
      if (all(greaterThanEqual(px, vec2(0))) && all(lessThan(px, vec2(8)))) {
        int kind = int(mod(rows - 1.0 - slot.y, 3.0)), bit = (7 - int(px.y)) * 4 + int(px.x < 4.0 ? px.x : 7.0 - px.x);
        float on = float((LOOK[(kind * 2 + int(mod(jerk, 2.0))) * 2] >> uint(bit)) & 1u);
        sum = mix(sum, shiftHue(uColor, float(kind) * 0.17), on);
      }
    } else if (now - hit < 0.28) {
      vec2 d = in1 - vec2(5.0, 5.0);
      float r = length(d), out1 = 2.0 + (now - hit) * 14.0;
      sum += vec3(1.0, 0.95, 0.75) * step(abs(r - out1), 1.0) * step(0.35, abs(sin(atan(d.y, d.x) * 4.0)));
    }
  }
  // The ship goes under its next target, stops, and fires.
  float shot = floor(now / each), u = fract(now / each);
  vec2 goal = vec2(0.0), aim = vec2(0.0);
  for (int i = 0; i < 2; i++) {
    float n = max(shot - 1.0 + float(i), 0.0), row = floor(n / columns), c = mod(n, columns), other = c + 1.0 - 2.0 * mod(c, 2.0);
    c = other < columns ? other : c;
    c = mod(row, 2.0) > 0.5 ? columns - 1.0 - c : c;
    float when = (n + 1.0) * each, j2 = floor(when * 2.4 - 0.001), t2 = mod(j2 + free, 4.0 * free);
    float x2 = (wide - columns * 11.0) * 0.5 - 2.0 * (abs(t2 - 2.0 * free) - free) + c * 11.0 + 5.0;
    float y2 = room.y - 5.0 - 3.0 * min(floor((j2 + free) / (2.0 * free)), 5.0) - (rows - row) * 11.0 + 2.0;
    if (i == 0) aim = vec2(x2, y2); else goal = vec2(x2, y2);
  }
  float ship = floor(mix(aim.x, goal.x, smoothstep(0.0, 0.4, u))) + 0.5;
  vec2 d = vec2(abs(dot1.x - ship), dot1.y - 2.0);
  float hull = d.y > 0.0 && ((d.y < 2.0 && d.x < 6.0) || (d.y < 4.0 && d.x < 5.0) || (d.y < 5.0 && d.x < 2.0) || (d.y < 7.0 && d.x < 1.0)) ? 1.0 : 0.0;
  sum = mix(sum, mix(uColor, vec3(1.0), 0.65), hull);
  if (shot < all1 && u > 0.4) {
    float y = mix(9.0, goal.y, (u - 0.4) / 0.6);
    sum = mix(sum, vec3(1.0), step(abs(dot1.x - ship), 0.6) * step(abs(dot1.y - y), 2.5));
  }
  // What they throw back.
  for (int i = 0; i < 2; i++) {
    float k = float(i), b = now * 0.55 + k * 0.5, n = floor(b), x = floor(hash(vec2(n, k + wave)) * (wide - 16.0)) + 8.5;
    vec2 e = vec2(dot1.x - x - (mod(floor(dot1.y * 0.5) + floor(t * 8.0), 2.0) * 2.0 - 1.0) * 0.8, dot1.y - mix(room.y * 0.45, -6.0, fract(b)));
    sum = mix(sum, shiftHue(vec3(1.0, 0.3, 0.25), k * 0.08), step(abs(e.x), 0.8) * step(abs(e.y), 3.5));
  }
  // Coarse pixels, with a hair between them.
  vec2 edge1 = abs(fract(q) - 0.5);
  return sum * mix(1.0, 0.55, smoothstep(0.38, 0.5, max(edge1.x, edge1.y)));`,

  snake: `
  // It follows a walk that comes past every cell once, so it never bites itself.
  vec2 f, s;
  int id = walkedBoard(uv, f, s);
  if (id < 0) return vec3(0.0);
  float all1 = uBoards[id].w, seed = float(id);
  vec2 cell = min(floor(f), uBoards[id].xy - 1.0), g = (f - cell - 0.5) * s;
  float step1 = stepAt(id, cell);
  // An apple about every eleven steps. After enough of them it blinks and starts over.
  float apart = clamp(floor(all1 / 9.0), 3.0, 11.0), length1 = max(floor(all1 * 0.18), 2.0) * apart + 6.0;
  float clock = floor(t * 7.5 + hash(vec2(seed, 2.0)) * length1), round1 = floor(clock / length1), now = mod(clock, length1);
  float eaten = floor(now / apart), spot = eaten * apart + floor(hash(vec2(eaten, round1)) * (apart - 2.0));
  if (spot <= now) { eaten += 1.0; spot = eaten * apart + floor(hash(vec2(eaten, round1)) * (apart - 2.0)); }
  float body = min(4.0 + eaten * 2.5 * min(all1 / 100.0, 1.0), all1 - 1.0), start = floor(hash(vec2(round1, 5.0) + seed) * all1);
  float since = mod(now + start - step1, all1);
  vec3 sum = uColor * (mod(cell.x + cell.y, 2.0) > 0.5 ? 0.05 : 0.02);
  // A line around the whole board, whatever its shape.
  float line = 1.0;
  for (int i = 0; i < 4; i++) {
    vec2 way = i == 0 ? vec2(1, 0) : i == 1 ? vec2(-1, 0) : i == 2 ? vec2(0, 1) : vec2(0, -1);
    if (stepAt(id, cell + way) < 0.0) line = min(line, 0.5 * dot(s, abs(way)) - dot(g, way));
  }
  sum += uColor * 0.4 * (1.0 - smoothstep(0.08, 0.12, line));
  bool over = now >= length1 - min(12.0, length1 * 0.15);
  if (!over && mod(spot + start, all1) == step1) {
    vec2 a = g;
    float r = length(a * vec2(1.0, 1.08) + vec2(0.0, 0.03)), leaf = length((a - vec2(0.1, 0.36)) * vec2(1.0, 1.9));
    sum = mix(sum, vec3(1.0, 0.16, 0.14) + 0.5 * smoothstep(0.16, 0.05, length(a - vec2(-0.12, 0.1))), smoothstep(0.35, 0.31,
    r + 0.02 * sin(t * 5.0)));
    sum = mix(sum, vec3(0.3, 0.9, 0.3), smoothstep(0.15, 0.12, leaf));
  }
  if (since < body && !(over && fract(now * 0.25) < 0.5)) {
    vec2 to = (cellAt(id, step1 + 1.0) - cell) * s * 0.5, from = (cellAt(id, step1 + all1 - 1.0) - cell) * s * 0.5;
    bool head = since == 0.0, tail = since + 1.0 >= body;
    float far = length(g), thick = mix(0.38, 0.25, since / body);
    if (!head) far = min(far, length(g - to * clamp(dot(g, to) / dot(to, to), 0.0, 1.0)));
    if (!tail) far = min(far, length(g - from * clamp(dot(g, from) / dot(from, from), 0.0, 1.0)));
    if (head) thick = 0.43;
    float skin = smoothstep(thick, thick - 0.04, far), stripe = mod(step1, 2.0) > 0.5 ? 1.0 : 0.72;
    vec3 tone = mix(uColor, shiftHue(uColor, 0.16), since / body) * stripe;
    tone = mix(tone, vec3(1.0), 0.35 * smoothstep(0.14, 0.02, far));
    if (head) {
      vec2 way = normalize(to), side = vec2(-way.y, way.x), e = vec2(dot(g, way) - 0.1, abs(dot(g, side)) - 0.17);
      tone = mix(mix(uColor, vec3(1.0), 0.2), vec3(1.0), smoothstep(0.13, 0.1, length(e)));
      tone = mix(tone, vec3(0.02), smoothstep(0.075, 0.05, length(e - vec2(0.04, 0.0))));
    }
    sum = mix(sum, tone, skin);
  }
  return sum;`,

  breaker: `
  // The ball meets one brick after the other, and the paddle is always there in time.
  vec2 room;
  int id = plainBoard(uv, p, room);
  if (id < 0) return vec3(0.0);
  float wide = room.x, part = float(id);
  vec2 q = p + 0.5 * room;
  float columns = max(4.0, round(wide / 0.15)), rows = clamp(floor(room.y * 0.4 / 0.066), 2.0, 12.0), all1 = columns * rows;
  vec2 brick = vec2(wide / columns, 0.066);
  float top = room.y - 0.07, low = top - rows * brick.y, each = max(0.52, 24.0 / all1);
  float clock = t / each + part * 9.7, length1 = min(all1, 60.0) + 3.0, now = mod(clock, length1);
  vec3 sum = vec3(0.0);
  vec2 slot = floor(vec2(q.x / brick.x, (q.y - low) / brick.y));
  if (slot.y >= 0.0 && slot.y < rows) {
    // Odd rows go from the outside in, even ones from side to side.
    float c = slot.x;
    if (mod(slot.y, 2.0) > 0.5) c = c < ceil(columns * 0.5) ? 2.0 * c : 2.0 * (columns - 1.0 - c) + 1.0;
    float gone = now - (slot.y * columns + c + 0.5);
    vec2 g = (fract(vec2(q.x / brick.x, (q.y - low) / brick.y)) - 0.5) * brick, half1 = brick * 0.5 - 0.005;
    float pop = clamp(gone * 2.2, 0.0, 1.0);
    vec3 tone = shiftHue(uColor, slot.y / max(rows, 6.0) * 0.8);
    vec2 in1 = half1 - abs(g);
    float shape = smoothstep(0.0, 0.003, min(in1.x, in1.y));
    float shine = 0.8 + 0.35 * smoothstep(0.008, 0.004, half1.y - g.y) - 0.3 * smoothstep(0.008, 0.004, half1.y + g.y);
    if (gone < 0.0) sum = tone * shine * shape;
    // It breaks into crumbs.
    else if (pop < 1.0) sum = mix(tone, vec3(1.0), 0.7 - pop * 0.7) * step(pop, hash(floor(g / 0.011) + slot * 7.0)) * shape * (1.2 - pop);
  }
  float size = 0.017;
  for (int j = 0; j < 7; j++) {
    float at = max(now - float(j) * 0.022 / each * 0.8, 0.0), k = floor(at), u = at - k;
    if (at > length1 - 2.5) break;
    vec3 x = vec3(0.0);
    float y = 0.0;
    for (int i = 0; i < 3; i++) {
      float n = clamp(k - 1.0 + float(i), 0.0, all1 - 1.0), row = floor(n / columns), c = mod(n, columns);
      if (mod(row, 2.0) > 0.5) c = mod(c, 2.0) < 0.5 ? c * 0.5 : columns - 1.0 - (c - 1.0) * 0.5;
      x[i] = (c + 0.5) * brick.x;
      if (i == 1) y = low + row * brick.y - size;
    }
    float left = mix(x.x, x.y, 0.5), right = mix(x.y, x.z, 0.5), floor1 = 0.085;
    vec2 ball = u < 0.5 ? mix(vec2(left, floor1), vec2(x.y, y), u * 2.0) : mix(vec2(x.y, y), vec2(right, floor1), u * 2.0 - 1.0);
    float far = length(q - ball), fade = 1.0 - float(j) / 7.0;
    if (j == 0) {
      sum = mix(sum, vec3(1.0), smoothstep(size, size - 0.004, far));
      sum += vec3(1.0) * 0.0004 / (far * far + 0.002);
      vec2 d = abs(q - vec2(clamp(mix(left, right, smoothstep(0.1, 0.9, u)), 0.09, wide - 0.09), 0.052)) - vec2(0.075, 0.0);
      float pad = length(vec2(max(d.x, 0.0), d.y));
      sum = mix(sum, mix(uColor, vec3(1.0), 0.75), smoothstep(0.016, 0.012, pad));
      sum += uColor * 0.0006 / (pad * pad + 0.002);
    } else sum += uColor * 0.55 * fade * smoothstep(size * fade, size * fade * 0.4, far);
  }
  return sum;`
}
