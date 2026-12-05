import * as THREE from 'three'

/*
 * Clothes for the base character (scene/BaseHuman.tsx), all generated from her body in its bind (T) pose:
 * - shells: the body's own triangles inside a region (a signed distance like field, positive inside), offset along the
 *   normals and sharing the body's skin weights, so they bend with her; hems are pulled onto the region's edge so they
 *   run straight; the gap between the breasts is bridged (and loose tops hang straight down from the bust);
 * - tubes: rings fitted around her cross sections (both legs inside one ring), for the towel and the gown's skirt,
 *   skinned to the hips and, lower down, partly to the thighs.
 * Body triangles well inside an opaque garment are hidden (no skin poking through when a joint bends).
 */

export type Outfit = 'crop' | 'hoodie' | 'gown' | 'sundress' | 'henley' | 'lbd' | 'houndstooth' | 'knit' | 'chemise' | 'nightgown' | 'pajamas' | 'redCorset' | 'faire' | 'cottonCorset' | 'bustier' | 'underbust' | 'reindeer' | 'romper' | 'paisleyHalter' | 'offShoulder' | 'bohoSet' | 'camiShorts'
export const OUTFITS: Outfit[] = ['crop', 'hoodie', 'gown', 'sundress', 'henley', 'lbd', 'houndstooth', 'knit', 'chemise', 'nightgown', 'pajamas', 'redCorset', 'faire', 'cottonCorset', 'bustier', 'underbust', 'reindeer', 'romper', 'paisleyHalter', 'offShoulder', 'bohoSet', 'camiShorts']
/** What she changes into for the night (a different one each night) */
export const SLEEPWEAR: Outfit[] = ['chemise', 'nightgown', 'pajamas']
/** Outfits that come off in one piece over the head (no trousers or skirt pushed down) */
export const ONE_PIECE: Outfit[] = ['gown', 'sundress', 'lbd', 'chemise', 'nightgown', 'romper', 'paisleyHalter']

type V = THREE.Vector3
const clamp01 = (x: number) => Math.max(0, Math.min(1, x))
const ss = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

export interface BodyRig {
  /** Bind pose body: positions, normals, skinIndex, skinWeight, index */
  geo: THREE.BufferGeometry
  skeleton: THREE.Skeleton
  bindMatrix: THREE.Matrix4
}

/** A garment: its mesh, its bind positions, how it comes off (rolled up over the head or pushed down to the feet) */
export interface Garment {
  mesh: THREE.SkinnedMesh
  rest: Float32Array
  off: 'up' | 'down'
  /** Rest heights between which it is rolled */
  lo: number
  hi: number
  /** Body triangles it hides while worn */
  covers: number[]
  /** A shell from the body (its sleeves stay on the arms while it rolls); else a tube (gathers in as it rises) */
  shell: boolean
}

function material(rough: number, map?: THREE.Texture) {
  return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, side: THREE.DoubleSide, map: map ?? null })
}

function skinned(geo: THREE.BufferGeometry, mat: THREE.Material, rig: BodyRig) {
  const m = new THREE.SkinnedMesh(geo, mat)
  m.castShadow = true
  m.frustumCulled = false
  m.bind(rig.skeleton, rig.bindMatrix)
  return m
}

/* ---------- the front of the chest (to bridge the cleavage) ---------- */

const frontCache = new WeakMap<THREE.BufferGeometry, Float32Array>()
const F0 = 1.12
const FSTEP = 0.005
/** Highest z of the chest per 5 mm of height (|x| < 11 cm), from 1.12 m up */
function chestFront(geo: THREE.BufferGeometry) {
  let t = frontCache.get(geo)
  if (t) return t
  t = new Float32Array(60).fill(-1)
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    if (Math.abs(x) > 0.11 || y < F0 || y > F0 + 59 * FSTEP) continue
    const k = Math.round((y - F0) / FSTEP)
    t[k] = Math.max(t[k], pos.getZ(i))
  }
  for (let k = 1; k < 60; k++) if (t[k] < 0) t[k] = t[k - 1]
  frontCache.set(geo, t)
  return t
}
const frontAt = (t: Float32Array, y: number) => t[Math.max(0, Math.min(59, Math.round((y - F0) / FSTEP)))]
/** The bust's peak: height and z */
function bust(t: Float32Array) {
  let k = 0
  for (let i = 0; i < 60; i++) if (F0 + i * FSTEP < 1.33 && t[i] > t[k]) k = i
  return { y: F0 + k * FSTEP, z: t[k] }
}

/* ---------- shells ---------- */

interface ShellSpec {
  /** Positive inside the garment (meters, roughly the distance to its edge) */
  field: (p: V) => number
  offset: (p: V) => number
  color: (p: V) => string
  rough?: number
  /** Fabric spans the cleavage; 'drape' also hangs straight down from the bust */
  bridge?: false | 'fit' | 'drape'
  off: Garment['off']
  lo: number
  hi: number
  opaque?: boolean
  /** A fabric texture, projected from the front (uv = x, y times uvScale) and tinted by the vertex color */
  map?: THREE.Texture
  uvScale?: number
  /** Last reshaping of each vertex after the offset (a shoe's pointed toe) */
  shape?: (p: V) => void
  metal?: number
}

function shell(rig: BodyRig, spec: ShellSpec): Garment {
  const { geo } = rig
  const pos = geo.attributes.position
  const nrm = geo.attributes.normal
  const idx = geo.index!.array
  const n = pos.count
  const p = new THREE.Vector3()
  const f = new Float32Array(n)
  for (let i = 0; i < n; i++) f[i] = spec.field(p.fromBufferAttribute(pos, i))
  const tris: number[] = []
  const covers: number[] = []
  for (let t = 0; t < idx.length; t += 3) {
    const a = f[idx[t]]
    const b = f[idx[t + 1]]
    const c = f[idx[t + 2]]
    if (a > 0 || b > 0 || c > 0) tris.push(idx[t], idx[t + 1], idx[t + 2])
    if (spec.opaque !== false && a > 0.006 && b > 0.006 && c > 0.006) covers.push(t / 3)
  }
  const map = new Int32Array(n).fill(-1)
  const used: number[] = []
  for (const v of tris) if (map[v] < 0) map[v] = used.push(v) - 1
  const front = chestFront(geo)
  const top = bust(front)
  const P = new Float32Array(used.length * 3)
  const C = new Float32Array(used.length * 3)
  const UV = new Float32Array(used.length * 2)
  const SI = new Uint16Array(used.length * 4)
  const SW = new Float32Array(used.length * 4)
  const col = new THREE.Color()
  const e = 0.002
  const g = new THREE.Vector3()
  const nv = new THREE.Vector3()
  used.forEach((v, k) => {
    p.fromBufferAttribute(pos, v)
    nv.fromBufferAttribute(nrm, v)
    const off = spec.offset(p)
    // outside vertices of edge triangles slide onto the edge (two Newton steps on the field)
    for (let it = 0; it < 2; it++) {
      const fv = spec.field(p)
      if (fv >= 0) break
      g.set(
        spec.field(p.clone().setX(p.x + e)) - spec.field(p.clone().setX(p.x - e)),
        spec.field(p.clone().setY(p.y + e)) - spec.field(p.clone().setY(p.y - e)),
        spec.field(p.clone().setZ(p.z + e)) - spec.field(p.clone().setZ(p.z - e)),
      ).divideScalar(2 * e)
      const g2 = g.lengthSq()
      if (g2 < 1e-6) break
      p.addScaledVector(g, -fv / g2)
    }
    p.addScaledVector(nv, off)
    // fabric spans the navel
    if (p.z > 0.05 && Math.abs(p.x) < 0.035 && p.y > 1.07 && p.y < 1.15) p.z = Math.max(p.z, 0.13 + off - 6 * p.x * p.x)
    if (spec.bridge && p.z > 0.02 && Math.abs(p.x) < 0.12 && p.y > 1.14 && p.y < 1.36) {
      let z = frontAt(front, p.y) + off - 5.5 * p.x * p.x
      if (spec.bridge === 'drape' && p.y < top.y) z = Math.max(z, top.z + off - 0.15 * (top.y - p.y) - 5.5 * p.x * p.x)
      p.z = Math.max(p.z, z)
    }
    spec.shape?.(p)
    P.set([p.x, p.y, p.z], k * 3)
    UV.set([p.x * (spec.uvScale ?? 1), p.y * (spec.uvScale ?? 1)], k * 2)
    col.set(spec.color(p))
    C.set([col.r, col.g, col.b], k * 3)
    for (let j = 0; j < 4; j++) {
      SI[k * 4 + j] = geo.attributes.skinIndex.getComponent(v, j)
      SW[k * 4 + j] = geo.attributes.skinWeight.getComponent(v, j)
    }
  })
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
  out.setAttribute('color', new THREE.Float32BufferAttribute(C, 3))
  out.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2))
  out.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4))
  out.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4))
  out.setIndex(tris.map((v) => map[v]))
  out.computeVertexNormals()
  const mat = material(spec.rough ?? 0.8, spec.map)
  if (spec.metal) mat.metalness = spec.metal
  const mesh = skinned(out, mat, rig)
  return { mesh, rest: P.slice(), off: spec.off, lo: spec.lo, hi: spec.hi, covers, shell: true }
}

/* ---------- tubes (towel, skirt) ---------- */

const ANG = 180
/** Radius of her outline per angle (0 = front, +z) around (0, zc) at height y: arms left out, gaps filled */
export function outline(geo: THREE.BufferGeometry, y: number) {
  // the exact cross section: where triangle edges cross the height y (arms out in the bind pose are left out)
  const pos = geo.attributes.position
  const idx = geo.index!.array
  const pts: [number, number][] = []
  const at = (v: number) => [pos.getX(v), pos.getY(v), pos.getZ(v)]
  for (let t = 0; t < idx.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const [ax, ay, az] = at(idx[t + k])
      const [bx, by, bz] = at(idx[t + ((k + 1) % 3)])
      if ((ay - y) * (by - y) > 0 || ay === by) continue
      const u = (y - ay) / (by - ay)
      const px = ax + (bx - ax) * u
      if (Math.abs(px) > 0.13 && y > 1.2) continue
      pts.push([px, az + (bz - az) * u])
    }
  }
  let z0 = Infinity
  let z1 = -Infinity
  for (const [, z] of pts) {
    z0 = Math.min(z0, z)
    z1 = Math.max(z1, z)
  }
  const zc = pts.length ? (z0 + z1) / 2 : 0
  // convex hull (monotone chain): a wrap spans the gap between the legs and the hollows of the back
  const hull = convexHull(pts)
  const r = new Float32Array(ANG)
  for (let k = 0; k < ANG; k++) {
    const a = (k / ANG) * Math.PI * 2
    const dx = Math.sin(a)
    const dz = Math.cos(a)
    let best = 0
    for (let h = 0; h < hull.length; h++) {
      const [ax, az] = hull[h]
      const [bx, bz] = hull[(h + 1) % hull.length]
      // ray from (0, zc) along (dx, dz) against the edge
      const ex = bx - ax
      const ez = bz - az
      const den = dx * ez - dz * ex
      if (Math.abs(den) < 1e-9) continue
      const t = (ax * ez - (az - zc) * ex) / den
      const u = (ax * dz - (az - zc) * dx) / den
      if (t > 0 && u >= -1e-6 && u <= 1 + 1e-6) best = Math.max(best, t)
    }
    r[k] = best
  }
  return { zc, r }
}

function convexHull(pts: [number, number][]) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  if (p.length < 3) return p
  const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const lo: [number, number][] = []
  for (const q of p) {
    while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop()
    lo.push(q)
  }
  const up: [number, number][] = []
  for (let i = p.length - 1; i >= 0; i--) {
    while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p[i]) <= 0) up.pop()
    up.push(p[i])
  }
  return lo.slice(0, -1).concat(up.slice(0, -1))
}

/** Bone index in BaseHuman's skeleton order */
const BONE = { hips: 0, spine: 1, chest: 2, thighN: 5, kneeN: 6, thighP: 11, kneeP: 12 }

/** Skin weights of a tube vertex: chest, spine and hips by height; below the hips partly the thigh (and knee) on its side */
function tubeWeights(x: number, y: number, z: number, legs: number, back = 0.6): [number, number][] {
  const w = new Map<number, number>()
  const add = (b: number, v: number) => v > 0 && w.set(b, (w.get(b) ?? 0) + v)
  const up = ss(1.18, 1.26, y)
  const mid = ss(1.02, 1.1, y) * (1 - up)
  let low = 1 - up - mid
  add(BONE.chest, up)
  add(BONE.spine, mid)
  const leg = low * legs * ss(0.97, 0.75, y) * (z > 0 ? 1 : back)
  low -= leg
  add(BONE.hips, low)
  const right = ss(0.04, -0.04, x)
  const knee = leg * 0.45 * ss(0.55, 0.25, y)
  add(BONE.thighN, (leg - knee) * right)
  add(BONE.thighP, (leg - knee) * (1 - right))
  add(BONE.kneeN, knee * right)
  add(BONE.kneeP, knee * (1 - right))
  return [...w].sort((a, b) => b[1] - a[1]).slice(0, 4)
}

export interface Tube {
  mesh: THREE.SkinnedMesh
  rows: number
  cols: number
  /** Ring radius per row and angle, center z per row, row heights */
  r: Float32Array[]
  zc: number[]
  ys: number[]
  /** Extra radius per row (fold, flare) */
  grow: number[]
}

