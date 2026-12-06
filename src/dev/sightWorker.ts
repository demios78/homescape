/*
 * The routine tour's sight test off the main thread: given the meshes near her and the candidate camera lines (in order
 * of preference), reports the first line no triangle crosses. Triangles count from both sides, so a camera inside
 * furniture is blocked too. Geometries arrive once and are kept; each job places them with world matrices.
 */

export interface SightJob {
  id: number
  /** Local triangles (9 floats each) of geometries not sent before */
  geos: { id: number; tris: Float32Array }[]
  /** The meshes near her: 17 floats each, the geometry id and the world matrix (column major) */
  meshes: Float32Array
  /** Lines from a camera spot to her head, 6 floats each (ax, ay, az, bx, by, bz), best first */
  lines: Float32Array
  /** The last meters before her head that are ignored (she is there) */
  near: number
}

export interface SightResult {
  id: number
  /** Index of the first clear line, -1 when none is */
  clear: number
}

const EPS = 1e-7

/** Whether the segment from o along unit d for length len crosses triangle k (Moller-Trumbore, both faces) */
function crosses(t: Float32Array, k: number, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, len: number) {
  const i = k * 9
  const e1x = t[i + 3] - t[i], e1y = t[i + 4] - t[i + 1], e1z = t[i + 5] - t[i + 2]
  const e2x = t[i + 6] - t[i], e2y = t[i + 7] - t[i + 1], e2z = t[i + 8] - t[i + 2]
  const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x
  const det = e1x * px + e1y * py + e1z * pz
  if (det > -EPS && det < EPS) return false
  const inv = 1 / det
  const sx = ox - t[i], sy = oy - t[i + 1], sz = oz - t[i + 2]
  const u = (sx * px + sy * py + sz * pz) * inv
  if (u < 0 || u > 1) return false
  const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x
  const v = (dx * qx + dy * qy + dz * qz) * inv
  if (v < 0 || u + v > 1) return false
  const s = (e2x * qx + e2y * qy + e2z * qz) * inv
  return s > 0 && s < len
}

const local = new Map<number, Float32Array>()
let world = new Float32Array(0)

/** The job's meshes as world triangles */
function place(meshes: Float32Array) {
  let count = 0
  for (let m = 0; m < meshes.length; m += 17) count += local.get(meshes[m])?.length ?? 0
  if (world.length < count) world = new Float32Array(count)
  let w = 0
  for (let m = 0; m < meshes.length; m += 17) {
    const t = local.get(meshes[m])
    if (!t) continue
    const e = meshes.subarray(m + 1, m + 17)
    for (let k = 0; k < t.length; k += 3) {
      const x = t[k], y = t[k + 1], z = t[k + 2]
      world[w++] = e[0] * x + e[4] * y + e[8] * z + e[12]
      world[w++] = e[1] * x + e[5] * y + e[9] * z + e[13]
      world[w++] = e[2] * x + e[6] * y + e[10] * z + e[14]
    }
  }
  return world.subarray(0, count)
}

function run(job: SightJob): number {
  for (const g of job.geos) local.set(g.id, g.tris)
  const { lines, near } = job
  const tris = place(job.meshes)
  const n = tris.length / 9
  // each triangle's bounds, for a cheap reject before the exact test
  const box = new Float32Array(n * 6)
  for (let k = 0; k < n; k++) {
    const i = k * 9
    box[k * 6] = Math.min(tris[i], tris[i + 3], tris[i + 6])
    box[k * 6 + 1] = Math.min(tris[i + 1], tris[i + 4], tris[i + 7])
    box[k * 6 + 2] = Math.min(tris[i + 2], tris[i + 5], tris[i + 8])
    box[k * 6 + 3] = Math.max(tris[i], tris[i + 3], tris[i + 6])
    box[k * 6 + 4] = Math.max(tris[i + 1], tris[i + 4], tris[i + 7])
    box[k * 6 + 5] = Math.max(tris[i + 2], tris[i + 5], tris[i + 8])
  }
  for (let l = 0; l < lines.length / 6; l++) {
    const ax = lines[l * 6], ay = lines[l * 6 + 1], az = lines[l * 6 + 2]
    const full = Math.hypot(lines[l * 6 + 3] - ax, lines[l * 6 + 4] - ay, lines[l * 6 + 5] - az)
    if (full <= near) return l
    const dx = (lines[l * 6 + 3] - ax) / full, dy = (lines[l * 6 + 4] - ay) / full, dz = (lines[l * 6 + 5] - az) / full
    const len = full - near
    const bx = ax + dx * len, by = ay + dy * len, bz = az + dz * len
    const x0 = Math.min(ax, bx), y0 = Math.min(ay, by), z0 = Math.min(az, bz)
    const x1 = Math.max(ax, bx), y1 = Math.max(ay, by), z1 = Math.max(az, bz)
    let blocked = false
    for (let k = 0; k < n && !blocked; k++) {
      const b = k * 6
      if (box[b] > x1 || box[b + 3] < x0 || box[b + 1] > y1 || box[b + 4] < y0 || box[b + 2] > z1 || box[b + 5] < z0) continue
      blocked = crosses(tris, k, ax, ay, az, dx, dy, dz, len)
    }
    if (!blocked) return l
  }
  return -1
}

self.onmessage = (e: MessageEvent<SightJob>) => {
  const result: SightResult = { id: e.data.id, clear: run(e.data) }
  ;(self as unknown as Worker).postMessage(result)
}