function tubeMesh(rig: BodyRig, ys: number[], margin: (y: number, k: number, r: number) => number, color: (y: number, a: number) => string, legs: number, mat: THREE.Material, cols = 96, back = 0.6) {
  const rings = ys.map((y) => outline(rig.geo, y))
  const rows = ys.length
  const P = new Float32Array(rows * (cols + 1) * 3)
  const C = new Float32Array(rows * (cols + 1) * 3)
  const UV = new Float32Array(rows * (cols + 1) * 2)
  const SI = new Uint16Array(rows * (cols + 1) * 4)
  const SW = new Float32Array(rows * (cols + 1) * 4)
  const col = new THREE.Color()
  const r: Float32Array[] = []
  rings.forEach((ring, j) => {
    const rr = new Float32Array(ANG)
    for (let k = 0; k < ANG; k++) rr[k] = ring.r[k] + margin(ys[j], k, ring.r[k])
    r.push(rr)
    for (let c = 0; c <= cols; c++) {
      const a = (c / cols) * Math.PI * 2
      const rad = rr[Math.round((c / cols) * ANG) % ANG]
      const x = Math.sin(a) * rad
      const z = ring.zc + Math.cos(a) * rad
      const v = j * (cols + 1) + c
      P.set([x, ys[j], z], v * 3)
      col.set(color(ys[j], a))
      C.set([col.r, col.g, col.b], v * 3)
      UV.set([(c / cols) * 6, (j / rows) * 2], v * 2)
      tubeWeights(x, ys[j], z, legs, back).forEach(([b, wt], q) => {
        SI[v * 4 + q] = b
        SW[v * 4 + q] = wt
      })
    }
  })
  const I: number[] = []
  for (let j = 0; j < rows - 1; j++) {
    for (let c = 0; c < cols; c++) {
      const a = j * (cols + 1) + c
      const b = a + cols + 1
      I.push(a, b, a + 1, a + 1, b, b + 1)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2))
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4))
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4))
  geo.setIndex(I)
  geo.computeVertexNormals()
  const mesh = skinned(geo, mat, rig)
  return { mesh, rows, cols, r, zc: rings.map((g) => g.zc), ys, grow: ys.map(() => 0) }
}

/* ---------- the towel ---------- */

function terryTexture() {
  const N = 128
  const d = new Uint8Array(N * N * 4)
  let seed = 11
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < N * N; i++) {
    const v = 205 + rnd() * 50
    d.set([v, v, v, 255], i * 4)
  }
  const t = new THREE.DataTexture(d, N, N)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(4, 6)
  t.colorSpace = THREE.SRGBColorSpace
  t.needsUpdate = true
  return t
}
let terry: THREE.Texture | null = null

const TOWEL_TOP = 1.31
const TOWEL_BOTTOM = 0.74
/** A bath towel wrapped under the arms down to mid thigh, the end tucked in at the front of the chest */
export function towel(rig: BodyRig): Tube {
  const ys: number[] = []
  for (let j = 0; j <= 16; j++) ys.push(TOWEL_TOP - (j / 16) * (TOWEL_TOP - TOWEL_BOTTOM))
  const front = chestFront(rig.geo)
  const top = bust(front)
  terry ??= terryTexture()
  const tube = tubeMesh(
    rig,
    ys,
    // a folded band at the top; below the bust the front falls almost straight down (see hangFront)
    (y) => 0.012 + (y > TOWEL_TOP - 0.035 ? 0.004 : 0) + 0.035 * ss(0.95, TOWEL_BOTTOM, y),
    (y) => (y > TOWEL_TOP - 0.035 ? '#e6ded2' : '#f2ece3'),
    0.85,
    material(0.95, terry),
  )
  hangFront(tube, top.y, 0.1)
  tube.mesh.castShadow = true
  return tube
}

/** Below height `from`, the front half of a tube falls from the ring above it (slope: inward per meter of drop) */
function hangFront(t: Tube, from: number, slope: number) {
  const j0 = t.ys.findIndex((y) => y < from)
  if (j0 < 1) return
  for (let j = j0; j < t.rows; j++) {
    for (let k = 0; k < ANG; k++) {
      const a = (k / ANG) * Math.PI * 2
      const f = Math.max(0, Math.cos(a))
      const want = t.r[j - 1][k] - slope * (t.ys[j - 1] - t.ys[j])
      t.r[j][k] = Math.max(t.r[j][k], t.r[j][k] + (want - t.r[j][k]) * f)
    }
  }
}

/**
 * Wraps the towel: 0 is folded at her back (nothing shows), 1 goes all the way round and overlaps at the front.
 * The open ends close in toward the back; the overlapping end sits a little further out.
 */
export function wrapTowel(t: Tube, cover: number) {
  const pos = t.mesh.geometry.attributes.position as THREE.BufferAttribute
  const reach = cover * (Math.PI + 0.22)
  for (let j = 0; j < t.rows; j++) {
    for (let c = 0; c <= t.cols; c++) {
      let a = (c / t.cols) * Math.PI * 2
      // angle from the back, signed
      let d = a - Math.PI
      if (Math.abs(d) > reach) d = Math.sign(d) * reach
      // past the front the right end overlaps the left one, outside it
      const over = Math.max(0, Math.abs(d) - Math.PI + 0.22)
      a = Math.PI + d
      const k = Math.round(((a / (Math.PI * 2)) * ANG + ANG * 2) % ANG)
      const rad = t.r[j][k] + (d > 0 ? over * 0.03 : 0)
      pos.setXYZ(j * (t.cols + 1) + c, Math.sin(a) * rad, t.ys[j], t.zc[j] + Math.cos(a) * rad)
    }
  }
  pos.needsUpdate = true
  t.mesh.geometry.computeVertexNormals()
  t.mesh.visible = cover > 0.02
}

/* ---------- outfits ---------- */

const sideNeck = (p: V, front: number, back: number, shoulder: number) =>
  (p.z > 0 ? front + (shoulder - front) * ss(0.03, 0.085, Math.abs(p.x)) : back + (shoulder - back) * ss(0.05, 0.085, Math.abs(p.x))) - p.y

export interface Dressed {
  garments: Garment[]
  /** Extra meshes that go with the garments (the gown's skirt) */
  skirt?: Tube
  /** High heels matching the outfit (none with nightwear): taken off first, put on last */
  shoes?: Shoes
}

/* ---------- high heels ---------- */

/** Pumps, pumps with an ankle strap, ankle booties (block heel); fluffy slippers with her nightwear (open heel, a soft wedge) */
type ShoeStyle = 'pump' | 'strap' | 'bootie' | 'slipper'
export interface Shoes {
  meshes: THREE.SkinnedMesh[]
  /** Body triangles hidden while they are on */
  covers: number[]
}
/** The heels for each day outfit, in a color that goes with it (her feet are modeled arched, as if in heels) */
const SHOES: Partial<Record<Outfit, { style: ShoeStyle; color: string; sole?: string }>> = {
  crop: { style: 'pump', color: '#dcb3a6' },
  hoodie: { style: 'strap', color: '#ece9e4' },
  gown: { style: 'pump', color: '#141216' },
  sundress: { style: 'strap', color: '#b98d62' },
  henley: { style: 'strap', color: '#e9dfca' },
  lbd: { style: 'pump', color: '#111113', sole: '#8e1420' },
  houndstooth: { style: 'bootie', color: '#3b2a22' },
  knit: { style: 'pump', color: '#9c7148' },
  redCorset: { style: 'pump', color: '#9c1220', sole: '#16110f' },
  faire: { style: 'bootie', color: '#3a271c' },
  cottonCorset: { style: 'strap', color: '#f0ede7' },
  bustier: { style: 'pump', color: '#d4bd9c' },
  underbust: { style: 'strap', color: '#121012', sole: '#8e1420' },
  chemise: { style: 'slipper', color: '#d9a3ad', sole: '#efe3e1' },
  nightgown: { style: 'slipper', color: '#efe7dc', sole: '#d9cfc2' },
  pajamas: { style: 'slipper', color: '#b7a3d3', sole: '#ece7f2' },
  reindeer: { style: 'bootie', color: '#8a1520' },
  romper: { style: 'strap', color: '#c9a27c' },
  paisleyHalter: { style: 'pump', color: '#e6c6a8' },
  offShoulder: { style: 'strap', color: '#dde84a' },
  bohoSet: { style: 'strap', color: '#d6a98a' },
  camiShorts: { style: 'strap', color: '#c08a5c' },
}
/** Foot bones in BaseHuman's skeleton order (right x < 0, left) */
const FOOT_BONE = [7, 13]
/** Where the heel of her (arched) foot is lowest: the top of the stiletto (|x|, y, z) */
const HEEL_AT = { x: 0.05, y: 0.071, z: -0.086 }

/** Top line of a pump's sides by z: a heel counter at the back, low under the ankle bone, rising over the toes */
function pumpTop(z: number) {
  return 0.088 - 0.04 * ss(-0.07, -0.03, z) + 0.024 * ss(-0.02, 0.026, z) + 0.15 * ss(0.03, 0.05, z)
}

/**
 * The toe box: each cross section in front of the ball of the foot is set onto an ellipse (keeping the vertex's angle
 * around it), so the toes do not show through; it narrows to a point ahead of her toes, the sole flat on the floor.
 */
function toeBox(p: V, round = false) {
  const t = ss(0.015, 0.045, p.z)
  if (!t) return
  const s = Math.sign(p.x) || 1
  // stretched forward to a point a little ahead of the toes (the tip at about 13.5 cm); a slipper's toe is round and plump
  const z = p.z + (round ? 0.012 : 0.028) * ss(0.05, 0.11, p.z)
  const u = ss(0.03, round ? 0.125 : 0.14, z)
  const w = round ? 0.043 * Math.sqrt(1 - u * u) + 0.002 : 0.038 * (1 - u) ** 0.8 + 0.003
  const h = round ? 0.036 * Math.sqrt(1 - u ** 3) + 0.004 : 0.031 * (1 - u) ** 1.2 + 0.004
  const mid = s * (0.048 - 0.01 * u)
  const a = Math.atan2((p.y - h) / h, (Math.abs(p.x) - Math.abs(mid)) / w)
  const ex = Math.abs(mid) + Math.cos(a) * w
  const ey = h + Math.sin(a) * h
  p.x = s * (Math.abs(p.x) + (ex - Math.abs(p.x)) * t)
  p.y = p.y + (Math.max(ey, 0.001) - p.y) * t
  p.z = p.z + (z - p.z) * t
}

function shoes(rig: BodyRig, outfit: Outfit): Shoes | undefined {
  const spec = SHOES[outfit]
  if (!spec) return undefined
  const { style, color } = spec
  const sole = spec.sole ?? '#1d1918'
  const field = (p: V) => {
    if (style === 'bootie') return 0.165 - p.y
    // an open heel mule: the toes and the front of the foot up the instep
    if (style === 'slipper') return Math.min(0.112 - p.y, p.z + 0.028)
    const pump = Math.min(0.125 - p.y, pumpTop(p.z) - p.y)
    // the ankle strap: a band around the ankle above the heel counter
    return style === 'strap' ? Math.max(pump, Math.min(0.006 - Math.abs(p.y - 0.117), 0.15 - p.y)) : pump
  }
  const body = shell(rig, {
    field,
    offset: (p) => (style === 'slipper' ? (p.y < 0.012 ? 0.009 : 0.008) : p.y < 0.012 ? 0.003 : 0.0035),
    color: (p) => (p.y < (style === 'slipper' ? 0.0 : 0.004) ? sole : color),
    rough: style === 'slipper' ? 0.97 : style === 'bootie' ? 0.55 : 0.28,
    off: 'down',
    lo: 0,
    hi: 0.17,
    shape: (p) => toeBox(p, style === 'slipper'),
  })
  // the heels: a stiletto (block heel on booties) from under the heel cup to the floor, tilted slightly forward
  const meshes = [body.mesh]
  const top = style === 'slipper' ? 0.03 : style === 'bootie' ? 0.017 : 0.011
  const bottom = style === 'slipper' ? 0.034 : style === 'bootie' ? 0.013 : 0.0042
  const mat = material(style === 'slipper' ? 0.97 : 0.3)
  for (const i of [0, 1]) {
    const s = i ? 1 : -1
    const g = new THREE.CylinderGeometry(top, bottom, HEEL_AT.y + 0.004, 12, 3).toNonIndexed()
    const pos = g.attributes.position
    const C = new Float32Array(pos.count * 3)
    const col = new THREE.Color()
    for (let k = 0; k < pos.count; k++) {
      const y = pos.getY(k) + (HEEL_AT.y + 0.004) / 2
      // rear heel lean: the bottom sits further forward; a dark cap at the tip
      pos.setXYZ(k, s * HEEL_AT.x + pos.getX(k), y, HEEL_AT.z + pos.getZ(k) + 0.012 * (1 - y / HEEL_AT.y))
      // a slipper's wedge is its soft sole color; heels have a dark tip
      col.set(style === 'slipper' ? sole : y < 0.006 ? '#1d1918' : color)
      C.set([col.r, col.g, col.b], k * 3)
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3))
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Array.from({ length: pos.count * 4 }, (_, j) => (j % 4 ? 0 : FOOT_BONE[i])), 4))
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: pos.count * 4 }, (_, j) => (j % 4 ? 0 : 1)), 4))
    g.computeVertexNormals()
    meshes.push(skinned(g, mat, rig))
  }
  return { meshes, covers: body.covers }
}

/** Crop top (short sleeves, scoop neck, cropped below the bust) and high waisted jeans */
function crop(rig: BodyRig): Dressed {
  const top = shell(rig, {
    field: (p) => Math.min(p.y - 1.185, sideNeck(p, 1.355, 1.405, 1.46), 0.27 - Math.abs(p.x)),
    offset: () => 0.004,
    color: (p) => (Math.abs(p.x) > 0.25 || p.y < 1.2 ? '#d9cfe0' : '#ebe4f0'),
    bridge: 'fit',
    off: 'up',
    lo: 1.18,
    hi: 1.47,
    rough: 0.85,
  })
  const jeans = shell(rig, {
    field: (p) => Math.min((p.z > 0 ? 1.06 : 1.075) - p.y, p.y - 0.1, Math.abs(p.x) < 0.2 ? 1 : -1),
    offset: (p) => 0.005 + 0.003 * ss(0.3, 0.12, p.y),
    color: (p) => (p.y > 1.035 ? '#33507a' : p.y < 0.125 ? '#3a5a88' : Math.abs(p.x) > 0.1 && p.y > 0.95 ? '#3b5c8c' : '#41639a'),
    off: 'down',
    lo: 0.08,
    hi: 1.08,
    rough: 0.92,
  })
  return { garments: [top, jeans] }
}

/** Loose hoodie (hood down, kangaroo pocket, ribbed cuffs and hem) and gray sweatpants with cuffed ankles */
function hoodie(rig: BodyRig): Dressed {
  const body = shell(rig, {
    field: (p) => Math.min(p.y - 0.965, sideNeck(p, 1.395, 1.425, 1.47), 0.598 - Math.abs(p.x)),
    offset: (p) => (Math.abs(p.x) > 0.57 ? 0.007 : p.y < 1.0 ? 0.01 : 0.013),
    color: (p) => {
      const ax = Math.abs(p.x)
      if (ax > 0.57 || p.y < 1.0) return '#66788f'
      if (p.z > 0.04 && p.y > 0.95 && p.y < 1.07 && ax < 0.1 - (p.y - 0.95) * 0.25) return ax > 0.085 - (p.y - 0.95) * 0.25 || p.y > 1.06 ? '#5e7086' : '#71839b'
      return '#7488a1'
    },
    bridge: 'drape',
    off: 'up',
    lo: 0.965,
    hi: 1.47,
    rough: 0.95,
  })
  const hood = shell(rig, {
    field: (p) => Math.min(1.5 - p.y, p.y - 1.33, 0.115 - Math.abs(p.x), 0.015 - p.z),
    offset: (p) => 0.02 + 0.028 * ss(1.33, 1.42, p.y) * ss(0.115, 0.04, Math.abs(p.x)),
    color: () => '#6c7f97',
    off: 'up',
    lo: 1.33,
    hi: 1.5,
    rough: 0.95,
    opaque: false,
  })
  const pants = shell(rig, {
    field: (p) => Math.min((p.z > 0 ? 1.03 : 1.05) - p.y, p.y - 0.085, Math.abs(p.x) < 0.2 ? 1 : -1),
    offset: (p) => (p.y < 0.13 ? 0.008 : p.y > 1.0 ? 0.008 : 0.014),
    color: (p) => (p.y < 0.13 || p.y > 1.0 ? '#888b94' : '#9a9da6'),
    off: 'down',
    lo: 0.08,
    hi: 1.05,
    rough: 0.97,
  })
  return { garments: [body, hood, pants] }
}

/** Gothic gown: a fitted velvet bodice with a V neck and long sleeves flaring to the wrist, a sash, a floor length skirt */
function gown(rig: BodyRig): Dressed {
  const bodice = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      // a deep plunge to below the bust, narrow at the bottom
      const neck = p.z > 0 ? 1.165 + 2.3 * ax : 1.405
      return Math.min(p.y - 0.98, Math.min(neck, 1.47) - p.y + (ax > 0.085 ? 0.2 : 0), 0.61 - ax)
    },
    offset: (p) => {
      const ax = Math.abs(p.x)
      // the sleeve widens toward the wrist, most on its underside (it hangs)
      return 0.005 + 0.05 * ss(0.4, 0.61, ax) * (0.35 + 0.65 * ss(1.345, 1.31, p.y))
    },
    color: (p) => (p.y > 1.04 && p.y < 1.1 ? '#4c0d1b' : Math.abs(p.x) > 0.59 ? '#2a1d2e' : '#171219'),
    bridge: 'fit',
    off: 'up',
    lo: 0.98,
    hi: 1.47,
    rough: 0.6,
  })
  const ys: number[] = []
  for (let j = 0; j <= 18; j++) ys.push(1.06 - (j / 18) * 1.045)
  const hip = outline(rig.geo, 0.9)
  const skirt = tubeMesh(
    rig,
    ys,
    // fitted at the waist, past the hips it flares out to the floor
    (y, k, r) => 0.008 + Math.max(0, hip.r[k] + (0.9 - y) * 0.3 - r) * ss(0.95, 0.85, y),
    (y) => (y < 0.05 ? '#2a1d2e' : '#151017'),
    1,
    material(0.6),
    112,
  )
  // the floor length skirt hides the legs: leave them out (the thighs swung through the back of the skirt while walking)
  return { garments: [bodice, skirtGarment(skirt, 'up', 0, 1.08, legCovers(rig, -1, 0.99))], skirt }
}

/** Body triangles of the legs and hips between two heights (hidden under a skirt) */
function legCovers(rig: BodyRig, lo: number, hi: number) {
  const covers: number[] = []
  const bp = rig.geo.attributes.position
  const bi = rig.geo.index!.array
  for (let t = 0; t < bi.length; t += 3) {
    let ok = true
    for (let k = 0; k < 3; k++) {
      const v = bi[t + k]
      if (bp.getY(v) > hi || bp.getY(v) < lo || Math.abs(bp.getX(v)) > 0.22) ok = false
    }
    if (ok) covers.push(t / 3)
  }
  return covers
}

function skirtGarment(t: Tube, off: Garment['off'], lo: number, hi: number, covers: number[]): Garment {
  return { mesh: t.mesh, rest: (t.mesh.geometry.attributes.position.array as Float32Array).slice(), off, lo, hi, covers, shell: false }
}

/** Rows of a tube from `top` down to `bottom` */
const rowsDown = (top: number, bottom: number, n: number) => Array.from({ length: n + 1 }, (_, j) => top - (j / n) * (top - bottom))
let houndstoothTex: THREE.Texture | null = null
/** Brown and dark houndstooth: an 8 px repeat of checks with the four pointed teeth */
function houndstooth() {
  if (houndstoothTex) return houndstoothTex
  const N = 32
  const d = new Uint8Array(N * N * 4)
  const dark = [70, 52, 40]
  const light = [196, 178, 152]
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const a = i % 8
      const b = j % 8
      // a check, and diagonal teeth running out of it into the light square
      let on = a < 4 === b < 4 ? a < 4 : false
      if (a >= 4 && b < 4 && a - 4 === 3 - b) on = true
      if (a < 4 && b >= 4 && b - 4 === 3 - a) on = true
      if (a >= 4 && b >= 4 && (a + b) % 8 === 7) on = true
      const c = on ? dark : light
      d.set([c[0], c[1], c[2], 255], (j * N + i) * 4)
    }
  }
  const t = new THREE.DataTexture(d, N, N)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.colorSpace = THREE.SRGBColorSpace
  t.needsUpdate = true
  houndstoothTex = t
  return t
}

/** A small tiled texture drawn per pixel (prints that vertex colors smear at the body's mesh density) */
function tile(n: number, px: (i: number, j: number) => [number, number, number]) {
  const d = new Uint8Array(n * n * 4)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) d.set([...px(i, j), 255], (j * n + i) * 4)
  const t = new THREE.DataTexture(d, n, n)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.colorSpace = THREE.SRGBColorSpace
  t.needsUpdate = true
  return t
}
let floralTex: THREE.Texture | null = null
/** Cream ditsy print: small blue and orange five petal flowers with green leaves */
function floral() {
  if (floralTex) return floralTex
  const N = 64
  const flowers = [
    [10, 12, [111, 143, 181]],
    [42, 8, [217, 154, 90]],
    [26, 34, [111, 143, 181]],
    [54, 40, [111, 143, 181]],
    [8, 52, [217, 154, 90]],
    [38, 56, [160, 130, 190]],
  ] as const
  floralTex = tile(N, (i, j) => {
    for (const [fx, fy, c] of flowers) {
      // wrapped distance, petals as a five lobed radius
      const dx = ((i - fx + N * 1.5) % N) - N / 2
      const dy = ((j - fy + N * 1.5) % N) - N / 2
      const r = Math.hypot(dx, dy)
      const a = Math.atan2(dy, dx)
      if (r < 1.2) return [236, 196, 90]
      if (r < 3.2 + 1.3 * Math.cos(a * 5)) return [c[0], c[1], c[2]]
      if (Math.abs(dx - 4) < 1 && dy > 2 && dy < 6) return [122, 150, 106]
    }
    return [236, 228, 214]
  })
  return floralTex
}
let pinTex: THREE.Texture | null = null
/** Olive taupe suiting with a fine light pinstripe (one stripe per tile) */
function pinstripe() {
  pinTex ??= tile(16, (i) => (i < 2 ? [150, 146, 124] : [108, 104, 86]))
  return pinTex
}

/** Thin straps over the shoulders (centered at |x| = at, half width w), down to the top edge of the garment */
const strap = (p: V, at: number, w: number) => Math.min(w - Math.abs(Math.abs(p.x) - at), 0.2 - Math.abs(p.x), 1.49 - p.y)

/** Green linen midi sundress: spaghetti straps, a sweetheart bustier bodice with cup seams, a pleated A-line skirt to mid calf */
function sundress(rig: BodyRig): Dressed {
  const green = '#3f5e45'
  const bodice = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      // sweetheart: a dip between the cups, highest over them, lower again under the arms; straight across the back
      const top = p.z > 0 ? 1.248 + 0.042 * ss(0, 0.055, ax) - 0.03 * ss(0.075, 0.15, ax) : 1.25
      return Math.max(Math.min(p.y - 1.0, top - p.y, 0.19 - ax), Math.min(strap(p, 0.08, 0.013), p.y - 1.2))
    },
    offset: () => 0.005,
    color: (p) => {
      const ax = Math.abs(p.x)
      // princess seams and the line under the cups
      if (p.z > 0 && p.y > 1.1 && p.y < 1.23 && Math.abs(ax - 0.06) < 0.004) return '#344e39'
      if (p.z > 0 && ax < 0.11 && Math.abs(p.y - (1.19 + 1.4 * (ax - 0.055) ** 2)) < 0.004) return '#344e39'
      return p.y < 1.06 ? '#3a5740' : green
    },
    bridge: 'fit',
    off: 'up',
    lo: 1.0,
    hi: 1.47,
    rough: 0.9,
  })
  const hip = outline(rig.geo, 0.88)
  const skirt = tubeMesh(
    rig,
    rowsDown(1.07, 0.3, 16),
    // pleated at the waist, an A-line flare below the hips
    (y, k, r) => 0.008 + 0.006 * Math.abs(Math.sin((k / ANG) * Math.PI * 16)) * ss(1.04, 0.9, y) + Math.max(0, hip.r[k] + (0.88 - y) * 0.2 - r) * ss(0.97, 0.86, y),
    (_y, a) => (Math.sin(a * 16) > 0.6 ? '#3a5840' : green),
    1,
    material(0.9),
    112,
  )
  return { garments: [bodice, skirtGarment(skirt, 'up', 0.3, 1.08, legCovers(rig, 0.34, 0.99))], skirt }
}

/** Sage ribbed henley tank (scoop neck, a button placket, wide straps) tucked into loose floral high waisted shorts */
function henley(rig: BodyRig): Dressed {
  const tank = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      // wide straps: the armhole cuts in above 1.3 m
      const arm = p.y > 1.29 ? 0.125 - ax : 0.19 - ax
      return Math.min(p.y - 1.0, sideNeck(p, 1.33, 1.41, 1.46), arm)
    },
    offset: () => 0.004,
    color: (p) => {
      const ax = Math.abs(p.x)
      // the placket and its buttons
      if (p.z > 0.05 && ax < 0.012 && p.y > 1.25) {
        const b = [1.265, 1.29, 1.315].some((y) => Math.hypot(p.x, p.y - y) < 0.0055)
        return b ? '#ece6d8' : '#93ab99'
      }
      return Math.sin(p.x * 520) > 0.3 ? '#93ab99' : '#9eb7a4'
    },
    bridge: 'fit',
    off: 'up',
    lo: 1.0,
    hi: 1.47,
    rough: 0.92,
  })
  const shorts = shell(rig, {
    field: (p) => Math.min(1.075 - p.y, p.y - 0.66, Math.abs(p.x) < 0.2 ? 1 : -1),
    // loose wide legs
    offset: (p) => 0.009 + 0.024 * ss(0.86, 0.68, p.y),
    // the smocked elastic waistband, the print below it
    color: (p) => (p.y > 1.045 ? (Math.sin(p.x * 900) > 0 ? '#e6ddd0' : '#f6efe4') : '#ffffff'),
    off: 'down',
    lo: 0.64,
    hi: 1.08,
    rough: 0.9,
    map: floral(),
    uvScale: 12,
  })
  return { garments: [tank, shorts] }
}

/** Little black dress: a ribbed bodycon mini with a square neck and tank straps edged in a scalloped trim */
function lbd(rig: BodyRig): Dressed {
  const rib = (p: V) => (Math.sin(p.x * 480) > 0.2 ? '#151518' : '#1d1d22')
  const top = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      // square neck in front, higher across the back
      const body = Math.min(p.y - 0.93, (p.z > 0 ? 1.285 : 1.33) - p.y, 0.19 - ax)
      return Math.max(body, Math.min(strap(p, 0.088, 0.016), p.y - 1.2))
    },
    offset: () => 0.004,
    color: (p) => {
      const ax = Math.abs(p.x)
      // the picot trim along the neckline and the straps' edges
      const edge = (p.z > 0 && p.y > 1.277 && p.y < 1.29 && ax < 0.075) || (p.y > 1.28 && Math.abs(ax - 0.088) > 0.012 && Math.abs(ax - 0.088) < 0.016)
      return edge ? '#2c2c33' : rib(p)
    },
    bridge: 'fit',
    off: 'up',
    lo: 0.93,
    hi: 1.47,
    rough: 0.85,
  })
  // a short skirt keeps the legs drawn (hidden thighs showed through it when she sat)
  // a mini skirt follows the thighs all the way round (the back of the thigh poked through while walking)
  const back = (k: number) => 0.005 * Math.max(0, -Math.cos((k / ANG) * Math.PI * 2))
  const skirt = tubeMesh(rig, rowsDown(0.97, 0.7, 10), (y, k) => 0.008 + 0.004 * ss(0.96, 0.88, y) + back(k), (_y, a) => (Math.sin(a * 90) > 0.2 ? '#151518' : '#1d1d22'), 1, material(0.85), 112, 1)
  // only the hips are left out (the thigh showed through at the side while walking)
  return { garments: [top, skirtGarment(skirt, 'up', 0.7, 1.0, legCovers(rig, 0.76, 0.95))], skirt }
}

/** A black collared shirt with full sleeves under a houndstooth corset waist that flares into a pleated mini skirt */
function houndstoothDress(rig: BodyRig): Dressed {
  const shirt = shell(rig, {
    field: (p) => Math.min(p.y - 1.0, sideNeck(p, 1.395, 1.455, 1.475), 0.6 - Math.abs(p.x)),
    // full sleeves, gathered into the cuffs
    offset: (p) => {
      const ax = Math.abs(p.x)
      return 0.005 + 0.03 * ss(0.3, 0.45, ax) * ss(0.6, 0.53, ax)
    },
    color: (p) => {
      const ax = Math.abs(p.x)
      if (ax > 0.55) return '#202027'
      // the collar and the button placket
      if (p.y > 1.42 && ax < 0.08) return '#22222a'
      if (p.z > 0.05 && ax < 0.008 && p.y > 1.2) return [1.25, 1.31, 1.37].some((y) => Math.abs(p.y - y) < 0.006) ? '#3a3a44' : '#1a1a20'
      return '#16161b'
    },
    bridge: 'fit',
    off: 'up',
    lo: 1.0,
    hi: 1.48,
    rough: 0.7,
  })
  const tex = houndstooth()
  const corset = shell(rig, {
    field: (p) => Math.min(p.y - 0.975, (p.z > 0 ? 1.215 : 1.2) - p.y, 0.19 - Math.abs(p.x)),
    offset: () => 0.012,
    color: (p) => {
      // the flap pockets' edges at the hips
      if (Math.abs(p.x) > 0.1 && p.y < 1.0) return '#8c7a66'
      return '#ffffff'
    },
    off: 'up',
    lo: 0.97,
    hi: 1.22,
    rough: 0.9,
    map: tex,
    uvScale: 7,
  })
  const hip = outline(rig.geo, 0.9)
  const skirt = tubeMesh(
    rig,
    rowsDown(1.0, 0.72, 10),
    // box pleats flaring out from the hips
    (y, k, r) => 0.01 + 0.012 * Math.abs(Math.sin((k / ANG) * Math.PI * 12)) * ss(0.98, 0.8, y) + Math.max(0, hip.r[k] + (0.92 - y) * 0.35 - r) * ss(0.97, 0.9, y),
    () => '#ffffff',
    1,
    material(0.9, tex),
    112,
    1,
  )
  return { garments: [shirt, corset, skirtGarment(skirt, 'down', 0.7, 1.02, legCovers(rig, 0.84, 0.97))], skirt }
}

/** Oatmeal off the shoulder rib knit (a wide fold over band, long fitted sleeves, tortoiseshell buttons) and wide olive pinstripe trousers */
function knit(rig: BodyRig): Dressed {
  const sweater = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      // straight across below the shoulders; the sleeves go all the way round from the upper arm out
      const band = ax > 0.215 ? 0.05 : 1.37 - p.y
      return Math.min(p.y - 1.0, band, 0.6 - ax)
    },
    offset: (p) => {
      const ax = Math.abs(p.x)
      // the fold over band stands out from the body
      return ax < 0.215 && p.y > 1.3 ? 0.016 : 0.006
    },
    color: (p) => {
      const ax = Math.abs(p.x)
      if (p.z > 0.05 && ax < 0.03 && [1.06, 1.12, 1.18, 1.24].some((y) => Math.hypot(p.x - 0.012, p.y - y) < 0.009)) return '#6b4428'
      if (ax < 0.215 && p.y > 1.3) return Math.sin(p.x * 420) > 0 ? '#d3cbbd' : '#ddd6c9'
      if (ax > 0.57) return '#cfc7b8'
      return Math.sin(p.x * 420) > 0 ? '#cdc5b6' : '#d9d2c4'
    },
    bridge: 'fit',
    off: 'up',
    lo: 1.0,
    hi: 1.4,
    rough: 0.97,
  })
  const trousers = shell(rig, {
    field: (p) => Math.min((p.z > 0 ? 1.07 : 1.085) - p.y, p.y - 0.045, Math.abs(p.x) < 0.2 ? 1 : -1),
    // wide legs, falling straight from the hips
    offset: (p) => 0.008 + 0.034 * ss(0.85, 0.2, p.y),
    color: (p) => (p.y > 1.045 ? '#c9c6bb' : '#ffffff'),
    off: 'down',
    lo: 0.04,
    hi: 1.09,
    rough: 0.9,
    map: pinstripe(),
    uvScale: 1 / 0.013,
  })
  return { garments: [sweater, trousers] }
}

let sprigTex: THREE.Texture | null = null
/** Cream pointelle with purple flowers on green stems in half dropped vertical rows */
function sprig() {
  if (sprigTex) return sprigTex
  const N = 32
  const motifs = [
    [8, 8],
    [24, 24],
  ]
  sprigTex = tile(N, (i, j) => {
    for (const [mx, my] of motifs) {
      const dx = ((i - mx + N * 1.5) % N) - N / 2
      const dy = ((j - my + N * 1.5) % N) - N / 2
      const r = Math.hypot(dx, dy + 2)
      if (r < 1) return [228, 210, 240]
      if (r < 3.2 + 0.8 * Math.cos(Math.atan2(dy + 2, dx) * 6)) return [128, 92, 176]
      if (Math.abs(dx) < 0.8 && dy > 0 && dy < 7) return [44, 128, 84]
      if (dy > 2 && dy < 5 && Math.abs(Math.abs(dx) - 2 - (dy - 2) * 0.5) < 0.9) return [60, 170, 120]
    }
    // pointelle eyelets in columns
    if (i % 16 === 0 && j % 4 === 0) return [212, 204, 196]
    return [246, 240, 236]
  })
  return sprigTex
}

/** Red satin chemise: thin straps, lace V cups over a sheer lace band, an A-line satin skirt to the upper thigh */
function chemise(rig: BodyRig): Dressed {
  const red = '#a3121f'
  const top = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      const neck = p.z > 0 ? Math.min(1.215 + 1.9 * ax, 1.3 - 0.4 * Math.max(0, ax - 0.09)) : 1.26
      return Math.max(Math.min(p.y - 0.96, neck - p.y, 0.19 - ax), Math.min(strap(p, 0.085, 0.009), p.y - 1.2))
    },
    offset: () => 0.004,
    color: (p) => {
      // lace cups (scalloped darker red), the sheer band under them, the satin below
      if (p.z > 0 && p.y > 1.2) return Math.sin(p.x * 260) * Math.sin(p.y * 260) > 0.25 ? '#6e0a14' : '#86101b'
      if (p.z > 0 && p.y > 1.165) return '#b4505a'
      return red
    },
    bridge: 'fit',
    off: 'up',
    lo: 0.96,
    hi: 1.47,
    rough: 0.35,
  })
  const hip = outline(rig.geo, 0.9)
  const skirt = tubeMesh(
    rig,
    rowsDown(1.0, 0.72, 10),
    (y, k, r) => 0.009 + Math.max(0, hip.r[k] + (0.92 - y) * 0.28 - r) * ss(0.97, 0.9, y),
    () => red,
    1,
    material(0.35),
    112,
    1,
  )
  return { garments: [top, skirtGarment(skirt, 'up', 0.72, 1.02, legCovers(rig, 0.78, 0.95))], skirt }
}

/** Long ivory cotton nightgown: spaghetti straps, a V neck edged in pink lace, a loose skirt falling to the ankles */
function nightgown(rig: BodyRig): Dressed {
  const ivory = '#f3ece0'
  const top = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      const neck = p.z > 0 ? Math.min(1.19 + 2.1 * ax, 1.3) : 1.27
      return Math.max(Math.min(p.y - 0.98, neck - p.y, 0.19 - ax), Math.min(strap(p, 0.082, 0.008), p.y - 1.2))
    },
    offset: () => 0.006,
    color: (p) => {
      const ax = Math.abs(p.x)
      // the pink lace trim along the V
      if (p.z > 0 && p.y > 1.15 && p.y < 1.3 && Math.min(1.19 + 2.1 * ax, 1.3) - p.y < 0.014) return Math.sin(p.x * 300 + p.y * 300) > 0 ? '#e3a2b4' : '#efbfcc'
      return ivory
    },
    bridge: 'drape',
    off: 'up',
    lo: 0.98,
    hi: 1.47,
    rough: 0.92,
  })
  const hip = outline(rig.geo, 0.9)
  const skirt = tubeMesh(
    rig,
    rowsDown(1.03, 0.12, 18),
    // loose from the waist, softly flaring to the ankles
    (y, k, r) => 0.014 + 0.006 * Math.abs(Math.sin((k / ANG) * Math.PI * 9)) * ss(0.9, 0.3, y) + Math.max(0, hip.r[k] + (0.9 - y) * 0.16 - r) * ss(0.98, 0.86, y),
    (y) => (y < 0.15 ? '#e9e0d1' : ivory),
    1,
    material(0.92),
    112,
  )
  return { garments: [top, skirtGarment(skirt, 'up', 0.12, 1.05, legCovers(rig, 0.16, 0.99))], skirt }
}

/** Pajamas: a pointelle tank (scoop neck, picot trim) and loose short shorts in a purple sprig print */
function pajamas(rig: BodyRig): Dressed {
  const tex = sprig()
  const tank = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      const arm = p.y > 1.28 ? 0.13 - ax : 0.19 - ax
      return Math.min(p.y - 0.99, sideNeck(p, 1.31, 1.39, 1.46), arm)
    },
    offset: (p) => (p.y < 1.15 ? 0.012 : 0.006),
    // the picot trim at the scoop neck
    color: (p) => (p.z > 0 && sideNeck(p, 1.31, 1.39, 1.46) < 0.01 ? '#efe4c9' : '#ffffff'),
    bridge: 'drape',
    off: 'up',
    lo: 0.99,
    hi: 1.47,
    rough: 0.95,
    map: tex,
    uvScale: 16,
  })
  const shorts = shell(rig, {
    field: (p) => Math.min(1.06 - p.y, p.y - 0.72, Math.abs(p.x) < 0.2 ? 1 : -1),
    offset: (p) => 0.01 + 0.025 * ss(0.86, 0.73, p.y),
    color: (p) => (p.y > 1.035 ? '#e8e0da' : '#ffffff'),
    off: 'down',
    lo: 0.7,
    hi: 1.07,
    rough: 0.95,
    map: tex,
    uvScale: 16,
  })
  return { garments: [tank, shorts] }
}

/* ---------- corsets ---------- */

const laceTex = new Map<string, THREE.Texture>()
type RGB = [number, number, number]
/**
 * Floral lace: roses (petal rings) and curling leaves on a fine net, over a base. `base` shows between the motifs,
 * `net` is the mesh's dots, `motif` the flowers.
 */
function lace(base: RGB, net: RGB, motif: RGB) {
  const key = [base, net, motif].join()
  const old = laceTex.get(key)
  if (old) return old
  const N = 64
  const roses = [
    [14, 16, 7],
    [46, 10, 6],
    [34, 40, 8],
    [6, 50, 5],
    [56, 52, 5],
  ] as const
  const t = tile(N, (i, j) => {
    for (const [rx, ry, R] of roses) {
      const dx = ((i - rx + N * 1.5) % N) - N / 2
      const dy = ((j - ry + N * 1.5) % N) - N / 2
      const r = Math.hypot(dx, dy)
      const a = Math.atan2(dy, dx)
      // a rose: a spiral of petal edges inside a scalloped outline
      if (r < R + 1.2 * Math.cos(a * 6)) return Math.sin(r * 1.6 - a * 2) > -0.2 ? motif : base
      // two leaves on a stem
      const lx = dx - R * 0.9
      const ly = dy + R * 0.9
      if (Math.abs(lx + ly) < 3 - Math.abs(lx - ly) * 0.35 && lx - ly > 0 && lx - ly < 9) return motif
    }
    // the stems: wavy lines across the tile
    if (Math.abs(((j + 4 * Math.sin(i * 0.2)) % 21) - 10) < 0.7) return motif
    return i % 3 === 0 && j % 3 === 0 ? net : base
  })
  laceTex.set(key, t)
  return t
}

/** Sweetheart top edge in front (a dip at the middle, highest over the cups, lower under the arms) */
const sweetheart = (ax: number, y0: number) => y0 + 0.042 * ss(0, 0.055, ax) - 0.03 * ss(0.075, 0.15, ax)
/** Boning seams of a corset: thin vertical lines at these |x| */
const boned = (p: V, xs: number[], w = 0.0035) => xs.some((x) => Math.abs(Math.abs(p.x) - x) < w)

/** Skinny or straight jeans from the waist (front, back) to the ankles; `light` washes, `rips` at the thighs and knees */
function jeans(rig: BodyRig, front: number, back: number, o: { light: boolean; rips: boolean; straight: boolean }) {
  const [band, hem, leg, side] = o.light ? ['#6f8fb8', '#86a5cb', '#8eadd2', '#7f9ec6'] : ['#33507a', '#3a5a88', '#41639a', '#3b5c8c']
  return shell(rig, {
    field: (p) => Math.min((p.z > 0 ? front : back) - p.y, p.y - 0.1, Math.abs(p.x) < 0.2 ? 1 : -1),
    offset: (p) => 0.005 + (o.straight ? 0.012 * ss(0.75, 0.25, p.y) : 0.002 * ss(0.3, 0.12, p.y)),
    color: (p) => {
      // frayed rips: pale threads across the front of a thigh and a knee
      if (o.rips && p.z > 0.02) {
        const rip = (y: number, x: number, w: number) => Math.abs(p.y - y) < w && Math.abs(Math.abs(p.x) - x) < 0.035 && Math.sin(p.y * 900) > -0.3
        if ((p.x > 0 && rip(0.78, 0.09, 0.016)) || (p.x < 0 && rip(0.5, 0.085, 0.012)) || (p.x < 0 && rip(0.7, 0.1, 0.008))) return '#e9e4da'
      }
      if (p.y > front - 0.025) return band
      if (p.y < 0.125) return hem
      // faded wash down the front of the thighs
      if (o.light && p.z > 0.03 && p.y > 0.6 && p.y < 0.9) return '#9bb8da'
      return Math.abs(p.x) > 0.1 && p.y > 0.95 ? side : leg
    },
    off: 'down',
    lo: 0.08,
    hi: front + 0.02,
    rough: 0.92,
  })
}

/** Red satin overbust corset under black floral lace: a halter neck, a sweetheart top and hip hem edged in black lace; light ripped skinny jeans */
function redCorset(rig: BodyRig): Dressed {
  const corset = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      // the lace hem scallops below the hips
      const hem = 0.935 - 0.012 * Math.abs(Math.sin(p.x * 70))
      const top = p.z > 0 ? sweetheart(ax, 1.25) : 1.235
      const body = Math.min(p.y - hem, top - p.y, 0.19 - ax)
      // the halter: from the cups up the chest to a band round the neck
      const at = 0.075 - 0.04 * ss(1.27, 1.45, p.y)
      const halter = p.z > 0 ? Math.min(0.014 - Math.abs(ax - at), p.y - 1.25, 1.475 - p.y) : -1
      const collar = Math.min(0.012 - Math.abs(p.y - 1.455), 0.075 - ax)
      return Math.max(body, halter, collar)
    },
    offset: (p) => (p.y > 1.27 ? 0.004 : 0.008),
    color: (p) => {
      const ax = Math.abs(p.x)
      const top = p.z > 0 ? sweetheart(ax, 1.25) : 1.235
      // black lace: the edging, the halter and its band, the hem; the busk down the front
      if (p.y > 1.26 || top - p.y < 0.008 || p.y < 0.955) return Math.sin(p.x * 500) * Math.sin(p.y * 500) > 0.1 ? '#0d0b0c' : '#2a1215'
      if (p.z > 0.05 && ax < 0.004) return '#140c0e'
      if (boned(p, [0.055, 0.115, 0.165], 0.003)) return '#c8b4b4'
      return '#ffffff'
    },
    bridge: 'fit',
    off: 'up',
    lo: 0.92,
    hi: 1.48,
    rough: 0.45,
    map: lace([150, 18, 32], [120, 14, 26], [18, 10, 12]),
    uvScale: 9,
  })
  return { garments: [corset, jeans(rig, 1.0, 1.02, { light: true, rips: true, straight: false })] }
}

/**
 * A faire look: a white off the shoulder peasant blouse with puffed elbow sleeves and ruffled cuffs, a black lace overbust
 * corset with ruffled edges and a ribbon bow, a tiered rust maxi skirt
 */
function faire(rig: BodyRig): Dressed {
  const blouse = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      // straight across below the shoulders (gathered on elastic); the sleeves go round the arm to the elbow
      const band = ax > 0.215 ? 0.05 : 1.385 - p.y
      return Math.min(p.y - 1.0, band, 0.43 - ax)
    },
    offset: (p) => {
      const ax = Math.abs(p.x)
      // the sleeves puff out, gathered at a band above the ruffled cuff
      const puff = 0.03 * Math.sin(Math.PI * clamp01((ax - 0.22) / 0.17))
      const cuff = 0.02 * ss(0.39, 0.43, ax)
      return 0.006 + (ax > 0.2 ? Math.max(puff, cuff) : p.y > 1.35 ? 0.012 : 0)
    },
    color: (p) => {
      const ax = Math.abs(p.x)
      // gathers at the neckline and the cuffs
      if ((ax < 0.215 && p.y > 1.35) || ax > 0.39) return Math.sin(p.x * 700) > 0 ? '#e9e5dc' : '#f7f4ee'
      return '#f4f1ea'
    },
    bridge: 'drape',
    off: 'up',
    lo: 1.0,
    hi: 1.4,
    rough: 0.92,
  })
  const corset = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      const top = p.z > 0 ? sweetheart(ax, 1.245) : 1.23
      return Math.min(p.y - 0.97, top - p.y, 0.19 - ax)
    },
    offset: () => 0.016,
    color: (p) => {
      const ax = Math.abs(p.x)
      const top = p.z > 0 ? sweetheart(ax, 1.245) : 1.23
      // the ruffled edges, the bow and its tails, the boning
      if (top - p.y < 0.01 || p.y < 0.985) return Math.sin(p.x * 600) > 0 ? '#0b0b0d' : '#1d1d21'
      if (p.z > 0.05 && ax < 0.03 && p.y > 1.21 && Math.abs(ax - 0.5 * (1.25 - p.y)) < 0.008) return '#050506'
      if (p.z > 0.05 && Math.abs(p.x - 0.007) < 0.004 && p.y > 1.1 && p.y < 1.22) return '#050506'
      if (boned(p, [0.035, 0.085, 0.14], 0.003)) return '#141416'
      return '#ffffff'
    },
    bridge: 'drape',
    off: 'up',
    lo: 0.96,
    hi: 1.26,
    rough: 0.6,
    map: lace([54, 46, 44], [150, 128, 112], [10, 10, 12]),
    uvScale: 9,
  })
  const hip = outline(rig.geo, 0.9)
  // three tiers, each gathered fuller than the one above
  const tier = (y: number) => (y > 0.68 ? 0 : y > 0.36 ? 1 : 2)
  const skirt = tubeMesh(
    rig,
    rowsDown(0.99, 0.04, 20),
    (y, k, r) =>
      0.01 +
      0.012 * tier(y) +
      0.005 * Math.abs(Math.sin((k / ANG) * Math.PI * (14 + 8 * tier(y)))) * ss(0.97, 0.9, y) +
      Math.max(0, hip.r[k] + (0.9 - y) * 0.13 - r) * ss(0.97, 0.86, y),
    (y, a) => (Math.abs(y - 0.68) < 0.012 || Math.abs(y - 0.36) < 0.012 ? '#6e4127' : Math.sin(a * 22) > 0.5 ? '#80502f' : '#8c5934'),
    1,
    material(0.95),
    112,
  )
  return { garments: [blouse, corset, skirtGarment(skirt, 'down', 0.04, 1.0, legCovers(rig, -1, 0.97))], skirt }
}

/** White cotton corset top: sweetheart cups, wide straps with ribbon ties, boning seams, a ruffled peplum; mid blue straight jeans */
function cottonCorset(rig: BodyRig): Dressed {
  const corset = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      const top = p.z > 0 ? sweetheart(ax, 1.25) : 1.25
      // the ribbon ties hang from the strap's front down over the cup
      const tie = p.z > 0.04 ? Math.min(0.004 - Math.abs(ax - 0.112), p.y - 1.19, 1.33 - p.y) : -1
      return Math.max(Math.min(p.y - 0.98, top - p.y, 0.19 - ax), Math.min(strap(p, 0.1, 0.018), p.y - 1.2), tie)
    },
    offset: (p) => (Math.abs(p.x) > 0.105 && Math.abs(p.x) < 0.12 && p.z > 0.04 && p.y < 1.33 && p.y > 1.19 ? 0.014 : 0.009),
    color: (p) => {
      const ax = Math.abs(p.x)
      if (p.z > 0.04 && ax > 0.105 && ax < 0.12 && p.y > 1.19 && p.y < 1.33) return '#d2cdc2'
      if (p.y < 1.24 && boned(p, [0.004, 0.05, 0.1, 0.15], 0.004)) return '#cfc9bc'
      // the seam under the cups
      if (p.z > 0 && ax < 0.13 && Math.abs(p.y - (1.19 + 1.4 * (ax - 0.055) ** 2)) < 0.003) return '#d9d5cd'
      return p.y > 1.255 ? '#f3f1ec' : '#f7f6f2'
    },
    bridge: 'fit',
    off: 'up',
    lo: 0.98,
    hi: 1.47,
    rough: 0.75,
  })
  const hip = outline(rig.geo, 0.95)
  // the peplum flares out from the waist and ripples
  const peplum = tubeMesh(
    rig,
    rowsDown(1.03, 0.9, 7),
    (y, k, r) => 0.014 + (1.03 - y) * 0.32 * (0.75 + 0.25 * Math.sin((k / ANG) * Math.PI * 14)) + Math.max(0, hip.r[k] - r) * ss(1.0, 0.96, y),
    (y, a) => (y < 0.91 ? '#e6e3dc' : Math.sin(a * 14) > 0.4 ? '#eeebe4' : '#f6f4ef'),
    1,
    material(0.75),
    112,
    1,
  )
  return { garments: [corset, skirtGarment(peplum, 'up', 0.9, 1.04, []), jeans(rig, 1.0, 1.02, { light: false, rips: false, straight: true })], skirt: peplum }
}

/** White bustier: gathered sweetheart cups edged in lace, thin straps, a ribbon bow, lace inserts and pintucks, a pointed hem; beige trousers */
function bustier(rig: BodyRig): Dressed {
  const lacy = (p: V) => (Math.sin(p.x * 900) * Math.sin(p.y * 700) > 0.1 ? '#cfc6b4' : '#ebe5d8')
  const top = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      const top = p.z > 0 ? sweetheart(ax, 1.255) : 1.25
      // a pointed V hem in front
      const hem = p.z > 0 ? 0.985 - 0.06 * ss(0.16, 0, ax) : 0.99
      return Math.max(Math.min(p.y - hem, top - p.y, 0.19 - ax), Math.min(strap(p, 0.08, 0.012), p.y - 1.2))
    },
    // over the trousers' waistband at the pointed hem
    offset: (p) => (p.y < 1.07 ? 0.005 + 0.009 * ss(1.07, 1.03, p.y) : 0.005) + (p.y > 1.19 && p.z > 0 ? 0.004 * Math.abs(Math.sin(p.x * 160)) : 0),
    color: (p) => {
      const ax = Math.abs(p.x)
      const top = p.z > 0 ? sweetheart(ax, 1.255) : 1.25
      if (top - p.y < 0.01) return lacy(p)
      // the bow and its two long tails down the front
      const bow = Math.abs(p.y - 1.215) < 0.009 - 0.5 * Math.abs(p.x) + 0.25 * Math.abs(p.x) && Math.abs(p.x) < 0.02
      if (p.z > 0.05 && bow) return '#c9bfac'
      if (p.z > 0.05 && p.y > 1.06 && p.y < 1.21 && Math.abs(Math.abs(p.x) - 0.006 - (1.21 - p.y) * 0.05) < 0.003) return '#c9bfac'
      // gathered cups
      if (p.z > 0 && p.y > 1.19) return Math.sin(p.x * 260) > 0 ? '#f1eee8' : '#fbfaf7'
      // lace insert panels and pintucks between them
      if (p.z > 0 && (Math.abs(ax - 0.045) < 0.01 || Math.abs(ax - 0.135) < 0.01)) return lacy(p)
      if (p.z > 0 && ax > 0.06 && ax < 0.12 && Math.sin(p.x * 1300) > 0.6) return '#ddd7cb'
      return '#f7f5f0'
    },
    bridge: 'fit',
    off: 'up',
    lo: 0.92,
    hi: 1.47,
    rough: 0.8,
  })
  const trousers = shell(rig, {
    field: (p) => Math.min((p.z > 0 ? 1.04 : 1.06) - p.y, p.y - 0.05, Math.abs(p.x) < 0.2 ? 1 : -1),
    offset: (p) => 0.008 + 0.028 * ss(0.85, 0.2, p.y),
    color: (p) => (p.y > 1.01 ? '#cdb998' : p.z > 0.05 && Math.abs(Math.abs(p.x) - 0.085) < 0.003 && p.y < 0.95 ? '#c8b393' : '#d6c3a4'),
    off: 'down',
    lo: 0.04,
    hi: 1.07,
    rough: 0.9,
  })
  return { garments: [top, trousers] }
}

/** A short black tube top over a red lace underbust corset with satin boning and a steel busk; slim black trousers */
function underbust(rig: BodyRig): Dressed {
  const tube = shell(rig, {
    field: (p) => Math.min(p.y - 1.17, (p.z > 0 ? 1.3 : 1.27) - p.y, 0.19 - Math.abs(p.x)),
    offset: () => 0.005,
    color: (p) => (p.y > 1.29 || p.y < 1.18 ? '#1a1a1e' : Math.sin(p.y * 600) > 0.6 ? '#1c1c21' : '#232329'),
    bridge: 'fit',
    off: 'up',
    lo: 1.16,
    hi: 1.31,
    rough: 0.7,
  })
  const corset = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      // curved up under each cup, a notch at the busk; straight round the back
      const top = p.z > 0 ? 1.19 - 0.012 * ss(0.02, 0, ax) - 0.02 * ss(0.12, 0.17, ax) : 1.17
      return Math.min(p.y - 0.925, top - p.y, 0.19 - ax)
    },
    offset: () => 0.011,
    color: (p) => {
      const ax = Math.abs(p.x)
      // the steel busk's studs, satin binding at the edges, satin boning strips
      if (p.z > 0.05 && ax < 0.006 && [0.97, 1.02, 1.07, 1.12].some((y) => Math.abs(p.y - y) < 0.006)) return '#9aa0a8'
      if (p.z > 0.05 && ax < 0.008) return '#c0182b'
      if (p.y < 0.94 || p.y > 1.155) return '#c0182b'
      if (boned(p, [0.03, 0.075, 0.12, 0.16], 0.005)) return '#c71a2e'
      return '#ffffff'
    },
    off: 'up',
    lo: 0.92,
    hi: 1.2,
    rough: 0.5,
    map: lace([168, 104, 98], [150, 60, 64], [190, 22, 40]),
    uvScale: 9,
  })
  const trousers = shell(rig, {
    field: (p) => Math.min((p.z > 0 ? 0.985 : 1.0) - p.y, p.y - 0.06, Math.abs(p.x) < 0.2 ? 1 : -1),
    offset: (p) => 0.006 + 0.008 * ss(0.6, 0.2, p.y),
    color: (p) => (p.z > 0.05 && Math.abs(Math.abs(p.x) - 0.085) < 0.003 && p.y < 0.9 ? '#1f1f24' : '#18181c'),
    off: 'down',
    lo: 0.05,
    hi: 1.0,
    rough: 0.75,
  })
  return { garments: [tube, corset, trousers] }
}

/** Trim that bends with her like the skin beneath it: each vertex takes the skin weights of the nearest body vertex at least `below` lower (a hem riding on the legs) */
function followBody(rig: BodyRig, geo0: THREE.BufferGeometry, color: (p: V, k: number) => string, rough: number, metal: number, off: Garment['off'], lo: number, hi: number, below: (p: V) => number = () => 0): Garment {
  const g = geo0.index ? geo0.toNonIndexed() : geo0
  const pos = g.attributes.position
  const bp = rig.geo.attributes.position
  const bi = rig.geo.attributes.skinIndex
  const bw = rig.geo.attributes.skinWeight
  // body vertices near the trim's heights
  let y0 = Infinity
  let y1 = -Infinity
  for (let k = 0; k < pos.count; k++) {
    y0 = Math.min(y0, pos.getY(k))
    y1 = Math.max(y1, pos.getY(k))
  }
  const near: number[] = []
  for (let i = 0; i < bp.count; i++) if (bp.getY(i) > y0 - 0.15 && bp.getY(i) < y1 + 0.04) near.push(i)
  const P = new Float32Array(pos.count * 3)
  const C = new Float32Array(pos.count * 3)
  const SI = new Uint16Array(pos.count * 4)
  const SW = new Float32Array(pos.count * 4)
  const col = new THREE.Color()
  const v = new THREE.Vector3()
  for (let k = 0; k < pos.count; k++) {
    v.fromBufferAttribute(pos, k)
    let best = near[0]
    const drop = below(v)
    let bd = Infinity
    for (const i of near) {
      if (bp.getY(i) > v.y - drop) continue
      const d = (bp.getX(i) - v.x) ** 2 + (bp.getY(i) - v.y) ** 2 + (bp.getZ(i) - v.z) ** 2
      if (d < bd) {
        bd = d
        best = i
      }
    }
    P.set([v.x, v.y, v.z], k * 3)
    col.set(color(v, k))
    C.set([col.r, col.g, col.b], k * 3)
    for (let j = 0; j < 4; j++) {
      SI[k * 4 + j] = bi.getComponent(best, j)
      SW[k * 4 + j] = bw.getComponent(best, j)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3))
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4))
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4))
  geo.computeVertexNormals()
  const mat = material(rough)
  mat.metalness = metal
  return { mesh: skinned(geo, mat, rig), rest: P.slice(), off, lo, hi, covers: [], shell: true }
}

/* ---------- the reindeer sweater ---------- */

let cableTex: THREE.Texture | null = null
/** Red cable knit: a rope cable between purl ribs, repeating across */
function cable() {
  if (cableTex) return cableTex
  const N = 32
  cableTex = tile(N, (i, j) => {
    const w = Math.sin((j / N) * Math.PI * 2)
    const a = Math.abs(i - 16 - 5 * w)
    const b = Math.abs(i - 16 + 5 * w)
    // the strand in front at each crossing is lit, the one behind shaded
    const front = w > 0 ? a : b
    const back = w > 0 ? b : a
    if (front < 2.6) return front < 1.2 ? [196, 52, 56] : [170, 38, 44]
    if (back < 2.6) return [120, 22, 28]
    if (i < 3 || i > 29) return j % 4 < 2 ? [126, 24, 30] : [142, 28, 34]
    return (i + j) % 3 ? [150, 30, 36] : [138, 26, 32]
  })
  return cableTex
}
let glitterTex: THREE.Texture | null = null
/** Gold glitter: a warm gold with scattered bright and dark sequin flecks */
function glitter() {
  if (glitterTex) return glitterTex
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  glitterTex = tile(32, () => {
    const r = rnd()
    if (r > 0.86) return [255, 238, 176]
    if (r < 0.14) return [128, 96, 40]
    const k = 0.85 + rnd() * 0.25
    return [Math.min(255, 206 * k), Math.min(255, 168 * k), Math.min(255, 86 * k)]
  })
  return glitterTex
}

/** Rigid bits stuck onto a garment (pompoms, tinsel, eyes, felt antlers), each part weighted fully to one bone */
function trims(rig: BodyRig, parts: { geo: THREE.BufferGeometry; color: (p: V, k: number) => string; bone: number }[], off: Garment['off'], lo: number, hi: number, rough: number, metal = 0): Garment {
  const P: number[] = []
  const C: number[] = []
  const SI: number[] = []
  const SW: number[] = []
  const col = new THREE.Color()
  const v = new THREE.Vector3()
  for (const part of parts) {
    const g = part.geo.index ? part.geo.toNonIndexed() : part.geo
    const pos = g.attributes.position
    for (let k = 0; k < pos.count; k++) {
      v.fromBufferAttribute(pos, k)
      P.push(v.x, v.y, v.z)
      col.set(part.color(v, k))
      C.push(col.r, col.g, col.b)
      SI.push(part.bone, 0, 0, 0)
      SW.push(1, 0, 0, 0)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3))
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4))
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4))
  geo.computeVertexNormals()
  const mat = material(rough)
  mat.metalness = metal
  const mesh = skinned(geo, mat, rig)
  return { mesh, rest: new Float32Array(P), off, lo, hi, covers: [], shell: true }
}

/** Her front surface: where a ray from the front at (x, y) meets the torso first (the arms hanging beside it left out) */
function frontSurface(rig: BodyRig) {
  const pos = rig.geo.attributes.position
  const si = rig.geo.attributes.skinIndex
  const sw = rig.geo.attributes.skinWeight
  const idx = rig.geo.index!.array
  const torso = (v: number) => {
    let top = 0
    for (let j = 1; j < 4; j++) if (sw.getComponent(v, j) > sw.getComponent(v, top)) top = j
    return si.getComponent(v, top) <= 2
  }
  const tris: number[] = []
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]]
    if (pos.getZ(a) > 0 && pos.getY(a) > 0.8 && pos.getY(a) < 1.5 && torso(a) && torso(b) && torso(c)) tris.push(a, b, c)
  }
  return (x: number, y: number) => {
    let z = -1
    for (let t = 0; t < tris.length; t += 3) {
      const ax = pos.getX(tris[t]), ay = pos.getY(tris[t])
      const bx = pos.getX(tris[t + 1]), by = pos.getY(tris[t + 1])
      const cx = pos.getX(tris[t + 2]), cy = pos.getY(tris[t + 2])
      const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
      if (Math.abs(d) < 1e-12) continue
      const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d
      const v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d
      if (u < 0 || v < 0 || u + v > 1) continue
      z = Math.max(z, u * pos.getZ(tris[t]) + v * pos.getZ(tris[t + 1]) + (1 - u - v) * pos.getZ(tris[t + 2]))
    }
    return z < 0 ? 0.1 : z
  }
}

/** A fuzzy ball: a sphere with every vertex pushed in or out a little (a yarn pompom, or spiky tinsel with `spike`) */
function fuzzBall(r: number, at: V, spike = 0.2, seed = 1) {
  const g = new THREE.IcosahedronGeometry(r, 3)
  const pos = g.attributes.position
  const n = new THREE.Vector3()
  let s = seed * 9301 + 49297
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < pos.count; i++) {
    n.fromBufferAttribute(pos, i)
    const k = 1 + (rnd() - 0.35) * spike
    pos.setXYZ(i, at.x + n.x * k, at.y + n.y * k, at.z + n.z * k)
  }
  return g
}

/**
 * Ugly Christmas sweater: a red cable knit V neck with a round window over her right breast, ringed with green tinsel, her
 * skin inside it made into a reindeer face (googly eyes, a red pompom nose on the peak), felt antlers above it, pompoms
 * along the neckline and tinsel pompoms at the hem; with loose gold glitter pajama pants.
 */
function reindeer(rig: BodyRig): Dressed {
  // the peak of her right breast (x < 0): the window's center and the nose
  const pos = rig.geo.attributes.position
  const peak = new THREE.Vector3(-0.09, 1.25, 0)
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    if (x < -0.03 && x > -0.16 && y > 1.15 && y < 1.34 && pos.getZ(i) > peak.z) peak.set(x, y, pos.getZ(i))
  }
  const R = 0.068
  const surf = frontSurface(rig)
  const neckV = (ax: number) => Math.min(1.255 + 1.7 * ax, 1.45)
  const sweater = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      const neck = (p.z > 0 ? neckV(ax) : 1.43) - p.y
      const window = p.z > 0.02 ? Math.hypot(p.x - peak.x, p.y - peak.y) - R : 1
      return Math.min(p.y - 0.9, neck, 0.6 - ax, window)
    },
    offset: (p) => (p.y < 0.95 || Math.abs(p.x) > 0.57 ? 0.012 : 0.009),
    // ribbed hem and cuffs a shade darker
    color: (p) => (p.y < 0.95 || Math.abs(p.x) > 0.57 ? '#d6c8c8' : '#ffffff'),
    bridge: 'drape',
    off: 'up',
    lo: 0.9,
    hi: 1.47,
    rough: 0.96,
    map: cable(),
    uvScale: 16,
  })
  const at = (x: number, y: number, lift: number) => new THREE.Vector3(x, y, surf(x, y) + lift)
  // the tinsel ring around the window: a fat bumpy tube along the window's edge, lying on her
  const ring: V[] = []
  for (let k = 0; k < 48; k++) {
    const a = (k / 48) * Math.PI * 2
    const x = peak.x + Math.cos(a) * (R + 0.004)
    const y = peak.y + Math.sin(a) * (R + 0.004)
    ring.push(at(x, y, 0.012))
  }
  const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ring, true), 160, 0.016, 10, true)
  {
    const tp = tube.attributes.position
    let s = 3
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
    const c = new THREE.Vector3()
    for (let i = 0; i < tp.count; i++) {
      c.fromBufferAttribute(tp, i)
      // tinsel strands stick out every which way
      const k = (rnd() - 0.4) * 0.012
      const d = new THREE.Vector3(c.x - peak.x, c.y - peak.y, 0).normalize()
      tp.setXYZ(i, c.x + d.x * k + (rnd() - 0.5) * 0.006, c.y + d.y * k + (rnd() - 0.5) * 0.006, c.z + (rnd() - 0.3) * 0.01)
    }
  }
  const nose = fuzzBall(0.021, new THREE.Vector3(peak.x, peak.y, peak.z + 0.012), 0.22, 2)
  const eyes: THREE.BufferGeometry[] = []
  const pupils: THREE.BufferGeometry[] = []
  for (const s of [-1, 1]) {
    const e = at(peak.x + s * 0.02, peak.y + 0.03, 0.004)
    const g = new THREE.SphereGeometry(0.0105, 14, 10)
    g.scale(1, 1, 0.55)
    g.translate(e.x, e.y, e.z)
    eyes.push(g)
    // googly pupils, looking a little off to the side
    const q = new THREE.SphereGeometry(0.0045, 10, 8)
    q.scale(1, 1, 0.5)
    q.translate(e.x + 0.003 * s, e.y - 0.002, e.z + 0.0055)
    pupils.push(q)
  }
  // felt antlers on her right shoulder, above the window: a beam with two tines each
  const antlers: THREE.BufferGeometry[] = []
  for (const [x0, lean] of [
    [-0.115, 0.5],
    [-0.065, -0.35],
  ]) {
    const base = at(x0, 1.355, 0.006)
    const seg = (x: number, y: number, len: number, ang: number) => {
      const g = new THREE.BoxGeometry(0.008, len, 0.004)
      g.translate(0, len / 2, 0)
      g.rotateZ(ang)
      g.translate(base.x + x, base.y + y, at(base.x + x, base.y + y, 0.006).z)
      return g
    }
    antlers.push(seg(0, 0, 0.05, lean * 0.6), seg(-Math.sin(lean * 0.6) * 0.02, 0.019, 0.022, lean * 0.6 + 0.9), seg(-Math.sin(lean * 0.6) * 0.034, 0.032, 0.02, lean * 0.6 - 0.8))
  }
  // yarn pompoms along the left side of the V neck
  const yarn = [
    { x: 0.05, c: '#2f8a3a' },
    { x: 0.066, c: '#c42630' },
    { x: 0.082, c: '#f3efe8' },
  ].map((b, k) => ({ g: fuzzBall(0.011, at(b.x, neckV(b.x) - 0.016, 0.012), 0.25, 5 + k), c: b.c }))
  // a full ring of tinsel along the hem: around her outline at the hem (arms and hands left out), smoothed, just outside the knit
  const band: V[] = []
  {
    const si = rig.geo.attributes.skinIndex
    const sw = rig.geo.attributes.skinWeight
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i)
      if (y < 0.89 || y > 0.94) continue
      let top = 0
      for (let j = 1; j < 4; j++) if (sw.getComponent(i, j) > sw.getComponent(i, top)) top = j
      const bone = si.getComponent(i, top)
      if ((bone >= 8 && bone <= 10) || bone >= 14) continue
      band.push(new THREE.Vector3(pos.getX(i), y, pos.getZ(i)))
    }
  }
  const cx = band.reduce((t, v) => t + v.x, 0) / band.length
  const cz = band.reduce((t, v) => t + v.z, 0) / band.length
  const N = 56
  const rad = Array.from({ length: N }, () => 0.08)
  for (const v of band) {
    const k = Math.round(((Math.atan2(v.z - cz, v.x - cx) / (Math.PI * 2)) * N + N) % N) % N
    rad[k] = Math.max(rad[k], Math.hypot(v.x - cx, v.z - cz))
  }
  // the largest of each angle and its neighbors, then an average: no dips between the legs
  const wide = rad.map((_, k) => Math.max(rad[(k + N - 1) % N], rad[k], rad[(k + 1) % N]))
  const hemRing = wide.map((_, k) => {
    const a = (k / N) * Math.PI * 2
    // further out at the front, so it stays on top of the lap where her thighs fold up when she sits
    const r = (wide[(k + N - 1) % N] + wide[k] * 2 + wide[(k + 1) % N]) / 4 + 0.022 + 0.016 * Math.max(0, Math.sin(a))
    return new THREE.Vector3(cx + Math.cos(a) * r, 0.905, cz + Math.sin(a) * r)
  })
  const hemTube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hemRing, true), 220, 0.019, 10, true)
  {
    const tp = hemTube.attributes.position
    let s = 7
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
    for (let i = 0; i < tp.count; i++) tp.setXYZ(i, tp.getX(i) + (rnd() - 0.5) * 0.012, tp.getY(i) + (rnd() - 0.5) * 0.012, tp.getZ(i) + (rnd() - 0.5) * 0.012)
  }
  const green = (_: V, k: number) => ['#1f8a2e', '#36b347', '#167022', '#5ccf5c'][k % 4]
  const deco = trims(
    rig,
    [
      { geo: tube, color: green, bone: 2 },
      { geo: nose, color: (_, k) => (k % 5 ? '#d1202b' : '#ff5a5f'), bone: 2 },
      ...eyes.map((geo) => ({ geo, color: () => '#fbfbf8', bone: 2 })),
      ...pupils.map((geo) => ({ geo, color: () => '#111111', bone: 2 })),
      ...antlers.map((geo) => ({ geo, color: () => '#6b3f22', bone: 2 })),
      ...yarn.map((y) => ({ geo: y.g, color: () => y.c, bone: 2 })),
    ],
    'up',
    0.9,
    1.47,
    0.45,
    0.25,
  )
  const pants = shell(rig, {
    // tucked under the sweater: the gold starts below its tinsel hem
    field: (p) => Math.min(0.91 - p.y, p.y - 0.06, Math.abs(p.x) < 0.2 ? 1 : -1),
    // loose pajama legs, a soft fall from the hips
    offset: (p) => (p.y < 0.1 ? 0.012 : 0.012 + 0.02 * ss(0.85, 0.3, p.y)),
    color: (p) => (p.y < 0.1 ? '#e6d2a4' : '#ffffff'),
    off: 'down',
    lo: 0.05,
    hi: 0.91,
    rough: 0.38,
    metal: 0.45,
    map: glitter(),
    uvScale: 40,
  })
  return { garments: [sweater, deco, followBody(rig, hemTube, green, 0.45, 0.25, 'up', 0.85, 0.96, (p) => 0.03 + 0.07 * ss(0.03, 0.09, p.z)), pants] }
}

/* ---------- summer outfits ---------- */

/** Size of a placed print (meters): a print drawn where it sits on her, x across (both signs), y up from the floor */
const PLACED = 1.6
/** A print placed on her body (front projection; use with uvScale 1 / PLACED; the back shows the same) */
function placed(n: number, px: (x: number, y: number) => RGB) {
  return tile(n, (i, j) => {
    let x = (i / n) * PLACED
    if (x >= PLACED / 2) x -= PLACED
    return px(x, (j / n) * PLACED)
  })
}
/** Depth inside a paisley (0 outside, 1 at the heart of its head) of head radius s, its curled tail pointing along `rot` */
function paisleyAt(dx: number, dy: number, s: number, rot: number) {
  const c = Math.cos(rot)
  const n = Math.sin(rot)
  const u = (dx * c + dy * n) / s
  const v = (-dx * n + dy * c) / s
  let d = Math.max(0, 1 - Math.hypot(u, v))
  const L = 2.3
  if (u > 0 && u < L) d = Math.max(d, (1 - u / L) ** 1.3 - Math.abs(v - 0.9 * (u / L) ** 2))
  return d
}
/** A paisley's rings: outline, body, inner, heart (null outside) */
const paisleyColor = (d: number, cols: RGB[]): RGB | null => (d <= 0 ? null : d < 0.14 ? cols[0] : d < 0.38 ? cols[1] : d < 0.62 ? cols[2] : cols[3])
/** A small flower: five or six round petals around a center */
function flowerAt(dx: number, dy: number, s: number, petals: number, cols: RGB[]): RGB | null {
  const r = Math.hypot(dx, dy) / s
  if (r < 0.3) return cols[1]
  return r < 0.65 + 0.35 * Math.cos(Math.atan2(dy, dx) * petals) ? cols[0] : null
}
type Motif = { x: number; y: number; s: number; rot: number; kind: 'p' | 'f' }

/** A tied bow facing +z at `at`: two loops, a knot and two tails hanging down */
function bowGeos(at: V, size: number, tail: number) {
  const out: THREE.BufferGeometry[] = []
  for (const s of [-1, 1]) {
    const loop = new THREE.TorusGeometry(size * 0.5, size * 0.14, 6, 18)
    loop.scale(1, 0.55, 0.4)
    loop.rotateZ(s * 0.3)
    loop.translate(at.x + s * size * 0.52, at.y + size * 0.08, at.z)
    out.push(loop)
    const t = new THREE.BoxGeometry(size * 0.34, tail, size * 0.05)
    t.translate(0, -tail / 2, 0)
    t.rotateZ(s * 0.16)
    t.translate(at.x + s * size * 0.1, at.y, at.z + 0.002)
    out.push(t)
  }
  const knot = new THREE.SphereGeometry(size * 0.2, 10, 8)
  knot.scale(1.2, 1, 0.6)
  knot.translate(at.x, at.y, at.z + 0.004)
  out.push(knot)
  return out
}
/** A thin closed ring lying on her at height y (the outline there, pushed out by `out`) */
function hipRing(rig: BodyRig, y: number, out: number, radius: number) {
  const o = outline(rig.geo, y)
  const pts: V[] = []
  for (let k = 0; k < ANG; k += 3) {
    const a = (k / ANG) * Math.PI * 2
    const r = o.r[k] + out
    pts.push(new THREE.Vector3(Math.sin(a) * r, y, o.zc + Math.cos(a) * r))
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 240, radius, 6, true)
}
/** The front of her outline at height y (z) */
const frontZ = (rig: BodyRig, y: number) => {
  const o = outline(rig.geo, y)
  return o.zc + o.r[0]
}
/** The texture again with its own repeat (a tube's uv spans the skirt, a shell's is in meters) */
function repeated(t: THREE.Texture, x: number, y: number) {
  const c = t.clone()
  c.repeat.set(x, y)
  c.needsUpdate = true
  return c
}

let denimTex: THREE.Texture | null = null
/** Light wash denim: a diagonal twill with a little slub */
function denim() {
  let s = 5
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  denimTex ??= tile(32, (i, j) => {
    const v = ((i + j) % 4 < 2 ? 0 : -14) + rnd() * 12
    return [140 + v, 170 + v, 204 + v * 0.6]
  })
  return denimTex
}
let shirtTex: THREE.Texture | null = null
/** White shirting with a thin navy pinstripe */
function shirting() {
  shirtTex ??= tile(16, (i) => (i < 1 ? [58, 70, 112] : [247, 247, 244]))
  return shirtTex
}
let eyeletTex: THREE.Texture | null = null
/** White cotton with white floral embroidery: sprigs of small flowers and leaves on a vine */
function eyelet() {
  if (eyeletTex) return eyeletTex
  const N = 64
  const base: RGB = [250, 249, 245]
  const stitch: RGB = [222, 220, 212]
  const flowers = [
    [12, 14],
    [44, 22],
    [26, 46],
    [56, 54],
  ]
  eyeletTex = tile(N, (i, j) => {
    for (const [fx, fy] of flowers) {
      const dx = ((i - fx + N * 1.5) % N) - N / 2
      const dy = ((j - fy + N * 1.5) % N) - N / 2
      const r = Math.hypot(dx, dy)
      // an outlined five petal flower and a stitched center
      const edge = 4 + 1.8 * Math.cos(Math.atan2(dy, dx) * 5)
      if (r < 1.1 || Math.abs(r - edge) < 0.7) return stitch
      // leaves beside it
      if (Math.abs(Math.hypot(dx - 7, dy + 3) - 2.2) < 0.6) return stitch
    }
    // a wavy vine
    if (Math.abs(j - (32 + 9 * Math.sin((i / N) * Math.PI * 2))) < 0.6) return stitch
    return base
  })
  return eyeletTex
}

let romperTex: THREE.Texture | null = null
/** The romper's scarf print, placed: teal border bands down the V, on the belt line, at the cuffs and around the hem, and paisley medallions on the shoulders, sleeves and above the hem */
function romperPrint() {
  if (romperTex) return romperTex
  const ivory: RGB = [241, 237, 227]
  const teal: RGB = [33, 119, 121]
  const navy: RGB = [37, 45, 72]
  const pink: RGB = [216, 164, 172]
  const aqua: RGB = [122, 190, 184]
  let s = 9
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  const motifs: Motif[] = []
  for (const side of [-1, 1]) {
    // the shoulders and upper chest
    for (const [x, y] of [
      [0.12, 1.37],
      [0.19, 1.42],
      [0.25, 1.36],
      [0.09, 1.29],
      [0.16, 1.31],
      [0.32, 1.42],
    ])
      motifs.push({ x: side * x, y, s: 0.017 + rnd() * 0.008, rot: rnd() * 6.28, kind: rnd() < 0.3 ? 'f' : 'p' })
    // toward the wrists
    for (let x = 0.42; x < 0.53; x += 0.035) for (const y of [1.36, 1.41]) motifs.push({ x: side * (x + rnd() * 0.01), y: y + rnd() * 0.01, s: 0.014 + rnd() * 0.006, rot: rnd() * 6.28, kind: rnd() < 0.35 ? 'f' : 'p' })
  }
  // a row of medallions standing on the hem band
  for (let x = -0.2; x <= 0.2; x += 0.04) {
    motifs.push({ x, y: 0.79, s: 0.014, rot: Math.PI / 2, kind: 'p' })
    motifs.push({ x: x + 0.02, y: 0.83, s: 0.008, rot: 0, kind: 'f' })
  }
  const band = (t: number, along: number): RGB => {
    if (t < 0.12 || t > 0.88) return teal
    if (t < 0.2 || t > 0.8) return ivory
    const m = ((along * 70) % 1 + 1) % 1
    if (Math.abs(t - 0.5) < 0.17 && m < 0.45) return m < 0.15 ? navy : teal
    return ivory
  }
  romperTex = placed(512, (x, y) => {
    const ax = Math.abs(x)
    if (y > 1.05 && y < 1.085) return band((y - 1.05) / 0.035, x)
    if (y > 0.715 && y < 0.755) return band((y - 0.715) / 0.04, x)
    if (ax > 0.535 && ax < 0.56) return band((ax - 0.535) / 0.025, y)
    if (y > 1.085 && y < 1.17 && ax < 0.015) return band((x + 0.015) / 0.03, y)
    const e = (1.16 + 2.2 * ax - y) / 2.42
    if (y > 1.1 && e > 0 && e < 0.026) return band(e / 0.026, y)
    for (const m of motifs) {
      if (Math.abs(x - m.x) > m.s * 2.6 || Math.abs(y - m.y) > m.s * 2.6) continue
      const c = m.kind === 'f' ? flowerAt(x - m.x, y - m.y, m.s, 6, [teal, pink]) : paisleyColor(paisleyAt(x - m.x, y - m.y, m.s, m.rot), [navy, teal, pink, aqua])
      if (c) return c
    }
    // a linen slub
    const n = Math.sin(y * 900 + Math.sin(x * 37) * 3) * 4
    return [ivory[0] + n, ivory[1] + n, ivory[2] + n]
  })
  return romperTex
}

/** Ivory linen romper in a teal scarf print: a deep V framed by a border band, balloon sleeves gathered at the wrists, a tie belt with a bow, short loose shorts */
function romper(rig: BodyRig): Dressed {
  const body = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      const neck = p.z > 0 ? 1.16 + 2.2 * ax : 1.405
      return Math.min(p.y - 0.715, Math.min(neck, 1.47) - p.y + (ax > 0.085 ? 0.2 : 0), 0.585 - ax, ax < 0.2 || p.y > 1.2 ? 1 : -1)
    },
    offset: (p) => {
      const ax = Math.abs(p.x)
      // balloon sleeves, fullest on the underside, gathered into the cuff; a blouson bodice; loose short legs
      if (ax > 0.22) return 0.01 + 0.045 * ss(0.28, 0.5, ax) * (1 - ss(0.53, 0.56, ax)) * (0.4 + 0.6 * ss(1.345, 1.31, p.y))
      return p.y > 1.05 && p.y < 1.09 ? 0.008 : p.y > 0.95 ? 0.013 : 0.012 + 0.03 * ss(0.92, 0.72, p.y)
    },
    color: () => '#ffffff',
    bridge: 'fit',
    off: 'up',
    lo: 0.71,
    hi: 1.47,
    rough: 0.88,
    map: romperPrint(),
    uvScale: 1 / PLACED,
  })
  // the belt's bow, on her left of center, the tails long
  const surf = frontSurface(rig)
  const at = new THREE.Vector3(0.06, 1.067, surf(0.06, 1.067) + 0.03)
  const bow = trims(rig, bowGeos(at, 0.04, 0.22).map((geo) => ({ geo, color: (_: V, k: number) => (k % 7 < 2 ? '#2a7779' : '#efebe1'), bone: 1 })), 'up', 0.84, 1.1, 0.85)
  return { garments: [body, bow] }
}

let halterTex: THREE.Texture | null = null
/** White ground with magenta, pink, plum and olive paisleys */
function pinkPaisley() {
  if (halterTex) return halterTex
  const N = 96
  const cols: RGB[][] = [
    [[110, 42, 88], [208, 66, 146], [240, 160, 200], [246, 228, 236]],
    [[120, 110, 70], [236, 140, 186], [170, 70, 130], [250, 214, 230]],
    [[110, 42, 88], [176, 104, 160], [226, 196, 120], [208, 66, 146]],
  ]
  const ms = [
    [14, 18, 9, 0.6, 0],
    [56, 12, 7, 2.6, 1],
    [80, 40, 10, 4.2, 2],
    [34, 54, 8, 1.4, 1],
    [70, 78, 9, 5.4, 0],
    [16, 82, 7, 3.4, 2],
    [50, 34, 4, 0, 1],
    [88, 88, 4, 0, 2],
  ]
  halterTex = tile(N, (i, j) => {
    for (const [mx, my, sz, rot, c] of ms) {
      const dx = ((i - mx + N * 1.5) % N) - N / 2
      const dy = ((j - my + N * 1.5) % N) - N / 2
      const col = sz < 5 ? flowerAt(dx, dy, sz, 5, [cols[c][1], cols[c][2]]) : paisleyColor(paisleyAt(dx, dy, sz, rot), cols[c])
      if (col) return col
    }
    return [248, 242, 242]
  })
  return halterTex
}

/** Pink paisley halter mini: a plunging V with straps to a band behind the neck, an open back, a two tier ruffled babydoll skirt */
function paisleyHalter(rig: BodyRig): Dressed {
  // the V's edge: from the deep point out to the bust, then in to the neck
  const edge = (y: number) => (y < 1.32 ? (0.065 * Math.max(0, y - 1.12)) / 0.2 : 0.065 - (0.015 * (y - 1.32)) / 0.13)
  const bodice = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      const cup = Math.max(1.12 - p.y, Math.min(ax - edge(p.y), 1.33 - 1.3 * (ax - 0.08) - p.y))
      const body = Math.min(p.y - 1.08, p.z > 0 ? cup : 1.1 - p.y, 0.195 - ax)
      const strap = Math.min(0.012 - Math.abs(ax - edge(p.y) - 0.008), 1.465 - p.y, p.y - 1.25, p.z + 0.01)
      const neck = Math.min(0.011 - Math.abs(p.y - 1.452), 0.07 - ax, 0.03 - p.z)
      return Math.max(body, strap, neck)
    },
    offset: () => 0.005,
    color: () => '#ffffff',
    bridge: 'fit',
    off: 'up',
    lo: 1.06,
    hi: 1.47,
    rough: 0.8,
    map: pinkPaisley(),
    uvScale: 10,
  })
  const hip = outline(rig.geo, 0.88)
  const skirt = tubeMesh(
    rig,
    rowsDown(1.1, 0.72, 16),
    // gathered at the waist into a flare, a second ruffled tier below 0.88
    (y, k, r) => {
      const ruffle = 0.006 * Math.abs(Math.sin((k / ANG) * Math.PI * 22)) * (y < 0.88 ? 1.4 : ss(1.08, 0.98, y))
      return 0.008 + Math.max(0, hip.r[k] - r) * ss(1.1, 0.96, y) + (1.1 - y) * 0.13 + (y < 0.88 ? 0.018 : 0) + ruffle
    },
    (y) => (Math.abs(y - 0.885) < 0.012 ? '#eadfe5' : '#ffffff'),
    1,
    material(0.8, repeated(pinkPaisley(), 2.4, 2.2)),
    112,
  )
  return { garments: [bodice, skirtGarment(skirt, 'up', 0.7, 1.12, legCovers(rig, 0.76, 0.99))], skirt }
}

/** Off the shoulder pinstripe shirt with a folded band and rolled cuffs, tucked into a frayed light denim mini skirt with a black belt */
function offShoulder(rig: BodyRig): Dressed {
  const shirt = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      const band = ax > 0.215 ? 0.05 : 1.345 - p.y
      return Math.min(p.y - 1.0, band, 0.575 - ax)
    },
    offset: (p) => {
      const ax = Math.abs(p.x)
      // the folded over band stands out; the rolled cuffs
      if (ax < 0.3 && p.y > 1.28) return 0.015
      return ax > 0.52 ? 0.014 : 0.008
    },
    color: (p) => (Math.abs(p.x) < 0.3 && p.y > 1.28 ? '#f2f2ef' : '#ffffff'),
    bridge: 'drape',
    off: 'up',
    lo: 1.0,
    hi: 1.4,
    rough: 0.85,
    map: shirting(),
    uvScale: 1 / 0.02,
  })
  const hip = outline(rig.geo, 0.9)
  const ys = [1.066, 1.061, 1.036, 1.03, ...rowsDown(1.015, 0.71, 12)]
  const skirt = tubeMesh(
    rig,
    ys,
    (y, k, r) => 0.013 + Math.max(0, hip.r[k] + (0.9 - y) * 0.12 - r) * ss(0.97, 0.88, y),
    (y) => (y > 1.033 && y < 1.064 ? '#2a2422' : y < 0.72 ? '#e8eef4' : '#ffffff'),
    1,
    material(0.92, repeated(denim(), 4, 2)),
    112,
  )
  // the belt's buckle: two interlocked gold rings
  const z = frontZ(rig, 1.048) + 0.017
  const rings = [-1, 1].map((s) => {
    const g = new THREE.TorusGeometry(0.011, 0.0022, 6, 22)
    g.translate(s * 0.0065, 1.048, z)
    return g
  })
  const buckle = trims(rig, rings.map((geo) => ({ geo, color: () => '#e8c264', bone: 0 })), 'down', 0.9, 1.07, 0.35, 0.35)
  return { garments: [shirt, skirtGarment(skirt, 'down', 0.7, 1.07, legCovers(rig, 0.74, 0.99)), buckle], skirt }
}

/** White boho set: an off the shoulder puff sleeve crop top, a tiered maxi skirt from the hips with embroidery and crochet lace bands, a drawstring tie and a gold chain belt */
function bohoSet(rig: BodyRig): Dressed {
  const top = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      const line = p.z > 0 ? 1.312 + 0.016 * ss(0, 0.06, ax) : 1.325
      const torso = Math.min(p.y - 1.195, line - p.y, 0.205 - ax)
      const sleeve = Math.min(ax - 0.215, 0.3 - ax)
      return Math.max(torso, sleeve)
    },
    offset: (p) => {
      const ax = Math.abs(p.x)
      // puffed sleeves gathered at both ends
      if (ax > 0.21) return 0.008 + 0.024 * Math.sin((Math.PI * clamp01((ax - 0.215) / 0.085)) ** 1)
      return 0.006
    },
    color: () => '#ffffff',
    bridge: 'fit',
    off: 'up',
    lo: 1.19,
    hi: 1.42,
    rough: 0.9,
    map: eyelet(),
    uvScale: 12,
  })
  const hip = outline(rig.geo, 0.86)
  const lace = (y: number) => (y < 0.79 && y > 0.745) || (y < 0.69 && y > 0.668) || (y < 0.23 && y > 0.205)
  const skirt = tubeMesh(
    rig,
    rowsDown(0.995, 0.035, 28),
    // flaring from the hips to the floor, a ruffle at each tier
    (y, k, r) => {
      const tier = 0.012 * (ss(0.64, 0.6, y) + ss(0.33, 0.29, y))
      const ruffle = 0.006 * Math.abs(Math.sin((k / ANG) * Math.PI * 26)) * ss(0.33, 0.25, y)
      return 0.01 + Math.max(0, hip.r[k] + (0.86 - y) * 0.3 - r) * ss(0.92, 0.82, y) + tier + ruffle
    },
    (y) => (lace(y) ? '#dcd8cf' : '#ffffff'),
    1,
    material(0.9, repeated(eyelet(), 4, 4)),
    112,
  )
  // the drawstring tied at the front waist, and a thin gold chain over the waistband
  const z = frontZ(rig, 0.98) + 0.016
  const ties: THREE.BufferGeometry[] = []
  for (const s of [-1, 1]) {
    const g = new THREE.CylinderGeometry(0.0022, 0.0022, 0.16, 5)
    g.translate(0, -0.08, 0)
    g.rotateZ(s * 0.06)
    g.translate(s * 0.006, 0.98, z)
    ties.push(g)
  }
  const knot = new THREE.SphereGeometry(0.006, 8, 6)
  knot.translate(0, 0.98, z)
  ties.push(knot)
  const tie = trims(rig, ties.map((geo) => ({ geo, color: () => '#f4f2ec', bone: 0 })), 'down', 0.78, 1.0, 0.9)
  const chain = trims(rig, [{ geo: hipRing(rig, 1.0, 0.012, 0.0025), color: (_: V, k: number) => (k % 6 < 3 ? '#f0cf78' : '#d9b25a'), bone: 0 }], 'down', 0.95, 1.02, 0.35, 0.35)
  return { garments: [top, skirtGarment(skirt, 'down', 0, 1.01, legCovers(rig, -1, 0.98)), tie, chain], skirt }
}

let camiTex: THREE.Texture | null = null
/** The cami's crinkled white with navy stars, scallops and dots embroidered along the V neckline (placed) */
function camiPrint() {
  if (camiTex) return camiTex
  const navy: RGB = [40, 50, 96]
  const top = (ax: number) => Math.min(1.19 + 1.6 * ax, 1.335 - 1.1 * (ax - 0.07))
  camiTex = placed(512, (x, y) => {
    const ax = Math.abs(x)
    const d = top(ax) - y
    if (y > 1.17 && d > 0 && d < 0.05) {
      // a scalloped line just under the edge
      const along = ax * 1.4 + y
      if (Math.abs(d - (0.008 + 0.003 * Math.abs(Math.sin(along * 160)))) < 0.0016) return navy
      // stars in a row, dots below them
      const k = Math.round(along / 0.032)
      const sx = (along - k * 0.032) * 0.8
      const sy = d - 0.024
      const r = Math.hypot(sx, sy)
      if (r < 0.0075 * (0.4 + 0.6 * Math.abs(Math.cos(Math.atan2(sy, sx) * 4)) ** 2)) return navy
      if (Math.hypot(sx - 0.012, d - 0.04) < 0.0018) return navy
    }
    // the crinkle: fine wavy ridges
    const n = Math.sin(y * 700 + Math.sin(x * 90) * 2.5) * 6
    return [247 + n * 0.5, 247 + n * 0.5, 245 + n * 0.5]
  })
  return camiTex
}

/** White crinkle cami (spaghetti straps, an embroidered V bodice, an empire seam with a tie, a loose babydoll body) and frayed light denim cutoffs */
function camiShorts(rig: BodyRig): Dressed {
  const cami = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      const line = p.z > 0 ? Math.min(1.19 + 1.6 * ax, 1.335 - 1.1 * (ax - 0.07)) : 1.27
      return Math.max(Math.min(p.y - 0.945, line - p.y, 0.195 - ax), Math.min(strap(p, 0.088, 0.011), p.y - 1.2))
    },
    // fitted over the bust, falling loose from the empire seam
    offset: (p) => 0.005 + 0.022 * ss(1.16, 0.95, p.y),
    color: (p) => (Math.abs(p.y - 1.168) < 0.005 ? '#ececea' : '#ffffff'),
    bridge: 'drape',
    off: 'up',
    lo: 0.94,
    hi: 1.47,
    rough: 0.9,
    map: camiPrint(),
    uvScale: 1 / PLACED,
  })
  const shorts = shell(rig, {
    field: (p) => Math.min(1.0 - p.y, p.y - 0.76, Math.abs(p.x) < 0.2 ? 1 : -1),
    offset: (p) => 0.006 + 0.012 * ss(0.86, 0.76, p.y),
    // frayed white threads at the hem
    color: (p) => (p.y < 0.778 ? (Math.sin(p.x * 900) > 0 ? '#f2f4f6' : '#dfe7ef') : '#ffffff'),
    off: 'down',
    lo: 0.74,
    hi: 1.0,
    rough: 0.92,
    map: denim(),
    uvScale: 30,
  })
  const surf = frontSurface(rig)
  const at = new THREE.Vector3(0, 1.168, surf(0, 1.168) + 0.012)
  const bow = trims(rig, bowGeos(at, 0.016, 0.075).map((geo) => ({ geo, color: () => '#f6f6f3', bone: 2 })), 'up', 1.0, 1.2, 0.9)
  return { garments: [cami, bow, shorts] }
}

const MAKE: Record<Outfit, (rig: BodyRig) => Dressed> = { crop, hoodie, gown, sundress, henley, lbd, houndstooth: houndstoothDress, knit, chemise, nightgown, pajamas, redCorset, faire, cottonCorset, bustier, underbust, reindeer, romper, paisleyHalter, offShoulder, bohoSet, camiShorts }
/** Her clothes for an outfit; `slippers` false leaves her barefoot in nightwear */
export function dress(rig: BodyRig, outfit: Outfit, slippers = true): Dressed {
  return { ...MAKE[outfit](rig), shoes: slippers || !SLEEPWEAR.includes(outfit) ? shoes(rig, outfit) : undefined }
}

/**
 * Takes a garment off: 0 worn, 1 off. A top rolls up toward the neck (sleeves stay until it is gone), trousers are
 * pushed down to the feet; once fully off it disappears.
 */
export function peel(g: Garment, t: number) {
  const pos = g.mesh.geometry.attributes.position as THREE.BufferAttribute
  const cut = g.off === 'up' ? g.lo + (g.hi - g.lo) * t : g.hi - (g.hi - g.lo) * t
  const arr = pos.array as Float32Array
  for (let i = 0; i < pos.count; i++) {
    const y = g.rest[i * 3 + 1]
    const ax = Math.abs(g.rest[i * 3])
    let ny = y
    if (g.off === 'up' && (ax < 0.2 || !g.shell)) ny = Math.max(y, cut)
    if (g.off === 'down') ny = Math.min(y, cut)
    // a tube gathers in toward the middle as it is lifted
    const k = g.shell ? 1 : 1 - 0.5 * ss(0, 0.3, ny - y)
    arr[i * 3] = g.rest[i * 3] * k
    arr[i * 3 + 1] = ny
    arr[i * 3 + 2] = g.rest[i * 3 + 2] * k
  }
  pos.needsUpdate = true
  g.mesh.visible = t < 0.98
}
