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

export type Outfit = 'crop' | 'hoodie' | 'gown' | 'sundress' | 'henley' | 'lbd' | 'houndstooth' | 'knit' | 'chemise' | 'nightgown' | 'pajamas' | 'redCorset' | 'faire' | 'cottonCorset' | 'bustier' | 'underbust' | 'reindeer' | 'romper' | 'paisleyHalter' | 'offShoulder' | 'bohoSet' | 'camiShorts' | 'tennisDress' | 'yogaBlue' | 'laceUp' | 'ribTank' | 'laceBlouse' | 'motoJacket' | 'brownJacket' | 'bodycon' | 'denimDress' | 'tommie' | 'bustierJumpsuit' | 'mangoDress' | 'vestSuit' | 'tropicalDress' | 'roseGown' | 'stripeTop' | 'satinLace' | 'blueBallGown' | 'fairyGown' | 'bikini' | 'strapless' | 'knitBikini' | 'swimSet' | 'lehenga' | 'lehengaGold' | 'khakiJacket' | 'scoopTee' | 'kurta' | 'paisleyKurta' | 'summerDress' | 'whiteWrap' | 'beachCoverup' | 'boPeep' | 'blueKurta' | 'floralHalter' | 'tieredMaxi' | 'princess' | 'laceTeeMaxi' | 'sleepCami' | 'medallionTop' | 'silkSkirt' | 'blueTank' | 'genie' | 'beachDress'
export const OUTFITS: Outfit[] = ['crop', 'hoodie', 'gown', 'sundress', 'henley', 'lbd', 'houndstooth', 'knit', 'chemise', 'nightgown', 'pajamas', 'redCorset', 'faire', 'cottonCorset', 'bustier', 'underbust', 'reindeer', 'romper', 'paisleyHalter', 'offShoulder', 'bohoSet', 'camiShorts', 'tennisDress', 'yogaBlue', 'laceUp', 'ribTank', 'laceBlouse', 'motoJacket', 'brownJacket', 'bodycon', 'denimDress', 'tommie', 'bustierJumpsuit', 'mangoDress', 'vestSuit', 'tropicalDress', 'roseGown', 'stripeTop', 'satinLace', 'blueBallGown', 'fairyGown', 'bikini', 'strapless', 'knitBikini', 'swimSet', 'lehenga', 'lehengaGold', 'khakiJacket', 'scoopTee', 'kurta', 'paisleyKurta', 'summerDress', 'whiteWrap', 'beachCoverup', 'boPeep', 'blueKurta', 'floralHalter', 'tieredMaxi', 'princess', 'laceTeeMaxi', 'sleepCami', 'medallionTop', 'silkSkirt', 'blueTank', 'genie', 'beachDress']
/** What she changes into for the night (a different one each night) */
export const SLEEPWEAR: Outfit[] = ['chemise', 'nightgown', 'pajamas', 'sleepCami']
/** What she wears to the pool and the hot tub (barefoot: no shoes) */
export const SWIMWEAR: Outfit[] = ['bikini', 'strapless', 'knitBikini', 'swimSet']
/** Her earrings with an outfit (else small gold studs with a pearl drop) */
export const EARRINGS: Partial<Record<Outfit, Earring>> = { lehenga: 'jhumka', lehengaGold: 'jhumka', khakiJacket: 'hoop', scoopTee: 'hoop', paisleyKurta: 'drop', whiteWrap: 'hoop', tieredMaxi: 'dreamcatcher', princess: 'goldDrop', medallionTop: 'leaf' }
export type Earring = 'stud' | 'jhumka' | 'hoop' | 'drop' | 'dreamcatcher' | 'goldDrop' | 'leaf'
export const EARRING_STYLES: Earring[] = ['stud', 'jhumka', 'hoop', 'drop', 'dreamcatcher', 'goldDrop', 'leaf']
/** Tops that cover her cleavage, worn over a bra: their cups are a little fuller (not nightwear, sportswear, swimwear or costumes worn without one) */
export const BRA: Outfit[] = ['crop', 'hoodie', 'henley', 'lbd', 'houndstooth', 'knit', 'faire', 'underbust', 'reindeer', 'romper', 'paisleyHalter', 'offShoulder', 'bohoSet', 'motoJacket', 'bodycon', 'denimDress', 'tommie', 'tropicalDress', 'roseGown', 'satinLace', 'lehenga', 'lehengaGold', 'khakiJacket', 'kurta', 'paisleyKurta', 'summerDress', 'boPeep', 'blueKurta', 'princess', 'laceTeeMaxi', 'medallionTop', 'silkSkirt', 'blueTank']
/** Outfits that come off in one piece over the head (no trousers or skirt pushed down) */
export const ONE_PIECE: Outfit[] = ['gown', 'sundress', 'lbd', 'chemise', 'nightgown', 'romper', 'paisleyHalter', 'bustierJumpsuit', 'mangoDress', 'tropicalDress', 'roseGown', 'blueBallGown', 'fairyGown', 'beachDress']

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

/** The chest's front at y, interpolated between the 5 mm rows (the rounded lookup left steps across a bridge) */
function frontLerp(t: Float32Array, y: number) {
  const u = Math.max(0, Math.min(59, (y - F0) / FSTEP))
  const k = Math.min(58, Math.floor(u))
  return t[k] + (t[k + 1] - t[k]) * (u - k)
}
/** Half the distance between her nipples, and how far the bridge dips between the cups (a soft indent, never flat) */
const CUP_X = 0.07
const BRIDGE_DIP = 0.006
/** Fabric spanning the cleavage at (x, y), before the garment's offset: level with the bust at the cups, a smooth shallow dip between them, falling away past them */
function bridgeZ(t: Float32Array, x: number, y: number) {
  const ax = Math.abs(x)
  const z = frontLerp(t, y)
  if (ax < CUP_X) return z - BRIDGE_DIP * 0.5 * (1 + Math.cos((Math.PI * ax) / CUP_X))
  // past the cups it falls away fast, under the body's own sides (lifting the fold under the bust folded the fabric)
  const d = ax - CUP_X
  return z - 1.5 * d - 30 * d * d
}
/** A smooth maximum: no crease where two surfaces meet (k: the blend width) */
function smax(a: number, b: number, k: number) {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.max(a, b) + (h * h * k) / 4
}
/** How much more a bra fills a cup: 6 mm at the bust, fading into the band below and the sides */
const CUP_BULK = 0.006
/** Set while an outfit in BRA is being made: every shell over the bust (a jacket over the top too) gets the fuller cups */
let braCups = false
function cupAt(p: V, bustY: number) {
  if (p.z < 0.05) return 0
  const dx = (Math.abs(p.x) - CUP_X) / 0.065
  const dy = (p.y - bustY) / (p.y > bustY ? 0.07 : 0.05)
  return ss(1, 0.3, Math.sqrt(dx * dx + dy * dy))
}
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
  /** A bra underneath fills out the cups a little; by default while dressing an outfit in BRA */
  cups?: boolean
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
  const cups = spec.cups ?? braCups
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
  const bridged = new Uint8Array(used.length)
  const under = new Float32Array(used.length).fill(-1)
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
    // the bra's fuller cups, and the bridge raised with them (its peaks stay level with the cups)
    const lift = cups ? CUP_BULK * cupAt(p.clone().setX(CUP_X).setZ(0.1), top.y) : 0
    if (cups) p.addScaledVector(nv, CUP_BULK * cupAt(p, top.y))
    // fabric spans the navel
    if (p.z > 0.05 && Math.abs(p.x) < 0.035 && p.y > 1.07 && p.y < 1.15) p.z = Math.max(p.z, 0.13 + off - 6 * p.x * p.x)
    if (spec.bridge && p.z > 0.02 && Math.abs(p.x) < 0.12 && p.y > 1.14 && p.y < 1.36) {
      let z = bridgeZ(front, p.x, p.y) + off + lift
      if (spec.bridge === 'drape' && p.y < top.y) z = Math.max(z, top.z + off + lift - 0.15 * (top.y - p.y) - 5.5 * p.x * p.x)
      if (z > p.z - 0.004) {
        under[k] = p.z
        p.z = smax(p.z, z, 0.004)
        bridged[k] = 1
      }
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
  const seam = spec.bridge ? relaxBridge(P, tris.map((v) => map[v]), bridged, under, used.map((v) => f[v])) : []
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
  out.setAttribute('color', new THREE.Float32BufferAttribute(C, 3))
  out.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2))
  out.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4))
  out.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4))
  out.setIndex(tris.map((v) => map[v]))
  out.computeVertexNormals()
  weldNormals(out.attributes.normal as THREE.BufferAttribute, seam)
  const mat = material(spec.rough ?? 0.8, spec.map)
  if (spec.metal) mat.metalness = spec.metal
  const mesh = skinned(out, mat, rig)
  return { mesh, rest: P.slice(), off: spec.off, lo: spec.lo, hi: spec.hi, covers, shell: true }
}

/**
 * Smooths the fabric lifted over the cleavage: the valley's vertices, lifted from different depths onto the bridge, left
 * steps and a crease down the middle. A few smoothing steps on the depth of the vertices between the cups (hems left
 * alone), never below where the fabric lay before it was lifted (`under`; -1 for vertices that were not), so no skin shows.
 */
function relaxBridge(P: Float32Array, index: number[], bridged: Uint8Array, under: Float32Array, field: number[]) {
  const n = bridged.length
  const nb: number[][] = Array.from({ length: n }, () => [])
  for (let t = 0; t < index.length; t += 3) {
    for (let j = 0; j < 3; j++) {
      const a = index[t + j]
      const b = index[t + ((j + 1) % 3)]
      if (bridged[a] || bridged[b]) {
        nb[a].push(b)
        nb[b].push(a)
      }
    }
  }
  const w = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    if (!nb[i].length || field[i] < 0.01) continue
    const x = Math.abs(P[i * 3])
    const y = P[i * 3 + 1]
    w[i] = (bridged[i] ? 0.6 : 0.3) * ss(0.09, 0.06, x) * ss(1.16, 1.19, y) * ss(1.35, 1.32, y)
  }
  const next = P.slice()
  for (let it = 0; it < 8; it++) {
    for (let i = 0; i < n; i++) {
      if (!w[i]) continue
      let sz = 0
      for (const j of nb[i]) sz += P[j * 3 + 2]
      const z = P[i * 3 + 2]
      const s = z + w[i] * (sz / nb[i].length - z)
      next[i * 3 + 2] = under[i] < 0 ? Math.max(z, s) : Math.max(under[i] + 0.001, s)

    }
    P.set(next)
  }
  // the body's midline is split (each half has its own vertices): over the cleavage the split vertices share one depth
  // and, later, one normal, or a dark line runs down the middle
  const groups = new Map<string, number[]>()
  for (let i = 0; i < n; i++) {
    if (!w[i]) continue
    const key = `${Math.round(P[i * 3] / 0.002)},${Math.round(P[i * 3 + 1] / 0.002)}`
    const g = groups.get(key)
    if (g) g.push(i)
    else groups.set(key, [i])
  }
  const seam = [...groups.values()].filter((g) => g.length > 1)
  for (const g of seam) {
    const z = Math.max(...g.map((i) => P[i * 3 + 2]))
    for (const i of g) P[i * 3 + 2] = z
  }
  return seam
}

/** Gives each group of vertices one shared normal */
function weldNormals(nrm: THREE.BufferAttribute, groups: number[][]) {
  const s = new THREE.Vector3()
  for (const g of groups) {
    s.set(0, 0, 0)
    for (const i of g) s.add(new THREE.Vector3(nrm.getX(i), nrm.getY(i), nrm.getZ(i)))

    s.normalize()
    for (const i of g) nrm.setXYZ(i, s.x, s.y, s.z)
  }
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

/** Pumps, pumps with an ankle strap, ankle booties (block heel); fluffy slippers with her nightwear (open heel, a soft wedge); sneakers for exercise (a thick wedge sole) */
type ShoeStyle = 'pump' | 'strap' | 'bootie' | 'slipper' | 'sneaker' | 'thong' | 'slide' | 'platform'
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
  tennisDress: { style: 'sneaker', color: '#f7f7f5', sole: '#e6e6e3' },
  laceUp: { style: 'sneaker', color: '#f2f2f0', sole: '#d9d9d6' },
  ribTank: { style: 'pump', color: '#d8b7a0' },
  laceBlouse: { style: 'pump', color: '#141216' },
  motoJacket: { style: 'bootie', color: '#141216' },
  brownJacket: { style: 'strap', color: '#c9a55a' },
  bodycon: { style: 'pump', color: '#d8b9a2' },
  denimDress: { style: 'sneaker', color: '#f4f4f2', sole: '#e2e2df' },
  tommie: { style: 'bootie', color: '#d9a92a' },
  bustierJumpsuit: { style: 'pump', color: '#6e1a2a' },
  mangoDress: { style: 'strap', color: '#e2c79a' },
  vestSuit: { style: 'strap', color: '#e8bcb0' },
  tropicalDress: { style: 'strap', color: '#e6c9ae' },
  roseGown: { style: 'pump', color: '#141216' },
  blueBallGown: { style: 'pump', color: '#d9ad48' },
  fairyGown: { style: 'pump', color: '#e4eefa' },
  lehenga: { style: 'pump', color: '#c9a04a' },
  lehengaGold: { style: 'pump', color: '#d6b25e' },
  khakiJacket: { style: 'sneaker', color: '#2b2a2d', sole: '#3a393c' },
  scoopTee: { style: 'thong', color: '#c8ccd3', sole: '#c49a6c' },
  kurta: { style: 'thong', color: '#c9a24e', sole: '#b88d5c' },
  paisleyKurta: { style: 'slide', color: '#f3f2ee', sole: '#e4e1da' },
  summerDress: { style: 'thong', color: '#a9825a', sole: '#c49a6c' },
  whiteWrap: { style: 'slide', color: '#e9e1cf', sole: '#d8cdb6' },
  boPeep: { style: 'slide', color: '#f4d4cf', sole: '#e8c3bc' },
  blueKurta: { style: 'thong', color: '#c9a24e', sole: '#b88d5c' },
  floralHalter: { style: 'thong', color: '#a9825a', sole: '#c49a6c' },
  beachDress: { style: 'thong', color: '#a9825a', sole: '#c49a6c' },
  tieredMaxi: { style: 'platform', color: '#d8b25a', sole: '#c9a064' },
  princess: { style: 'slide', color: '#d9ac45', sole: '#c49a3c' },
  genie: { style: 'slide', color: '#d9ac45', sole: '#c49a3c' },
  laceTeeMaxi: { style: 'thong', color: '#9a7350', sole: '#c49a6c' },
  medallionTop: { style: 'thong', color: '#c8ccd3', sole: '#c49a6c' },
  silkSkirt: { style: 'slide', color: '#e2d3b4', sole: '#d2c2a2' },
  blueTank: { style: 'pump', color: '#d1bba3' },
  stripeTop: { style: 'bootie', color: '#5a3a28' },
  satinLace: { style: 'pump', color: '#e2c2a6' },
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

/**
 * Sneakers: a rigid shoe per foot built from cross sections sampled along her bind pose foot (her feet are arched for heels,
 * so a wedge sole fills the space under the raised heel); a rounded toe and heel, a padded collar below the ankle.
 */
function sneakers(rig: BodyRig, color: string, sole: string): Shoes {
  const pos = rig.geo.attributes.position
  const Z0 = -0.12
  const Z1 = 0.16
  const N = 28
  const mat = material(0.75)
  const meshes: THREE.SkinnedMesh[] = []
  for (const i of [0, 1]) {
    const s = i ? 1 : -1
    const sl = Array.from({ length: N + 1 }, () => ({ lo: Infinity, hi: -Infinity, x0: Infinity, x1: -Infinity }))
    for (let v = 0; v < pos.count; v++) {
      const x = pos.getX(v)
      const y = pos.getY(v)
      if (Math.sign(x) !== s || y > 0.16) continue
      const k = Math.round(((pos.getZ(v) - Z0) / (Z1 - Z0)) * N)
      if (k < 0 || k > N) continue
      const c = sl[k]
      c.lo = Math.min(c.lo, y)
      c.hi = Math.max(c.hi, y)
      c.x0 = Math.min(c.x0, x)
      c.x1 = Math.max(c.x1, x)
    }
    const full = sl.map((c, k) => (c.hi > -Infinity ? k : -1)).filter((k) => k >= 0)
    const first = full[0]
    const last = full[full.length - 1]
    // fill gaps from the nearest filled slice, then smooth along the foot
    for (let k = first; k <= last; k++) if (sl[k].hi === -Infinity) sl[k] = { ...sl[k - 1] }
    const smooth = (f: (k: number) => number) => {
      const out: number[] = []
      for (let k = first; k <= last; k++) {
        let t = 0
        let n = 0
        for (let j = Math.max(first, k - 2); j <= Math.min(last, k + 2); j++) {
          t += f(j)
          n++
        }
        out.push(t / n)
      }
      return out
    }
    const cx = smooth((k) => (sl[k].x0 + sl[k].x1) / 2)
    const hw = smooth((k) => (sl[k].x1 - sl[k].x0) / 2 + 0.009)
    const top = smooth((k) => Math.min(Math.max(sl[k].hi + 0.01, 0.045), 0.115))
    const lo = smooth((k) => sl[k].lo)
    const dz = (Z1 - Z0) / N
    // stations: the foot slices plus rounded caps 1.4 cm beyond the heel and toe
    type St = { z: number; cx: number; hw: number; top: number; lo: number; k: number }
    const st: St[] = []
    const n = last - first
    for (let j = 0; j <= n; j++) st.push({ z: Z0 + (first + j) * dz, cx: cx[j], hw: hw[j], top: top[j], lo: lo[j], k: 1 })
    const cap = (e: St, dir: number): St[] =>
      [0.35, 0.65, 0.88, 1].map((u) => ({ ...e, z: e.z + dir * 0.014 * u, k: Math.sqrt(1 - u * u) }))
    const rings = [...cap(st[0], -1).reverse(), ...st, ...cap(st[n], 1)]
    const M = 20
    const P: number[] = []
    const C: number[] = []
    const col = new THREE.Color()
    const point = (r: St, a: number) => {
      const c = Math.cos(a)
      const sn = Math.sin(a)
      const ex = (v: number, e: number) => Math.sign(v) * Math.abs(v) ** e
      // a flat sole and a rounded upper: the lower half is squarer than the top
      const yy = Math.max(r.top / 2 + (r.top / 2) * r.k * ex(sn, sn < 0 ? 0.35 : 0.7), 0)
      const x = r.cx + r.hw * r.k * ex(c, sn < 0 ? 0.4 : 0.7)
      return [x, yy, r.z] as const
    }
    for (let j = 0; j < rings.length - 1; j++) {
      for (let m = 0; m < M; m++) {
        const a0 = (m / M) * Math.PI * 2
        const a1 = ((m + 1) / M) * Math.PI * 2
        const quad = [point(rings[j], a0), point(rings[j + 1], a0), point(rings[j + 1], a1), point(rings[j], a1)]
        const lows = [rings[j], rings[j + 1], rings[j + 1], rings[j]]
        for (const t of [0, 1, 2, 0, 2, 3]) {
          const q = quad[t]
          P.push(q[0], q[1], q[2])
          col.set(q[1] < Math.max(0.022, lows[t].lo - 0.004) ? sole : color)
          C.push(col.r, col.g, col.b)
        }
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3))
    const cnt = P.length / 3
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Array.from({ length: cnt * 4 }, (_, j) => (j % 4 ? 0 : FOOT_BONE[i])), 4))
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: cnt * 4 }, (_, j) => (j % 4 ? 0 : 1)), 4))
    g.computeVertexNormals()
    meshes.push(skinned(g, mat, rig))
  }
  // the foot under the shoe is hidden (the toes would poke through at the tip)
  return { meshes, covers: legCovers(rig, -1, 0.085) }
}

function shoes(rig: BodyRig, outfit: Outfit): Shoes | undefined {
  const spec = SHOES[outfit]
  if (!spec) return undefined
  const { style, color } = spec
  const sole = spec.sole ?? '#1d1918'
  if (style === 'sneaker') return sneakers(rig, color, sole)
  const field = (p: V) => {
    if (style === 'bootie') return 0.165 - p.y
    // a flip flop: the sole under the ball of the foot, a wide band across it and a post between the first two toes
    if (style === 'thong' || style === 'platform') {
      const ax = Math.abs(p.x)
      return Math.max(Math.min(0.008 - p.y, p.z - 0.0), Math.min(0.015 - Math.abs(p.z - 0.03), 0.11 - p.y), Math.min(0.004 - Math.abs(ax - 0.03), 0.04 - Math.abs(p.z - 0.06), 0.03 - p.y))
    }
    // a slide: the sole and one wide strap across the base of the toes
    if (style === 'slide') return Math.max(Math.min(0.008 - p.y, p.z - 0.0), Math.min(0.02 - Math.abs(p.z - 0.055), 0.07 - p.y))
    // an open heel mule: the toes and the front of the foot up the instep
    if (style === 'slipper') return Math.min(0.112 - p.y, p.z + 0.028)
    const pump = Math.min(0.125 - p.y, pumpTop(p.z) - p.y)
    // the ankle strap: a band around the ankle above the heel counter
    return style === 'strap' ? Math.max(pump, Math.min(0.006 - Math.abs(p.y - 0.117), 0.15 - p.y)) : pump
  }
  const body = shell(rig, {
    field,
    offset: (p) => (style === 'slipper' ? (p.y < 0.012 ? 0.009 : 0.008) : p.y < 0.012 ? (style === 'platform' ? 0.008 : 0.003) : 0.0035),
    color: (p) => (p.y < (style === 'slipper' ? 0.0 : style === 'platform' ? 0.014 : style === 'thong' || style === 'slide' ? 0.007 : 0.004) ? sole : color),
    rough: style === 'slipper' ? 0.97 : style === 'bootie' ? 0.55 : 0.28,
    metal: style === 'thong' || style === 'platform' ? 0.45 : 0,
    off: 'down',
    lo: 0,
    hi: 0.17,
    shape: style === 'thong' || style === 'slide' || style === 'platform' ? undefined : (p) => toeBox(p, style === 'slipper'),
  })
  // the heels: a stiletto (block heel on booties) from under the heel cup to the floor, tilted slightly forward
  const meshes = [body.mesh]
  const flat = style === 'slipper' || style === 'thong' || style === 'slide' || style === 'platform'
  // a platform's wedge is wider
  const top = style === 'platform' ? 0.038 : flat ? 0.03 : style === 'bootie' ? 0.017 : 0.011
  const bottom = style === 'platform' ? 0.042 : flat ? 0.034 : style === 'bootie' ? 0.013 : 0.0042
  const mat = material(flat ? 0.97 : 0.3)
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
      col.set(flat ? sole : y < 0.006 ? '#1d1918' : color)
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
  return { garments: [bodice, skirtGarment(skirt, 'up', 0, 1.08, thighCovers(rig, 1.07, 0.0))], skirt }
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
  return { garments: [bodice, skirtGarment(skirt, 'up', 0.3, 1.08, thighCovers(rig, 1.065, 0.3))], skirt }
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
  return { garments: [top, skirtGarment(skirt, 'up', 0.7, 1.0, thighCovers(rig, 0.965, 0.7))], skirt }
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
  return { garments: [shirt, corset, skirtGarment(skirt, 'down', 0.7, 1.02, thighCovers(rig, 0.995, 0.72))], skirt }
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

/** Red satin chemise, semi sheer: thin straps, lace V cups over a sheer lace band, an A-line satin skirt to the upper thigh; an opaque bandeau and brief underneath */
function chemise(rig: BodyRig): Dressed {
  const red = '#a3121f'
  const top = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      const neck = p.z > 0 ? Math.min(1.215 + 1.9 * ax, 1.3 - 0.4 * Math.max(0, ax - 0.09)) : 1.26
      // down to where the skirt starts (two sheer layers overlapping show as a band)
      return Math.max(Math.min(p.y - 1.0, neck - p.y, 0.19 - ax), Math.min(strap(p, 0.085, 0.009), p.y - 1.2))
    },
    offset: () => 0.007,
    color: (p) => {
      // lace cups (scalloped darker red), the sheer band under them, the satin below
      if (p.z > 0 && p.y > 1.2) return Math.sin(p.x * 260) * Math.sin(p.y * 260) > 0.25 ? '#6e0a14' : '#86101b'
      if (p.z > 0 && p.y > 1.165) return '#b4505a'
      return red
    },
    bridge: 'fit',
    off: 'up',
    lo: 1.0,
    hi: 1.47,
    rough: 0.35,
    // sheer: the body under it stays drawn
    opaque: false,
  })
  sheer(top.mesh.material as THREE.MeshStandardMaterial, SHEER)
  const hip = outline(rig.geo, 0.9)
  const skirt = tubeMesh(
    rig,
    rowsDown(1.0, 0.72, 10),
    (y, k, r) => 0.009 + Math.max(0, hip.r[k] + (0.92 - y) * 0.28 - r) * ss(0.97, 0.9, y),
    () => red,
    1,
    sheer(material(0.35), SHEER),
    112,
    1,
  )
  // modest underneath, in the deep red of the lace cups
  const under = '#7a0d17'
  return { garments: [underBandeau(rig, under), underBrief(rig, under), top, skirtGarment(skirt, 'up', 0.72, 1.02, [])], skirt }
}

/** The nightgown's V neckline: its point on the upper chest, flat across to the straps, falling a little toward the arms */
const gownNeck = (ax: number) => Math.min(1.265 + 1.65 * ax, 1.35 - 0.4 * Math.max(0, ax - 0.09))
/** Height of the nightgown's drawstring across the chest (the bow sits at its center, just under the V's point) */
const GOWN_TIE = 1.258

/** Fabric that lets the body show softly through (chiffon); drawn after the opaque layers without writing depth */
function sheer<T extends THREE.Material>(m: T, opacity: number) {
  m.transparent = true
  m.opacity = opacity
  m.depthWrite = false
  return m
}
/** Opacity of the sheer nightwear: about a quarter of the light passes through */
const SHEER = 0.75

/** An opaque bandeau over the bust, worn under sheer nightwear */
function underBandeau(rig: BodyRig, color: string) {
  return shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      const fr = ss(-0.02, 0.04, p.z)
      const top = 1.315 * fr + 1.27 * (1 - fr)
      return Math.min(p.y - 1.19, top - p.y, (p.y > 1.28 ? 0.16 : 0.2) - ax)
    },
    offset: () => 0.0035,
    color: () => color,
    bridge: 'fit',
    off: 'up',
    lo: 1.19,
    hi: 1.33,
    rough: 0.7,
  })
}

/** An opaque brief, worn under sheer nightwear */
const underBrief = (rig: BodyRig, color: string) => shell(rig, { field: brief(() => 1.0, 0.1), offset: () => 0.0035, color: () => color, off: 'down', lo: 0.88, hi: 1.01, rough: 0.7 })

/** Long ivory chiffon nightgown, semi sheer: spaghetti straps, a V neck edged in pink lace, a satin drawstring tied in a bow across the chest, a loose skirt falling to the ankles; an opaque bandeau and brief underneath */
function nightgown(rig: BodyRig): Dressed {
  const ivory = '#f3ece0'
  const top = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      const neck = p.z > 0 ? gownNeck(ax) : 1.27
      // down to where the skirt starts (two sheer layers overlapping show as a band)
      return Math.max(Math.min(p.y - 1.02, neck - p.y, 0.19 - ax), Math.min(strap(p, 0.082, 0.008), p.y - 1.2))
    },
    offset: () => 0.007,
    color: (p) => {
      // the pink lace trim along the V
      if (p.z > 0 && Math.abs(p.x) < 0.06 && p.y > 1.22 && p.y < 1.37 && gownNeck(Math.abs(p.x)) - p.y < 0.014) return Math.sin(p.x * 300 + p.y * 300) > 0 ? '#e3a2b4' : '#efbfcc'
      return ivory
    },
    bridge: 'drape',
    off: 'up',
    lo: 1.02,
    hi: 1.47,
    rough: 0.92,
    // sheer: the body under it stays drawn
    opaque: false,
  })
  sheer(top.mesh.material as THREE.MeshStandardMaterial, SHEER)
  const hip = outline(rig.geo, 0.9)
  const skirt = tubeMesh(
    rig,
    rowsDown(1.03, 0.12, 18),
    // loose from the waist, softly flaring to the ankles
    (y, k, r) => 0.014 + 0.006 * Math.abs(Math.sin((k / ANG) * Math.PI * 9)) * ss(0.9, 0.3, y) + Math.max(0, hip.r[k] + (0.9 - y) * 0.16 - r) * ss(0.98, 0.86, y),
    (y) => (y < 0.15 ? '#e9e0d1' : ivory),
    1,
    sheer(material(0.92), SHEER),
    112,
  )
  // modest underneath: an opaque bandeau over the bust and a brief, in a soft nude ivory
  const nude = '#e2d3be'
  const bandeau = underBandeau(rig, nude)
  const briefs = underBrief(rig, nude)
  // the satin drawstring across the front of her chest (into the side seams), tied at the center: two 4 cm loops and two 9 cm tails
  const o = outline(rig.geo, GOWN_TIE)
  const pts: V[] = []
  for (let k = -ANG / 4; k <= ANG / 4; k++) {
    const a = (k / ANG) * Math.PI * 2
    const r = o.r[(k + ANG) % ANG] + 0.011
    if (Math.abs(Math.sin(a) * r) < 0.118) pts.push(new THREE.Vector3(Math.sin(a) * r, GOWN_TIE, o.zc + Math.cos(a) * r))
  }
  const ribbon = '#fbf8f1'
  const bowAt = new THREE.Vector3(0, GOWN_TIE, frontZ(rig, GOWN_TIE) + 0.011)
  const tie = followBody(rig, mergeGeos([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 80, 0.0022, 6, false), ...bowGeos(bowAt, 0.04, 0.09)]), () => ribbon, 0.32, 0, 'up', 1.2, 1.32)
  return { garments: [bandeau, briefs, top, skirtGarment(skirt, 'up', 0.12, 1.05, []), tie], skirt }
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
  return { garments: [blouse, corset, skirtGarment(skirt, 'down', 0.04, 1.0, thighCovers(rig, 0.985, 0.04))], skirt }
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
  const arm = (i: number) => {
    let top = 0
    for (let j = 1; j < 4; j++) if (bw.getComponent(i, j) > bw.getComponent(i, top)) top = j
    const b = bi.getComponent(i, top)
    return (b >= 8 && b <= 10) || b >= 14
  }
  // the arms are left out: trim lies on the torso and legs
  for (let i = 0; i < bp.count; i++) if (bp.getY(i) > y0 - 0.15 && bp.getY(i) < y1 + 0.04 && !arm(i)) near.push(i)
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

/** Rigid bits stuck onto a garment (pompoms, tinsel, eyes, felt antlers), each part weighted fully to one bone, or taking the skin weights of body vertex `skin` */
function trims(rig: BodyRig, parts: { geo: THREE.BufferGeometry; color: (p: V, k: number) => string; bone: number; skin?: number }[], off: Garment['off'], lo: number, hi: number, rough: number, metal = 0): Garment {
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
      const s = part.skin
      if (s != null) {
        for (let j = 0; j < 4; j++) {
          SI.push(rig.geo.attributes.skinIndex.getComponent(s, j))
          SW.push(rig.geo.attributes.skinWeight.getComponent(s, j))
        }
      } else {
        SI.push(part.bone, 0, 0, 0)
        SW.push(1, 0, 0, 0)
      }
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
    if (y > 1.085 && y < 1.265 && ax < 0.015) return band((x + 0.015) / 0.03, y)
    const e = (1.255 + 1.6 * ax - y) / 1.887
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

/** Ivory linen romper in a teal scarf print: a V neck framed by a border band, balloon sleeves gathered at the wrists, a tie belt with a bow, short loose shorts */
function romper(rig: BodyRig): Dressed {
  const body = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      // the tennis dress's V
      const neck = p.z > 0 ? 1.255 + 1.6 * ax : 1.405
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

/** Pink paisley halter mini: a V neck with straps to a band behind the neck, an open back, a two tier ruffled babydoll skirt */
/** A halter V's edge (|x| by height): from the deep point at `low` out to the bust, then in to the neck; with `slope`, a straight V (|x| per meter of height) until it meets the straps */
const halterEdge = (low: number, slope?: number) => (y: number) => {
  const straps = 0.065 - (0.015 * (y - 1.32)) / 0.13
  if (slope) return Math.min(slope * Math.max(0, y - low), straps)
  return y < 1.32 ? (0.065 * Math.max(0, y - low)) / (1.32 - low) : straps
}
/** A halter bodice: cups either side of a V down to `low`, straps up to a band round the back of the neck, the hem at `hem` */
function halterField(low: number, hem: number, slope?: number) {
  const edge = halterEdge(low, slope)
  return (p: V) => {
    const ax = Math.abs(p.x)
    const cup = Math.max(low - p.y, Math.min(ax - edge(p.y), 1.33 - 1.3 * (ax - 0.08) - p.y))
    const body = Math.min(p.y - hem, p.z > 0 ? cup : hem + 0.02 - p.y, 0.195 - ax)
    const strap = Math.min(0.012 - Math.abs(ax - edge(p.y) - 0.008), 1.465 - p.y, p.y - 1.25, p.z + 0.01)
    const neck = Math.min(0.011 - Math.abs(p.y - 1.452), 0.07 - ax, 0.03 - p.z)
    return Math.max(body, strap, neck)
  }
}
function paisleyHalter(rig: BodyRig): Dressed {
  const bodice = shell(rig, {
    // the tennis dress's V
    field: halterField(1.255, 1.08, 0.625),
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
  return { garments: [bodice, skirtGarment(skirt, 'up', 0.7, 1.12, thighCovers(rig, 1.095, 0.72))], skirt }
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
  return { garments: [shirt, skirtGarment(skirt, 'down', 0.7, 1.07, thighCovers(rig, 1.01, 0.71)), buckle], skirt }
}

/** White boho set: an off the shoulder puff sleeve crop top, a tiered maxi skirt from the natural waist with embroidery and crochet lace bands, a drawstring tie and a gold chain belt */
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
    rowsDown(1.075, 0.035, 30),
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
  // the drawstring tied at the front waist, and a thin gold chain on the waistband
  const z = frontZ(rig, 1.05) + 0.016
  const ties: THREE.BufferGeometry[] = []
  for (const s of [-1, 1]) {
    const g = new THREE.CylinderGeometry(0.0022, 0.0022, 0.16, 5)
    g.translate(0, -0.08, 0)
    g.rotateZ(s * 0.06)
    g.translate(s * 0.006, 1.05, z)
    ties.push(g)
  }
  const knot = new THREE.SphereGeometry(0.006, 8, 6)
  knot.translate(0, 1.05, z)
  ties.push(knot)
  const tie = trims(rig, ties.map((geo) => ({ geo, color: () => '#f4f2ec', bone: 0 })), 'down', 0.85, 1.07, 0.9)
  const chain = trims(rig, [{ geo: hipRing(rig, 1.062, 0.013, 0.0025), color: (_: V, k: number) => (k % 6 < 3 ? '#f0cf78' : '#d9b25a'), bone: 0 }], 'down', 1.0, 1.08, 0.35, 0.35)
  return { garments: [top, skirtGarment(skirt, 'down', 0, 1.09, thighCovers(rig, 1.07, 0.035)), tie, chain], skirt }
}

let camiTex: THREE.Texture | null = null
/** The cami's crinkled white with navy stars, scallops and dots embroidered along the V neckline (placed) */
function camiPrint() {
  if (camiTex) return camiTex
  const navy: RGB = [40, 50, 96]
  const top = (ax: number) => Math.min(1.255 + 1.6 * ax, 1.335 - 1.1 * (ax - 0.07))
  camiTex = placed(512, (x, y) => {
    const ax = Math.abs(x)
    const d = top(ax) - y
    if (y > 1.235 && d > 0 && d < 0.05) {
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
      const line = p.z > 0 ? Math.min(1.255 + 1.6 * ax, 1.335 - 1.1 * (ax - 0.07)) : 1.27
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

/* ---------- exercise outfits ---------- */

/** Socks from the shoe up to `top` (tube socks with stripes near the top when `stripes` is given) */
function socks(rig: BodyRig, top: number, stripes?: string): Garment {
  return shell(rig, {
    field: (p) => Math.min(top - p.y, p.y - 0.06),
    offset: () => 0.0035,
    color: (p) => (stripes && [top - 0.03, top - 0.045, top - 0.06].some((y) => Math.abs(p.y - y) < 0.004) ? stripes : top - p.y < 0.015 ? '#efefec' : '#fbfbf9'),
    off: 'down',
    lo: 0.05,
    hi: top + 0.01,
    rough: 0.95,
  })
}
/** Highest z of her body near (x, y) on the side of x (legs included) */
function bodyFront(rig: BodyRig) {
  const pos = rig.geo.attributes.position
  const bi = rig.geo.attributes.skinIndex
  const bw = rig.geo.attributes.skinWeight
  // the arms are left out: trim lies on the torso and legs
  const torso = Array.from({ length: pos.count }, (_, i) => {
    let top = 0
    for (let j = 1; j < 4; j++) if (bw.getComponent(i, j) > bw.getComponent(i, top)) top = j
    const b = bi.getComponent(i, top)
    return !((b >= 8 && b <= 10) || b >= 14)
  })
  const at = (x: number, y: number, r = 0.012): number => {
    let z = -1
    for (let i = 0; i < pos.count; i++) {
      if (!torso[i]) continue
      const vx = pos.getX(i)
      if ((x !== 0 && Math.sign(vx) !== Math.sign(x)) || Math.abs(vx - x) > r || Math.abs(pos.getY(i) - y) > r) continue
      z = Math.max(z, pos.getZ(i))
    }
    // nothing that close: look wider
    return z < 0 ? (r < 0.1 ? at(x, y, r * 2) : 0.1) : z
  }
  return at
}
/** Crisscross lacing: an X of two cords per step between two rows of eyelets, from y0 down to y1 around x = at (a function of y), lying on her */
function lacing(rig: BodyRig, at: (y: number) => number, y0: number, y1: number, step: number, width: number, lift: number) {
  const front = bodyFront(rig)
  const out: THREE.BufferGeometry[] = []
  for (let y = y0; y > y1; y -= step) {
    const x = at(y)
    const z = front(x, y) + lift
    for (const s of [-1, 1]) {
      const len = Math.hypot(width, step)
      const g = new THREE.BoxGeometry(0.004, len, 0.003)
      g.rotateZ(s * Math.atan2(width, step))
      g.translate(x, y - step / 2, z)
      out.push(g)
    }
    // the eyelets on both sides
    for (const s of [-1, 1]) {
      const e = new THREE.TorusGeometry(0.0028, 0.0011, 4, 10)
      e.translate(x + (s * width) / 2, y, z - 0.001)
      out.push(e)
    }
  }
  return out
}
const mergeGeos = (gs: THREE.BufferGeometry[]) => {
  const parts = gs.map((g) => (g.index ? g.toNonIndexed() : g))
  const n = parts.reduce((t, g) => t + g.attributes.position.count, 0)
  const P = new Float32Array(n * 3)
  let o = 0
  for (const g of parts) {
    P.set(g.attributes.position.array as Float32Array, o)
    o += g.attributes.position.count * 3
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
  return out
}

/** Piping: a thin cord through points (x, y) on her front, lying on the garment (lift above the skin), bending with her */
function piping(rig: BodyRig, lines: [number, number][][], lift: number, radius: number, color: string) {
  const front = bodyFront(rig)
  const geos = lines.map((all) => {
    // points that fall round her side (well behind the middle of her front) would stick out of the silhouette
    const pts = all.filter(([x, y]) => front(x, y) > front(0, y) - 0.045)
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, front(x, y) + lift)))
    return new THREE.TubeGeometry(curve, pts.length * 6, radius, 5, false)
  })
  return followBody(rig, mergeGeos(geos), () => color, 0.6, 0, 'up', 0.1, 1.48)
}
/** Points along x from a to b on the curve y(x) */
const along = (a: number, b: number, n: number, y: (x: number) => number): [number, number][] => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n).map((x) => [x, y(x)])

/** Black sleeveless V neck tennis dress with white piping on the neckline and down the front sides, a flared short skirt; striped tube socks and sneakers */
function tennisDress(rig: BodyRig): Dressed {
  const black = '#18181b'
  const bodice = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      const arm = p.y > 1.29 ? 0.115 - ax : 0.19 - ax
      const neck = (p.z > 0 ? Math.min(1.255 + 1.6 * ax, 1.47) : 1.41 + 0.06 * ss(0.05, 0.085, ax)) - p.y
      return Math.min(p.y - 1.04, neck, arm)
    },
    offset: () => 0.004,
    color: () => black,
    bridge: 'fit',
    off: 'up',
    lo: 1.03,
    hi: 1.47,
    rough: 0.7,
  })
  const hip = outline(rig.geo, 0.88)
  const skirt = tubeMesh(
    rig,
    rowsDown(1.07, 0.72, 14),
    (y, k, r) => 0.006 + Math.max(0, hip.r[k] - r) * ss(1.07, 0.95, y) + (1.04 - y) * 0.16 * ss(1.04, 0.98, y),
    (_y, a) => {
      // the side piping continues down the skirt
      const w = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)))
      return Math.abs(w - 1.05) < 0.035 ? '#f4f4f2' : black
    },
    1,
    material(0.7),
    112,
  )
  // white piping on the V neck (the side lines run down the skirt)
  const trim = piping(rig, [along(-0.085, 0.085, 24, (x) => 1.257 + 1.6 * Math.abs(x))], 0.01, 0.0025, '#f4f4f2')
  return { garments: [bodice, skirtGarment(skirt, 'up', 0.7, 1.08, thighCovers(rig, 1.065, 0.72)), socks(rig, 0.36, '#7c7c80'), trim], skirt }
}

/** Slate blue scoop sports bra with thin racer straps and high rise full length leggings; barefoot for yoga */
function yogaBlue(rig: BodyRig): Dressed {
  const blue = '#5d7d93'
  const bra = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      const top = p.z > 0 ? 1.305 + 0.035 * ss(0.03, 0.1, ax) - 0.05 * ss(0.11, 0.17, ax) : 1.27
      return Math.max(Math.min(p.y - 1.19, top - p.y, 0.19 - ax), Math.min(strap(p, p.z > 0 ? 0.078 : 0.05, 0.014), p.y - 1.26))
    },
    offset: () => 0.004,
    color: () => blue,
    bridge: 'fit',
    off: 'up',
    lo: 1.18,
    hi: 1.48,
    rough: 0.55,
  })
  const leggings = shell(rig, {
    field: (p) => Math.min(1.09 - p.y, p.y - 0.075, Math.abs(p.x) < 0.2 ? 1 : -1),
    offset: () => 0.003,
    color: (p) => (Math.abs(p.y - 0.975) < 0.004 ? '#536f84' : blue),
    off: 'down',
    lo: 0.07,
    hi: 1.1,
    rough: 0.55,
  })
  return { garments: [bra, leggings] }
}

/** Navy V neck corset crop top with black side panels and white crisscross lacing; leggings with a laced high waist band, a black front panel and lace up runs down the front of the legs; white sneakers */
function laceUp(rig: BodyRig): Dressed {
  const navy = '#3a4a66'
  const top = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      const arm = p.y > 1.28 ? 0.13 - ax : 0.19 - ax
      const neck = (p.z > 0 ? Math.min(1.255 + 1.6 * ax, 1.47) : 1.4 + 0.06 * ss(0.05, 0.085, ax)) - p.y
      return Math.min(p.y - 1.115, neck, arm)
    },
    offset: () => 0.004,
    color: (p) => (p.z > 0 && Math.abs(p.x) > 0.1 && p.y < 1.21 ? '#16171c' : navy),
    bridge: 'fit',
    off: 'up',
    lo: 1.1,
    hi: 1.47,
    rough: 0.45,
  })
  const leg = shell(rig, {
    field: (p) => Math.min(1.08 - p.y, p.y - 0.075, Math.abs(p.x) < 0.2 ? 1 : -1),
    offset: () => 0.003,
    color: (p) => {
      const ax = Math.abs(p.x)
      if (p.y > 0.94) return ax > 0.11 && p.z > 0 ? '#16171c' : navy
      // the black panel over the hips and down the front of the thighs
      if (p.y > 0.6 && ax < 0.03 + (p.y - 0.6) * 0.35 && p.z > 0) return '#16171c'
      return navy
    },
    off: 'down',
    lo: 0.07,
    hi: 1.09,
    rough: 0.45,
  })
  const cords = [
    ...[-1, 1].flatMap((s) => lacing(rig, () => s * 0.09, 1.205, 1.12, 0.016, 0.014, 0.008)),
    ...[-1, 1].flatMap((s) => lacing(rig, () => s * 0.075, 1.065, 0.95, 0.016, 0.014, 0.007)),
    // down the front of each leg, following the thigh in toward the knee
    ...[-1, 1].flatMap((s) => lacing(rig, (y) => s * (0.085 - 0.02 * ss(0.75, 0.45, y)), 0.74, 0.3, 0.02, 0.016, 0.006)),
  ]
  const lace = followBody(rig, mergeGeos(cords), () => '#f1ebe6', 0.6, 0, 'down', 0.3, 1.21)
  return { garments: [top, leg, lace] }
}

let ribTex: THREE.Texture | null = null
/** Rib knit: soft vertical ribs */
function ribKnit() {
  ribTex ??= tile(16, (i) => {
    const v = 255 - Math.round(34 * Math.abs(Math.sin(((i + 0.5) / 16) * Math.PI)) ** 3)
    return [v, v, v]
  })
  return ribTex
}
/** Cream ribbed knit V neck tank with wide straps, pearl buttons down the front (the knit gaping open between them) and a split hem; light straight jeans */
function ribTank(rig: BodyRig): Dressed {
  const cream = '#efe7d6'
  const BUTTONS = [1.215, 1.185, 1.155, 1.125, 1.095, 1.065]
  const tank = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      const arm = p.y > 1.29 ? 0.125 - ax : 0.19 - ax
      // a deep V in front down to the first button, a higher scoop behind
      const neck = Math.max((p.z > 0 ? Math.min(1.22 + 1.6 * ax, 1.47) : 1.4 + 0.06 * ss(0.05, 0.085, ax)) - p.y, ax - 0.078)
      let f = Math.min(p.y - 0.985, neck, arm)
      if (p.z > 0.03) {
        // the split below the last button, widening to the hem
        const split = 0.004 + 0.03 * ss(1.06, 0.985, p.y)
        if (p.y < BUTTONS[BUTTONS.length - 1] - 0.006) f = Math.min(f, ax - split)
      }
      return f
    },
    // worn out over the jeans: it stands off a little more where it covers their waist
    offset: (p) => 0.004 + 0.006 * ss(1.09, 1.06, p.y),
    color: () => cream,
    map: ribKnit(),
    uvScale: 150,
    bridge: 'fit',
    off: 'up',
    lo: 0.98,
    hi: 1.47,
    rough: 0.95,
  })
  const front = bodyFront(rig)
  const pearls = BUTTONS.map((y) => {
    const g = new THREE.SphereGeometry(0.0042, 10, 8)
    g.scale(1, 1, 0.6)
    g.translate(0, y, front(0, y) + 0.011)
    return g
  })
  // the knit gapes into small ovals between the buttons, showing skin
  const gaps = BUTTONS.slice(1).map((y, i) => {
    const m = (y + BUTTONS[i]) / 2
    const g = new THREE.CircleGeometry(1, 14)
    g.scale(0.0042, 0.0115, 1)
    g.translate(0, m, front(0, m) + 0.0085)
    return g
  })
  const buttons = followBody(rig, mergeGeos(pearls), () => '#e9e6e8', 0.25, 0.1, 'up', 1.0, 1.25)
  const skin = followBody(rig, mergeGeos(gaps), () => '#c4906c', 0.8, 0, 'up', 1.0, 1.25)
  return { garments: [tank, jeans(rig, 1.02, 1.06, { light: true, rips: false, straight: true }), skin, buttons] }
}

/** Black lace short sleeve blouse over a nude lining: a deep V edged in eyelash trim down to a row of black ball buttons, trim at the sleeves and hem; dark jeans */
function laceBlouse(rig: BodyRig): Dressed {
  const BUTTONS = [1.155, 1.125, 1.095, 1.065, 1.035]
  const vee = (ax: number) => 1.165 + 1.9 * ax
  const blouse = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      const neck = p.z > 0 ? Math.max(Math.min(vee(ax), 1.47) - p.y, ax - 0.078) : 1.41 + 0.06 * ss(0.05, 0.085, ax) - p.y
      let f = Math.min(p.y - 0.995, neck, 0.27 - ax)
      // the front opens a little below the last button
      if (p.z > 0.03 && p.y < BUTTONS[BUTTONS.length - 1] - 0.006) f = Math.min(f, ax - 0.006 - 0.008 * ss(1.03, 0.995, p.y))
      return f
    },
    // over the jeans' waist
    offset: (p) => 0.004 + 0.006 * ss(1.07, 1.04, p.y),
    color: (p) => {
      const ax = Math.abs(p.x)
      // eyelash trim: a dark band along the V, the sleeve ends and the hem
      if (p.z > 0 && p.y < 1.4 && Math.min(vee(ax), 1.47) - p.y < 0.012) return '#1e1b1c'
      if (ax > 0.255 || p.y < 1.01) return '#1e1b1c'
      return '#ffffff'
    },
    bridge: 'fit',
    off: 'up',
    lo: 0.99,
    hi: 1.47,
    rough: 0.75,
    map: lace([58, 46, 44], [176, 142, 122], [12, 11, 13]),
    uvScale: 11,
  })
  const front = bodyFront(rig)
  const balls = BUTTONS.map((y) => {
    const g = new THREE.SphereGeometry(0.0045, 10, 8)
    g.translate(0, y, front(0, y) + 0.011)
    return g
  })
  const gaps = BUTTONS.slice(1).map((y, i) => {
    const m = (y + BUTTONS[i]) / 2
    const g = new THREE.CircleGeometry(1, 14)
    g.scale(0.0035, 0.011, 1)
    g.translate(0, m, front(0, m) + 0.0085)
    return g
  })
  const buttons = followBody(rig, mergeGeos(balls), () => '#141214', 0.2, 0.1, 'up', 1.0, 1.2)
  const skin = followBody(rig, mergeGeos(gaps), () => '#c4906c', 0.8, 0, 'up', 1.0, 1.2)
  return { garments: [blouse, jeans(rig, 1.0, 1.04, { light: false, rips: false, straight: true }), skin, buttons] }
}

/** A white ribbed scoop crop tank (shared by the jacket looks), cropped under the bust */
function cropTank(rig: BodyRig, hem: number) {
  return shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      // a scoop neck with wide straps
      const arm = p.y > 1.29 ? 0.12 - ax : 0.19 - ax
      return Math.min(p.y - hem, Math.max((p.z > 0 ? 1.31 : 1.38) - p.y, ax - 0.07), arm)
    },
    offset: () => 0.004,
    color: () => '#f4f4f2',
    bridge: 'fit',
    off: 'up',
    lo: hem - 0.01,
    hi: 1.47,
    rough: 0.9,
    map: ribKnit(),
    uvScale: 150,
  })
}


/** A cropped leather jacket: long fitted sleeves, open down the front by `gap(y)` (half the opening), seams at these |x| */
function leatherJacket(rig: BodyRig, o: { base: string; seam: string; hem: number; gap: (y: number) => number; seams: number[]; color?: (p: V) => string | null }) {
  return shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      let f = Math.min(p.y - o.hem, sideNeck(p, 1.43, 1.46, 1.49), 0.6 - ax)
      if (p.z > 0.02 && ax < 0.2) f = Math.min(f, ax - o.gap(p.y))
      return f
    },
    // fitted sleeves, a little roomier over the elbow; over the waist of whatever is below
    offset: (p) => 0.011 + 0.004 * ss(0.3, 0.4, Math.abs(p.x)) * ss(0.56, 0.46, Math.abs(p.x)) + 0.004 * ss(1.14, 1.08, p.y),
    color: (p) => o.color?.(p) ?? (o.seams.some((x) => Math.abs(Math.abs(p.x) - x) < 0.003) ? o.seam : o.base),
    bridge: 'fit',
    off: 'up',
    lo: o.hem - 0.01,
    hi: 1.5,
    rough: 0.5,
  })
}
/** The open zip along both front edges of a jacket */
const openZip = (rig: BodyRig, x: number, y0: number, y1: number) =>
  piping(rig, [-1, 1].map((s) => Array.from({ length: 12 }, (_, i): [number, number] => [s * x, y0 + (i * (y1 - y0)) / 11])), 0.017, 0.0022, '#a9abb0')

/** Black cropped leather moto jacket (band collar, open zip front, long sleeves with seams at the elbow) over a white ribbed crop tank; black high waisted jeans */
function motoJacket(rig: BodyRig): Dressed {
  const jacket = leatherJacket(rig, { base: '#1d1c20', seam: '#0b0b0d', hem: 1.19, gap: (y) => 0.045 + 0.03 * ss(1.38, 1.44, y), seams: [0.13, 0.36, 0.48] })
  const pants = shell(rig, {
    field: (p) => Math.min((p.z > 0 ? 1.075 : 1.09) - p.y, p.y - 0.1, Math.abs(p.x) < 0.2 ? 1 : -1),
    offset: (p) => 0.006 + 0.01 * ss(0.8, 0.3, p.y),
    color: (p) => (p.y > 1.05 ? '#141416' : p.y < 0.125 ? '#18181b' : Math.abs(p.x) > 0.1 && p.y > 0.95 ? '#1c1c20' : '#202024'),
    off: 'down',
    lo: 0.08,
    hi: 1.1,
    rough: 0.9,
  })
  return { garments: [cropTank(rig, 1.2), pants, jacket, openZip(rig, 0.049, 1.2, 1.41)] }
}

/** Brown cropped fitted leather jacket with a V front over a full white cotton midi skirt from the waist; gold wedge sandals */
function brownJacket(rig: BodyRig): Dressed {
  // closed at the waist, opening into a V up to the neck
  const jacket = leatherJacket(rig, { base: '#3d2621', seam: '#24150f', hem: 1.07, gap: (y) => 0.004 + 0.625 * Math.max(0, y - 1.255), seams: [0.36, 0.48] })
  const hip = outline(rig.geo, 0.86)
  const skirt = tubeMesh(
    rig,
    rowsDown(1.09, 0.3, 26),
    // a full skirt: flaring from the waist, soft pleats
    (y, k, r) => 0.008 + Math.max(0, hip.r[k] + (0.9 - y) * 0.26 - r) * ss(1.06, 0.92, y) + 0.008 * Math.abs(Math.sin((k / ANG) * Math.PI * 14)) * ss(0.9, 0.5, y),
    (_y, a) => (Math.sin(a * 14) > 0.3 ? '#f4f3ef' : '#ffffff'),
    1,
    material(0.88),
    112,
  )
  return { garments: [skirtGarment(skirt, 'down', 0.25, 1.1, thighCovers(rig, 1.08, 0.25)), jacket], skirt }
}

/** Cream fitted long sleeve bodycon dress to the knee: a standing mandarin collar open at the front over a square keyhole, puffed shoulders, gathered sleeves into deep cuffs */
function bodycon(rig: BodyRig): Dressed {
  const cream = '#efe6d2'
  const top = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      // the collar stands up the neck; a square keyhole below it, the collar parted at the front
      let f = Math.min(p.y - 0.95, sideNeck(p, 1.452, 1.47, 1.475), 0.6 - ax)
      if (p.z > 0.02 && ax < 0.052 && p.y > 1.335) f = Math.min(f, Math.max(ax - 0.052, 1.335 - p.y))
      return f
    },
    offset: (p) => {
      const ax = Math.abs(p.x)
      // puffed sleeve heads; the sleeve gathers into a deep cuff
      return 0.004 + 0.012 * ss(0.17, 0.22, ax) * ss(0.3, 0.24, ax) + 0.008 * ss(0.45, 0.52, ax) * ss(0.55, 0.53, ax)
    },
    color: (p) => (Math.abs(p.x) > 0.535 || p.y > 1.44 ? '#e8dec8' : cream),
    bridge: 'fit',
    off: 'up',
    lo: 0.94,
    hi: 1.5,
    rough: 0.75,
  })
  // the pencil skirt follows the thighs to just above the knee (hips left drawn: they showed through while walking)
  const back = (k: number) => 0.005 * Math.max(0, -Math.cos((k / ANG) * Math.PI * 2))
  const skirt = tubeMesh(rig, rowsDown(1.0, 0.5, 16), (y, k) => 0.008 + 0.004 * ss(0.98, 0.9, y) + back(k), () => cream, 1, material(0.75), 112, 1)
  return { garments: [top, skirtGarment(skirt, 'up', 0.48, 1.02, thighCovers(rig, 0.995, 0.5))], skirt }
}

let acidTex: THREE.Texture | null = null
/** Gray acid wash denim: a twill with cloudy light and dark mottling */
function acidWash() {
  let s = 11
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  acidTex ??= tile(64, (i, j) => {
    // periodic over the tile, so it repeats without seams
    const T = (Math.PI * 2) / 64
    const cloud = 14 * Math.sin(T * (i + 2 * Math.sin(T * j * 2) * 5)) * Math.cos(T * j * 2) + 9 * Math.sin(T * (3 * i - 2 * j) + 1.3)
    const v = 152 + cloud + ((i + j) % 4 < 2 ? 0 : -8) + rnd() * 10
    return [v, v + 2, v + 6]
  })
  return acidTex
}
/** Gray acid wash stretch denim racerback mini dress: a scoop neck, a front zip, curved seams with dark stitching, a flared skater skirt; white sneakers */
function denimDress(rig: BodyRig): Dressed {
  const bodice = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      // a scoop neck; narrow racer straps
      const neck = p.z > 0 ? Math.max(1.3 + 0.03 * ss(0, 0.07, ax) - p.y, ax - 0.085) : Math.max(1.36 - p.y, ax - 0.06 + 0.05 * ss(1.3, 1.1, p.y))
      const arm = p.y > 1.27 ? 0.11 - ax : 0.19 - ax
      return Math.min(p.y - 1.05, neck, arm)
    },
    offset: () => 0.004,
    color: () => '#ffffff',
    bridge: 'fit',
    off: 'up',
    lo: 1.04,
    hi: 1.47,
    rough: 0.85,
    map: acidWash(),
    uvScale: 14,
  })
  const hip = outline(rig.geo, 0.88)
  const skirt = tubeMesh(
    rig,
    rowsDown(1.08, 0.745, 14),
    // a skater skirt: flares out from the waist seam
    (y, k, r) => 0.006 + Math.max(0, hip.r[k] - r) * ss(1.08, 0.96, y) + (1.05 - y) * 0.3 * ss(1.05, 0.98, y),
    (y) => (y < 0.76 ? '#8a8a8a' : '#ffffff'),
    1,
    material(0.85, repeated(acidWash(), 2, 1)),
    112,
  )
  // the front zip, dark stitching on the curved seams and the waist seam
  const zip = piping(rig, [Array.from({ length: 10 }, (_, i): [number, number] => [0.0001, 1.29 - i * 0.022])], 0.008, 0.003, '#8c8f95')
  const seams = piping(
    rig,
    [
      ...[-1, 1].map((s) => Array.from({ length: 10 }, (_, i): [number, number] => [s * (0.05 + 0.02 * Math.sin((i / 9) * Math.PI)), 1.28 - i * 0.025])),
      along(-0.13, 0.13, 24, () => 1.075),
    ],
    0.008,
    0.0012,
    '#5c5f66',
  )
  return { garments: [bodice, skirtGarment(skirt, 'up', 0.73, 1.09, thighCovers(rig, 1.075, 0.745)), zip, seams], skirt }
}

let cordTex: THREE.Texture | null = null
/** Mustard corduroy: soft vertical wales */
function corduroy() {
  cordTex ??= tile(16, (i) => {
    const v = Math.abs(Math.sin(((i + 0.5) / 16) * Math.PI))
    return [Math.round(206 + 30 * v), Math.round(150 + 26 * v), Math.round(24 + 14 * v)]
  })
  return cordTex
}
/** Small brass grommets (rings) lying on her front at these points, lifted off the skin */
function grommets(rig: BodyRig, pts: [number, number][], lift: number) {
  const front = bodyFront(rig)
  return followBody(
    rig,
    mergeGeos(
      pts.map(([x, y]) => {
        const g = new THREE.TorusGeometry(0.0035, 0.0012, 4, 10)
        g.translate(x, y, front(x, y) + lift)
        return g
      }),
    ),
    () => '#c9b48a',
    0.35,
    0.4,
    'up',
    0.8,
    1.4,
  )
}

/** Dark indigo denim halter corset: a mustard corduroy band across the bust with grommets, two mustard flap pockets, a pointed hem, bare midriff; mid rise flared jeans with a mustard corduroy yoke */
function tommie(rig: BodyRig): Dressed {
  const indigo = '#4a5a86'
  // the halter straps run from the band's sides up to the back of the neck
  const halter = (p: V) => Math.min(0.012 - Math.abs(Math.abs(p.x) - (0.085 - (p.y - 1.27) * 0.27)), p.y - 1.2, 1.455 - p.y)
  const corset = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      // a straight top edge above the bust; the hem dips to points under each pocket
      const hem = p.z > 0 ? 1.09 + 0.25 * Math.abs(ax - 0.07) : 1.12
      return Math.max(Math.min(p.y - hem, 1.31 - p.y, p.y > 1.29 ? 0.135 - ax : 0.19 - ax), halter(p))
    },
    offset: (p) => 0.005 + 0.004 * ss(1.21, 1.23, p.y) * ss(1.29, 1.27, p.y),
    color: () => indigo,
    bridge: 'fit',
    off: 'up',
    lo: 1.08,
    hi: 1.47,
    rough: 0.85,
    map: denim(),
    uvScale: 40,
  })
  // the corduroy band across the bust: a second layer over the denim
  const band = shell(rig, {
    field: (p) => Math.min(p.y - 1.215, 1.272 - p.y, 0.19 - Math.abs(p.x), p.z > -0.02 ? 1 : -1),
    offset: () => 0.012,
    color: () => '#ffffff',
    bridge: 'fit',
    off: 'up',
    lo: 1.2,
    hi: 1.3,
    rough: 0.95,
    map: corduroy(),
    uvScale: 220,
  })
  // two pocket flaps
  const front = bodyFront(rig)
  const flaps = followBody(
    rig,
    mergeGeos(
      [-1, 1].map((s) => {
        const g = new THREE.BoxGeometry(0.05, 0.022, 0.004)
        g.translate(s * 0.07, 1.165, front(s * 0.07, 1.165) + 0.011)
        return g
      }),
    ),
    () => '#d9a92a',
    0.95,
    0,
    'up',
    1.1,
    1.2,
  )
  const jeans = shell(rig, {
    field: (p) => Math.min((p.z > 0 ? 1.061 : 1.076) - p.y, p.y - 0.06, Math.abs(p.x) < 0.2 ? 1 : -1),
    offset: (p) => 0.006 + 0.03 * ss(0.5, 0.1, p.y),
    color: () => '#5d6d98',
    off: 'down',
    lo: 0.05,
    hi: 1.085,
    rough: 0.9,
    map: denim(),
    uvScale: 40,
  })
  // the corduroy yoke: a band over the front of the hips
  const yoke = shell(rig, {
    field: (p) => Math.min(1.064 - p.y, p.y - (1.001 + 0.015 * ss(0.03, 0.12, Math.abs(p.x))), p.z > 0 ? 1 : -1, Math.abs(p.x) < 0.2 ? 1 : -1),
    offset: () => 0.01,
    color: () => '#ffffff',
    off: 'down',
    lo: 0.9,
    hi: 1.08,
    rough: 0.95,
    map: corduroy(),
    uvScale: 220,
  })
  const rings = grommets(rig, [...[-0.1, -0.045, 0.045, 0.1].map((x): [number, number] => [x, 1.25]), [-0.08, 1.041], [0.08, 1.041], [0, 1.046]], 0.013)
  return { garments: [jeans, yoke, corset, band, flaps, rings] }
}

/** Burgundy bustier jumpsuit: sweetheart underwire cups on thin straps, a wide self belt with a gold buckle, high waisted wide leg trousers; burgundy pumps */
function bustierJumpsuit(rig: BodyRig): Dressed {
  const wine = '#6e1a2a'
  const suit = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      const top = p.z > 0 ? sweetheart(ax, 1.255) : 1.24
      return Math.max(Math.min(p.y - 0.045, top - p.y, ax < 0.2 || p.y > 1.12 ? 0.19 - ax : -1), Math.min(strap(p, 0.085, 0.006), p.y - 1.2))
    },
    // the cups stand off a little; wide legs from the hips down
    offset: (p) => 0.005 + (p.y > 1.18 && p.z > 0 ? 0.003 : 0) + 0.03 * ss(0.85, 0.25, p.y),
    color: (p) => {
      const ax = Math.abs(p.x)
      // the underwire seams under each cup
      if (p.z > 0.03 && p.y > 1.16 && p.y < 1.21 && Math.abs(p.y - (1.17 + 0.6 * (ax - 0.075) ** 2 * 10)) < 0.004) return '#4e1019'
      return wine
    },
    bridge: 'fit',
    off: 'up',
    lo: 0.04,
    hi: 1.47,
    rough: 0.75,
  })
  const belt = shell(rig, {
    field: (p) => Math.min(p.y - 1.05, 1.095 - p.y, Math.abs(p.x) < 0.2 ? 1 : -1),
    offset: () => 0.012,
    color: () => '#5e1523',
    bridge: 'fit',
    off: 'up',
    lo: 1.03,
    hi: 1.11,
    rough: 0.7,
  })
  // the buckle: a gold rounded frame and its prong, a little left of center
  const front = bodyFront(rig)
  const frame = new THREE.TorusGeometry(0.03, 0.0045, 6, 4)
  frame.rotateZ(Math.PI / 4)
  frame.scale(1.1, 0.75, 1)
  frame.translate(-0.04, 1.072, front(-0.04, 1.072) + 0.02)
  const prong = new THREE.BoxGeometry(0.03, 0.003, 0.003)
  prong.translate(-0.04, 1.072, front(-0.04, 1.072) + 0.021)
  const buckle = followBody(rig, mergeGeos([frame, prong]), () => '#c9a44a', 0.3, 0.6, 'up', 1.0, 1.12)
  return { garments: [suit, belt, buckle] }
}

let mangoTex: THREE.Texture | null = null
/** Butter yellow with small blue mangoes scattered evenly (teardrops with a curled tip, each turned its own way) */
function mangoPrint() {
  if (mangoTex) return mangoTex
  const N = 160
  // a jittered grid: even spacing, never in rows
  const spots: [number, number, number][] = []
  let s = 7
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  for (let gy = 0; gy < 4; gy++) for (let gx = 0; gx < 4; gx++) spots.push([(gx + 0.25 + rnd() * 0.5) * (N / 4), (gy + 0.25 + rnd() * 0.5) * (N / 4), rnd() * Math.PI * 2])
  mangoTex = tile(N, (i, j) => {
    for (const [x, y, rot] of spots) {
      const dx = ((i - x + N * 1.5) % N) - N / 2
      const dy = ((j - y + N * 1.5) % N) - N / 2
      const d = paisleyAt(dx, dy, 7, rot)
      if (d > 0) return d < 0.12 ? [44, 76, 150] : [66, 104, 186]
    }
    return [248, 238, 172]
  })
  return mangoTex
}

/** Butter yellow halter mini sundress in a blue mango print: a gathered halter V to the underbust with a slight ruffle along its edges, tied behind the neck, bare back, a fitted dropped waist with princess seams, a short flared skirt; light sandals */
function mangoDress(rig: BodyRig): Dressed {
  // the V ends at the underbust line
  const edge = (y: number) => (y < 1.32 ? (0.065 * Math.max(0, y - 1.2)) / 0.12 : 0.065 - (0.015 * (y - 1.32)) / 0.13)
  // a slight ruffle along the V: the edge waves and stands off a little
  // (its slope stays under the V's, so the edge never folds over at the center)
  const frill = (y: number) => 0.0012 * Math.sin(y * 300) * ss(1.2, 1.23, y)
  const ruffle = (p: V) => (p.z > 0 && p.y > 1.2 && p.y < 1.45 ? ss(0.014, 0.003, Math.abs(p.x) - edge(p.y)) * (0.5 + 0.5 * Math.sin(p.y * 300)) : 0)
  const bodice = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      const cup = Math.max(1.2 - p.y, Math.min(ax - edge(p.y) - frill(p.y), 1.33 - 1.3 * (ax - 0.08) - p.y))
      // fitted to a dropped waist; the back is bare above the waist
      const body = Math.min(p.y - 0.93, p.z > 0 ? cup : 1.09 - p.y, 0.195 - ax)
      const strap = Math.min(0.013 - Math.abs(ax - edge(p.y) - 0.009), 1.465 - p.y, p.y - 1.3, p.z + 0.01)
      const neck = Math.min(0.011 - Math.abs(p.y - 1.452), 0.07 - ax, 0.03 - p.z)
      return Math.max(body, strap, neck)
    },
    // the gathered cups stand off a little, in soft folds
    offset: (p) => 0.005 + (p.y > 1.17 && p.z > 0 ? 0.003 * Math.abs(Math.sin(p.x * 140)) : 0) + 0.004 * ruffle(p),
    color: (p) => (ruffle(p) > 0.6 || (p.y > 1.15 && p.z > 0 && Math.sin(p.x * 140) > 0.6) ? '#f0e7c0' : '#ffffff'),
    bridge: 'fit',
    off: 'up',
    lo: 0.92,
    hi: 1.47,
    rough: 0.85,
    map: mangoPrint(),
    uvScale: 8,
  })
  const hip = outline(rig.geo, 0.9)
  const skirt = tubeMesh(
    rig,
    rowsDown(0.96, 0.74, 12),
    // flaring from the low hip seam
    (y, k, r) => 0.008 + Math.max(0, hip.r[k] - r) * ss(0.96, 0.9, y) + (0.95 - y) * 0.22 + 0.005 * Math.abs(Math.sin((k / ANG) * Math.PI * 16)) * ss(0.93, 0.85, y),
    () => '#ffffff',
    1,
    material(0.85, repeated(mangoPrint(), 1.2, 1)),
    112,
  )
  return { garments: [bodice, skirtGarment(skirt, 'up', 0.72, 0.98, thighCovers(rig, 0.955, 0.74))], skirt }
}

/** Gold shank buttons (flattened spheres, or bigger glossy pebbles) lying on her front at these points */
function goldButtons(rig: BodyRig, pts: [number, number][], r: number, lift: number, pebble = false, color = '#d4ad52', metal = 0.65) {
  const front = bodyFront(rig)
  return followBody(
    rig,
    mergeGeos(
      pts.map(([x, y]) => {
        const g = new THREE.SphereGeometry(r, 14, 10)
        // a pebble is wider than tall, lumpy and flat
        g.scale(pebble ? 1.25 : 1, pebble ? 0.85 : 1, pebble ? 0.42 : 0.55)
        if (pebble) g.rotateZ(0.35)
        g.translate(x, y, front(x, y) + lift)
        return g
      }),
    ),
    () => color,
    0.25,
    metal,
    'up',
    0.9,
    1.3,
  )
}

/** Butter yellow suit: a sleeveless fitted waistcoat with a V to the upper waist, four gold buttons, princess seams and a short hem ending in two pointed front tips; high waisted wide leg trousers; blush open toe stilettos */
function vestSuit(rig: BodyRig): Dressed {
  const butter = '#f1e19c'
  const vest = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      const arm = p.y > 1.29 ? 0.13 - ax : 0.19 - ax
      // the V down to the first button; the hem drops to a point at each side of the opening
      const neck = p.z > 0 ? Math.max(Math.min(1.255 + 1.55 * ax, 1.47) - p.y, ax - 0.082) : 1.4 + 0.06 * ss(0.05, 0.085, ax) - p.y
      const hem = p.z > 0 ? 0.985 - 0.045 * ss(0.12, 0.012, ax) : 0.99
      let f = Math.min(p.y - hem, neck, arm)
      // the fronts part below the last button
      if (p.z > 0.03 && p.y < 1.07) f = Math.min(f, ax - 0.004 - 0.25 * (1.07 - p.y) * ss(1.07, 1.0, p.y))
      return f
    },
    // over the trousers' waist
    offset: (p) => 0.005 + 0.007 * ss(1.1, 1.05, p.y),
    color: (p) => (p.z > 0.02 && Math.abs(Math.abs(p.x) - 0.075) < 0.0025 && p.y < 1.27 ? '#e3d18a' : butter),
    bridge: 'fit',
    off: 'up',
    lo: 0.93,
    hi: 1.47,
    rough: 0.8,
  })
  const trousers = shell(rig, {
    field: (p) => Math.min((p.z > 0 ? 1.075 : 1.09) - p.y, p.y - 0.035, Math.abs(p.x) < 0.2 ? 1 : -1),
    // wide legs that fall straight from the hips, a front crease
    offset: (p) => 0.007 + 0.034 * ss(0.85, 0.3, p.y),
    color: (p) => (p.z > 0.05 && p.y < 0.85 && Math.abs(Math.abs(p.x) - 0.09) < 0.0025 ? '#e6d491' : butter),
    off: 'down',
    lo: 0.03,
    hi: 1.1,
    rough: 0.8,
  })
  return { garments: [trousers, vest, goldButtons(rig, [[0, 1.235], [0, 1.185], [0, 1.135], [0, 1.085]], 0.0055, 0.014)] }
}

/** A w x h DataTexture that repeats across and is clamped up and down (row 0 is v 0) */
function tileWH(w: number, h: number, px: (i: number, j: number) => [number, number, number]) {
  const d = new Uint8Array(w * h * 4)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) d.set([...px(i, j), 255], (j * w + i) * 4)
  const t = new THREE.DataTexture(d, w, h)
  t.wrapS = THREE.RepeatWrapping
  t.wrapT = THREE.ClampToEdgeWrapping
  t.magFilter = THREE.LinearFilter
  t.colorSpace = THREE.SRGBColorSpace
  t.needsUpdate = true
  return t
}
const IVORY: [number, number, number] = [247, 243, 232]
const CORNFLOWER: [number, number, number] = [104, 146, 214]
const DENIM_BLUE: [number, number, number] = [48, 80, 140]
/** The zigzag and dot border at row r of a band h px tall (null outside the marks), periodic over 16 px across */
function borderAt(i: number, r: number, h: number): [number, number, number] | null {
  if (r < 2 || r >= h - 2) return DENIM_BLUE
  const m = (h - 1) / 2
  const tri = Math.abs(((i % 16) + 16) % 16 - 8) / 8
  const zig = 5 + tri * (h - 10)
  if (Math.abs(r - zig) < 1.3) return CORNFLOWER
  // a dot in each bay of the zigzag, above and below the line
  const up = Math.hypot((((i % 16) + 16) % 16) - 0, r - (m - (h - 10) / 4) + 0) < 1.8
  const dn = Math.hypot((((i + 8) % 16) + 16) % 16, r - (m + (h - 10) / 4)) < 1.8
  if (up || dn) return DENIM_BLUE
  return null
}
let tropBodiceTex: THREE.Texture | null = null
/** The bodice in meters (800 px per meter, from y 1.0 to 1.36): ivory with the border band under the neckline */
function tropicalBodice() {
  tropBodiceTex ??= tileWH(64, 288, (i, j) => (j >= 210 && j < 244 ? (borderAt(i, j - 210, 34) ?? IVORY) : IVORY))
  return tropBodiceTex
}
/** A palm leaf along +u: leaflets with gaps between them and a spine */
function frondAt(u: number, v: number, L: number) {
  if (u < 0 || u > L) return 0
  const w = 0.42 * L * Math.sin((Math.PI * u) / L) ** 0.7
  if (Math.abs(v) > w) return 0
  if (Math.abs(v) < 0.05 * L) return 2
  return ((u / L) * 9 + (Math.abs(v) / L) * 3) % 1 < 0.72 ? 1 : 0
}
let tropSkirtTex: THREE.Texture | null = null
/** The skirt from waist (row 0) to hem: palm trees, monstera and palm leaves, small flowers and stars in two blues; the border band near the hem */
function tropicalSkirt() {
  if (tropSkirtTex) return tropSkirtTex
  const W = 128
  const H = 196
  let s = 23
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  const motifs: { x: number; y: number; kind: number; rot: number }[] = []
  for (let gy = 0; gy < 4; gy++) for (let gx = 0; gx < 3; gx++) motifs.push({ x: (gx + 0.2 + rnd() * 0.6) * (W / 3), y: 10 + (gy + 0.2 + rnd() * 0.6) * 38, kind: (gx + gy * 2) % 5, rot: (rnd() - 0.5) * 1.6 })
  const fill: [number, number][] = []
  for (let k = 0; k < 14; k++) fill.push([rnd() * W, 6 + rnd() * 150])
  tropSkirtTex = tileWH(W, H, (i, j) => {
    if (j >= 170 && j < 186) return borderAt(i, j - 170, 16) ?? IVORY
    if (j >= 186) return IVORY
    for (const m of motifs) {
      const dx = ((i - m.x + W * 1.5) % W) - W / 2
      const dy = m.y - j
      const c = Math.cos(m.rot)
      const n = Math.sin(m.rot)
      const u = dx * c + dy * n
      const v = -dx * n + dy * c
      if (m.kind === 0) {
        // a palm tree: a curved trunk and a crown of fronds
        const t = (v + 16) / 30
        if (t > 0 && t < 1 && Math.abs(u - 4 * t * t) < 1.3 + 0.8 * (1 - t)) return (Math.round(v) & 3) === 0 ? DENIM_BLUE : CORNFLOWER
        for (let f = 0; f < 6; f++) {
          const a = -0.3 + (f / 5) * (Math.PI + 0.6)
          const fu = (u - 4) * Math.cos(a) + (v - 14) * Math.sin(a)
          const fv = -(u - 4) * Math.sin(a) + (v - 14) * Math.cos(a)
          if (frondAt(fu, fv, 13)) return DENIM_BLUE
        }
      } else if (m.kind === 1) {
        // a monstera leaf: a round leaf with slits and holes, on a stem
        const r = Math.hypot(u / 1.1, v - 4) / 11
        const phi = Math.atan2(v - 4, u)
        if (r < 1 && !(r > 0.42 && Math.sin(phi * 9) > 0.55) && !(Math.abs(r - 0.3) < 0.06 && Math.sin(phi * 4) > 0.6)) return Math.abs(u) < 0.8 ? CORNFLOWER : DENIM_BLUE
        if (Math.abs(u) < 0.8 && v < -6 && v > -15) return DENIM_BLUE
      } else if (m.kind === 2) {
        const f = frondAt(v + 14, u, 28)
        if (f) return f === 2 ? DENIM_BLUE : CORNFLOWER
      } else if (m.kind === 3) {
        const col = flowerAt(dx, dy, 5, 5, [CORNFLOWER, DENIM_BLUE])
        if (col) return col
        const col2 = flowerAt(dx - 9, dy + 7, 3.5, 5, [DENIM_BLUE, CORNFLOWER])
        if (col2) return col2
      } else {
        const r = Math.hypot(u, v) / 7
        if (r < 0.32 + 0.68 * ((1 + Math.cos(5 * Math.atan2(v, u))) / 2) ** 3) return CORNFLOWER
      }
    }
    for (const [x, y] of fill) {
      const dx = ((i - x + W * 1.5) % W) - W / 2
      const r = Math.hypot(dx, j - y) / 3.2
      if (r < 0.3 + 0.7 * ((1 + Math.cos(5 * Math.atan2(j - y, dx))) / 2) ** 3) return DENIM_BLUE
    }
    return IVORY
  })
  return tropSkirtTex
}
/** The back of her outline at (x, y): z */
function backZ(rig: BodyRig, x: number, y: number) {
  const o = outline(rig.geo, y)
  let best = Infinity
  let z = o.zc
  for (let k = 0; k < ANG; k++) {
    const a = (k / ANG) * Math.PI * 2
    if (Math.cos(a) > -0.2) continue
    const d = Math.abs(Math.sin(a) * o.r[k] - x)
    if (d < best) {
      best = d
      z = o.zc + Math.cos(a) * o.r[k]
    }
  }
  return z
}

/** Ivory tropical print midi sundress: a square neckline with wide straps, a fitted bodice edged in a blue zigzag and dot border, a smocked back with thin ties crossing above it, a full skirt with a tiered ruffle hem in palm trees, leaves, flowers and stars; nude heeled sandals */
function tropicalDress(rig: BodyRig): Dressed {
  const ivory = '#ffffff'
  const bodice = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      const arm = p.y > 1.29 ? 0.13 - ax : 0.19 - ax
      // straight across in front; lower and straight across the smocked back; wide straps between
      const top = Math.max((p.z > 0 ? 1.31 : 1.24) - p.y, Math.min(ax - 0.075, 1.48 - p.y))
      return Math.min(p.y - 1.02, arm, top)
    },
    // the shirred back stands off in fine ridges
    offset: (p) => 0.005 + (p.z < 0 && p.y < 1.24 ? 0.0025 * Math.abs(Math.sin(p.y * 380)) : 0),
    color: (p) => (p.z < 0 && p.y < 1.24 && Math.sin(p.y * 380) > 0.7 ? '#ece6d6' : ivory),
    bridge: 'fit',
    off: 'up',
    lo: 1.0,
    hi: 1.48,
    rough: 0.88,
    map: (() => {
      const t = tropicalBodice().clone()
      // uv is in meters: 0.08 m across a tile, the band texture spans y 1.0 to 1.36
      t.repeat.set(1 / 0.08, 1 / 0.36)
      t.offset.set(0, -1.0 / 0.36)
      t.needsUpdate = true
      return t
    })(),
    uvScale: 1,
  })
  const ys = rowsDown(1.05, 0.31, 30)
  const hip = outline(rig.geo, 0.86)
  const skirt = tubeMesh(
    rig,
    ys,
    // full from the waist, soft gathers; the last tier stands out in a ruffle
    (y, k, r) => {
      const a = (k / ANG) * Math.PI * 2
      const flare = Math.max(0, hip.r[k] + (0.9 - y) * 0.24 - r) * ss(1.04, 0.92, y)
      const tier = ss(0.46, 0.43, y) * (0.03 + 0.009 * Math.abs(Math.sin(a * 11)))
      return 0.008 + flare + 0.006 * Math.abs(Math.sin(a * 8)) * ss(0.98, 0.6, y) + tier
    },
    () => ivory,
    1,
    (() => {
      const t = tropicalSkirt().clone()
      // four repeats round; v (0 to 2 down the rows) spans the texture once
      t.repeat.set(4 / 6, ys.length / (2 * (ys.length - 1)) - 0.002)
      t.needsUpdate = true
      return material(0.88, t)
    })(),
    112,
  )
  // thin ivory ties from the straps crossing over the upper back
  const ties = followBody(
    rig,
    mergeGeos(
      [1, -1].map((s) => {
        const pts = along(-0.1 * s, 0.105 * s, 10, (x) => 1.335 - ((x * s + 0.1) / 0.205) * 0.095).map(([x, y]) => new THREE.Vector3(x, y, backZ(rig, x, y) - 0.007))
        return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.0028, 5, false)
      }),
    ),
    () => '#f6f1e4',
    0.8,
    0,
    'up',
    1.2,
    1.48,
  )
  return { garments: [bodice, skirtGarment(skirt, 'up', 0.29, 1.06, thighCovers(rig, 1.04, 0.29)), ties], skirt }
}

/** A 3D rosette facing +z at (x, y, z): petal rings spiralling out from a bud, size s */
function rosetteGeos(x: number, y: number, z: number, s: number) {
  const out: THREE.BufferGeometry[] = []
  const bud = new THREE.SphereGeometry(s * 0.28, 10, 8)
  bud.scale(1, 1, 0.8)
  bud.translate(x, y, z + s * 0.12)
  out.push(bud)
  for (let k = 0; k < 4; k++) {
    const ring = new THREE.TorusGeometry(s * (0.32 + k * 0.2), s * (0.1 + k * 0.025), 6, 16)
    // each ring a little lower and tipped open, like petals unfolding
    ring.scale(1, 1, 1.6)
    ring.rotateX(0.25 * (k % 2 ? 1 : -1))
    ring.rotateY(0.2 * (k % 2 ? -1 : 1))
    ring.translate(x, y, z + s * (0.1 - k * 0.05))
    out.push(ring)
  }
  return out
}
/** A leaf facing +z at (x, y, z), pointing along angle a */
function leafGeo(x: number, y: number, z: number, s: number, a: number) {
  const g = new THREE.SphereGeometry(s, 10, 6)
  g.scale(1.7, 0.6, 0.18)
  g.translate(s * 1.5, 0, 0)
  g.rotateZ(a)
  g.translate(x, y, z)
  return g
}

/** Black strapless corset with ivory piping, boning seams and a curved peplum hem, ivory rosettes, leaves and a vine across it; a floor length ivory knife pleated skirt with a short train; black pumps */
function roseGown(rig: BodyRig): Dressed {
  const black = '#141216'
  const bodice = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      // straight across above the bust; the hem curves down over the hips
      const top = p.z > 0 ? 1.295 : 1.27
      const hem = 0.965 - 0.035 * ss(0.05, 0.17, ax)
      return Math.min(p.y - hem, top - p.y, 0.195 - ax)
    },
    // the peplum stands off over the skirt's waist
    offset: (p) => 0.005 + 0.014 * ss(1.02, 0.95, p.y),
    color: () => black,
    bridge: 'fit',
    off: 'up',
    lo: 0.92,
    hi: 1.3,
    rough: 0.55,
  })
  const front = bodyFront(rig)
  const at = (x: number, y: number) => front(x, y) + 0.016
  // the boning seams, then the ivory edge along the neckline
  const seams = piping(rig, [-0.14, -0.075, 0, 0.075, 0.14].map((x) => along(1.0, 1.28, 8, (y) => y).map(([y]) => [x * (1 - 0.15 * (1.28 - y)), y] as [number, number])), 0.007, 0.0018, '#2b282e')
  const edge = piping(rig, [along(-0.165, 0.165, 22, () => 1.293)], 0.007, 0.0026, '#f3ecdc')
  const geos: THREE.BufferGeometry[] = []
  // a rosette at the left neckline, a cluster at the right waist
  const roses: [number, number, number][] = [[-0.115, 1.262, 0.026], [0.1, 1.035, 0.024], [0.13, 1.07, 0.018], [0.075, 1.0, 0.017], [0.125, 1.0, 0.014]]
  for (const [x, y, s] of roses) geos.push(...rosetteGeos(x, y, at(x, y), s))
  const leaves: [number, number, number][] = [[-0.08, 1.27, -0.3], [-0.135, 1.235, -2.2], [0.065, 1.05, 2.4], [0.155, 1.09, 0.6], [0.095, 0.975, -1.4]]
  for (const [x, y, a] of leaves) geos.push(leafGeo(x, y, at(x, y) - 0.008, 0.012, a))
  // the vine trails diagonally from the left neckline down to the right waist
  const vine = along(-0.1, 0.09, 16, (x) => 1.25 - ((x + 0.1) / 0.19) * 0.2 + 0.012 * Math.sin(x * 60)).map(([x, y]) => new THREE.Vector3(x, y, at(x, y) - 0.01))
  geos.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(vine), 60, 0.0022, 5, false))
  for (let k = 2; k < 15; k += 3) {
    const v = vine[k]
    geos.push(leafGeo(v.x, v.y, v.z, 0.007, k % 2 ? 0.9 : -2.3))
  }
  const flowers = followBody(rig, mergeGeos(geos), () => '#f1eadb', 0.8, 0, 'up', 0.95, 1.3)
  const ys = rowsDown(0.99, 0.012, 24)
  const hip = outline(rig.geo, 0.9)
  const P = 36
  const skirt = tubeMesh(
    rig,
    ys,
    (y, k, r) => {
      const a = (k / ANG) * Math.PI * 2
      // knife pleats all one way; flowing out toward the floor, a short train behind
      // the pleats open below the peplum
      const pleat = 0.006 * (((k / ANG) * P) % 1) * ss(0.95, 0.88, y)
      const train = 0.14 * ss(0.3, 0, y) * Math.max(0, -Math.cos(a)) ** 2
      return 0.008 + pleat + Math.max(0, hip.r[k] + (0.9 - y) * 0.16 - r) * ss(0.97, 0.86, y) + train
    },
    (y, a) => (y < 0.93 && ((a / (Math.PI * 2)) * P) % 1 > 0.8 ? '#ddd5c3' : '#f5f0e4'),
    1,
    material(0.75),
    180,
  )
  return { garments: [bodice, skirtGarment(skirt, 'up', 0, 1.02, thighCovers(rig, 0.985, 0.012)), seams, edge, flowers], skirt }
}

/** Royal blue satin ball gown: a strapless sweetheart bodice with golden roses and leaves along the neckline and cascading down to the waist, a full floor length skirt in soft gores; gold pumps */
function blueBallGown(rig: BodyRig): Dressed {
  const blue = '#1f3c9c'
  const top = (ax: number) => sweetheart(ax, 1.255)
  const bodice = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      return Math.min(p.y - 0.97, (p.z > 0 ? top(ax) : 1.27) - p.y, 0.195 - ax)
    },
    offset: () => 0.005,
    // princess seams down the front
    color: (p) => (p.z > 0 && Math.abs(Math.abs(p.x) - 0.07) < 0.003 && p.y < 1.2 ? '#18307f' : blue),
    bridge: 'fit',
    off: 'up',
    lo: 0.95,
    hi: 1.3,
    rough: 0.45,
    metal: 0.1,
  })
  const front = bodyFront(rig)
  const at = (x: number, y: number) => front(x, y) + 0.014
  const geos: THREE.BufferGeometry[] = []
  // a row of roses along the neckline, then a cascade down the left side to the waist
  const roses: [number, number, number][] = [
    [-0.105, 1.258, 0.017], [-0.072, 1.28, 0.02], [-0.032, 1.282, 0.016], [0.032, 1.282, 0.016], [0.072, 1.28, 0.02], [0.105, 1.258, 0.017],
    [-0.075, 1.2, 0.019], [-0.045, 1.15, 0.018], [-0.07, 1.1, 0.016], [-0.03, 1.055, 0.017], [-0.055, 1.01, 0.014],
  ]
  for (const [x, y, sz] of roses) geos.push(...rosetteGeos(x, y, at(x, y), sz))
  const leaves: [number, number, number][] = [[-0.09, 1.24, -2.4], [0.09, 1.24, -0.7], [-0.02, 1.17, 0.4], [-0.095, 1.13, 2.8], [-0.008, 1.08, 0.2]]
  for (const [x, y, a] of leaves) geos.push(leafGeo(x, y, at(x, y) - 0.006, 0.011, a))
  const roseTrim = followBody(rig, mergeGeos(geos), () => '#e0b54e', 0.4, 0.45, 'up', 0.95, 1.31)
  const ys = rowsDown(0.985, 0.01, 30)
  const hip = outline(rig.geo, 0.9)
  const G = 14
  const light = new THREE.Color('#2c50bd')
  const skirt = tubeMesh(
    rig,
    ys,
    (y, k, r) => {
      const a = (k / ANG) * Math.PI * 2
      // a bell that billows out right below the waist, soft folds between the gores, a little longer at the back
      const bell = 0.34 * Math.max(0, 0.93 - y) * ss(0.95, 0.8, y) + 0.06 * ss(0.8, 0.2, y)
      const fold = 0.012 * (0.5 + 0.5 * Math.cos(a * G)) * ss(0.85, 0.5, y)
      const back = 0.05 * ss(0.3, 0, y) * Math.max(0, -Math.cos(a)) ** 2
      return 0.008 + Math.max(0, hip.r[k] - r) * ss(0.97, 0.9, y) + bell + fold + back
    },
    (y, a) => `#${new THREE.Color(blue).lerp(light, (0.5 + 0.5 * Math.cos(a * G)) * ss(0.85, 0.5, y)).getHexString()}`,
    1,
    material(0.6),
    180,
  )
  return { garments: [bodice, skirtGarment(skirt, 'up', 0, 1.0, thighCovers(rig, 0.98, 0.01)), roseTrim], skirt }
}

/** One fairy wing in the xy plane from the origin (its root) outward to +x: a rounded teardrop, `w` long and `h` wide, tipped by `lift` */
function wingGeo(w: number, h: number, lift: number) {
  const sh = new THREE.Shape()
  sh.moveTo(0, 0)
  sh.bezierCurveTo(w * 0.2, h * 0.9 + lift * 0.3, w * 0.85, h * 0.8 + lift, w, lift)
  sh.bezierCurveTo(w * 0.95, -h * 0.35 + lift * 0.6, w * 0.4, -h * 0.4, 0, 0)
  return new THREE.ShapeGeometry(sh, 16)
}

/** Sky blue fairy tale ball gown: a strapless sweetheart bodice with a golden vine trailing along the neckline and down to the waist, golden roses growing on it, a vine belt, a full sparkling skirt; a gold tiara with blue gems and sheer fairy wings; pale pumps */
function fairyGown(rig: BodyRig): Dressed {
  const sky = '#8fb8e8'
  const pale = new THREE.Color('#cfe2f8')
  const gold = '#e3b850'
  const top = (ax: number) => sweetheart(ax, 1.255)
  const bodice = shell(rig, {
    field: (p) => Math.min(p.y - 0.97, (p.z > 0 ? top(Math.abs(p.x)) : 1.27) - p.y, 0.195 - Math.abs(p.x)),
    offset: () => 0.005,
    color: () => sky,
    bridge: 'fit',
    off: 'up',
    lo: 0.95,
    hi: 1.3,
    rough: 0.45,
    metal: 0.1,
  })
  const front = bodyFront(rig)
  const at = (x: number, y: number, lift = 0.01) => new THREE.Vector3(x, y, front(x, y) + lift)
  const geos: THREE.BufferGeometry[] = []
  // the vine: along the neckline from right to left, then winding down the left side to the waist
  const path = [
    ...along(0.1, -0.1, 16, (x) => top(Math.abs(x)) - 0.012),
    ...Array.from({ length: 12 }, (_, i): [number, number] => {
      const y = 1.2 - i * 0.018
      return [-0.08 + 0.035 * Math.sin(i * 0.9), y]
    }),
  ]
  const vine = path.map(([x, y]) => at(x, y, 0.009))
  geos.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(vine), 160, 0.0024, 6, false))
  // tendrils and leaves along it, roses growing on it
  for (let k = 1; k < vine.length - 1; k += 2) {
    const v = vine[k]
    geos.push(leafGeo(v.x, v.y, v.z, 0.008, k % 4 === 1 ? 0.8 : -2.4))
  }
  for (const k of [2, 6, 10, 14, 19, 23, 27]) {
    const v = vine[k]
    geos.push(...rosetteGeos(v.x, v.y, v.z + 0.002, k % 8 === 2 ? 0.02 : 0.016))
  }
  const roses = followBody(rig, mergeGeos(geos), () => gold, 0.35, 0.5, 'up', 0.95, 1.31)
  // a twisted golden vine belt at the waist
  const belt = trims(rig, [{ geo: hipRing(rig, 0.985, 0.012, 0.003), color: (_: V, k: number) => (k % 10 < 4 ? '#f2cf6c' : '#c99a3a'), bone: 0 }], 'down', 0.9, 1.0, 0.35, 0.45)
  const ys = rowsDown(0.985, 0.01, 30)
  const hip = outline(rig.geo, 0.9)
  const G = 12
  const skirt = tubeMesh(
    rig,
    ys,
    (y, k, r) => {
      const a = (k / ANG) * Math.PI * 2
      const bell = 0.34 * Math.max(0, 0.93 - y) * ss(0.95, 0.8, y) + 0.06 * ss(0.8, 0.2, y)
      // soft gathered folds, a scalloped hem a little longer at the back
      const fold = 0.014 * (0.5 + 0.5 * Math.cos(a * G)) * ss(0.85, 0.5, y)
      const back = 0.05 * ss(0.3, 0, y) * Math.max(0, -Math.cos(a)) ** 2
      return 0.008 + Math.max(0, hip.r[k] - r) * ss(0.97, 0.9, y) + bell + fold + back
    },
    (y, a) => {
      // lighter toward the hem and on the folds, with a faint shimmer
      const f = 0.5 + 0.5 * Math.cos(a * G)
      // a faint shimmer that catches the light across the folds
      const shimmer = 0.08 * Math.max(0, Math.sin(a * 37 + y * 60))
      return `#${new THREE.Color(sky).lerp(pale, 0.25 * f + 0.45 * ss(0.8, 0.05, y) + shimmer).getHexString()}`
    },
    1,
    material(0.55),
    180,
  )
  // the tiara: a gold band round her head under the hair line, five spires rising in front, blue gems
  // tipped back like a crown: just above the hairline in front, higher behind, hugging her head (over the hair) all round
  const ringY = (a: number) => 1.622 - 0.022 * (Math.cos(a) - 1) / 2
  const hugAt = (a: number) => {
    const y = ringY(a)
    const o = outline(rig.geo, y)
    const r = o.r[Math.round(((((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2)) * ANG) % ANG] + 0.021
    return new THREE.Vector3(Math.sin(a) * r, y, o.zc + Math.cos(a) * r)
  }
  const parts: { geo: THREE.BufferGeometry; color: (p: V, k: number) => string; bone: number }[] = []
  const ring = Array.from({ length: 36 }, (_, k) => hugAt((k / 36) * Math.PI * 2))
  parts.push({ geo: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ring, true), 96, 0.0028, 6, true), color: () => gold, bone: 4 })
  for (const [a, h] of [[0, 0.05], [0.32, 0.034], [-0.32, 0.034], [0.62, 0.022], [-0.62, 0.022]] as [number, number][]) {
    const { x, y, z } = hugAt(a)
    const spire = new THREE.ConeGeometry(0.011 * (h / 0.05) + 0.004, h, 4)
    spire.scale(1, 1, 0.35)
    spire.rotateY(a)
    spire.translate(x, y + h / 2 - 0.002, z)
    parts.push({ geo: spire, color: () => gold, bone: 4 })
    const gem = new THREE.OctahedronGeometry(0.0055 * (h / 0.05) + 0.002)
    gem.translate(x + Math.sin(a) * 0.003, y + 0.006, z + Math.cos(a) * 0.003)
    parts.push({ geo: gem, color: () => '#4f86e8', bone: 4 })
  }
  const tiara = trims(rig, parts, 'up', 1.58, 1.75, 0.3, 0.6)
  // the wings: an upper and a lower pair on her upper back, angled out and back, sheer and pearly
  const back = outline(rig.geo, 1.28)
  const bz = back.zc - back.r[Math.round(ANG / 2)] - 0.012
  const wings: { geo: THREE.BufferGeometry; color: (p: V, k: number) => string; bone: number }[] = []
  for (const s of [-1, 1]) {
    for (const [w, h, lift, tilt, y] of [[0.42, 0.2, 0.16, 0.5, 1.3], [0.28, 0.13, -0.1, -0.35, 1.22]] as number[][]) {
      const g = wingGeo(w, h, lift)
      g.rotateZ(tilt * 0.4)
      // sweep backward out of the body plane
      g.rotateY(0.55)
      if (s < 0) g.scale(-1, 1, 1)
      g.translate(s * 0.03, y, bz)
      wings.push({
        geo: g,
        color: (p) => {
          // pearly: lilac at the root to pale aqua at the tips, a gold edge glint near the outline
          const t = Math.min(1, Math.abs(p.x) / w)
          return `#${new THREE.Color('#e8d4ff').lerp(new THREE.Color('#c8f2ff'), t).getHexString()}`
        },
        bone: 2,
      })
    }
  }
  const wingSet = trims(rig, wings, 'up', 1.1, 1.5, 0.2, 0.2)
  const wm = wingSet.mesh.material as THREE.MeshStandardMaterial
  wm.transparent = true
  wm.opacity = 0.42
  wm.depthWrite = false
  wm.emissive = new THREE.Color('#5a4a7a')
  wingSet.mesh.renderOrder = 2
  return { garments: [bodice, skirtGarment(skirt, 'up', 0, 1.0, thighCovers(rig, 0.98, 0.01)), roses, belt, tiara, wingSet], skirt }
}

/* ---------- wedding lehengas ---------- */

/** A bridal lehenga's colors and cut (the red one and the ivory one share all their parts) */
interface LehengaStyle {
  /** Skirt ground and zari (metal thread) embroidery */
  ground: RGB
  zari: RGB
  /** The hem: a green floral border band edged in the ground color, or a stack of thin gold stripes */
  hem: 'border' | 'stripes'
  /** 'climb': paisleys and vines rising from the hem, sequin buttis above; 'jaal': a gold lattice of vines and flowers all over */
  work: 'climb' | 'jaal'
  blouse: string
  blouseZari: string
  /** A scooped neckline with short sleeves, or a high round neck with long sheer sleeves */
  neck: 'scoop' | 'high'
  scarf: {
    ground: RGB
    dots: RGB
    border: RGB
    /** Net you can see through */
    sheer: boolean
    /** Over the back of her head too */
    veil: boolean
    /** Where the front ends and the back stop (m) */
    front: number
    back: number
    /** How far in from the shoulder tips it stays (m), off the sleeves */
    inset?: number
    /** Worn as a stole: around the back of her neck only, both ends hanging straight down the front (nothing down the back, off the arms) */
    stole?: boolean
  }
  /** The blouse in the skirt's zari embroidery, with embroidered gold trims along the neckline, the hem and the cuffs */
  blouseWork?: boolean
  bangles: string[]
  /** Where the skirt's waistband starts (m; default 0.985, low on the hips) */
  waist?: number
  /** A long layered gold necklace (rani haar) under the choker */
  haar: boolean
}

const LEHENGA_RED: LehengaStyle = {
  ground: [138, 14, 30],
  zari: [228, 184, 88],
  hem: 'border',
  work: 'climb',
  blouse: '#8a0f1f',
  blouseZari: '#e0b455',
  neck: 'scoop',
  scarf: { ground: [12, 108, 70], dots: [236, 194, 96], border: [150, 16, 34], sheer: false, veil: false, front: 0.68, back: 0.66, inset: 0.035, stole: true },
  blouseWork: true,
  // at the natural waist, just under the cropped blouse
  waist: 1.105,
  bangles: ['#d9ad4f', '#a3122b', '#e2bb5c', '#c41e3a'],
  haar: false,
}
const LEHENGA_IVORY: LehengaStyle = {
  ground: [238, 226, 200],
  zari: [206, 160, 70],
  hem: 'stripes',
  work: 'jaal',
  blouse: '#efe3c9',
  blouseZari: '#cfa04a',
  neck: 'high',
  scarf: { ground: [246, 238, 220], dots: [212, 168, 76], border: [214, 170, 78], sheer: true, veil: true, front: 0.5, back: 0.46 },
  // 2.5 cm under the navel (an exception to the trousers' rule)
  waist: 1.095,
  bangles: ['#d6a84c', '#e9c66a'],

  haar: true,
}

const SILVER: RGB = [214, 214, 222]
const lehengaTex = new Map<LehengaStyle, THREE.Texture>()
/** The skirt from waist (row 0) to hem, 1/6 of the way round: embroidery over the ground, the hem band in the bottom quarter */
function lehengaSkirt(st: LehengaStyle) {
  const old = lehengaTex.get(st)
  if (old) return old
  const W = 128
  const H = 256
  const B = 66
  const top = H - B
  const { ground, zari } = st
  const dark: RGB = [ground[0] * 0.75, ground[1] * 0.75, ground[2] * 0.75]
  const wrap = (v: number, n: number) => ((v % n) + n) % n
  const t = tileWH(W, H, (i, j) => {
    if (j >= top) {
      const r = j - top
      if (st.hem === 'border') {
        if (r < 2 || (r >= B - 8 && r < B - 6)) return zari
        if (r >= B - 6) return ground
        const fl = flowerAt(wrap(i, 32) - 16, r - 30, 10, 6, [zari, SILVER])
        if (fl) return fl
        if (Math.abs(r - 30 - 13 * Math.sin(((i + 16) / 32) * Math.PI)) < 1.3) return SILVER
        if (wrap(i + 16, 32) < 2 && wrap(r, 9) < 2) return zari
        return [26, 100, 60]
      }
      // stacked gold stripes, the last one the widest (the edge)
      if (r >= B - 6) return zari
      const k = r % 8
      return k < 4 ? (k === 1 ? [240, 206, 120] : zari) : ground
    }
    if (st.work === 'climb') {
      const up = top - j
      // a row of large paisleys and flowers above the border, smaller ones above them, vines climbing between
      const m1 = up < 64 ? paisleyColor(paisleyAt(wrap(i, 64) - 18, up - 30, 13, 1.2), [zari, dark, SILVER, zari]) ?? flowerAt(wrap(i, 64) - 50, up - 26, 12, 5, [zari, SILVER]) : null
      if (m1) return m1
      const m2 = up >= 64 && up < 110 ? paisleyColor(paisleyAt(wrap(i + 32, 64) - 18, up - 86, 8, -1.9), [zari, dark, SILVER, zari]) ?? flowerAt(wrap(i + 32, 64) - 50, up - 84, 7, 6, [zari, SILVER]) : null
      if (m2) return m2
      if (up < 150 && Math.abs(wrap(i, 64) - 34 - 7 * Math.sin(up / 9)) < 1.1) return zari
      if (up < 150 && wrap(up, 12) < 3 && Math.abs(wrap(i, 64) - 34 - 7 * Math.sin(up / 9) - (wrap(up, 24) < 12 ? 3 : -3)) < 2) return zari
      // sequin buttis: staggered small dots, a tiny flower here and there
      const row = Math.floor(j / 14)
      const dx = wrap(i + (row % 2) * 8, 16) - 8
      const dy = wrap(j, 14) - 7
      if (dx * dx + dy * dy < (row % 3 === 0 ? 4.5 : 2.2)) return row % 3 === 0 ? zari : [250, 228, 160]
      return ground
    }
    // jaal: two families of wavy vines crossing in a lattice, a flower at every crossing, a small paisley in every cell
    const a = wrap(i + j + 4 * Math.sin(j / 6), 32)
    const b = wrap(i - j + 4 * Math.sin(j / 6), 32)
    if (Math.min(a, 32 - a) < 1.1 || Math.min(b, 32 - b) < 1.1) return zari
    const fl = flowerAt(wrap(i, 32) - 16, wrap(j, 32) - 16, 6, 6, [zari, [250, 230, 170]])
    if (fl) return fl
    const p = paisleyColor(paisleyAt(wrap(i, 32) - 2, wrap(j + 16, 32) - 16, 3.5, 0.8), [zari, ground, zari, zari])
    if (p) return p
    if (wrap(i * 7 + j * 13, 23) === 0) return [252, 236, 186]
    return ground
  })
  lehengaTex.set(st, t)
  return t
}

const choliTex = new Map<LehengaStyle, THREE.Texture>()
/** The blouse's zari work, 10 cm per tile: a paisley and flowers in gold and silver, sequin buttis between, on the skirt's ground */
function choliWork(st: LehengaStyle) {
  const old = choliTex.get(st)
  if (old) return old
  const { ground, zari } = st
  const dark: RGB = [ground[0] * 0.75, ground[1] * 0.75, ground[2] * 0.75]
  const wrap = (v: number, n: number) => ((v % n) + n) % n
  const t = tile(64, (i, j) => {
    const m = paisleyColor(paisleyAt(i - 18, j - 34, 8, 1.2), [zari, dark, SILVER, zari]) ?? flowerAt(i - 48, j - 46, 7, 6, [zari, SILVER]) ?? flowerAt(wrap(i + 16, 64) - 16, j - 12, 5, 5, [zari, SILVER])
    if (m) return m
    // a curling vine from the paisley's tail to the flowers
    if (Math.abs(j - 22 - 5 * Math.sin(i / 7)) < 0.9 && i > 30) return zari
    const row = Math.floor(j / 8)
    const dx = wrap(i + (row % 2) * 4, 8) - 4
    const dy = wrap(j, 8) - 4
    if (dx * dx + dy * dy < 1.6 && wrap(i * 5 + j * 3, 3) === 0) return [250, 228, 160]
    return ground
  })
  choliTex.set(st, t)
  return t
}
const trimTex = new Map<LehengaStyle, THREE.Texture>()
/** Embroidered gold trim, 1.4 cm per tile: a bright flower with a silver heart on gold, ground colored beads between */
function zariTrim(st: LehengaStyle) {
  const old = trimTex.get(st)
  if (old) return old
  const { ground, zari } = st
  const t = tile(16, (i, j) => {
    const f = flowerAt(i - 8, j - 8, 5.5, 5, [[250, 222, 140], SILVER])
    if (f) return f
    const dx = Math.min(i, 16 - i)
    const dy = Math.min(j, 16 - j)
    if (dx * dx + dy * dy < 4) return ground
    return (i + j) % 4 < 2 ? zari : [zari[0] * 0.82, zari[1] * 0.82, zari[2] * 0.82]
  })
  trimTex.set(st, t)
  return t
}

const scarfTex = new Map<string, THREE.Texture>()
/**
 * The dupatta's cloth: `edge` true is a panel across (u 0 to 1: a wide border on both long edges, polka dots between,
 * 10 cm per tile down), false is the dotted ground alone (for the part lying on her shoulders)
 */
function scarfCloth(st: LehengaStyle, edge: boolean) {
  const key = `${st.blouse}:${edge}`
  const old = scarfTex.get(key)
  if (old) return old
  const { ground, dots, border } = st.scarf
  const dot = (i: number, j: number): RGB => {
    const row = Math.floor(j / 8)
    const dx = ((i + (row % 2) * 4) % 8) - 4
    const dy = (j % 8) - 4
    return dx * dx + dy * dy < 3 ? dots : ground
  }
  const t = edge
    ? tileWH(64, 32, (i, j) => {
        const e = Math.min(i, 63 - i)
        if (e < 9) return e === 1 || e === 7 || (e > 2 && e < 6 && j % 6 < 2) ? dots : border
        return dot(i, j)
      })
    : tile(16, dot)
  if (edge) t.wrapT = THREE.RepeatWrapping
  scarfTex.set(key, t)
  return t
}

/** The dupatta's sheer or opaque material over a texture */
function scarfMaterial(st: LehengaStyle, map: THREE.Texture) {
  const m = material(0.75, map)
  if (st.scarf.sheer) {
    m.transparent = true
    m.opacity = 0.5
    m.depthWrite = false
  }
  return m
}

/**
 * A cloth panel round her between angles a0 and a1 (0 in front, +x at π/2): per row (from the top down) and column a
 * radius and a center z; skinned like a skirt (legs: how much the thighs carry it) or rigidly to one bone. Texture u runs
 * u0 to u1 across, v is the height in tenths of a meter.
 */
function panel(rig: BodyRig, ys: number[], a0: number, a1: number, grid: [number, number][][], mat: THREE.Material, u: [number, number], legs: number, bone = -1, v: [number, number] = [10, 0], yOf?: (j: number, c: number) => number): Garment {
  const cols = grid[0].length - 1
  const n = ys.length * (cols + 1)
  const vs = v
  const P = new Float32Array(n * 3)
  const C = new Float32Array(n * 3).fill(1)
  const UV = new Float32Array(n * 2)
  const SI = new Uint16Array(n * 4)
  const SW = new Float32Array(n * 4)
  ys.forEach((row, j) => {
    for (let c = 0; c <= cols; c++) {
      // a panel with a shaped hem gives each column its own heights
      const y = yOf ? yOf(j, c) : row
      const a = a0 + ((a1 - a0) * c) / cols
      const [r, zc] = grid[j][c]
      const x = Math.sin(a) * r
      const z = zc + Math.cos(a) * r
      const v = j * (cols + 1) + c
      P.set([x, y, z], v * 3)
      UV.set([u[0] + ((u[1] - u[0]) * c) / cols, y * vs[0] + vs[1]], v * 2)
      const w: [number, number][] = bone >= 0 ? [[bone, 1]] : tubeWeights(x, y, z, legs)
      w.forEach(([b, wt], q) => {
        SI[v * 4 + q] = b
        SW[v * 4 + q] = wt
      })
    }
  })
  const I: number[] = []
  for (let j = 0; j < ys.length - 1; j++) {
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
  // hanging with the skirt: drapes with it when she sits (skirtDrape)
  mesh.userData.hang = bone < 0
  return { mesh, rest: P.slice(), off: 'up', lo: ys[ys.length - 1], hi: ys[0], covers: [], shell: true }
}

const ringCache = new WeakMap<THREE.BufferGeometry, Map<number, ReturnType<typeof outline>>>()
/** Her outline at height y (cached) */
function ringAt(rig: BodyRig, y: number) {
  let m = ringCache.get(rig.geo)
  if (!m) ringCache.set(rig.geo, (m = new Map()))
  let o = m.get(y)
  if (!o) m.set(y, (o = outline(rig.geo, y)))
  return o
}
/** The outline index of angle a */
const angleK = (a: number) => Math.round(((((a / (Math.PI * 2)) * ANG) % ANG) + ANG) % ANG) % ANG
/** A hanging panel's radius and center per row (top down) and column: on her plus out(y, k, r), falling straight from the bust */
function hangGrid(rig: BodyRig, rows: number[], a0: number, a1: number, cols: number, out: (y: number, k: number, r: number) => number) {
  const R: [number, number][][] = []
  rows.forEach((y, j) => {
    const o = ringAt(rig, y)
    R.push(
      Array.from({ length: cols + 1 }, (_, c) => {
        const k = angleK(a0 + ((a1 - a0) * c) / cols)
        const r = o.r[k] + out(y, k, o.r[k])
        return [j ? Math.max(r, R[j - 1][c][0] - 0.12 * (rows[j - 1] - y)) : r, o.zc] as [number, number]
      }),
    )
  })
  return R
}
/** Her front with the cleavage bridged (necklaces and trims lying across the chest) */
function frontOver(rig: BodyRig) {
  const body = bodyFront(rig)
  const chest = chestFront(rig.geo)
  const bustY = bust(chest).y
  const v = new THREE.Vector3()
  // over a bra the cups are fuller (bulk at x, the bridge raised with the cups' row)
  const bulk = (x: number, y: number) => (braCups ? CUP_BULK * cupAt(v.set(x, y, 0.1), bustY) : 0)
  return (x: number, y: number) => Math.max(body(x, y) + bulk(x, y), y > 1.14 && y < 1.36 ? bridgeZ(chest, x, y) + bulk(CUP_X, y) : 0)

}
/** Where a scarf lying on her shoulders stops: inside the shoulder point, so nothing lies on her arms */
const SCARF_EDGE = 0.155
/** A scarf lying on her shoulders and upper back, never past the shoulder points onto the arms; `inset` keeps it that far further in */
function scarfYoke(rig: BodyRig, map: THREE.Texture, sheer: boolean, inset = 0) {
  const edge = SCARF_EDGE - inset
  const yoke = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      const back = Math.min(edge - ax, p.y - 1.27, 1.45 - p.y, -0.005 - p.z)
      const top = Math.min(ax - 0.07, edge - ax, p.y - 1.36, 1.45 - p.y)
      // the front of the shoulder, where the hanging ends begin
      const front = Math.min(ax - 0.11, edge - ax, p.y - 1.31, 1.45 - p.y, p.z + 0.01)
      return Math.max(back, top, front)
    },
    offset: () => 0.016,
    color: () => '#ffffff',
    off: 'up',
    lo: 1.2,
    hi: 1.5,
    rough: 0.75,
    opaque: false,
    map,
    uvScale: 1 / 0.03,
  })
  if (sheer) {
    const m = yoke.mesh.material as THREE.MeshStandardMaterial
    m.transparent = true
    m.opacity = 0.5
    m.depthWrite = false
  }
  return yoke
}

/** A scarf worn as a stole: a narrow collar round the back and sides of her neck base (her shoulders stay free), where the ends hanging down the front begin */
function scarfStole(rig: BodyRig, map: THREE.Texture) {
  return shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      // narrowing toward its lower edge, so it hugs the base of her neck instead of spreading over her upper back
      const back = Math.min(0.098 - ax - 0.6 * Math.max(0, 1.43 - p.y), p.y - 1.39, 1.465 - p.y, -0.01 - p.z)
      // the sides only: in front the ends take over from it
      const top = Math.min(ax - 0.055, 0.098 - ax, p.y - 1.385, 1.465 - p.y, 0.01 - p.z)
      return Math.max(back, top)
    },
    offset: () => 0.016,
    color: () => '#ffffff',
    off: 'up',
    lo: 1.3,
    hi: 1.5,
    rough: 0.75,
    opaque: false,
    map,
    uvScale: 1 / 0.03,
  })
}

/** A ring of points hugging her outline at height y, pushed out by `out`, from angle a0 to a1 */
function hugRing(rig: BodyRig, y: number, out: number, a0 = 0, a1 = Math.PI * 2, n = 60) {
  const o = outline(rig.geo, y)
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + ((a1 - a0) * i) / n
    const r = o.r[Math.round((((a / (Math.PI * 2)) * ANG) % ANG + ANG) % ANG) % ANG] + out
    return new THREE.Vector3(Math.sin(a) * r, y, o.zc + Math.cos(a) * r)
  })
}

const RUBY = '#a8122a'
const PEARL = '#f3ecdc'
const ball = (r: number, p: V) => new THREE.SphereGeometry(r, 8, 6).translate(p.x, p.y, p.z)

/** Bridal jewelry: a wide gold choker with rubies and pearl drops, a rani haar if the style has one, bangles stacked on both forearms */
function bridalJewels(rig: BodyRig, st: LehengaStyle): Garment[] {
  const gold = `#${new THREE.Color().setRGB(st.zari[0] / 255, st.zari[1] / 255, st.zari[2] / 255, THREE.SRGBColorSpace).getHexString()}`
  const neck: { geo: THREE.BufferGeometry; color: (p: V, k: number) => string; bone: number }[] = []
  const NECK = 3
  for (const y of [1.427, 1.436, 1.445]) neck.push({ geo: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hugRing(rig, y, 0.004), true), 90, 0.0024, 5, true), color: () => '#d8aa4c', bone: NECK })
  // stones set along the front of the band, a pearl hanging under each
  const front = hugRing(rig, 1.436, 0.007, -1.2, 1.2, 10)
  const drops = hugRing(rig, 1.417, 0.008, -1.2, 1.2, 10)
  front.forEach((p, i) => {
    neck.push({ geo: ball(i % 2 ? 0.0032 : 0.0042, p), color: () => (i % 2 ? '#1f7a4a' : RUBY), bone: NECK })
    neck.push({ geo: new THREE.CylinderGeometry(0.0008, 0.0008, 0.012, 4).translate(drops[i].x, 1.424, drops[i].z), color: () => '#d8aa4c', bone: NECK })
    neck.push({ geo: ball(0.0032, drops[i]), color: () => PEARL, bone: NECK })
  })
  const out = [trims(rig, neck, 'up', 1.38, 1.47, 0.32, 0.4)]
  if (st.haar) {
    const front = frontOver(rig)
    const zOf = (x: number, y: number) => front(x, y) + 0.008
    const geos: THREE.BufferGeometry[] = []
    for (let k = 0; k < 5; k++) {
      const low = 1.3 - k * 0.032
      const w = 0.055 + 0.012 * k
      const pts = along(-1, 1, 24, (t) => 1.415 - (1.415 - low) * (1 - t * t)).map(([t, y]) => new THREE.Vector3(t * w, y, zOf(t * w, y)))
      geos.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 80, 0.0026, 5, false))
    }
    // a round pendant with a ruby on the lowest strand
    const lowY = 1.3 - 4 * 0.032 - 0.016
    geos.push(new THREE.CylinderGeometry(0.014, 0.014, 0.004, 16).rotateX(Math.PI / 2).translate(0, lowY, zOf(0, lowY) + 0.002))
    const at = new THREE.Vector3(0, lowY, zOf(0, lowY) + 0.006)
    geos.push(ball(0.005, at))
    out.push(followBody(rig, mergeGeos(geos), (p) => (Math.abs(p.y - lowY) < 0.006 && Math.abs(p.x) < 0.006 && p.z > at.z - 0.002 ? RUBY : gold), 0.32, 0.45, 'up', 1.1, 1.45))
  }
  // bangles from the wrist halfway up the forearm (bind pose: the arms out along x), each on its forearm's bone
  const bangles: { geo: THREE.BufferGeometry; color: (p: V, k: number) => string; bone: number }[] = []
  for (const s of [-1, 1]) {
    for (let k = 0; k < 12; k++) {
      const ax = 0.582 - k * 0.0075
      const g = new THREE.TorusGeometry(0.027 + (0.582 - ax) * 0.09, 0.0026, 6, 24).rotateY(Math.PI / 2).translate(s * ax, 1.333, 0.007)
      const c = st.bangles[k % st.bangles.length]
      bangles.push({ geo: g, color: () => c, bone: s < 0 ? 9 : 15 })
    }
  }
  out.push(trims(rig, bangles, 'up', 1.2, 1.45, 0.3, 0.4))
  return out
}

/** The lehenga's skirt: a wide A-line flare from the waist to the floor, soft gores, trailing and a little uneven at the hem; `map` runs waist to hem, 1/6 of the way round */
function flareSkirt(rig: BodyRig, map: THREE.Texture, top = 0.985) {
  const ys = rowsDown(top, 0.01, Math.round((top - 0.01) / 0.0325))
  const hip = outline(rig.geo, 0.9)
  const G = 16
  const flare = (y: number, k: number, r: number) => {
    const a = (k / ANG) * Math.PI * 2
    const bell = 0.3 * Math.max(0, 0.93 - y) * ss(0.95, 0.75, y) + 0.05 * ss(0.8, 0.2, y)
    const fold = 0.012 * (0.5 + 0.5 * Math.cos(a * G)) * ss(0.85, 0.5, y)
    const trail = (0.07 * Math.max(0, -Math.cos(a)) ** 2 + 0.018 * Math.sin(a * 3 + 1)) * ss(0.3, 0, y)
    return 0.008 + Math.max(0, hip.r[k] - r) * ss(0.97, 0.9, y) + bell + fold + trail
  }
  const shade = new THREE.Color('#c4c0bc')
  const skirtMap = map.clone()
  skirtMap.repeat.set(1, ys.length / (2 * (ys.length - 1)) - 0.002)
  skirtMap.needsUpdate = true
  const skirtMat = material(0.55, skirtMap)
  skirtMat.metalness = 0.12
  const skirt = tubeMesh(rig, ys, flare, (y, a) => `#${new THREE.Color('#ffffff').lerp(shade, 0.5 * (0.5 + 0.5 * Math.cos(a * G)) * ss(0.85, 0.5, y)).getHexString()}`, 1, skirtMat, 180)
  return { skirt, flare }
}

/**
 * Bridal lehenga: a cropped blouse (choli) with gold edges, a floor length flared skirt richly embroidered in zari with
 * a deep hem band, a dupatta over both shoulders (off the arms), hanging down the front and the back (over
 * her head as a veil in the ivory style), a gold choker and bangles; gold pumps under the skirt
 */
function bridal(rig: BodyRig, st: LehengaStyle): Dressed {
  const high = st.neck === 'high'
  const neckTop = (p: V) => {
    const ax = Math.abs(p.x)
    if (high) return p.z > 0 ? 1.392 + 0.05 * ss(0.03, 0.08, ax) : 1.435
    // a shallow sweetheart, rounded square at the corners, just below the collarbones
    return p.z > 0 ? 1.338 + 0.012 * ss(0, 0.045, ax) - 0.006 * ss(0.045, 0.09, ax) + 0.06 * ss(0.095, 0.13, ax) : 1.33
  }
  const neck = (p: V) => (high ? neckTop(p) - p.y : Math.max(neckTop(p) - p.y, Math.abs(p.x) - 0.13))
  const work = st.blouseWork ? choliWork(st) : undefined
  const body = (p: V) => Math.min(p.y - 1.12, 0.21 - Math.abs(p.x), neck(p))
  const blouse = shell(rig, {
    field: body,
    offset: () => 0.005,
    color: (p) => (work ? '#ffffff' : (neckTop(p) - p.y < (high ? 0.02 : 0.013) && (high || Math.abs(p.x) < 0.13)) || p.y < 1.133 ? st.blouseZari : st.blouse),
    bridge: 'fit',
    off: 'up',
    lo: 1.1,
    hi: 1.47,
    rough: 0.6,
    metal: 0.08,
    map: work,
    uvScale: 10,
  })
  const end = high ? 0.585 : 0.32
  const arm = (p: V) => Math.min(Math.abs(p.x) - 0.2, end - Math.abs(p.x), p.y - 1.15)
  const sleeves = shell(rig, {
    field: arm,
    offset: () => 0.0055,
    color: (p) => (work ? '#ffffff' : Math.abs(p.x) > end - 0.025 || (high && Math.abs(Math.abs(p.x) - 0.4) < 0.008) ? st.blouseZari : st.blouse),
    off: 'up',
    lo: 1.15,
    hi: 1.5,
    rough: 0.6,
    opaque: !high,
    map: work,
    uvScale: 10,
  })
  // the embroidered gold trims over the zari work: along the neckline, the hem and the sleeves' cuffs
  const trim = work
    ? [
        shell(rig, {
          field: (p) => Math.max(Math.min(body(p), 0.014 - neck(p)), Math.min(body(p), 1.134 - p.y), Math.min(arm(p), Math.abs(p.x) - (end - 0.024))),
          offset: () => 0.0075,
          color: () => '#ffffff',
          off: 'up',
          lo: 1.1,
          hi: 1.5,
          rough: 0.45,
          metal: 0.15,
          opaque: false,
          map: zariTrim(st),
          uvScale: 1 / 0.014,
        }),
      ]
    : []
  if (high) {
    const m = sleeves.mesh.material as THREE.MeshStandardMaterial
    m.transparent = true
    m.opacity = 0.6
    m.depthWrite = false
  }

  const waist = st.waist ?? 0.985
  const { skirt, flare } = flareSkirt(rig, lehengaSkirt(st), waist)

  // the dupatta: what lies on her shoulders and on the upper back follows the body ...
  const stole = st.scarf.stole
  const yoke = stole ? scarfStole(rig, scarfCloth(st, false)) : scarfYoke(rig, scarfCloth(st, false), st.scarf.sheer, st.scarf.inset)
  // ... and the ends hang from it: straight down from the bust, then over the skirt
  const hung = (rows: number[], a0: number, a1: number, cols: number) => hangGrid(rig, rows, a0, a1, cols, (y, k, r) => (y < waist ? flare(y, k, r) : 0) + 0.014)
  const cloth = scarfMaterial(st, scarfCloth(st, true))
  const ends: Garment[] = []
  // a stole's ends are narrower bands down the sides of her chest, the blouse's front open between them
  const [hi, mid, half] = stole ? [1.43, 0.92, 0.25] : [1.37, 0.72, 0.26]
  for (const s of [-1, 1]) {
    const rows = rowsDown(hi, st.scarf.front, Math.round((hi - st.scarf.front) / 0.018))
    const [a0, a1] = [s * mid - half, s * mid + half]
    ends.push(panel(rig, rows, a0, a1, hung(rows, a0, a1, 16), cloth, [0, 1], 1))
  }
  // the back: her right half hangs a little longer
  for (const [a0, a1, low, u] of stole ? [] : ([[Math.PI - 0.85, Math.PI, st.scarf.back, [0, 0.5]], [Math.PI, Math.PI + 0.85, st.scarf.back - 0.07, [0.5, 1]]] as [number, number, number, [number, number]][])) {
    const rows = rowsDown(1.33, low, Math.round((1.33 - low) / 0.018))
    ends.push(panel(rig, rows, a0, a1, hung(rows, a0, a1, 16), cloth, u, 1))
  }
  // the veil: over the top and back of her head (a dome over her hair), framing her face, falling onto her shoulders
  if (st.scarf.veil) {
    const rows = rowsDown(1.705, 1.4, 22)
    const [a0, a1] = [1.0, Math.PI * 2 - 1.0]
    const R: [number, number][][] = []
    rows.forEach((y, j) => {
      const o = ringAt(rig, y)
      R.push(
        Array.from({ length: 33 }, (_, c) => {
          const k = angleK(a0 + ((a1 - a0) * c) / 32)
          const dome = 0.135 * Math.sqrt(Math.max(0, 1 - ((y - 1.565) / 0.14) ** 2))
          const r = Math.max(y > 1.565 ? dome : 0.135, y > 1.45 ? o.r[k] + 0.045 : 0) + 0.8 * Math.max(0, 1.47 - y)
          return [j ? Math.max(r, y < 1.565 ? R[j - 1][c][0] : 0) : r, 0.012] as [number, number]
        }),
      )
    })
    ends.push(panel(rig, rows, a0, a1, R, cloth, [0, 1], 0, 4))
  }
  return {
    garments: [blouse, sleeves, ...trim, skirtGarment(skirt, 'down', 0, waist + 0.015, thighCovers(rig, 0.98, 0.01)), yoke, ...ends, ...bridalJewels(rig, st)],
    skirt,
  }
}

/* ---------- khaki jacket, black scoop top, polka dot kurta ---------- */

/** Back pocket stitching on jeans: two wavy white bands of stitches across each back pocket */
function pocketStitch(rig: BodyRig, y: number) {
  const geos: THREE.BufferGeometry[] = []
  for (const s of [-1, 1]) {
    for (const dy of [0, -0.008]) {
      const pts = along(s * 0.045, s * 0.13, 12, (x) => y + dy + 0.006 * Math.sin(Math.abs(x) * 70)).map(([x, py]) => new THREE.Vector3(x, py, backZ(rig, x, py) - 0.008))
      geos.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.0014, 4, false))
    }
  }
  return followBody(rig, mergeGeos(geos), () => '#f2f0ea', 0.8, 0, 'down', 0.8, 0.95)
}

/** Light khaki cotton jacket worn open (notched lapels, four tan buttons, flap patch pockets at the hips and a flap chest pocket, buttoned cuffs) over a black spaghetti strap camisole; dark indigo straight jeans with stitched back pockets; dark sneakers */
function khakiJacket(rig: BodyRig): Dressed {
  const khaki = '#a89a80'
  const dark = '#8c7f66'
  const gap = (y: number) => 0.035 + 0.26 * Math.max(0, y - 1.15)
  const pocket = (p: V) => {
    if (p.z < 0.02) return null
    const ax = Math.abs(p.x)
    // the hip pockets and their flaps; the chest pocket on her left
    const hip = ax > 0.085 && ax < 0.175 && p.y > 0.965 && p.y < 1.075
    const chest = p.x > 0.095 && p.x < 0.15 && p.y > 1.25 && p.y < 1.31
    if ((hip && p.y > 1.045) || (chest && p.y > 1.29)) return dark
    if (hip && (Math.abs(ax - 0.085) < 0.004 || Math.abs(ax - 0.175) < 0.004 || p.y < 0.97)) return dark
    return null
  }
  const jacket = leatherJacket(rig, { base: khaki, seam: dark, hem: 0.95, gap, seams: [0.36], color: (p) => (Math.abs(p.x) > 0.555 && Math.abs(p.x) < 0.565 ? dark : pocket(p)) })
  const jm = jacket.mesh.material as THREE.MeshStandardMaterial
  jm.roughness = 0.9
  // notched lapels folded back from the open front, lying on the jacket and widening up to the notch, and the collar:
  // a stand round the back and sides of her neck whose fall turns down over the jacket's neckline, ending at the notch
  const lapelW = (y: number) => 0.012 + 0.036 * ss(1.17, 1.37, y)
  const lapels = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      // continuous fields only: a jump (a branch on z) threw the edge vertices off into wings
      const lapel = Math.min(ax - gap(p.y) + 0.003, gap(p.y) + lapelW(p.y) - ax, p.y - 1.16, 1.415 - p.y, p.z - 0.02)

      // the jacket's neckline (as in leatherJacket): the fall 4 cm below it, the stand 1.5 cm above it
      const neck = sideNeck(p, 1.43, 1.46, 1.49) + p.y
      const collar = Math.min(p.y - (neck - 0.03), Math.min(neck + 0.015, 1.478) - p.y, Math.max(ax - 0.07, 0.02 - p.z), 0.095 - ax)


      return Math.max(lapel, collar)
    },
    offset: (p) => (p.y > 1.43 ? 0.017 : 0.016),
    color: () => '#b0a289',
    bridge: 'fit',
    opaque: false,
    off: 'up',
    lo: 1.14,
    hi: 1.52,
    rough: 0.9,
  })

  const buttons = goldButtons(rig, [[-0.05, 1.135], [-0.05, 1.075], [-0.05, 1.015], [-0.05, 0.965], [0.13, 1.055], [-0.13, 1.055], [0.122, 1.295]], 0.0058, 0.02, false, '#b3895a', 0.15)
  const cami = shell(rig, {
    field: (p) => Math.min(p.y - 0.97, 0.19 - Math.abs(p.x), Math.max((p.z > 0 ? 1.285 : 1.33) - p.y, strap(p, 0.075, 0.006))),
    // softly gathered along the neckline
    offset: (p) => 0.004 + (p.z > 0 ? 0.0025 * Math.abs(Math.sin(p.x * 320)) * ss(1.24, 1.28, p.y) : 0),
    color: () => '#2c2a2b',
    bridge: 'fit',
    off: 'up',
    lo: 0.95,
    hi: 1.47,
    rough: 0.85,
  })
  return { garments: [cami, jeans(rig, 0.985, 1.0, { light: false, rips: false, straight: true }), pocketStitch(rig, 0.905), jacket, lapels, buttons] }
}

/** Fitted charcoal jersey top with a wide deep scoop neck and three quarter sleeves, worn untucked; relaxed stone washed wide leg jeans with rolled hems; silver kolhapuri flip flops */
function scoopTee(rig: BodyRig): Dressed {
  // a rounded U: a half ellipse 13 cm out to each side and 14 cm deep, no flat bottom and no point
  const neckTop = (p: V) => (p.z > 0 ? 1.265 + 0.14 * (1 - Math.sqrt(Math.max(0, 1 - (Math.abs(p.x) / 0.13) ** 2))) : 1.4)
  const top = shell(rig, {
    field: (p) => Math.min(p.y - 0.95, 0.44 - Math.abs(p.x), Math.max(neckTop(p) - p.y, Math.abs(p.x) - 0.13)),
    // hanging loose over the jeans' waistband: well clear of it where they overlap
    offset: (p) => 0.005 + 0.012 * ss(1.04, 0.99, p.y),

    color: (p) => (p.y < 0.965 || Math.abs(p.x) > 0.43 ? '#322e2c' : '#3a3634'),
    bridge: 'fit',
    off: 'up',
    lo: 0.93,
    hi: 1.47,
    rough: 0.88,
  })
  return { garments: [wideJeans(rig), top] }
}

/** Stone washed wide leg jeans, faded on the thighs and knees, the hems rolled up once */
function wideJeans(rig: BodyRig) {
  return shell(rig, {
    field: (p) => Math.min((p.z > 0 ? 0.985 : 1.0) - p.y, p.y - 0.06, Math.abs(p.x) < 0.2 ? 1 : -1),
    // relaxed and wide from the hips down; the hems rolled up once
    offset: (p) => 0.008 + 0.024 * ss(0.9, 0.4, p.y) + (p.y < 0.11 ? 0.005 : 0),
    color: (p) => {
      if (p.y < 0.11) return p.y < 0.075 || p.y > 0.1 ? '#5c83b2' : '#7096c2'
      // faded on the fronts of the thighs and the knees
      if (p.z > 0.03 && ((p.y > 0.62 && p.y < 0.88) || (p.y > 0.44 && p.y < 0.54))) return '#86a8cf'
      return p.y > 0.96 ? '#46699a' : '#5b82b0'
    },
    off: 'down',
    lo: 0.05,
    hi: 1.0,
    rough: 0.92,
    map: denim(),
    uvScale: 40,
  })
}

const TURQ: RGB = [31, 163, 168]
const TEAL_DOT: RGB = [15, 95, 99]
const MAROON = '#7a2a26'
/** Staggered polka dots: one every `step` px in rows `step` apart, every other row shifted half a step */
const polka = (i: number, j: number, step: number, r: number) => {
  const row = Math.floor(j / step)
  const dx = ((i + (row % 2) * (step / 2)) % step) - step / 2
  const dy = (j % step) - step / 2
  return dx * dx + dy * dy < r * r
}
let kurtaTex: THREE.Texture[] | null = null
/** The kurta's cloth: the bodice tile (8 cm) and its panels (u across a panel, v from the hem up 47 cm: the bandhani border in the bottom 18 cm) */
function kurtaCloth() {
  if (kurtaTex) return kurtaTex
  const light: RGB = [118, 204, 202]
  const white: RGB = [250, 250, 246]
  const pink: RGB = [236, 120, 150]
  const red: RGB = [204, 48, 74]
  const leaf: RGB = [150, 212, 120]
  const maroon: RGB = [122, 42, 38]
  const B = 60
  const panels = tileWH(256, 160, (i, j) => {
    if (j >= B) return polka(i, j, 16, 5) ? TEAL_DOT : TURQ
    if (j < 4) return maroon
    if (j < 6 || j >= B - 3) return red
    // a paisley medallion every 64 px outlined in tiny white and pink dots, a pink-red inner line, a leaf in its heart; dotted rounds between
    const cx = (i % 64) - 26
    const cy = j - 30
    const d = paisleyAt(cx, cy, 12, 1.9)
    const dotted = (i + j) % 3 === 0
    if (d > 0 && d < 0.16) return dotted ? (i % 2 ? white : pink) : light
    if (d > 0.42 && d < 0.5) return red
    if (d > 0.72) return Math.abs(cx * 0.8 + cy * 0.6) < 2.2 ? leaf : light
    const rr = Math.hypot(((i + 32) % 64) - 32, j - 31)
    if (Math.abs(rr - 8) < 1 && dotted) return white
    if (rr < 3) return leaf
    return light
  })
  kurtaTex = [tile(32, (i, j) => (polka(i, j, 16, 5) ? TEAL_DOT : TURQ)), panels]
  return kurtaTex
}
let crinkleTex: THREE.Texture | null = null
/** Crinkled brick red cotton: fine lengthwise creases (along v) */
function crinkle() {
  let s = 31
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  const shade = Array.from({ length: 64 }, () => 0.78 + rnd() * 0.3)
  crinkleTex ??= tile(64, (i) => [Math.min(255, 140 * shade[i]), Math.min(255, 52 * shade[i]), Math.min(255, 46 * shade[i])])
  return crinkleTex
}

/** A ribbon lying on her front along a path through (x, y) points, `w` tall, standing off by lift(t) (t 0 to 1 along it) */
function frontRibbon(rig: BodyRig, pts: [number, number][], w: number, lift: (t: number) => number) {
  const z = frontOver(rig)
  const geos: THREE.BufferGeometry[] = []
  for (let i = 0; i < pts.length - 1; i++) {
    const corner = (k: number, dy: number) => {
      const [x, y] = pts[k]
      return new THREE.Vector3(x, y + dy, z(x, y + dy) + lift(k / (pts.length - 1)))
    }
    const a = corner(i, w / 2)
    const b = corner(i, -w / 2)
    const c = corner(i + 1, w / 2)
    const d = corner(i + 1, -w / 2)
    const g = new THREE.BufferGeometry().setFromPoints([a, b, c, c, b, d])
    geos.push(g)
  }
  return mergeGeos(geos)
}

/**
 * Turquoise cotton kurta in staggered dark teal polka dots: fitted to the waist, a round neck with a maroon piped placket
 * and maroon leaf vines down both sides of it, three quarter sleeves with piped cuffs; front and back panels to above the
 * knee, split at the sides up to the waist, with a bandhani border; maroon churidar leggings; a crinkled maroon dupatta
 * in a loose U across the front, over the shoulders (off the arms), both ends hanging down the back
 */
function kurta(rig: BodyRig): Dressed {
  const [dots, border] = kurtaCloth()
  const slit = (p: V) => (p.z > 0.02 ? Math.max(Math.abs(p.x) - 0.006, 1.235 - p.y) : 1)
  const parts = kurtaBody(rig, { map: dots, uvScale: 1 / 0.08, neck: (p) => Math.min(sideNeck(p, 1.385, 1.43, 1.46), slit(p)), sleeve: 0.43, panels: border, legs: [MAROON, '#6a2320'] })
  // maroon piping round the neck and the placket, leaf vines beside it
  const neck = (x: number) => 1.385 + (1.46 - 1.385) * ss(0.03, 0.085, Math.abs(x))
  const z = frontOver(rig)
  const cords: [[number, number][], number][] = [[along(-0.085, 0.085, 24, neck), 0.0018], [along(-0.007, 0.007, 2, () => 1.235), 0.0016]]
  const leaves: THREE.BufferGeometry[] = []
  for (const s of [-1, 1]) {
    cords.push([along(1.38, 1.235, 8, (y) => y).map(([y]) => [s * 0.007, y]), 0.0016])
    const vine = along(1.375, 1.17, 20, (y) => y).map(([y]): [number, number] => [s * (0.03 + 0.006 * Math.sin(y * 95)), y])
    cords.push([vine, 0.0012])
    vine.forEach(([x, y], k) => k % 2 === 0 && leaves.push(leafGeo(x, y, z(x, y) + 0.007, 0.0055, k % 4 ? (s > 0 ? 0.5 : 2.6) : s > 0 ? -0.6 : 3.7)))
  }
  const piping = frontCords(rig, cords, MAROON, leaves)
  const cuffs = trims(rig, [-1, 1].map((s) => ({ geo: new THREE.TorusGeometry(0.038, 0.0022, 5, 24).rotateY(Math.PI / 2).translate(s * 0.428, 1.334, 0.0), color: () => MAROON, bone: s < 0 ? 9 : 15 })), 'up', 1.2, 1.45, 0.7)
  // the dupatta: over the shoulders (off the arms), a loose U across the front, the ends falling down the back
  const red = crinkle()
  const yoke = scarfYoke(rig, red, false)
  const cowl = followBody(
    rig,
    frontRibbon(rig, along(-1, 1, 30, (t) => 1.3 + 0.095 * t * t).map(([t, y]) => [t * 0.13, y]), 0.075, (t) => 0.012 + 0.02 * Math.sin(Math.PI * t)),
    (p) => (Math.sin(p.x * 420) > 0.2 ? '#7a2a26' : '#692320'),
    0.95,
    0,
    'up',
    1.2,
    1.47,
  )
  const back = rowsDown(1.36, 0.72, 30)
  const fall = panel(rig, back, Math.PI - 0.55, Math.PI + 0.55, hangGrid(rig, back, Math.PI - 0.55, Math.PI + 0.55, 16, (y) => 0.03 + 0.1 * Math.max(0, 0.95 - y)), material(0.95, red), [0, 3], 1)
  return { garments: [...parts, piping, cuffs, yoke, cowl, fall] }
}

/* ---------- the black and white paisley kurta ---------- */

const INK: RGB = [18, 18, 20]
const CHALK: RGB = [238, 238, 234]
const FOG: RGB = [176, 178, 180]
/** The paisley print at (i, j) of a 128 px tile: large paisleys outlined in white and filled with small florals, commas, swirls and flowers with leaves on black */
function paisleyPrint(i: number, j: number): RGB {
  const w = (v: number) => ((v % 128) + 128) % 128
  const near = (cx: number, cy: number) => [((w(i - cx) + 64) % 128) - 64, ((w(j - cy) + 64) % 128) - 64]
  // two large paisleys per tile, tails curling opposite ways
  for (const [cx, cy, rot] of [[34, 40, 0.9], [98, 104, -2.3]] as number[][]) {
    const [dx, dy] = near(cx, cy)
    const d = paisleyAt(dx, dy, 15, rot)
    if (d > 0) {
      if (d < 0.11) return CHALK
      if (d < 0.19) return INK
      if (d > 0.78) return CHALK
      if (d > 0.68 && d < 0.72) return FOG
      // the filling: tiny flowers on a 7 px grid
      return flowerAt(((dx % 7) + 10.5) % 7 - 3.5, ((dy % 7) + 10.5) % 7 - 3.5, 2.6, 5, [FOG, CHALK]) ?? INK
    }
  }
  // commas
  for (const [cx, cy, rot] of [[86, 30, 2.4], [22, 96, -0.6], [62, 70, 1.4]] as number[][]) {
    const [dx, dy] = near(cx, cy)
    if (paisleyAt(dx, dy, 4.5, rot) > 0.05) return FOG
  }
  // swirls: a spiral of a few turns
  for (const [cx, cy] of [[70, 10], [6, 60], [118, 66]]) {
    const [dx, dy] = near(cx, cy)
    const r = Math.hypot(dx, dy)
    if (r < 11) {
      const th = Math.atan2(dy, dx) + Math.PI
      const turn = (r - 1.6 * th / Math.PI) / 3.2
      if (Math.abs(turn - Math.round(turn)) < 0.17) return CHALK
    }
  }
  // flowers with two leaves
  for (const [cx, cy] of [[66, 112], [110, 40], [10, 8]]) {
    const [dx, dy] = near(cx, cy)
    const f = flowerAt(dx, dy, 6.5, 6, [CHALK, FOG])
    if (f) return f
    for (const s of [-1, 1]) {
      const u = (dx - s * 9) / 5.5
      const v = (dy + 3) / 2.4
      if (u * u + v * v < 1) return FOG
    }
  }
  return INK
}
/** A kalka (flame shaped floral medallion) at (dx, dy) of height h, pointing up: solid white with black inner details */
function kalka(dx: number, dy: number, h: number): RGB | null {
  const d = paisleyAt(dx, dy - h * 0.15, h * 0.32, -Math.PI / 2 + 0.35 * Math.sign(dx || 1) * 0)
  if (d <= 0) return null
  if ((d > 0.28 && d < 0.34) || (d > 0.6 && d < 0.66)) return INK
  if (d > 0.82) return INK
  // petals in the middle band
  if (d > 0.34 && d < 0.6 && Math.sin(Math.atan2(dy, dx) * 9) > 0.55) return INK
  return CHALK
}
let paisleyTex: THREE.Texture[] | null = null
/** [the print tile (25 cm), the skirt from waist (row 0) to hem: the print, then a 20 cm band of mirrored kalka pairs between white lines] */
function paisleyCloth() {
  if (paisleyTex) return paisleyTex
  const H = 256
  const B = 110
  const skirt = tileWH(256, H * 2, fine((i, j) => {
    if (j < H - B) return paisleyPrint(i, j)
    const r = j - (H - B)
    if (r < 3 || r > B - 5 || (r > 6 && r < 8)) return CHALK
    // a mirrored pair of medallions every 64 px, leaning toward each other
    const m = (i % 64) - 32
    const dx = Math.abs(m) - 14
    const k = kalka(Math.abs(m) < 2 ? 99 : dx * Math.sign(m), B * 0.55 - r, 70)
    if (k) return k
    // small dots between them
    return Math.hypot(((i + 32) % 64) - 32, r - B * 0.7) < 3 ? FOG : INK
  }))
  paisleyTex = [tile(256, fine(paisleyPrint)), skirt]
  return paisleyTex
}
/** A print drawn at twice the resolution, each pixel the average of four samples: smooth edges up close */
function fine(px: (i: number, j: number) => RGB) {
  return (i: number, j: number): RGB => {
    const c: RGB = [0, 0, 0]
    for (const a of [0.25, 0.75]) {
      for (const b of [0.25, 0.75]) {
        const p = px((i + a) / 2 - 0.25, (j + b) / 2 - 0.25)
        for (let k = 0; k < 3; k++) c[k] += p[k] / 4
      }
    }
    return [Math.round(c[0]), Math.round(c[1]), Math.round(c[2])]
  }
}

/**
 * Black anarkali kurta in a white and grey paisley print: fitted to the waist, a full gathered skirt flaring to above the
 * knee with a band of white kalka medallions at the hem, cap sleeves with white edges, a pale grey stand collar and
 * placket; a grey and off white striped crinkled scarf looped round her neck, its fringed ends hanging down the front;
 * black churidar leggings; white slides; a silver square watch on her left wrist
 */
function paisleyKurta(rig: BodyRig): Dressed {
  const [print, skirtCloth] = paisleyCloth()
  const neck = (p: V) => sideNeck(p, 1.415, 1.44, 1.46)
  const slit = (p: V) => (p.z > 0.02 ? Math.max(Math.abs(p.x) - 0.004, 1.27 - p.y) : 1)
  const bodice = shell(rig, {
    field: (p) => Math.min(p.y - 0.975, neck(p), 0.25 - Math.abs(p.x), slit(p)),
    offset: () => 0.005,
    color: () => '#ffffff',
    bridge: 'fit',
    off: 'up',
    lo: 0.95,
    hi: 1.47,
    rough: 0.85,
    map: print,
    uvScale: 1 / 0.25,
  })
  // the white printed edge of the cap sleeves
  const caps = shell(rig, {
    field: (p) => Math.min(Math.abs(p.x) - 0.236, 0.252 - Math.abs(p.x), p.y - 1.15),
    offset: () => 0.0065,
    color: () => '#ecebe6',
    off: 'up',
    lo: 1.15,
    hi: 1.5,
    rough: 0.85,
  })
  // the stand collar round the neck and the placket down the front, pale grey
  const collar = shell(rig, {
    field: (p) => {
      const band = Math.min(sideNeck(p, 1.438, 1.458, 1.466), 0.004 - neck(p))
      const placket = p.z > 0.02 ? Math.min(0.017 - Math.abs(p.x), Math.abs(p.x) - 0.004, p.y - 1.265, 1.43 - p.y) : -1
      return Math.max(band, placket)
    },
    offset: (p) => (p.y > 1.43 ? 0.007 : 0.008),
    color: (p) => (sideNeck(p, 1.438, 1.458, 1.466) < 0.005 || Math.abs(Math.abs(p.x) - 0.016) < 0.002 ? '#f6f6f3' : '#c4c7cc'),
    off: 'up',
    lo: 1.25,
    hi: 1.5,
    rough: 0.7,
  })
  // the anarkali skirt: gathered at the waist, flaring wide to above the knee
  const ys = rowsDown(0.99, 0.52, 26)
  const hip = outline(rig.geo, 0.9)
  const flare = (y: number, k: number, r: number) => {
    const a = (k / ANG) * Math.PI * 2
    const bell = 0.36 * Math.max(0, 0.96 - y) * ss(0.98, 0.85, y)
    const gather = 0.012 * Math.abs(Math.sin(a * 18)) * ss(0.97, 0.75, y)
    return 0.008 + Math.max(0, hip.r[k] - r) * ss(0.99, 0.9, y) + bell + gather
  }
  const map = skirtCloth.clone()
  map.repeat.set(1, ys.length / (2 * (ys.length - 1)) - 0.002)
  map.needsUpdate = true
  const skirt = tubeMesh(rig, ys, flare, (y, a) => (Math.sin(a * 18) > 0.6 && y < 0.95 ? '#dcdcdc' : '#ffffff'), 1, material(0.85, map), 180)
  const tights = shell(rig, {
    field: (p) => Math.min((p.z > 0 ? 1.0 : 1.02) - p.y, p.y - 0.075, Math.abs(p.x) < 0.2 ? 1 : -1),
    // churidar: soft rings gathered from mid shin to the ankle
    offset: (p) => 0.004 + 0.0045 * Math.abs(Math.sin(p.y * 300)) * ss(0.3, 0.12, p.y),
    color: (p) => (p.y < 0.3 && Math.sin(p.y * 300) > 0.6 ? '#0b0b0c' : '#18171a'),
    off: 'down',
    lo: 0.07,
    hi: 1.03,
    rough: 0.8,
  })
  // the scarf: a loose loop round the neck, sagging at the front, both ends hanging down the front (her left one longer), fringed
  const stripes = scarfStripes()
  const ring = neckLoop(rig, 0.018, 0.028, (a) => (Math.floor(a * 4 + 8) % 2 ? '#e9e6de' : '#55575c'))
  const out = (y: number, k: number, r: number) => (y < 0.99 ? flare(y, k, r) : 0) + 0.03
  const ends: Garment[] = []
  for (const [mid, low] of [[-0.36, 0.74], [0.36, 0.66]]) {
    const rows = rowsDown(1.4, low, Math.round((1.4 - low) / 0.018))
    const [a0, a1] = [mid - 0.21, mid + 0.21]
    const grid = hangGrid(rig, rows, a0, a1, 12, out)
    ends.push(panel(rig, rows, a0, a1, grid, material(0.95, stripes), [0, 2], 1, -1, [1 / 0.12, 0]))
    // the fringe hangs on from the last row, moving with it
    const last = grid[grid.length - 1]
    ends.push(panel(rig, [low, low - 0.08], a0, a1, [last, last], fringeMaterial(), [0, 1], 1, -1, [1 / 0.08, -(low - 0.08) / 0.08]))
  }
  // a silver watch with a square face on her left wrist (bind pose: the arm out along +x, the back of the wrist up)
  const watch = wristWatch(rig, { band: '#c9ccd1', face: '#1d2228', round: false })
  return { garments: [tights, bodice, caps, collar, skirtGarment(skirt, 'up', 0.5, 1.0, thighCovers(rig, 0.98, 0.52)), ring, ...ends, watch], skirt }
}
let fringeMat: THREE.MeshStandardMaterial | null = null
/** Soft fringe: 64 fine strands across (u), off white with a few grey ones, each a little shorter or longer at its tip (v 0), cut out of a plane by alpha */
function fringeMaterial() {
  if (fringeMat) return fringeMat
  const W = 256
  const H = 32
  const d = new Uint8Array(W * H * 4)
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let s = 0; s < 64; s++) {
    const tip = Math.floor(rnd() * 9)
    const grey = rnd() < 0.25
    const x0 = s * 4 + Math.floor(rnd() * 2)
    for (let j = tip; j < H; j++) {
      const v = (grey ? 170 : 236) - (j < tip + 4 ? 14 : 0)
      d.set([v, v - 2, v - 7, 255], (j * W + x0) * 4)
      if (j > H / 2) d.set([v, v - 2, v - 7, 255], (j * W + x0 + 1) * 4)
    }
  }
  const t = new THREE.DataTexture(d, W, H)
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearFilter
  t.colorSpace = THREE.SRGBColorSpace
  t.needsUpdate = true
  fringeMat = material(0.95, t)
  fringeMat.alphaTest = 0.5
  return fringeMat
}
let stripeScarfTex: THREE.Texture | null = null
/** Charcoal and off white stripes 6 cm wide (one pair per tile down), with fine crinkles along the length */
function scarfStripes() {
  if (stripeScarfTex) return stripeScarfTex
  let s = 17
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  const crease = Array.from({ length: 32 }, () => 0.84 + rnd() * 0.22)
  stripeScarfTex = tile(32, (i, j) => {
    const c: RGB = j < 16 ? [84, 86, 92] : [234, 231, 222]
    return [Math.min(255, c[0] * crease[i]), Math.min(255, c[1] * crease[i]), Math.min(255, c[2] * crease[i])]
  })
  return stripeScarfTex
}

/* ---------- the summer dress and the white wrap dress ---------- */

/**
 * A shawl: on her shoulders and upper back (never on her arms), ends hanging down the front of her chest at angles (mid,
 * half width, bottom) and its middle hanging in a U across her back, lowest (at `back`) at the center, standing
 * `out(y, k, r)` off her (the dress below)
 */
function shawl(rig: BodyRig, o: { yoke: THREE.Texture; cloth: THREE.Material; ends: [number, number, number][]; back: number; out: (y: number, k: number, r: number) => number; v?: [number, number] }): Garment[] {
  const parts = [scarfYoke(rig, o.yoke, false)]
  for (const [mid, half, low] of o.ends) {
    const rows = rowsDown(1.37, low, Math.round((1.37 - low) / 0.018))
    parts.push(panel(rig, rows, mid - half, mid + half, hangGrid(rig, rows, mid - half, mid + half, 14, o.out), o.cloth, [0, 1], 1, -1, o.v))
  }
  // the U: each column hangs from the shoulders down to its own bottom, deepest in the middle of her back
  const [a0, a1, top, cols] = [Math.PI - 0.95, Math.PI + 0.95, 1.33, 24]
  const n = Math.round((top - o.back) / 0.018)
  const yOf = (j: number, c: number) => {
    const t = (2 * c) / cols - 1
    const low = top - 0.035 - (top - 0.035 - o.back) * (1 - t * t)
    return top - ((top - low) * j) / n
  }
  const grid: [number, number][][] = []
  for (let j = 0; j <= n; j++) {
    grid.push(
      Array.from({ length: cols + 1 }, (_, c) => {
        const y = yOf(j, c)
        const ring = ringAt(rig, Math.round(y / 0.005) * 0.005)
        const k = angleK(a0 + ((a1 - a0) * c) / cols)
        const r = ring.r[k] + o.out(y, k, ring.r[k])
        return [j ? Math.max(r, grid[j - 1][c][0] - 0.12 * (yOf(j - 1, c) - y)) : r, ring.zc] as [number, number]
      }),
    )
  }
  parts.push(panel(rig, rowsDown(top, o.back, n), a0, a1, grid, o.cloth, [0, 3], 1, -1, o.v, yOf))
  return parts
}

const PALE: RGB = [196, 222, 240]
let summerTex: THREE.Texture[] | null = null
/** [the bodice's tiny diamond weave (1 cm), the flared part from the empire seam (row 0) to the hem: big pale blue outlined flowers filled with fine lines, paisleys and leaves on black, a narrow patterned border] */
function summerCloth() {
  if (summerTex) return summerTex
  const H = 160
  const flare = tileWH(128, H, (i, j) => {
    if (j >= H - 16) {
      const r = j - (H - 16)
      if (r < 2 || r > 13) return CHALK
      return Math.abs(((i % 8) - 4)) + Math.abs(r - 7.5) < 3.2 ? PALE : INK
    }
    // one big flower per tile, a smaller one offset, paisleys and leaves between
    for (const [cx, cy, R] of [[44, 52, 30], [108, 122, 17]] as number[][]) {
      const dx = ((i - cx + 192) % 128) - 64
      const dy = j - cy
      const r = Math.hypot(dx, dy)
      const th = Math.atan2(dy, dx)
      const edge = R * (0.62 + 0.38 * Math.abs(Math.cos(2.5 * th)))
      if (r < edge + 1.2) {
        if (r > edge - 1.2) return CHALK
        if (r < R * 0.16) return PALE
        if (r < R * 0.2) return INK
        return Math.sin(th * 46) > 0.55 ? PALE : INK
      }
    }
    const p = paisleyColor(paisleyAt(((i - 98 + 192) % 128) - 64, j - 40, 7, 2.2), [CHALK, INK, PALE, CHALK])
    if (p) return p
    for (const [cx, cy, a] of [[12, 110, 0.6], [80, 92, -0.9], [20, 18, 2.1]] as number[][]) {
      const dx = ((i - cx + 192) % 128) - 64
      const dy = j - cy
      const u = (dx * Math.cos(a) + dy * Math.sin(a)) / 9
      const v = (-dx * Math.sin(a) + dy * Math.cos(a)) / 3.4
      if (u * u + v * v < 1) return Math.abs(v) < 0.18 ? INK : PALE
    }
    return INK
  })
  summerTex = [tile(8, (i, j) => (Math.abs((i % 8) - 4) + Math.abs((j % 8) - 4) < 2 ? [92, 84, 78] : [60, 53, 49])), flare]
  return summerTex
}
let blockTex: THREE.Texture[] | null = null
/** Deep teal cotton block printed in white: [the ground (paisleys and lace medallions, 12 cm), a panel across (wavy vine borders on both long edges)] */
function blockPrint() {
  if (blockTex) return blockTex
  const TEAL: RGB = [31, 90, 102]
  const ground = (i: number, j: number): RGB => {
    const m = Math.hypot((i % 32) - 16, (j % 32) - 16)
    const th = Math.atan2((j % 32) - 16, (i % 32) - 16)
    if (Math.abs(m - 9 - 1.5 * Math.cos(th * 8)) < 1 || (m < 4 && Math.sin(th * 6) > 0) || Math.abs(m - 13) < 0.6) return CHALK
    const p = paisleyColor(paisleyAt(((i + 16) % 32) - 16, ((j + 16) % 32) - 16, 3.5, 1.1), [CHALK, TEAL, CHALK, CHALK])
    return p ?? TEAL
  }
  const panel = tileWH(64, 32, (i, j) => {
    const e = Math.min(i, 63 - i)
    if (e < 10) return Math.abs(e - 5 - 2.5 * Math.sin((j / 32) * Math.PI * 2)) < 0.9 || (e < 1.5) || ((j % 8) < 3 && Math.abs(e - 5 - 2.5 * Math.sin((j / 32) * Math.PI * 2)) < 2.4 && e > 6) ? CHALK : TEAL
    return ground(i, j)
  })
  panel.wrapT = THREE.RepeatWrapping
  blockTex = [tile(32, ground), panel]
  return blockTex
}

/**
 * Babydoll summer dress on thin spaghetti straps: an empire bodice in a dark brown diamond weave edged in white, a small
 * bow under the bust, a loose trapeze flare to the upper thigh printed with big pale blue flowers on black; a short taupe
 * skort below; a teal block printed shawl round her shoulders, hanging in a U across her back; a round silver watch; tan sandals
 */
function summerDress(rig: BodyRig): Dressed {
  const [weave, print] = summerCloth()
  const SEAM = 1.17
  const bodice = shell(rig, {
    field: (p) => Math.min(p.y - SEAM + 0.01, 0.19 - Math.abs(p.x), Math.max((p.z > 0 ? 1.305 : 1.3) - p.y, strap(p, 0.075, 0.005))),
    offset: () => 0.005,
    color: () => '#ffffff',
    bridge: 'fit',
    off: 'up',
    lo: SEAM - 0.02,
    hi: 1.47,
    rough: 0.75,
    map: weave,
    uvScale: 1 / 0.01,
  })
  // white printed trim along the neckline and under the bust, a bow at the center
  const front = frontOver(rig)
  const edge = along(-0.14, 0.14, 28, () => 1.302).map(([x, y]) => new THREE.Vector3(x, y, front(x, y) + 0.008))
  const trim = followBody(rig, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge), 112, 0.0035, 5, false), () => '#f2f1ec', 0.8, 0, 'up', 1.2, 1.35)
  const under = trims(rig, [{ geo: hipRing(rig, SEAM, 0.008, 0.0035), color: () => '#f2f1ec', bone: 2 }], 'up', 1.1, 1.25, 0.8)
  const bow = followBody(rig, mergeGeos(bowGeos(new THREE.Vector3(0, SEAM, front(0, SEAM) + 0.012), 0.022, 0.03)), () => '#3e3632', 0.8, 0, 'up', 1.1, 1.25)
  // the trapeze: falling from under the bust, flaring out to the upper thigh
  const ys = rowsDown(SEAM, 0.75, 24)
  const seam = outline(rig.geo, SEAM)
  const flare = (y: number, k: number, r: number) => Math.max(0.01, seam.r[k] + 0.012 + (SEAM - y) * 0.34 - r) + 0.008 * Math.abs(Math.sin((k / ANG) * Math.PI * 12)) * ss(1.1, 0.8, y)
  const map = print.clone()
  map.repeat.set(1, ys.length / (2 * (ys.length - 1)) - 0.002)
  map.needsUpdate = true
  const skirt = tubeMesh(rig, ys, flare, () => '#ffffff', 0.7, material(0.8, map), 160)
  const skort = shell(rig, {
    field: (p) => Math.min((p.z > 0 ? 0.99 : 1.0) - p.y, p.y - 0.66, Math.abs(p.x) < 0.2 ? 1 : -1),
    offset: (p) => 0.006 + 0.018 * ss(0.9, 0.68, p.y),
    color: (p) => (p.y < 0.675 ? '#7c6d5c' : '#8a7a68'),
    off: 'down',
    lo: 0.64,
    hi: 1.01,
    rough: 0.9,
  })
  const [yoke, cloth] = blockPrint()
  const wrap = shawl(rig, {
    yoke,
    cloth: material(0.9, cloth),
    ends: [[-0.72, 0.2, 0.9], [0.72, 0.2, 0.88]],
    back: 0.86,
    out: (y, k, r) => (y < SEAM ? flare(y, k, r) : 0) + 0.025,
  })
  // a big round silver watch with a white face on her left wrist (bind pose: the back of the wrist up)
  const watch = wristWatch(rig, { band: '#c9ccd1', face: '#f6f6f4', round: true })
  return { garments: [skort, bodice, trim, under, bow, skirtGarment(skirt, 'up', 0.74, SEAM, []), ...wrap, watch], skirt }
}

/** Sleeveless cream cotton wrap dress: a deep crossover V with soft gathers at the bust, a wide waistband, a full gathered skirt to the knee; the striped scarf worn as a wide shawl over both shoulders, hanging in a U across her back; cream slides */
function whiteWrap(rig: BodyRig): Dressed {
  const cream = '#f1ece0'
  const bodice = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      const arm = p.y > 1.29 ? 0.13 - ax : 0.19 - ax
      const neck = p.z > 0 ? 1.18 + 3.4 * ax : 1.41 + 0.6 * ax
      return Math.min(p.y - 0.98, arm, Math.min(neck, 1.47) - p.y)
    },
    // gathers fanning from the side seams across the bust
    offset: (p) => 0.005 + (p.z > 0 && p.y > 1.12 && p.y < 1.3 ? 0.0025 * Math.abs(Math.sin((p.y + Math.abs(p.x) * 0.8) * 260)) : 0) + (p.y < 1.06 ? 0.003 : 0),
    color: (p) => {
      // the crossover edge of the top panel, the waistband
      if (p.z > 0 && Math.abs(p.y - (1.18 + 3.4 * -p.x)) < 0.012 && p.x < 0 && p.y > 1.07) return '#e4ddcc'
      if (p.y < 1.06) return Math.abs(p.y - 1.06) < 0.004 || p.y < 0.985 ? '#e2dbca' : '#ece6d8'
      return Math.sin((p.y + Math.abs(p.x) * 0.8) * 260) > 0.6 && p.z > 0 && p.y > 1.12 && p.y < 1.3 ? '#e6e0d2' : cream
    },
    bridge: 'fit',
    off: 'up',
    lo: 0.96,
    hi: 1.47,
    rough: 0.85,
  })
  const ys = rowsDown(1.0, 0.48, 26)
  const hip = outline(rig.geo, 0.9)
  const flare = (y: number, k: number, r: number) => {
    const a = (k / ANG) * Math.PI * 2
    return 0.008 + Math.max(0, hip.r[k] - r) * ss(0.99, 0.9, y) + 0.3 * Math.max(0, 0.97 - y) * ss(0.99, 0.86, y) + 0.01 * Math.abs(Math.sin(a * 20)) * ss(0.97, 0.7, y)
  }
  const skirt = tubeMesh(rig, ys, flare, (_y, a) => (Math.sin(a * 20) > 0.5 ? '#e7e1d3' : cream), 1, material(0.85), 180)
  const stripes = scarfStripes()
  const wrap = shawl(rig, {
    yoke: stripes,
    cloth: material(0.95, stripes),
    ends: [[-0.72, 0.24, 0.92], [0.72, 0.24, 0.92]],

    back: 0.9,
    out: (y, k, r) => (y < 1.0 ? flare(y, k, r) : 0) + 0.028,
    v: [1 / 0.12, 0],
  })
  return { garments: [bodice, skirtGarment(skirt, 'up', 0.46, 1.02, thighCovers(rig, 0.99, 0.48)), ...wrap], skirt }
}

/* ---------- the beach cover-up and the shepherdess costume ---------- */

const BROWN: RGB = [59, 42, 32]
const LAVENDER: RGB = [165, 138, 200]
const LAGOON: RGB = [47, 179, 176]
const OLIVE: RGB = [196, 164, 64]
/** The cover-up's paisley print in cell units (one paisley per cell, colors alternating): dotted gold outlines, swirls at the corners, on brown */
function coverPaisley(u: number, v: number): RGB {
  const cu = Math.floor(u)
  const cv = Math.floor(v)
  const fu = u - cu - 0.5
  const fv = v - cv - 0.5
  const odd = (cu + cv) & 1
  const d = paisleyAt(fu * 20, fv * 20, 4.6, odd ? 0.8 : -2.3)
  if (d > 0) {
    if (d < 0.17) return (Math.round(fu * 44) + Math.round(fv * 44)) & 1 ? OLIVE : BROWN
    if (d > 0.68) return OLIVE
    if (d > 0.5 && d < 0.56) return BROWN
    return odd ? LAVENDER : LAGOON
  }
  const rc = Math.hypot(Math.abs(fu) - 0.5, Math.abs(fv) - 0.5)
  if (Math.abs(rc - 0.13) < 0.022 || rc < 0.04) return odd ? LAGOON : LAVENDER
  return BROWN
}
let coverTex: THREE.Texture | null = null
/**
 * The cover-up's skirt round her (u: the angle, 0 in front) from the empire line (row 0) to the lowest hem point: a brown
 * center panel with ornamental edges, paisley side panels, a brown hem band; cut away (alpha) below the handkerchief hem
 */
function coverSkirt() {
  if (coverTex) return coverTex
  const W = 256
  const H = 256
  const d = new Uint8Array(W * H * 4)
  for (let j = 0; j < H; j++) {
    const y = 1.16 - (j / H) * 0.74
    for (let i = 0; i < W; i++) {
      const a = (i / W) * Math.PI * 2
      const hem = HANKY(a)
      let c: RGB
      const center = Math.abs(Math.sin(a / 2)) < 0.13 ? 0 : Math.abs(Math.sin(a / 2)) - 0.13
      if (center === 0 || y < hem + 0.04) c = BROWN
      else if (center < 0.03 || (y < hem + 0.06 && y >= hem + 0.04)) c = (i + j) % 4 < 2 ? OLIVE : BROWN
      else c = coverPaisley(i / 18, j / 18)
      // the slit along her right trim: open from the hip down, parting wider toward the hem, the trim edging both sides
      const s = slitAt(a, y)
      if (s < 0) {
        d.set([...BROWN, 0], (j * W + i) * 4)
        continue
      }
      if (s < SLIT_TRIM) c = (i + j) % 4 < 2 ? OLIVE : BROWN
      d.set([...c, y < hem ? 0 : 255], (j * W + i) * 4)
    }
  }
  coverTex = new THREE.DataTexture(d, W, H)
  coverTex.wrapS = THREE.RepeatWrapping
  coverTex.magFilter = THREE.LinearFilter
  coverTex.colorSpace = THREE.SRGBColorSpace
  coverTex.needsUpdate = true
  return coverTex
}
/** The handkerchief hem's height at angle a: soft points dipping lower at the sides */
const HANKY = (a: number) => 0.5 - 0.075 * Math.sin(a) ** 4
/** The skirt's slit: up the middle of the trim on her right (angle in degrees round the texture), from the hem to the hip */
const SLIT_A = 16.7
const SLIT_TOP = 1.0
/** The trim's width on each side of the slit (degrees) */
const SLIT_TRIM = 2
/** Degrees from the slit's edge at angle a (radians) and height y: negative inside the opening (7 degrees each side at the hem) */
function slitAt(a: number, y: number) {
  const gap = 7 * clamp01((SLIT_TOP - y) / (SLIT_TOP - 0.5))
  const da = Math.abs((a * 180) / Math.PI - SLIT_A)
  return y < SLIT_TOP ? da - gap : da + 1
}

/** Silky satin halter beach cover-up: a deep plunging V to the empire line, thin brown halter straps, a drawstring under the bust, a light A-line skirt with a handkerchief hem; a brown center panel between paisley side panels; barefoot */
function beachCoverup(rig: BodyRig): Dressed {
  const LOW = 1.17
  const edge = halterEdge(LOW)
  const bodice = shell(rig, {
    field: halterField(LOW, 1.14),
    offset: () => 0.005,
    color: () => '#ffffff',
    bridge: 'fit',
    off: 'up',
    lo: 1.12,
    hi: 1.47,
    rough: 0.4,
    metal: 0.05,
    // the print placed on her: brown straps and an ornamental edge along the V, paisleys on the cups
    map: placed(512, (x, y) => {
      const e = Math.abs(x) - edge(y)
      if (y > 1.38 || e < 0.012) return BROWN
      if (e < 0.02) return (Math.round(x * 300) + Math.round(y * 300)) & 1 ? OLIVE : BROWN
      return coverPaisley(x / 0.07, y / 0.07)
    }),
    uvScale: 1 / PLACED,
  })
  // the drawstring under the bust, its two ends knotted at the center
  const string = empireTie(rig, 1.15, '#3b2a20')
  const ys = rowsDown(1.16, 0.42, 28)
  const under = outline(rig.geo, 1.16)
  const skirt = tubeMesh(
    rig,
    ys,
    (y, k, r) => Math.max(0.012, under.r[k] + 0.012 + (1.16 - y) * 0.2 - r) + 0.007 * Math.abs(Math.sin((k / ANG) * Math.PI * 10)) * ss(1.05, 0.7, y),
    (_y, a) => (Math.sin(a * 10) > 0.55 ? '#e6e6e6' : '#ffffff'),
    0.85,
    (() => {
      const t = coverSkirt().clone()
      t.repeat.set(1 / 6, ys.length / (2 * (ys.length - 1)) - 0.002)
      t.needsUpdate = true
      const m = material(0.38, t)
      m.metalness = 0.05
      m.alphaTest = 0.5
      return m
    })(),
    180,
  )
  // the front of her right hip and thigh (x < 0), seen through the slit, stays drawn
  const bp = rig.geo.attributes.position
  const bi = rig.geo.index!.array
  const seen = (t: number) => [0, 1, 2].some((q) => {
    const v = bi[t * 3 + q]
    const ang = (Math.atan2(-bp.getX(v), bp.getZ(v)) * 180) / Math.PI

    return bp.getZ(v) > 0 && ang > SLIT_A - 25 && ang < SLIT_A + 25
  })
  const covers = thighCovers(rig, 1.1, 0.5).filter((t) => !seen(t))
  // a brown bikini brief under it, showing at the top of the slit
  const brown = shell(rig, { field: brief(() => 1.0, 0.13), offset: () => 0.004, color: () => '#3b2a20', off: 'down', lo: 0.88, hi: 1.01, rough: 0.4 })
  return { garments: [bodice, string, brown, skirtGarment(skirt, 'up', 0.42, 1.16, covers)], skirt }
}


/**
 * Shepherdess costume: a pink three quarter sleeve jersey top under a white brocade vest with a square neck and wide
 * straps, a light blue dotted stomacher laced across in two big white X's, a full floor length pale pink satin skirt in
 * deep pleats with a bubble hem, a white satin bow at the throat; pale pink flats
 */
function boPeep(rig: BodyRig): Dressed {
  const top = shell(rig, {
    field: (p) => Math.min(p.y - 0.98, sideNeck(p, 1.39, 1.43, 1.46), 0.43 - Math.abs(p.x)),
    offset: () => 0.004,
    color: (p) => (Math.abs(p.x) > 0.415 ? '#e89a9a' : '#f2a8a8'),
    bridge: 'fit',
    off: 'up',
    lo: 0.96,
    hi: 1.47,
    rough: 0.9,
  })
  const vest = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      const straps = Math.min(ax - 0.065, 0.15 - ax, 1.49 - p.y)
      return Math.min(p.y - 0.995, 0.195 - ax, Math.max((p.z > 0 ? 1.3 : 1.34) - p.y, straps))
    },
    offset: () => 0.01,
    color: () => '#ffffff',
    bridge: 'fit',
    off: 'up',
    lo: 0.98,
    hi: 1.49,
    rough: 0.55,
    map: lace([248, 246, 242], [238, 235, 230], [226, 222, 214]),
    uvScale: 9,
  })
  const stomacher = shell(rig, {
    field: (p) => Math.min(0.068 - Math.abs(p.x), p.y - 1.0, 1.298 - p.y, p.z - 0.02),
    offset: () => 0.013,
    color: () => '#ffffff',
    bridge: 'fit',
    off: 'up',
    lo: 0.98,
    hi: 1.32,
    rough: 0.7,
    map: tile(16, (i, j) => (Math.hypot((i % 8) - 4, (j % 8) - 4) < 1.2 ? [250, 252, 255] : [169, 198, 230])),
    uvScale: 60,
  })
  const ribbons = followBody(rig, mergeGeos(lacing(rig, () => 0, 1.285, 1.01, 0.137, 0.115, 0.017)), () => '#fbfbf8', 0.45, 0, 'up', 0.98, 1.32)
  const ys = rowsDown(1.0, 0.01, 30)
  const hip = outline(rig.geo, 0.9)
  const skirt = tubeMesh(
    rig,
    ys,
    (y, k, r) => {
      const a = (k / ANG) * Math.PI * 2
      // very full from the waist, deep pleats, the hem ballooning out and tucked back under
      const bell = 0.3 * Math.max(0, 0.96 - y) * ss(0.99, 0.82, y) + 0.06 * ss(0.8, 0.2, y)
      const pleat = 0.022 * Math.abs(Math.sin(a * 13)) * ss(0.98, 0.7, y)
      const bubble = 0.03 * ss(0.3, 0.1, y) - 0.06 * ss(0.08, 0.0, y)
      return 0.008 + Math.max(0, hip.r[k] - r) * ss(0.99, 0.9, y) + bell + pleat + bubble
    },
    (y, a) => `#${new THREE.Color('#f4cfc8').lerp(new THREE.Color('#d9aaa2'), (1 - Math.abs(Math.sin(a * 13))) * 0.6 * ss(0.95, 0.7, y)).getHexString()}`,
    1,
    (() => {
      const m = material(0.28)
      m.metalness = 0.12
      return m
    })(),
    180,
  )
  // a white satin ribbon round the throat, tied in a bow at the front
  const front = frontZ(rig, 1.425)
  const bow = trims(
    rig,
    [
      { geo: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hugRing(rig, 1.43, 0.004), true), 80, 0.0045, 5, true), color: () => '#fbfbf8', bone: 3 },
      ...bowGeos(new THREE.Vector3(0, 1.425, front + 0.006), 0.022, 0.035).map((geo) => ({ geo, color: () => '#fbfbf8', bone: 3 })),
    ],
    'up',
    1.36,
    1.46,
    0.3,
  )
  return { garments: [top, vest, stomacher, ribbons, skirtGarment(skirt, 'up', 0, 1.02, thighCovers(rig, 0.98, 0.01)), bow], skirt }
}

/* ---------- shared kurta, trim and accessory parts ---------- */

/** A knee length kurta: a fitted body (its neckline field `neck`, sleeves to |x| `sleeve`) in `map`, front and back panels split at the sides from the waist (`panels`, v up from the hem), churidar leggings gathered at the ankles */
function kurtaBody(rig: BodyRig, o: { map: THREE.Texture; uvScale: number; neck: (p: V) => number; sleeve: number; panels: THREE.Texture; legs: [string, string] }): Garment[] {
  const body = shell(rig, {
    field: (p) => Math.min(p.y - 0.97, o.neck(p), o.sleeve - Math.abs(p.x)),
    offset: () => 0.005,
    color: () => '#ffffff',
    bridge: 'fit',
    off: 'up',
    lo: 0.95,
    hi: 1.47,
    rough: 0.9,
    map: o.map,
    uvScale: o.uvScale,
  })
  const rows = rowsDown(1.0, 0.53, 22)
  const out = (y: number) => 0.012 + 0.1 * Math.max(0, 0.95 - y)
  const cloth = material(0.9, o.panels)
  const panels = [[-1.4, 1.4], [Math.PI - 1.45, Math.PI + 1.45]].map(([a0, a1]) => panel(rig, rows, a0, a1, hangGrid(rig, rows, a0, a1, 48, out), cloth, [0, 1], 1, -1, [1 / 0.47, -0.53 / 0.47]))
  const tights = shell(rig, {
    field: (p) => Math.min((p.z > 0 ? 1.0 : 1.02) - p.y, p.y - 0.075, Math.abs(p.x) < 0.2 ? 1 : -1),
    // gathered at the ankles
    offset: (p) => 0.004 + 0.003 * Math.abs(Math.sin(p.y * 260)) * ss(0.22, 0.1, p.y),
    color: (p) => (p.y < 0.22 && Math.sin(p.y * 260) > 0.6 ? o.legs[1] : o.legs[0]),
    off: 'down',
    lo: 0.07,
    hi: 1.03,
    rough: 0.85,
  })
  return [tights, body, ...panels]
}

/** Cords lying on her front (piping, embroidered vines) through (x, y) points, each with its radius, plus other bits, in one color */
function frontCords(rig: BodyRig, cords: [[number, number][], number][], color: string, extra: THREE.BufferGeometry[] = []) {
  const z = frontOver(rig)
  const geos = cords.map(([pts, r]) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, z(x, y) + 0.007))), pts.length * 5, r, 5, false))
  return followBody(rig, mergeGeos([...geos, ...extra]), () => color, 0.7, 0, 'up', 0.95, 1.47)
}

/** A watch on her left wrist (bind pose: the arm out along +x, the back of the wrist up): a band, a square or round case, a face; `link` alternates a second tone round the band */
function wristWatch(rig: BodyRig, o: { band: string; face: string; round: boolean; link?: string }) {
  const at = (g: THREE.BufferGeometry, y: number) => g.translate(0.565, y, 0.006)
  return trims(
    rig,
    [
      { geo: at(new THREE.TorusGeometry(0.026, 0.0032, 6, 28).rotateY(Math.PI / 2), 1.333), color: (p) => (o.link && Math.floor(Math.atan2(p.y - 1.333, p.z - 0.006) * 5) % 2 ? o.link : o.band), bone: 15 },
      { geo: at(o.round ? new THREE.CylinderGeometry(0.017, 0.017, 0.007, 20) : new THREE.BoxGeometry(0.024, 0.007, 0.024), 1.36), color: () => o.band, bone: 15 },
      { geo: at(o.round ? new THREE.CylinderGeometry(0.014, 0.014, 0.002, 20) : new THREE.BoxGeometry(0.019, 0.002, 0.019), 1.3642), color: () => o.face, bone: 15 },
    ],
    'up',
    1.2,
    1.45,
    0.25,
    0.6,
  )
}

/** A scarf looped once round her neck, sagging at the front: a soft tube `r` thick, `out` off her; colored by angle (0 in front) */
function neckLoop(rig: BodyRig, r: number, out: number, color: (a: number) => string) {
  const loop: V[] = []
  for (let k = 0; k <= 48; k++) {
    const a = (k / 48) * Math.PI * 2
    const y = 1.432 - 0.045 * Math.max(0, Math.cos(a)) ** 2
    const o = ringAt(rig, Math.round(y * 200) / 200)
    const rad = o.r[angleK(a)] + out
    loop.push(new THREE.Vector3(Math.sin(a) * rad, y, o.zc + Math.cos(a) * rad))
  }
  return trims(rig, [{ geo: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(loop, true), 144, r, 12, true), color: (p) => color(Math.atan2(p.x, p.z)), bone: 2 }], 'up', 1.36, 1.47, 0.95)
}

/** A drawstring round her at height y (the empire line), knotted at the center front with two short ends hanging */
function empireTie(rig: BodyRig, y: number, color: string) {
  const front = frontOver(rig)
  const ends = [-1, 1].map((s) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(along(0, 0.012 * s, 4, (x) => y - Math.abs(x) * 4).map(([x, py]) => new THREE.Vector3(x, py - 0.04 * (Math.abs(x) / 0.012), front(x, py) + 0.012))), 12, 0.0022, 5, false))
  const knot = ball(0.005, new THREE.Vector3(0, y, front(0, y) + 0.012))
  return followBody(rig, mergeGeos([hipRing(rig, y, 0.009, 0.0025), ...ends, knot]), () => color, 0.6, 0, 'up', y - 0.1, y + 0.05)
}

/* ---------- the blue embroidered kurta and the floral halter dress ---------- */

const COBALT: RGB = [31, 95, 191]
const PURPLE: RGB = [106, 63, 160]
const MAGENTA: RGB = [204, 52, 150]
const PINK: RGB = [236, 128, 178]
const LILAC: RGB = [190, 160, 222]
/** A four pointed kantha star (in cells: u, v from the cell center, -0.5 to 0.5) with small white triangles between its points */
function kanthaStar(u: number, v: number): RGB | null {
  const s = Math.sqrt(Math.abs(u)) + Math.sqrt(Math.abs(v))
  if (s < 0.32) return MAGENTA
  if (s < 0.5) return PURPLE
  const du = Math.abs(u) - 0.17
  const dv = Math.abs(v) - 0.17
  if (du > 0 && dv > 0 && du + dv < 0.07) return CHALK
  return null
}
let blueTex: THREE.Texture[] | null = null
/** [the body placed on her: stars in an 8 cm grid, the lower sleeves in pink and lilac diamonds outlined in white, a zigzag cuff band with a purple edge; the panels: stars on cobalt] */
function blueCloth() {
  if (blueTex) return blueTex
  const cell = (x: number, size: number) => x / size - Math.round(x / size)
  const body = placed(512, (x, y) => {
    const ax = Math.abs(x)
    if (ax > 0.416) return PURPLE
    if (ax > 0.38) {
      // the cuff: a zigzag between pink and purple
      const zig = Math.abs(cell(y, 0.02)) * 0.04
      return ax - 0.38 < 0.006 + zig ? PINK : ax - 0.38 > 0.03 - zig * 0.5 ? LILAC : PURPLE
    }
    if (ax > 0.3) {
      const u = cell(x - y, 0.035)
      const v = cell(x + y, 0.035)
      const d = Math.max(Math.abs(u), Math.abs(v))
      if (d > 0.4) return CHALK
      return Math.round(x / 0.035 - y / 0.035) % 2 ? PINK : LILAC
    }
    return kanthaStar(cell(x, 0.08), cell(y, 0.08)) ?? COBALT
  })
  const panels = tileWH(256, 160, (i, j) => kanthaStar(i / 30 - Math.round(i / 30), j / 27 - Math.round(j / 27)) ?? COBALT)
  blueTex = [body, panels]
  return blueTex
}

/**
 * Cobalt cotton kurta with scattered purple and magenta kantha stars: a wide rounded neckline and a placket to the waist
 * piped in white, ten covered buttons with white loops, elbow sleeves with geometric embroidery and a zigzag cuff band;
 * violet churidar leggings; a sheer ombre chiffon scarf looped round the neck; a gold link watch; gold sandals
 */
function blueKurta(rig: BodyRig): Dressed {
  const [body, panels] = blueCloth()
  const neckY = (ax: number) => 1.315 + 0.02 * ss(0, 0.03, ax) + 0.12 * ss(0.05, 0.13, ax)
  const placket = (p: V) => (p.z > 0.02 ? Math.max(Math.abs(p.x) - 0.003, 1.0 - p.y) : 1)
  const parts = kurtaBody(rig, {
    map: body,
    uvScale: 1 / PLACED,
    neck: (p) => Math.min(p.z > 0 ? Math.max(neckY(Math.abs(p.x)) - p.y, Math.abs(p.x) - 0.135) : Math.max(1.42 - p.y, Math.abs(p.x) - 0.135), placket(p)),
    sleeve: 0.42,
    panels,
    legs: ['#6a3fa0', '#5a338c'],
  })
  // white piping round the neckline and down both edges of the placket; the buttons' white loops
  const loops = Array.from({ length: 10 }, (_, k) => 1.3 - k * 0.03).map((y) => new THREE.TorusGeometry(0.0052, 0.0009, 4, 12).translate(0, y, frontOver(rig)(0, y) + 0.009))
  const piping = frontCords(
    rig,
    [
      [along(-0.13, 0.13, 32, (x) => neckY(Math.abs(x))), 0.0018],
      [along(1.315, 1.0, 12, (y) => y).map(([y]) => [-0.012, y]), 0.0016],
      [along(1.315, 1.0, 12, (y) => y).map(([y]) => [0.012, y]), 0.0016],
    ],
    '#f6f6f4',
    loops,
  )
  const buttons = goldButtons(rig, Array.from({ length: 10 }, (_, k): [number, number] => [0, 1.3 - k * 0.03]), 0.0042, 0.011, false, '#1f5fbf', 0)
  // the sheer ombre scarf: royal blue round the back through violet to pale lavender in front
  const blue = new THREE.Color('#2a4fc0')
  const violet = new THREE.Color('#6a3fa0')
  const lavender = new THREE.Color('#cdb8ea')
  const scarf = neckLoop(rig, 0.022, 0.03, (a) => {
    const t = 1 - Math.abs(a) / Math.PI
    return `#${(t < 0.5 ? blue.clone().lerp(violet, t * 2) : violet.clone().lerp(lavender, t * 2 - 1)).getHexString()}`
  })
  const sm = scarf.mesh.material as THREE.MeshStandardMaterial
  sm.transparent = true
  sm.opacity = 0.72
  sm.depthWrite = false
  return { garments: [...parts, piping, buttons, scarf, wristWatch(rig, { band: '#d6ae52', face: '#f3efe4', round: true, link: '#b48c3c' })] }
}

let floralBorderTex: THREE.Texture | null = null
/** The halter dress's skirt from the empire line (row 0) to the hem: plain white, then a watercolor floral border rising from the hem (dahlias, coral blossoms, cornflowers, leaves), densest at the hem, a thin blue hem line */
function floralBorder() {
  if (floralBorderTex) return floralBorderTex
  const H = 256
  const W = 128
  const hash = (a: number, b: number) => {
    const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
    return s - Math.floor(s)
  }
  const wash = (c: RGB, k: number): RGB => [c[0] + (255 - c[0]) * k, c[1] + (255 - c[1]) * k, c[2] + (255 - c[2]) * k]
  floralBorderTex = tileWH(W, H, (i, j) => {
    if (j >= H - 3) return [90, 130, 200]
    const v = j / H
    let out: RGB | null = null
    // cells of 32 px, each with a bloom, a leaf pair or nothing, more often toward the hem
    for (const [gx, gy] of [[0, 0], [-1, 0], [0, -1], [-1, -1], [1, 0], [0, 1], [1, 1], [-1, 1], [1, -1]]) {
      const cx = Math.floor(i / 32) + gx
      const cy = Math.floor(j / 32) + gy
      const r = hash(((cx % 4) + 4) % 4, cy)
      const dens = ss(0.38, 1.0, (cy * 32 + 16) / H)
      if (r > dens) continue
      const px = cx * 32 + 6 + hash(cy, cx) * 20
      const py = cy * 32 + 6 + hash(cx + 7, cy) * 20
      const dx = ((i - px + W * 1.5) % W) - W / 2
      const dy = j - py
      const k = hash(cx * 3 + 1, cy * 5 + 2)
      const soft = 0.18 * hash(i, j)
      if (k < 0.3) {
        // a dahlia: many petals, a yellow center
        const f = flowerAt(dx, dy, 15 + 6 * k, 12, [k < 0.15 ? [150, 30, 70] : [228, 60, 140], [240, 200, 60]])
        if (f) out ??= wash(f, soft)
      } else if (k < 0.55) {
        const f = flowerAt(dx, dy, 8, 5, [[244, 128, 110], [250, 220, 120]])
        if (f) out ??= wash(f, soft)
      } else if (k < 0.72) {
        const f = flowerAt(dx, dy, 4.5, 5, [[100, 140, 230], [250, 250, 250]])
        if (f) out ??= wash(f, soft)
      } else {
        for (const s of [-1, 1]) {
          const u = (dx - s * 6) / 8
          const w = (dy + s * 3) / 3
          if (u * u + w * w < 1) out ??= wash(k < 0.86 ? [96, 160, 70] : [222, 200, 70], soft)
        }
      }
    }
    return out ?? (v > 0.3 ? [252, 252, 249] : [255, 255, 255])
  })
  return floralBorderTex
}

/** White cotton voile halter sundress: a shirred V bodice on thin halter straps, a drawstring under the bust, a loose A-line skirt above the knee with a watercolor floral border; a fine gold chain with a tiny pendant; tan sandals */
function floralHalter(rig: BodyRig): Dressed {
  const LOW = 1.2
  const bodice = shell(rig, {
    field: halterField(LOW, 1.14),
    // fine shirring across the bust
    offset: (p) => 0.005 + (p.z > 0 ? 0.0018 * Math.abs(Math.sin(p.y * 520)) : 0),
    color: (p) => (p.z > 0 && Math.sin(p.y * 520) > 0.7 ? '#efefea' : '#fbfbf8'),
    bridge: 'fit',
    off: 'up',
    lo: 1.12,
    hi: 1.47,
    rough: 0.85,
  })
  const ys = rowsDown(1.16, 0.55, 26)
  const under = outline(rig.geo, 1.16)
  const skirt = tubeMesh(
    rig,
    ys,
    (y, k, r) => Math.max(0.012, under.r[k] + 0.012 + (1.16 - y) * 0.2 - r) + 0.006 * Math.abs(Math.sin((k / ANG) * Math.PI * 12)) * ss(1.05, 0.7, y),
    () => '#ffffff',
    0.9,
    (() => {
      const t = floralBorder().clone()
      t.repeat.set(1, ys.length / (2 * (ys.length - 1)) - 0.002)
      t.needsUpdate = true
      return material(0.85, t)
    })(),
    180,
  )
  // a fine gold chain dipping to a tiny pendant on her chest
  const front = frontOver(rig)
  const chain = along(-1, 1, 24, (t) => 1.37 + 0.065 * t * t).map(([t, y]) => new THREE.Vector3(t * 0.06, y, front(t * 0.06, y) + 0.003))
  const pendant = ball(0.0035, new THREE.Vector3(0, 1.362, front(0, 1.362) + 0.006))
  const necklace = followBody(rig, mergeGeos([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(chain), 60, 0.0008, 4, false), pendant]), () => '#dcb258', 0.3, 0.5, 'up', 1.3, 1.45)
  return { garments: [bodice, empireTie(rig, 1.15, '#f4f4f0'), skirtGarment(skirt, 'up', 0.55, 1.16, thighCovers(rig, 1.1, 0.58)), necklace], skirt }
}

/* ---------- tiered maxi, princess costume, lace tee and maxi skirt, cami and shorts, medallion top, silk skirt, blue tank ---------- */

/** A band round one wrist (s -1 her right, 1 her left; bind pose: the arm out along x), colored by the angle round the wrist */
function wristBand(s: number, r: number, tube: number, color: (a: number) => string) {
  return { geo: new THREE.TorusGeometry(r, tube, 6, 32).rotateY(Math.PI / 2).translate(s * 0.565, 1.333, 0.006), color: (p: V) => color(Math.atan2(p.y - 1.333, p.z - 0.006)), bone: s < 0 ? 9 : 15 }
}
/** A fine gold chain dipping to a tiny pendant on her chest */
function fineChain(rig: BodyRig, color = '#dcb258') {
  const front = frontOver(rig)
  const chain = along(-1, 1, 24, (t) => 1.37 + 0.065 * t * t).map(([t, y]) => new THREE.Vector3(t * 0.06, y, front(t * 0.06, y) + 0.003))
  const pendant = ball(0.0035, new THREE.Vector3(0, 1.362, front(0, 1.362) + 0.006))
  return followBody(rig, mergeGeos([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(chain), 60, 0.0008, 4, false), pendant]), () => color, 0.3, 0.5, 'up', 1.3, 1.45)
}
/** A fine rib: stripes 4 px wide in two tones of a color (use with a large uvScale) */
function ribTile(c: RGB) {
  return tile(8, (i) => (i % 4 < 2 ? c : [c[0] * 0.9, c[1] * 0.9, c[2] * 0.9]))
}

/**
 * Marigold crinkled rayon maxi: wide tank straps, a V neck edged in small white daisies and leaves, a ribbed bodice to the
 * waist, a self sash tied in a bow at the front, three gathered tiers to the ankle with white scalloped trim at the seams;
 * a fine gold chain, a thin gold bracelet; dreamcatcher earrings and gold platform flip flops
 */
function tieredMaxi(rig: BodyRig): Dressed {
  const MARIGOLD = '#f2b25a'
  const neck = (p: V) => (p.z > 0 ? Math.min(1.24 + 1.7 * Math.abs(p.x), 1.33) : 1.3)
  const bodice = shell(rig, {
    field: (p) => Math.max(Math.min(p.y - 0.99, neck(p) - p.y, 0.19 - Math.abs(p.x)), Math.min(strap(p, 0.085, 0.022), p.y - 1.2)),
    offset: () => 0.005,
    color: (p) => {
      const d = neck(p) - p.y
      // the daisy trim along the V: white flowers, a green leaf here and there
      if (p.z > 0 && p.y > 1.2 && d > 0 && d < 0.016 && Math.abs(p.x) < 0.12) return Math.sin(p.y * 520) > 0 ? '#fdfbf4' : Math.sin(p.y * 260) > 0 ? '#7d9a52' : MARIGOLD
      return MARIGOLD
    },
    bridge: 'fit',
    off: 'up',
    lo: 0.97,
    hi: 1.5,
    rough: 0.9,
    map: ribTile([255, 255, 255]),
    uvScale: 60,
  })
  const SEAMS = [0.74, 0.42]
  const ys = [...rowsDown(1.0, 0.1, 40), ...SEAMS.flatMap((s) => [s + 0.008, s - 0.008])].sort((a, b) => b - a)
  const hip = outline(rig.geo, 0.9)
  const tier = (y: number) => (y > SEAMS[0] ? 0 : y > SEAMS[1] ? 1 : 2)
  const skirt = tubeMesh(
    rig,
    ys,
    (y, k, r) => {
      const t = tier(y)
      return 0.01 + Math.max(0, hip.r[k] + (0.92 - y) * 0.12 - r) * ss(0.99, 0.88, y) + 0.016 * t + 0.006 * Math.abs(Math.sin((k / ANG) * Math.PI * (16 + 8 * t))) * ss(0.98, 0.85, y)
    },
    (y, a) => {
      for (const s of SEAMS) {
        const d = y - s
        if (d < 0.009 && d > -0.009 + 0.006 * Math.abs(Math.sin(a * 30))) return '#fbfaf5'
      }
      return MARIGOLD
    },
    1,
    material(0.92),
    180,
  )
  const front = frontOver(rig)
  const sash = followBody(rig, hipRing(rig, 1.0, 0.012, 0.007), () => MARIGOLD, 0.9, 0, 'up', 0.9, 1.1)
  const bow = trims(rig, bowGeos(new THREE.Vector3(0, 1.0, front(0, 1.0) + 0.026), 0.05, 0.22).map((geo) => ({ geo, color: () => MARIGOLD, bone: 1 })), 'up', 0.7, 1.1, 0.9)
  const bracelet = trims(rig, [wristBand(1, 0.027, 0.0011, () => '#dcb258')], 'up', 1.2, 1.45, 0.3, 0.6)
  return { garments: [bodice, skirtGarment(skirt, 'up', 0.1, 1.0, thighCovers(rig, 0.98, 0.1)), sash, bow, fineChain(rig), bracelet], skirt }
}

/** Shiny cloth with a sparkle here and there (a vertex now and then catches the light) */
const sparkle = (p: V, base: string, spark: string) => (Math.sin(p.x * 1310 + p.z * 977) * Math.sin(p.y * 1733 + p.x * 411) > 0.93 ? spark : base)
/**
 * A teal princess costume: a shiny off the shoulder bandeau with small jewels and a faint swirl, an open satin bolero
 * edged in gold braid with gold puff caps, a sparkly hip band under gold braid, baggy harem pants gathered at the ankles;
 * a wide gold collar with a pink bead, gold cuffs and drop earrings; gold flats
 */
function princess(rig: BodyRig): Dressed {
  const TEAL = '#2bb3b8'
  const GOLDB = '#d9ac45'
  const band = shell(rig, {
    field: (p) => Math.min(p.y - 1.17, 1.31 - p.y, 0.2 - Math.abs(p.x)),
    offset: () => 0.005,
    color: (p) => {
      if (p.z > 0 && p.y > 1.2 && Math.hypot((Math.abs(p.x) % 0.06) - 0.03, ((p.y - 1.2) % 0.05) - 0.025) < 0.006) return '#f0c860'
      return Math.sin(p.x * 60 + Math.sin(p.y * 70) * 2) > 0.85 ? '#5fd0d2' : TEAL
    },
    bridge: 'fit',
    off: 'up',
    lo: 1.15,
    hi: 1.33,
    rough: 0.3,
    metal: 0.25,
  })
  // the bolero: open in front, widening below the bust, short
  const openF = (p: V) => (p.z > 0 ? Math.abs(p.x) - 0.075 - 0.25 * Math.max(0, 1.3 - p.y) : 1)
  const vest = shell(rig, {
    field: (p) => Math.min(p.y - 1.19, 0.195 - Math.abs(p.x), openF(p), (p.z > 0 ? 1.43 : 1.44) - p.y),
    offset: () => 0.011,
    color: (p) => (p.y - 1.19 < 0.012 || 0.195 - Math.abs(p.x) < 0.012 || openF(p) < 0.012 ? GOLDB : '#249ea3'),
    off: 'up',
    lo: 1.17,
    hi: 1.47,
    rough: 0.35,
    metal: 0.15,
  })
  const caps = trims(rig, [-1, 1].map((s) => ({ geo: new THREE.SphereGeometry(0.045, 16, 12).scale(1, 0.75, 0.95).translate(s * 0.2, 1.36, 0.004), color: () => GOLDB, bone: s < 0 ? 8 : 14 })), 'up', 1.25, 1.47, 0.4, 0.5)
  const hipBand = shell(rig, {
    field: (p) => Math.min(1.075 - p.y, p.y - 0.965, Math.abs(p.x) < 0.2 ? 1 : -1),
    offset: () => 0.016,
    color: (p) => (p.y > 1.057 ? (Math.sin(Math.atan2(p.x, p.z) * 90) > 0 ? GOLDB : '#b98a2e') : sparkle(p, TEAL, '#b8f4f2')),
    off: 'down',
    lo: 0.945,
    hi: 1.085,
    rough: 0.3,
    metal: 0.3,
  })
  const pants = shell(rig, {
    field: (p) => Math.min(1.06 - p.y, p.y - 0.06, Math.abs(p.x) < 0.2 ? 1 : -1),
    // baggy, gathered in at the ankles
    offset: (p) => 0.008 + 0.03 * ss(0.95, 0.75, p.y) * ss(0.07, 0.25, p.y),
    color: (p) => (p.y < 0.09 ? GOLDB : sparkle(p, TEAL, '#a6f2ef')),
    off: 'down',
    lo: 0.05,
    hi: 1.075,
    rough: 0.3,
    metal: 0.2,
  })
  // the collar: rows of gold round her neck, a pink bead hanging at the front; gold cuffs
  const collar: { geo: THREE.BufferGeometry; color: (p: V, k: number) => string; bone: number }[] = []
  for (const y of [1.418, 1.428, 1.438, 1.448]) collar.push({ geo: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hugRing(rig, y, 0.005), true), 90, 0.0042, 6, true), color: () => '#e0b44e', bone: 3 })
  const bead = hugRing(rig, 1.398, 0.013, 0, 0, 1)[0]
  collar.push({ geo: ball(0.009, bead), color: () => '#e8559a', bone: 3 })
  collar.push({ geo: ball(0.0035, bead.clone().setY(1.409)), color: () => '#e0b44e', bone: 3 })
  const cuffs = [-1, 1].map((s) => ({ geo: new THREE.CylinderGeometry(0.031, 0.029, 0.035, 24, 1, true).rotateZ(Math.PI / 2).translate(s * 0.555, 1.333, 0.006), color: () => '#e0b44e', bone: s < 0 ? 9 : 15 }))
  return { garments: [pants, hipBand, band, vest, caps, trims(rig, collar, 'up', 1.38, 1.47, 0.32, 0.5), trims(rig, cuffs, 'up', 1.2, 1.45, 0.3, 0.6)] }
}

let tribalTex: THREE.Texture | null = null
/** The maxi skirt's print from the waist (row 0) down, 1/6 of the way round: a navy and magenta waistband, then bands repeating down to the hem */
function tribal() {
  if (tribalTex) return tribalTex
  const LIME: RGB = [196, 214, 60]
  const YEL: RGB = [246, 212, 50]
  const NAVY: RGB = [30, 40, 110]
  const MAG: RGB = [200, 30, 110]
  const PURP: RGB = [110, 50, 150]
  const TQ: RGB = [40, 180, 190]
  const HOT: RGB = [236, 70, 150]
  const RED: RGB = [214, 40, 50]
  const WHITE: RGB = [248, 246, 240]
  tribalTex = tileWH(128, 256, (i, j) => {
    if (j < 22) return j < 2 || j > 19 ? NAVY : MAG
    const r = (j - 22) % 117
    // a lime band with a yellow zigzag, navy triangles under it
    if (r < 14) {
      const x = i % 16
      if (r > 7 && Math.abs(x - 8) < r - 7) return NAVY
      return Math.abs(r - 2 - Math.abs(x - 8) * 0.5) < 1.4 ? YEL : LIME
    }
    if (r < 16) return NAVY
    // magenta with purple diamonds, yellow dots in them and between
    if (r < 30) {
      const x = (i % 16) - 8
      const y = r - 23
      const d = Math.abs(x) + Math.abs(y)
      if (d < 6) return d < 1.5 ? YEL : PURP
      return i % 16 === 0 && (r === 18 || r === 28) ? YEL : MAG
    }
    if (r < 32) return NAVY
    // turquoise with a yellow scalloped line
    if (r < 42) return Math.abs(r - 35 - 3 * Math.abs(Math.sin((i / 16) * Math.PI))) < 1.1 ? YEL : TQ
    if (r < 44) return NAVY
    // the wide band: big triangles and diamonds, pointing up in the top half and down in the bottom half
    const y = r - 44
    const up = y < 36
    const yy = up ? y : 72 - y
    const x = i % 32
    const h = Math.abs(x - 16)
    if (h < yy * 0.45) return h < yy * 0.45 - 4 ? (h < yy * 0.45 - 9 ? YEL : up ? PURP : WHITE) : up ? HOT : TQ
    const dd = Math.min(x, 32 - x) + Math.abs(yy - 22)
    if (dd < 12) return dd < 5 ? (dd < 2 ? YEL : WHITE) : up ? RED : PURP
    return up ? TQ : RED
  })
  return tribalTex
}
/** Where a ray down at (x, z) meets her skin (the tops of her shoulders and arms in the bind pose): the point, the surface normal and the nearest body vertex */
function skinTop(rig: BodyRig) {
  const probe = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', rig.geo.attributes.position).setIndex(rig.geo.index), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
  const ray = new THREE.Raycaster()
  const down = new THREE.Vector3(0, -1, 0)
  const pos = rig.geo.attributes.position
  return (x: number, z: number) => {
    ray.set(new THREE.Vector3(x, 1.5, z), down)
    const hit = ray.intersectObject(probe)[0]
    if (!hit?.face) return null
    const n = hit.face.normal.clone()
    if (n.y < 0) n.negate()
    const v = new THREE.Vector3()
    const vertex = [hit.face.a, hit.face.b, hit.face.c].reduce((best, i) => (v.fromBufferAttribute(pos, i).distanceTo(hit.point) < new THREE.Vector3().fromBufferAttribute(pos, best).distanceTo(hit.point) ? i : best))
    return { point: hit.point, normal: n, vertex }
  }
}
/**
 * An ivory slub cotton tee (short sleeves, round neck, tucked in) with a crochet lace applique of daisies along the top
 * of each shoulder and upper sleeve (the tee is cut away under it, so skin shows between the flowers); a fitted jersey
 * maxi skirt in a bold geometric tribal print with a wide waistband; a teal and silver beaded bracelet, a coral wristband
 */
function laceTeeMaxi(rig: BodyRig): Dressed {
  const OAT = '#efebe2'
  const neckTop = (p: V) => (p.z > 0 ? 1.375 + 0.05 * ss(0.02, 0.08, Math.abs(p.x)) : 1.435)
  // where the lace lies: the top of each shoulder and upper sleeve
  const lace = (p: V) => Math.min(Math.abs(p.x) - 0.115, 0.252 - Math.abs(p.x), p.y - (Math.abs(p.x) < 0.165 ? 1.37 : 1.352), 0.045 - Math.abs(p.z - 0.004))
  const tee = shell(rig, {
    field: (p) => Math.min(p.y - 0.96, 0.29 - Math.abs(p.x), Math.max(neckTop(p) - p.y, Math.abs(p.x) - 0.13), -lace(p)),
    offset: () => 0.006,
    // slubs: thicker threads now and then
    color: (p) => (Math.sin(p.y * 300 + Math.sin(p.x * 80) * 3) > 0.92 ? '#e2dccf' : OAT),
    bridge: 'fit',
    off: 'up',
    lo: 0.94,
    hi: 1.47,
    rough: 0.92,
  })
  const top = skinTop(rig)
  const daisies: { geo: THREE.BufferGeometry; color: (p: V, k: number) => string; bone: number; skin: number }[] = []
  const q = new THREE.Quaternion()
  for (const s of [-1, 1]) {
    let row = 0
    for (let z = -0.032; z <= 0.04; z += 0.019, row++) {
      for (let ax = 0.124 + (row % 2) * 0.012; ax < 0.25; ax += 0.024) {
        // each daisy lies flat on the skin under it and moves with that skin
        const at = top(s * ax, z)
        if (!at) continue
        q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), at.normal)
        const parts: THREE.BufferGeometry[] = [new THREE.CircleGeometry(0.0032, 10)]
        for (let k = 0; k < 7; k++) parts.push(new THREE.CircleGeometry(0.0042, 8).scale(0.45, 1, 1).translate(0, 0.0062, -0.0004).rotateZ((k / 7) * Math.PI * 2))
        // a chain loop linking it to the next one
        parts.push(new THREE.TorusGeometry(0.0045, 0.0006, 4, 12).translate(0.012, 0.004, -0.0006))
        const geo = mergeGeos(parts).scale(1.3, 1.3, 1).applyQuaternion(q).translate(at.point.x + at.normal.x * 0.0015, at.point.y + at.normal.y * 0.0015, at.point.z + at.normal.z * 0.0015)
        daisies.push({ geo, color: () => '#fbf8ef', bone: 2, skin: at.vertex })
      }
    }
  }
  const ys = rowsDown(1.03, 0.08, 36)
  const hip = outline(rig.geo, 0.9)
  const skirt = tubeMesh(
    rig,
    ys,
    (y, k, r) => 0.012 + Math.max(0, hip.r[k] + (0.88 - y) * 0.07 - r) * ss(0.99, 0.9, y),
    () => '#ffffff',
    1,
    (() => {
      const t = tribal().clone()
      t.repeat.set(1, ys.length / (2 * (ys.length - 1)) - 0.002)
      t.needsUpdate = true
      return material(0.8, t)
    })(),
    180,
  )
  const beads = Array.from({ length: 16 }, (_, k) => {
    const a = (k / 16) * Math.PI * 2
    return { geo: ball(0.0042, new THREE.Vector3(0.56, 1.333 + Math.cos(a) * 0.03, 0.006 + Math.sin(a) * 0.03)), color: () => (k % 2 ? '#c9ccd2' : '#1f8f8c'), bone: 15 }
  })
  const wrists = trims(rig, [...beads, wristBand(-1, 0.029, 0.004, () => '#ef7a4f')], 'up', 1.2, 1.45, 0.4, 0.3)
  return { garments: [tee, trims(rig, daisies, 'up', 1.3, 1.47, 0.95), skirtGarment(skirt, 'down', 0.08, 1.04, thighCovers(rig, 1.0, 0.08)), wrists], skirt }
}

let sleepStripeTex: THREE.Texture | null = null
/** Pale and mid blue and white pinstripes running down (use with uvScale 20: about 1 cm a stripe) */
function sleepStripes() {
  sleepStripeTex ??= tile(16, (i) => (i % 8 < 3 ? [176, 204, 232] : i % 8 === 5 ? [92, 136, 196] : [250, 251, 252]))
  return sleepStripeTex
}
/** Sleepwear: a raspberry jersey cami (thin straps, a scoop neck edged in narrow lace, hip length) and blue and white striped cotton shorts; barefoot */
function sleepCami(rig: BodyRig): Dressed {
  const RASP = '#c9485a'
  const line = (p: V) => (p.z > 0 ? Math.min(1.27 + 4 * p.x * p.x, 1.32) : 1.27)
  const cami = shell(rig, {
    field: (p) => Math.max(Math.min(p.y - 0.9, line(p) - p.y, 0.195 - Math.abs(p.x)), Math.min(strap(p, 0.088, 0.007), p.y - 1.2)),
    offset: (p) => 0.005 + 0.02 * ss(1.15, 0.92, p.y),
    color: (p) => (p.z > 0 && p.y > 1.2 && line(p) - p.y < 0.01 && Math.abs(p.x) < 0.1 ? '#dc7584' : RASP),
    bridge: 'drape',
    off: 'up',
    lo: 0.88,
    hi: 1.5,
    rough: 0.9,
  })
  const shorts = shell(rig, {
    field: (p) => Math.min(1.03 - p.y, p.y - 0.76, Math.abs(p.x) < 0.2 ? 1 : -1),
    offset: (p) => 0.012 + 0.02 * ss(0.86, 0.76, p.y),
    // the elastic waist gathered
    color: (p) => (p.y > 1.0 ? (Math.sin(Math.atan2(p.x, p.z) * 120) > 0 ? '#eef2f7' : '#d8e0ea') : '#ffffff'),
    off: 'down',
    lo: 0.74,
    hi: 1.05,
    rough: 0.95,
    map: sleepStripes(),
    uvScale: 20,
  })
  return { garments: [cami, shorts] }
}

let medTex: THREE.Texture | null = null
/** Suzani medallions (25 cm) on lavender: navy and cobalt petals, coral dotted and lemon rings, a green lotus heart, a navy beaded rim; small multicolor dots between */
function medallions() {
  if (medTex) return medTex
  const LAV: RGB = [176, 176, 226]
  const NAV: RGB = [34, 40, 104]
  const COB: RGB = [52, 86, 190]
  const COR: RGB = [240, 120, 80]
  const LEM: RGB = [246, 226, 90]
  const GRN: RGB = [150, 210, 140]
  const DOTS: RGB[] = [COR, NAV, [140, 120, 200], GRN]
  medTex = placed(512, (x, y) => {
    let best = { r: 9, a: 0 }
    const r0 = Math.round(y / 0.22)
    for (let row = r0 - 1; row <= r0 + 1; row++) {
      const off = 0.125 * (((row % 2) + 2) % 2)
      const cx = off + Math.round((x - off) / 0.25) * 0.25
      const dx = x - cx
      const dy = y - row * 0.22
      const r = Math.hypot(dx, dy) / 0.125
      if (r < best.r) best = { r, a: Math.atan2(dy, dx) }
    }
    const { r, a } = best
    if (r < 1.04) {
      if (r > 0.94) return Math.cos(a * 60) > 0 ? NAV : LAV
      if (r > 0.6) {
        const pet = 0.62 + 0.3 * Math.abs(Math.cos(a * 5))
        return r < pet ? (pet - r < 0.05 ? NAV : r < 0.68 ? NAV : COB) : LAV
      }
      if (r > 0.53) return LEM
      if (r > 0.43) return Math.cos(a * 24) > 0.2 ? COR : LAV
      if (r > 0.2) return r < 0.2 + 0.23 * Math.abs(Math.cos(a * 4)) ? NAV : LEM
      return r < 0.08 ? LEM : GRN
    }
    const gx = x / 0.022 - Math.round(x / 0.022)
    const gy = y / 0.022 - Math.round(y / 0.022)
    if (Math.hypot(gx, gy) < 0.28) return DOTS[Math.abs(Math.round(x / 0.022) * 7 + Math.round(y / 0.022) * 3) % 4]
    return LAV
  })
  return medTex
}
/** A fitted fine rib knit top in a suzani medallion print (crew neck band and cuffs striped in navy, elbow sleeves) and the stone washed wide jeans */
function medallionTop(rig: BodyRig): Dressed {
  const neckTop = (p: V) => (p.z > 0 ? 1.395 + 0.04 * ss(0.02, 0.08, Math.abs(p.x)) : 1.44)
  const top = shell(rig, {
    field: (p) => Math.min(p.y - 0.92, 0.41 - Math.abs(p.x), Math.max(neckTop(p) - p.y, Math.abs(p.x) - 0.13)),
    offset: (p) => 0.005 + 0.008 * ss(1.02, 0.95, p.y),
    color: (p) => {
      const ax = Math.abs(p.x)
      if (ax > 0.385) return Math.sin(ax * 700) > 0.3 ? '#4a4f96' : '#ffffff'
      if (ax < 0.13 && neckTop(p) - p.y < 0.014) return Math.sin(p.y * 900) > 0.3 ? '#4a4f96' : '#ffffff'
      return '#ffffff'
    },
    bridge: 'fit',
    off: 'up',
    lo: 0.9,
    hi: 1.47,
    rough: 0.85,
    map: medallions(),
    uvScale: 1 / PLACED,
  })
  return { garments: [wideJeans(rig), top] }
}

let brocadeTex: THREE.Texture | null = null
/** The silk skirt's brocade from the waist (row 0) to the hem, 1/6 of the way round: ogee frames of lotus buds and fan flowers on plum, a rose pink hem */
function brocade() {
  if (brocadeTex) return brocadeTex
  const PLUM: RGB = [122, 74, 104]
  const ROSE: RGB = [222, 110, 140]
  const CORAL: RGB = [238, 128, 104]
  const NAVYP: RGB = [62, 46, 110]
  const TEALB: RGB = [44, 130, 140]
  const CREAM: RGB = [240, 228, 200]
  const LIME: RGB = [178, 206, 90]
  const wrap = (v: number, n: number) => ((v % n) + n) % n
  brocadeTex = tileWH(128, 256, (i, j) => {
    if (j >= 246) return j >= 252 || j < 248 ? [176, 70, 104] : ROSE
    const row = Math.floor(j / 40)
    const u = wrap(i + (row % 2) * 16, 32) - 16
    const v = wrap(j, 40) - 20
    const bound = 15 * Math.cos((Math.PI * v) / 40)
    if (Math.abs(Math.abs(u) - bound) < 1.1) return CREAM
    if (Math.abs(u) > bound) return wrap(i * 5 + j * 3, 17) === 0 ? LIME : PLUM
    if ((row + Math.floor((i + (row % 2) * 16) / 32)) % 2) {
      // a heart shaped lotus bud
      const hx = Math.abs(u) / 8
      const hy = -(v - 1) / 8
      const h = (hx * hx + hy * hy - 1) ** 3 - hx * hx * hy ** 3
      if (h < 0) return h > -0.12 ? CORAL : ROSE
    } else {
      // a fan of petals over a lime stem
      const r = Math.hypot(u, v - 5)
      if (v < 5 && r < 11) return r < 3 ? CREAM : Math.cos(Math.atan2(v - 5, u) * 9) > 0 ? NAVYP : TEALB
      if (v >= 5 && v < 14 && Math.abs(u) < 1) return LIME
    }
    if (Math.abs(Math.abs(u) - 9) < 2.2 && Math.abs(v - 13) < 3.5) return Math.abs(u) > 9 ? LIME : CREAM
    return PLUM
  })
  return brocadeTex
}
/** A champagne raw silk satin blouse (high round neck, gathered three quarter sleeves, tucked in) and a floor length flared brocade skirt from the navel; a gold watch */
function silkSkirt(rig: BodyRig): Dressed {
  const CHAMP = '#e9dfc8'
  const neckTop = (p: V) => (p.z > 0 ? 1.4 + 0.045 * ss(0.025, 0.075, Math.abs(p.x)) : 1.44)
  const blouse = shell(rig, {
    // tucked into the skirt: the hem ends just inside its waistband, fitted (no blousing over it)
    field: (p) => Math.min(p.y - 1.108, 0.5 - Math.abs(p.x), Math.max(neckTop(p) - p.y, Math.abs(p.x) - 0.13)),
    offset: (p) => 0.006 + 0.005 * ss(0.44, 0.49, Math.abs(p.x)),
    // the gathers at the cuffs
    color: (p) => (Math.abs(p.x) > 0.47 && Math.sin(Math.atan2(p.y - 1.333, p.z) * 14) > 0 ? '#d9ccb0' : CHAMP),
    bridge: 'fit',
    off: 'up',
    lo: 1.09,
    hi: 1.47,
    rough: 0.42,
    metal: 0.12,
  })
  const { skirt } = flareSkirt(rig, brocade(), 1.12)
  return { garments: [skirtGarment(skirt, 'down', 0, 1.135, thighCovers(rig, 0.98, 0.01)), blouse, wristWatch(rig, { band: '#d4ad52', face: '#fbfaf6', round: true })], skirt }
}

/**
 * A sky blue rib tank (medium shoulders, high scoop neck, tucked in) and cream stone high waisted slacks: the waistband at
 * the natural waist with belt loops, a zip fly with a button tab, curved slant pockets, slim then straight full length legs
 */
function blueTank(rig: BodyRig): Dressed {
  const tank = shell(rig, {
    field: (p) => Math.min(p.y - 0.98, sideNeck(p, 1.335, 1.405, 1.46), p.y > 1.28 ? 0.135 - Math.abs(p.x) : 0.19 - Math.abs(p.x)),
    offset: () => 0.005,
    color: (p) => (p.z > 0 && sideNeck(p, 1.335, 1.405, 1.46) < 0.01 ? '#d6e6f2' : '#ffffff'),
    bridge: 'fit',
    off: 'up',
    lo: 0.96,
    hi: 1.47,
    rough: 0.9,
    map: ribTile([143, 195, 227]),
    uvScale: 60,
  })
  const WAIST = 1.075
  const slant = (p: V) => Math.abs(Math.abs(p.x) - 0.1 - 0.06 * ((WAIST - 0.01 - p.y) / 0.13) ** 0.7)
  const slacks = shell(rig, {
    field: (p) => Math.min(WAIST - p.y, p.y - 0.05, Math.abs(p.x) < 0.2 ? 1 : -1),
    // slim through the hips and thighs, straight from the knee down
    offset: (p) => 0.006 + 0.003 * ss(0.98, 1.0, p.y) + 0.012 * ss(0.55, 0.35, p.y),
    color: (p) => {
      if (p.y > WAIST - 0.035) return p.y > WAIST - 0.006 || p.y < WAIST - 0.031 ? '#d6cab4' : '#e9e0d0'
      if (p.z > 0 && p.y > 0.93 && slant(p) < 0.005) return '#c8bba3'
      if (p.z > 0 && p.y > 0.86 && Math.abs(p.x - 0.014) < 0.004) return '#cfc3ad'
      return '#e6dccb'
    },
    off: 'down',
    lo: 0.04,
    hi: WAIST + 0.01,
    rough: 0.6,
    metal: 0.04,
  })
  const front = bodyFront(rig)
  const loops = [-1, 1].map((s) => new THREE.BoxGeometry(0.011, 0.036, 0.004).translate(s * 0.075, WAIST - 0.018, front(s * 0.075, WAIST - 0.018) + 0.011))
  const parts = followBody(rig, mergeGeos(loops), () => '#e3d8c5', 0.6, 0, 'down', 0.95, 1.1)
  return { garments: [slacks, tank, parts, goldButtons(rig, [[0.0, WAIST - 0.018]], 0.0055, 0.012, false, '#cbbfa8', 0.2)] }
}

/* ---------- genie costume ---------- */

const GENIE_RED = '#d8312f'
const GENIE_PINK = '#f2a7b8'
const RIC_RAC = '#eef0f4'
/** The bolero's and belt's velvet, and their gold braid */
const VELVET = '#9e1b2a'
const BRAID = '#e3c98a'
const BRAID_R = 0.0032
/** Deep red velvet: a soft sheen at grazing angles */
function velvet(map?: THREE.Texture) {
  return new THREE.MeshPhysicalMaterial({ vertexColors: true, map: map ?? null, roughness: 0.85, side: THREE.DoubleSide, sheen: 1, sheenColor: new THREE.Color('#e0566a'), sheenRoughness: 0.45 })
}
/** Makes a garment see-through at this opacity, drawn in this order among the see-through layers */
function seeThrough(g: Garment, opacity: number, order: number) {
  const m = g.mesh.material as THREE.MeshStandardMaterial
  m.transparent = true
  m.opacity = opacity
  g.mesh.renderOrder = order
}
let genieStripeTex: THREE.Texture | null = null
/** The bra lining: pink stripes */
function genieStripes() {
  genieStripeTex ??= tile(16, (i) => (i % 8 < 4 ? [232, 120, 152] : [250, 212, 222]))
  return genieStripeTex
}
/** A braid along these points: a raised cord with a finer cord wound round it */
function braidGeo(pts: V[], closed = false) {
  const curve = new THREE.CatmullRomCurve3(pts, closed)
  const n = Math.max(8, Math.round(curve.getLength() / 0.002))
  const core = new THREE.TubeGeometry(curve, n, BRAID_R, 6, closed)
  const frames = curve.computeFrenetFrames(n, closed)
  const wrap = Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n
    const a = (curve.getLength() * t * Math.PI * 2) / 0.007
    const k = Math.min(i, n - 1)
    return curve.getPointAt(t).addScaledVector(frames.normals[k], Math.cos(a) * BRAID_R).addScaledVector(frames.binormals[k], Math.sin(a) * BRAID_R)
  })
  return mergeGeos([core, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wrap), n * 2, BRAID_R * 0.45, 4, false)])
}
/** The belt's face, placed: velvet red with U cutouts on each hip showing the pink satin beneath */
let beltTex: THREE.Texture | null = null
function beltFace(inU: (ax: number, y: number) => boolean) {
  beltTex ??= placed(512, (x, y) => (inU(Math.abs(x), y) ? [242, 167, 184] : [158, 27, 42]))
  return beltTex
}
/** Her arm at x (bind pose, the arm out along x): the center of its cross section and its radius */
function armRing(rig: BodyRig, x: number) {
  const pos = rig.geo.attributes.position
  const near: number[] = []
  for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getX(i) - x) < 0.006 && pos.getY(i) > 1.2) near.push(i)
  const c = new THREE.Vector3()
  for (const i of near) c.add(new THREE.Vector3(0, pos.getY(i), pos.getZ(i)))
  c.divideScalar(near.length || 1).setX(x)
  const r = Math.max(0.03, ...near.map((i) => Math.hypot(pos.getY(i) - c.y, pos.getZ(i) - c.z)))
  return { c, r }
}
/** A braid round her upper arm at x, `out` off the skin, on the upper arm bone */
function armBraid(rig: BodyRig, x: number, out: number) {
  const { c, r } = armRing(rig, x)
  const pts = Array.from({ length: 32 }, (_, i) => new THREE.Vector3(x, c.y + Math.sin((i / 32) * Math.PI * 2) * (r + out), c.z + Math.cos((i / 32) * Math.PI * 2) * (r + out)))
  return { geo: braidGeo(pts, true), color: () => BRAID, bone: x < 0 ? 8 : 14 }
}
/** A see-through chiffon (vertex colors carry the color) */
function chiffon(color = '#ffffff', opacity = 0.8) {
  const m = material(0.6)
  m.color.set(color)
  m.transparent = true
  m.opacity = opacity
  m.depthWrite = false
  return m
}

/**
 * A genie costume: a deep red velvet cropped short sleeve bolero open at the front and edged in a raised gold braid, small
 * pink bows with tassels at the cuffs; a sheer gathered pink bra (two cups on a narrow band over a striped lining) with
 * small tassel drops at the center; see-through pink harem pants gathered at the ankles under a wide velvet belt with
 * braid framed U cutouts on the hips; a small red pillbox hat banded in
 * ric rac with a long sheer pink chiffon scarf falling behind her head and looped once round her neck, the ends down her
 * back; gold coin fringed cuffs on both wrists; gold flats
 */
function genie(rig: BodyRig): Dressed {
  // the bra: two gathered cups over the bust (dipping to a low center gore) on a narrow band; a sheer outer layer over a
  // striped lining, both see-through
  const braField = (p: V) => {
    const ax = Math.abs(p.x)
    const band = Math.min(p.y - 1.175, 1.203 - p.y, 0.195 - ax)
    const top = 1.235 + 0.075 * ss(0, 0.05, ax) - 0.04 * ss(0.1, 0.165, ax)
    const cups = Math.min(p.y - 1.195, top - p.y, 0.165 - ax, p.z - 0.04)
    return Math.max(band, cups)
  }
  const lining = shell(rig, { field: braField, offset: () => 0.004, color: () => '#ffffff', bridge: 'fit', off: 'up', lo: 1.16, hi: 1.33, rough: 0.5, map: genieStripes(), uvScale: 40 })
  const bra = shell(rig, {
    field: braField,
    // horizontal shirring across the cups
    offset: (p) => 0.0065 + (p.y > 1.205 ? 0.0018 * Math.abs(Math.sin(p.y * 520)) : 0),
    color: (p) => (p.y > 1.205 && Math.sin(p.y * 520) > 0.55 ? '#e48aa0' : p.y < 1.203 ? '#e48aa0' : GENIE_PINK),
    bridge: 'fit',
    off: 'up',
    lo: 1.16,
    hi: 1.33,
    rough: 0.45,
  })
  seeThrough(lining, 0.6, 1)
  seeThrough(bra, 0.9, 2)
  // the accents: a small tassel at the center gore and one dangling below the band
  const surf = frontSurface(rig)
  const drop = (y: number, len: number) => {
    const z = surf(0, y) + 0.012
    return [ball(0.0045, new THREE.Vector3(0, y, z)), new THREE.CylinderGeometry(0.0012, 0.0012, len * 0.4, 6).translate(0, y - len * 0.2, z), new THREE.ConeGeometry(0.0065, len * 0.6, 10).translate(0, y - len * 0.7, z)]
  }
  const accents = trims(rig, [...drop(1.232, 0.022), ...drop(1.18, 0.04)].map((geo) => ({ geo, color: () => '#b3204a', bone: 2 })), 'up', 1.12, 1.25, 0.5)
  // the bolero: open in front, the fronts curving apart toward the hem under the bust, short sleeves
  const gap = (y: number) => 0.06 + 0.35 * Math.max(0, 1.3 - y) + 0.045 * ss(1.36, 1.43, y)
  const SLEEVE = 0.31
  const bolero = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      const body = Math.min(p.y - 1.2, 0.2 - ax, Math.max(ax - gap(p.y), 0.01 - p.z), sideNeck(p, 1.44, 1.42, 1.47))
      const sleeve = Math.min(ax - 0.17, SLEEVE - ax, p.y - 1.2)
      return Math.max(body, sleeve)
    },
    offset: (p) => 0.011 + 0.004 * ss(0.2, 0.26, Math.abs(p.x)),
    color: () => VELVET,
    off: 'up',
    lo: 1.18,
    hi: 1.47,
    rough: 0.85,
  })
  bolero.mesh.material = velvet()
  // a raised gold braid down the fronts, round the hem and the back of the neck, at the cuffs
  const fronts = [-1, 1].map((s) => {
    const edge: [number, number][] = []
    for (let y = 1.415; y > 1.2; y -= 0.005) edge.push([s * gap(y), y])
    return braidGeo(edge.map(([x, y]) => new THREE.Vector3(x, y, bodyFront(rig)(x, y) + 0.019)))
  })
  const braidFront = followBody(rig, mergeGeos(fronts), () => BRAID, 0.45, 0.35, 'up', 1.15, 1.47)
  const ring = (y: number, out: number, a0: number, a1: number, n: number) => {
    return braidGeo(hugRing(rig, y, out, a0, a1, n))
  }
  const braidBack = followBody(rig, mergeGeos([ring(1.2, 0.019, 0.75, Math.PI * 2 - 0.75, 110), ring(1.426, 0.019, Math.PI - 0.7, Math.PI + 0.7, 32)]), () => BRAID, 0.45, 0.35, 'up', 1.15, 1.47)
  // the cuffs: braid, a pink bow with a tassel on the front of each
  const cuffParts = [-1, 1].flatMap((s) => {
    const x = s * (SLEEVE - 0.004)
    const { c, r } = armRing(rig, x)
    const at = new THREE.Vector3(x, c.y, c.z + r + 0.022)
    const tassel = new THREE.CylinderGeometry(0.0018, 0.0042, 0.022, 8).translate(x, c.y - 0.02, c.z + r + 0.022)
    return [armBraid(rig, x, 0.019), ...[...bowGeos(at, 0.016, 0.012), tassel].map((geo) => ({ geo, color: () => '#ee93a8', bone: s < 0 ? 8 : 14 }))]
  })
  const cuffs = trims(rig, cuffParts, 'up', 1.2, 1.47, 0.45, 0.3)
  // the harem pants from 6 cm under the navel: see-through pink satin, full below the belt, gathered into elastic at the ankles
  const WAIST = 1.06
  const BELT = 0.975
  const pants = shell(rig, {
    field: (p) => Math.min((p.z > 0 ? WAIST : WAIST + 0.015) - p.y, p.y - 0.06, Math.abs(p.x) < 0.2 ? 1 : -1),
    // a little further off the skin than usual: her legs show through, so nothing may touch them
    offset: (p) => (p.y < 0.09 ? 0.009 : 0.009 + 0.05 * ss(BELT - 0.01, BELT - 0.13, p.y) * ss(0.07, 0.2, p.y)),
    color: (p) => (p.y < 0.09 && Math.sin(p.y * 700) > 0 ? '#e996aa' : GENIE_PINK),
    // see-through: the legs and hips under them stay drawn
    opaque: false,
    off: 'down',
    lo: 0.05,
    hi: WAIST + 0.025,
    rough: 0.35,
  })
  seeThrough(pants, 0.8, 0)
  // the belt: a wide velvet band at the top of the pants with U cutouts on each hip, front and back, framed in braid
  const U = { x: 0.075, top: 1.045, rx: 0.046, ry: 0.052 }
  const inU = (ax: number, y: number) => y < U.top && Math.hypot((ax - U.x) / U.rx, (y - U.top) / U.ry) < 1
  const belt = shell(rig, {
    field: (p) => Math.min((p.z > 0 ? WAIST : WAIST + 0.015) - p.y, p.y - BELT, Math.abs(p.x) < 0.2 ? 1 : -1),
    offset: () => 0.012,
    color: () => '#ffffff',
    off: 'down',
    lo: BELT - 0.02,
    hi: WAIST + 0.025,
    rough: 0.85,
    uvScale: 1 / PLACED,
  })
  belt.mesh.material = velvet(beltFace(inU))
  const front = bodyFront(rig)
  const uLoop = (s: number, back: boolean) => {
    const pts: V[] = []
    const at = (x: number, y: number) => pts.push(new THREE.Vector3(x, y, back ? backZ(rig, x, y) - 0.019 : front(x, y) + 0.019))
    // round the U, then back along its straight top
    for (let i = 0; i <= 28; i++) {
      const a = Math.PI + (i / 28) * Math.PI
      at(s * (U.x + Math.cos(a) * U.rx), U.top + Math.sin(a) * U.ry)
    }
    for (let i = 1; i <= 10; i++) at(s * (U.x + U.rx - (2 * U.rx * i) / 10), U.top)
    return braidGeo(pts)
  }
  const beltBraid = followBody(rig, mergeGeos([-1, 1].flatMap((s) => [uLoop(s, false), uLoop(s, true)])), () => BRAID, 0.45, 0.35, 'down', 0.95, 1.08)
  // the hat: a small red pillbox on the top and back of her head, tipped back, two bands of ric rac
  const head = ringAt(rig, 1.62)
  const hatAt = (g: THREE.BufferGeometry) => g.rotateX(-0.38).translate(0, 1.668, head.zc - 0.03)
  const hat = trims(
    rig,
    [
      { geo: hatAt(new THREE.CylinderGeometry(0.04, 0.044, 0.046, 40).translate(0, 0.023, 0)), color: () => GENIE_RED, bone: 4 },
      ...[
        [0.009, 0.0442],
        [0.037, 0.041],
      ].map(([y, r]) => {
        const pts = Array.from({ length: 36 }, (_, i) => {
          const a = (i / 36) * Math.PI * 2
          return new THREE.Vector3(Math.sin(a) * (r + 0.0015), y + (i % 2 ? 0.003 : -0.003), Math.cos(a) * (r + 0.0015))
        })
        return { geo: hatAt(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 144, 0.0016, 4, true)), color: () => RIC_RAC, bone: 4 }
      }),
    ],
    'up',
    1.6,
    1.75,
    0.6,
  )
  // the scarf: sheer chiffon from under the hat down the back of her head (over her hair) ...
  const veil = chiffon(GENIE_PINK)
  const rows = rowsDown(1.68, 1.425, 16)
  const [a0, a1] = [Math.PI - 0.6, Math.PI + 0.6]
  const R: [number, number][][] = []
  rows.forEach((y, j) => {
    const o = ringAt(rig, y)
    R.push(
      Array.from({ length: 21 }, (_, c) => {
        const k = angleK(a0 + ((a1 - a0) * c) / 20)
        const dome = 0.118 * Math.sqrt(Math.max(0, 1 - ((y - 1.565) / 0.13) ** 2))
        const r = Math.max(y > 1.565 ? dome : 0.118, y > 1.45 ? o.r[k] + 0.04 : 0) + 0.009 * Math.sin(c * 1.6) * ss(1.68, 1.6, y)
        return [j ? Math.max(r, y < 1.565 ? R[j - 1][c][0] : 0) : r, 0.012] as [number, number]
      }),
    )
  })
  const drape = panel(rig, rows, a0, a1, R, veil, [0, 1], 0, 4)
  // ... looped loosely once round her neck ...
  const loop = neckLoop(rig, 0.011, 0.016, () => GENIE_PINK)
  ;(loop.mesh.material as THREE.MeshStandardMaterial).transparent = true
  ;(loop.mesh.material as THREE.MeshStandardMaterial).opacity = 0.8
  ;(loop.mesh.material as THREE.MeshStandardMaterial).depthWrite = false
  // ... the two ends hanging down her back
  const ends = [
    [Math.PI - 0.62, Math.PI - 0.34],
    [Math.PI + 0.34, Math.PI + 0.62],
  ].map(([b0, b1]) => {
    const ys = rowsDown(1.43, 1.02, 22)
    // soft folds down each end
    return panel(rig, ys, b0, b1, hangGrid(rig, ys, b0, b1, 8, (_y, k) => 0.026 + 0.005 * Math.sin(k * 0.9)), veil, [0, 1], 0, 2)
  })
  // gold cuffs at the wrists: two chains, coins dangling on short chains toward the hand
  const cuffBits = [-1, 1].flatMap((s) => {
    const bone = s < 0 ? 9 : 15
    const out: { geo: THREE.BufferGeometry; color: (p: V, k: number) => string; bone: number }[] = []
    for (const x of [0.548, 0.572]) out.push({ geo: new THREE.TorusGeometry(0.031, 0.0022, 6, 32).rotateY(Math.PI / 2).translate(s * x, 1.333, 0.006), color: () => '#d9ac45', bone })
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2
      const [y, z] = [1.333 + Math.sin(a) * 0.032, 0.006 + Math.cos(a) * 0.032]
      out.push({ geo: new THREE.BoxGeometry(0.014, 0.0012, 0.0012).translate(s * 0.582, y, z), color: () => '#c99a3a', bone })
      out.push({ geo: new THREE.CylinderGeometry(0.0042, 0.0042, 0.0012, 10).rotateZ(Math.PI / 2).translate(s * 0.591, y, z), color: () => '#e6bf5a', bone })
    }
    return out
  })
  const wrists = trims(rig, cuffBits, 'up', 1.2, 1.45, 0.3, 0.7)
  return { garments: [pants, belt, beltBraid, lining, bra, accents, bolero, braidFront, braidBack, cuffs, hat, drape, loop, ...ends, wrists] }
}

let stripeTex: THREE.Texture[] | null = null
/** Thin multicolor rib knit stripes: across the body (by row) and round the sleeves (by column) */
function knitStripes() {
  if (stripeTex) return stripeTex
  const C: RGB[] = [[164, 146, 126], [238, 230, 212], [214, 166, 162], [238, 230, 212], [112, 130, 152], [226, 216, 196], [112, 82, 62], [238, 230, 212], [132, 130, 86], [226, 216, 196], [214, 166, 162], [164, 146, 126]]
  // 4 px per stripe, a fine rib every 3 px the other way
  const px = (along: number, across: number): RGB => {
    const c = C[Math.floor(along / 4) % C.length]
    const k = across % 3 === 0 ? 0.9 : 1
    return [c[0] * k, c[1] * k, c[2] * k]
  }
  stripeTex = [tile(48, (i, j) => px(j, i)), tile(48, (i, j) => px(i, j))]
  return stripeTex
}

/** A fitted cropped long sleeve rib knit in thin multicolor stripes: a wide sweetheart neckline and cuffs edged in dark brown lace, a ruched center front with a long drawstring tie; mid rise blue jeans; ankle boots */
function stripeTop(rig: BodyRig): Dressed {
  const [across, round] = knitStripes()
  const neckTop = (p: V) => (p.z > 0 ? sweetheart(Math.abs(p.x), 1.25) : 1.4)
  const neck = (p: V) => Math.max(neckTop(p) - p.y, Math.abs(p.x) - 0.125)
  const body = shell(rig, {
    field: (p) => Math.min(p.y - 1.1, 0.21 - Math.abs(p.x), neck(p)),
    // gathered down the middle of the front
    offset: (p) => 0.005 + (p.z > 0 ? 0.003 * Math.abs(Math.sin(p.y * 320)) * ss(0.035, 0.012, Math.abs(p.x)) : 0),
    color: () => '#ffffff',
    bridge: 'fit',
    off: 'up',
    lo: 1.08,
    hi: 1.47,
    rough: 0.92,
    map: across,
    uvScale: 14,
  })
  const sleeves = shell(rig, {
    field: (p) => Math.min(Math.abs(p.x) - 0.2, 0.585 - Math.abs(p.x), p.y - 1.15),
    offset: () => 0.0055,
    color: () => '#ffffff',
    off: 'up',
    lo: 1.15,
    hi: 1.5,
    rough: 0.92,
    map: round,
    uvScale: 14,
  })
  const brownLace = lace([78, 52, 36], [138, 104, 80], [42, 27, 19])
  const trim = shell(rig, {
    field: (p) => (p.z > 0 ? Math.min(neckTop(p) + 0.003 - p.y, p.y - neckTop(p) + 0.02, 0.13 - Math.abs(p.x)) : -1),
    offset: () => 0.008,
    color: () => '#ffffff',
    off: 'up',
    lo: 1.2,
    hi: 1.31,
    rough: 0.85,
    map: brownLace,
    uvScale: 11,
  })
  const cuffs = shell(rig, {
    field: (p) => Math.min(Math.abs(p.x) - 0.545, 0.6 - Math.abs(p.x), p.y - 1.15),
    offset: () => 0.009,
    color: () => '#ffffff',
    off: 'up',
    lo: 1.15,
    hi: 1.5,
    rough: 0.85,
    map: brownLace,
    uvScale: 11,
  })
  // the drawstring: a small bow at the neckline and two long ends hanging past the hem
  const front = bodyFront(rig)
  const cords = piping(rig, [-1, 1].map((s) => along(1.24, 1.0, 12, (y) => y).map(([y]) => [s * (0.005 + 0.012 * (1.24 - y)), y] as [number, number])), 0.012, 0.0017, '#5a3a28')
  const bow = followBody(rig, mergeGeos(bowGeos(new THREE.Vector3(0, 1.245, front(0, 1.245) + 0.012), 0.016, 0.004)), () => '#5a3a28', 0.8, 0, 'up', 1.2, 1.3)
  return { garments: [jeans(rig, 1.06, 1.075, { light: true, rips: false, straight: true }), body, sleeves, trim, cuffs, cords, bow] }
}

let satinSkirtTex: THREE.Texture | null = null
/** The mermaid skirt from waist (row 0) to hem: black satin, then a deep white floral lace band with a scalloped, eyelash fringed top edge and roses rising into the black */
function satinSkirtTexture() {
  if (satinSkirtTex) return satinSkirtTex
  const W = 64
  const H = 270
  const black: RGB = [22, 20, 25]
  const roses = [[16, 224, 7], [48, 220, 6], [6, 248, 6], [38, 244, 7], [24, 263, 5], [58, 262, 5]]
  satinSkirtTex = tileWH(W, H, (i, j) => {
    for (const [x, y, s] of roses) {
      const dx = ((i - x + W * 1.5) % W) - W / 2
      const r = Math.hypot(dx, j - y)
      if (r < s) return Math.sin(r * 1.7 + Math.atan2(j - y, dx) * 2) > -0.3 ? [244, 242, 236] : [176, 172, 166]
    }
    const top = 231 - 6 * Math.abs(Math.sin((Math.PI * i) / 32))
    if (j < top - 7) return black
    // eyelash threads hanging off the scallops
    if (j < top) return i % 3 === 0 && (j + i) % 5 !== 0 ? [222, 220, 214] : black
    // the net: white with small staggered holes showing the black
    return (i + ((j >> 2) & 1) * 2) % 4 === 2 && j % 4 === 2 ? [64, 62, 66] : [228, 226, 220]
  })
  return satinSkirtTex
}

/**
 * A band along part of a shell's cut edge: the shell's boundary edges whose ends pass `onEdge` (they were slid onto the cut,
 * so the band follows it exactly however coarse the body is there), each widened `w` down the fabric and lifted `lift` off it.
 * A band cut from the body itself (a shell with two edges 1 cm apart) dropped every body triangle taller than the band.
 */
function edgeBand(rig: BodyRig, g: Garment, onEdge: (p: V) => boolean, w: number, lift: number, rough: number, map: THREE.Texture, uvScale: number): Garment {
  const src = g.mesh.geometry
  const idx = src.index!.array
  const R = g.rest
  const N = src.attributes.normal
  // boundary edges: used by one triangle only
  const count = new Map<string, number[]>()
  for (let t = 0; t < idx.length; t += 3) {
    for (let j = 0; j < 3; j++) {
      const a = idx[t + j]
      const c = idx[t + ((j + 1) % 3)]
      const key = a < c ? `${a},${c}` : `${c},${a}`
      const e = count.get(key)
      if (e) e.push(t)
      else count.set(key, [t, a, c])
    }
  }
  const at = (i: number) => new THREE.Vector3(R[i * 3], R[i * 3 + 1], R[i * 3 + 2])
  const slot = new Map<number, number>()
  const P: number[] = []
  const UV: number[] = []
  const SI: number[] = []
  const SW: number[] = []
  const n = new THREE.Vector3()
  const down = new THREE.Vector3()
  // each edge vertex once: its top point on the edge and its foot `w` down the fabric
  const vert = (i: number) => {
    const have = slot.get(i)
    if (have !== undefined) return have
    const p = at(i)
    n.fromBufferAttribute(N, i).normalize()
    // outward, away from the neck's axis
    if (n.x * p.x + n.z * p.z < 0) n.negate()
    down.set(0, -1, 0).addScaledVector(n, n.y).normalize()
    const k = P.length / 3
    for (const q of [p.clone().addScaledVector(n, lift), p.clone().addScaledVector(down, w).addScaledVector(n, lift)]) {
      P.push(q.x, q.y, q.z)
      UV.push(q.x * uvScale, q.y * uvScale)
      for (let j = 0; j < 4; j++) {
        SI.push(src.attributes.skinIndex.getComponent(i, j))
        SW.push(src.attributes.skinWeight.getComponent(i, j))
      }
    }
    slot.set(i, k)
    return k
  }
  const I: number[] = []
  for (const e of count.values()) {
    if (e.length > 3) continue
    const [, a, c] = e
    if (!onEdge(at(a)) || !onEdge(at(c))) continue
    const ka = vert(a)
    const kc = vert(c)
    I.push(ka, kc, kc + 1, ka, kc + 1, ka + 1)
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
  out.setAttribute('color', new THREE.Float32BufferAttribute(new Array(P.length).fill(1), 3))
  out.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2))
  out.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4))
  out.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4))
  out.setIndex(I)
  out.computeVertexNormals()
  const pos = out.attributes.position.array as Float32Array
  return { mesh: skinned(out, material(rough, map), rig), rest: pos.slice(), off: g.off, lo: g.lo, hi: g.hi, covers: [], shell: true }
}
/** A boat neckline: wide and shallow, level across just under the top of her shoulders (they run at 1.39-1.40 m) and rising over the shoulder points, so the seams sit there */
const boatLine = (p: V) => (p.z > 0 ? 1.388 : 1.398) + 0.035 * ss(0.12, 0.185, Math.abs(p.x))
const boatNeck = (p: V) => boatLine(p) - p.y
/** Black satin two-piece: a long sleeve boat neck blouse with a back keyhole, diagonal draping and an asymmetric peplum edged in wide white eyelash lace, a sash bow at the back; a high waisted mermaid maxi skirt with a deep white lace hem; nude kitten heels */
function satinLace(rig: BodyRig): Dressed {
  const black = '#18161b'
  // the peplum runs from her high right hip (-x) down to the low left hip
  const hem = (x: number) => 0.945 + 0.13 * Math.max(-0.5, Math.min(0.5, -x / 0.4))
  const blouse = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      let f = Math.min(p.y - hem(p.x), boatNeck(p), 0.6 - ax)
      // the keyhole at the back of the neck
      if (p.z < 0 && ax < 0.011 && p.y > 1.37) f = Math.min(f, ax - 0.011)
      return f
    },
    offset: (p) => {
      // folds wrapping diagonally across the front waist; the peplum stands off the skirt
      const drape = p.z > 0 && p.y > 0.98 && p.y < 1.17 ? 0.003 * Math.abs(Math.sin((p.y + 0.45 * p.x) * 170)) : 0
      return 0.005 + drape + 0.016 * ss(1.02, 0.93, p.y)
    },
    color: (p) => (p.z > 0 && p.y > 0.98 && p.y < 1.17 && Math.sin((p.y + 0.45 * p.x) * 170) > 0.7 ? '#2c2932' : black),
    bridge: 'fit',
    off: 'up',
    lo: 0.85,
    hi: 1.47,
    rough: 0.32,
  })
  const border = shell(rig, {
    field: (p) => Math.min(p.y - hem(p.x) + 0.003, hem(p.x) + 0.045 - p.y, 0.21 - Math.abs(p.x)),
    offset: (p) => 0.009 + 0.016 * ss(1.02, 0.93, p.y),
    color: () => '#ffffff',
    off: 'up',
    lo: 0.85,
    hi: 1.06,
    rough: 0.85,
    map: lace([238, 236, 230], [196, 192, 186], [255, 255, 252]),
    uvScale: 11,
  })
  // a narrow band of the peplum's lace binding the boat neckline, built on the blouse's own cut edge so it never breaks
  const neckLace = edgeBand(rig, blouse, (q) => q.y > 1.36 && boatNeck(q) < 0.008, 0.01, 0.0025, 0.85, lace([238, 236, 230], [196, 192, 186], [255, 255, 252]), 11)
  // the sash bow at the back waist, long tails falling over the skirt
  const bz = backZ(rig, 0, 1.02)
  const bowGeo = mergeGeos(bowGeos(new THREE.Vector3(0, 0, 0), 0.06, 0.26))
  bowGeo.rotateY(Math.PI)
  bowGeo.translate(0, 1.02, bz - 0.022)
  const bow = followBody(rig, bowGeo, () => black, 0.32, 0, 'up', 0.75, 1.06)
  const ys = rowsDown(1.06, 0.01, 30)
  const hip = outline(rig.geo, 0.9)
  const skirt = tubeMesh(
    rig,
    ys,
    (y, k, r) => {
      const a = (k / ANG) * Math.PI * 2
      // fitted over the hips and thighs, tapering to the knee, then a fishtail to the floor, longest behind
      const fit = Math.max(0, hip.r[k] * (1 - 0.45 * Math.max(0, 0.9 - y)) - r) * ss(0.98, 0.88, y)
      const flare = Math.max(0, 0.52 - y) * 0.42 * (1 + 0.25 * Math.max(0, -Math.cos(a)))
      return 0.008 + fit + flare
    },
    () => '#ffffff',
    1,
    (() => {
      const t = satinSkirtTexture().clone()
      t.repeat.set(1.5, ys.length / (2 * (ys.length - 1)) - 0.002)
      t.needsUpdate = true
      const m = material(0.35, t)
      return m
    })(),
    140,
    1,
  )
  return { garments: [blouse, neckLace, border, bow, skirtGarment(skirt, 'up', 0, 1.08, thighCovers(rig, 1.055, 0.01))], skirt }
}

/* ---------- the smocked beach dress ---------- */

/** A print built motif by motif: painted at twice its size and averaged down (smooth edges), wrapping round sideways (and upward when `wrapY`) */
function printer(W: number, H: number, wrapY: boolean, ground: RGB) {
  const w = W * 2
  const h = H * 2
  const d = new Uint8ClampedArray(w * h * 3)
  for (let k = 0; k < w * h; k++) d.set(ground, k * 3)
  /** Paints what `px` gives within R of (cx, cy), in final pixels */
  const put = (cx: number, cy: number, R: number, px: (dx: number, dy: number) => RGB | null) => {
    for (let y = Math.floor((cy - R) * 2); y <= (cy + R) * 2; y++) {
      const yy = wrapY ? ((y % h) + h) % h : y
      if (yy < 0 || yy >= h) continue
      for (let x = Math.floor((cx - R) * 2); x <= (cx + R) * 2; x++) {
        const c = px(x / 2 - cx, y / 2 - cy)
        if (c) d.set(c, (yy * w + (((x % w) + w) % w)) * 3)
      }
    }
  }
  const texture = (shade: (i: number, j: number) => number = () => 1) => {
    const t = tileWH(W, H, (i, j) => {
      const c: RGB = [0, 0, 0]
      for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) for (let k = 0; k < 3; k++) c[k] += d[((j * 2 + b) * w + i * 2 + a) * 3 + k] / 4
      const s = shade(i, j)
      return [c[0] * s, c[1] * s, c[2] * s]
    })
    if (wrapY) t.wrapT = THREE.RepeatWrapping
    // a busy print: mipmaps keep it from flickering from afar
    t.generateMipmaps = true
    t.minFilter = THREE.LinearMipmapLinearFilter
    t.anisotropy = 4
    return t
  }
  return { put, texture }
}
type Put = ReturnType<typeof printer>['put']
/** A hand painted daisy: n petals fading to `tip`, a dark ring and a yellow dotted center */
function bloom(put: Put, x: number, y: number, R: number, n: number, petal: RGB, tip: RGB, eye: RGB = [250, 206, 52]) {
  put(x, y, R, (dx, dy) => {
    const r = Math.hypot(dx, dy) / R
    const a = Math.abs(Math.cos((Math.atan2(dy, dx) * n) / 2))
    if (r < 0.24) return Math.sin(dx * 2.4) * Math.sin(dy * 2.4) > 0.5 ? [214, 120, 30] : eye
    if (r < 0.3) return [petal[0] * 0.6, petal[1] * 0.6, petal[2] * 0.6]
    if (r > 0.72 + 0.28 * a ** 0.6) return null
    // the petals part in dark lines, their tips pale
    if (a < 0.2) return [petal[0] * 0.7, petal[1] * 0.7, petal[2] * 0.7]
    return r > 0.68 - 0.12 * a ? tip : petal
  })
}
/** A round five petal flower */
function posy(put: Put, x: number, y: number, R: number, petal: RGB, eye: RGB, rot = 0) {
  put(x, y, R, (dx, dy) => {
    const r = Math.hypot(dx, dy) / R
    const a = Math.abs(Math.cos((Math.atan2(dy, dx) + rot) * 2.5))
    if (r < 0.26) return eye
    if (r > 0.6 + 0.4 * a ** 0.5) return null
    return a < 0.22 || (a > 0.97 && r < 0.6) ? [petal[0] * 0.72, petal[1] * 0.72, petal[2] * 0.72] : petal
  })
}
/** A dotted berry cluster */
function berries(put: Put, x: number, y: number, R: number, body: RGB, dots: RGB) {
  put(x, y, R, (dx, dy) => {
    if ((dx / 0.78) ** 2 + dy * dy > R * R) return null
    const row = Math.floor(dy / 4.4)
    return Math.hypot(((((dx + (row % 2) * 2.2) % 4.4) + 4.4) % 4.4) - 2.2, dy - (row + 0.5) * 4.4) < 1.15 ? dots : body
  })
}
/** A leaf with a pale midrib, L long from its base along `rot` */
function frond(put: Put, x: number, y: number, L: number, rot: number, green: RGB) {
  put(x + (Math.cos(rot) * L) / 2, y + (Math.sin(rot) * L) / 2, L / 2 + 1, (dx, dy) => {
    const u = (dx * Math.cos(rot) + dy * Math.sin(rot)) / (L / 2)
    const v = (-dx * Math.sin(rot) + dy * Math.cos(rot)) / (L * 0.2)
    if (Math.abs(v) > 1 - u * u) return null
    return Math.abs(v) < 0.13 ? [green[0] + 60, green[1] + 50, green[2] + 40] : green
  })
}
const DAISY_RED: RGB = [214, 44, 74]
const DAISY_TIP: RGB = [250, 206, 216]
const STEM: RGB = [112, 160, 62]
const LEAF_DARK: RGB = [38, 112, 58]
/** A sprig of the sparse ground print: a curling stem with leaves and a tendril, a daisy, blue blossoms or a red bud at its end (dir 1: hanging toward larger y) */
function groundSprig(put: Put, x: number, y: number, kind: number, dir: number, bend: number) {
  const L = kind === 0 ? 88 : 60
  const at = (t: number): [number, number] => [x + bend * 20 * Math.sin(t * 3.4), y + dir * t * L]
  for (let t = 0; t <= 1; t += 0.012) put(...at(t), 1, (dx, dy) => (dx * dx + dy * dy < 0.8 ? STEM : null))
  // a curled tendril
  for (let t = 0; t < 5; t += 0.06) put(at(0.6)[0] - bend * (14 - (9 - t * 1.6) * Math.cos(t)), at(0.6)[1] + (9 - t * 1.6) * Math.sin(t), 1, (dx, dy) => (dx * dx + dy * dy < 0.6 ? STEM : null))
  frond(put, ...at(0.45), 17, dir * 1.2 - bend * 0.9, LEAF_DARK)
  frond(put, ...at(0.8), 14, dir * 1.5 + bend * 1.1, [84, 148, 62])
  if (kind === 0) bloom(put, x, y, 28, 12, DAISY_RED, DAISY_TIP)
  else if (kind === 1) for (const [dx, dy, c] of [[0, 0, [58, 92, 200]], [13, 5, [122, 74, 178]], [3, 14, [92, 124, 222]]] as [number, number, RGB][]) posy(put, x + dx * 1.3, y + dy * dir * 1.3, 10, c, [248, 226, 120], dx)
  else {
    frond(put, x, y + dir * 8, 19, -dir * 1.57, [208, 40, 52])
    frond(put, x, y + dir * 8, 14, -dir * 1.57 + bend * 0.7, [232, 92, 104])
  }
}
/** Skirt length, the hem (7.5 cm above the top of her kneecap, at 0.525 m) and the border's height (m) */
const BEACH = { waist: 1.12, hem: 0.6, border: 0.19 }
let beachTex: { smock: THREE.Texture; plain: THREE.Texture; skirt: THREE.Texture } | null = null
/**
 * Aqua cotton in three cuts: smocked (rows of elastic 8 mm apart, puckered between), plain (the ruffle), and the skirt from
 * the waist (row 0) to the hem: sparse daisies on curling stems, then a border packed with bright flowers, a blue edge
 */
function beachCloth() {
  if (beachTex) return beachTex
  const N = 512
  const top = printer(N, N, true, [172, 226, 226])
  // her front is x 0-180 and 332-512, the bust around y 440
  for (const [x, y, k, b] of [[72, 462, 0, 1], [424, 428, 0, -1], [478, 470, 1, 1], [20, 400, 2, -1], [128, 380, 1, 1], [462, 350, 2, 1], [230, 450, 0, 1], [300, 390, 1, -1], [210, 350, 2, 1], [60, 130, 0, 1], [200, 180, 1, 1], [380, 120, 0, -1]]) groundSprig(top.put, x, y, k, -1, b)
  const H = 656
  const EDGE = Math.round(H * (1 - BEACH.border / (BEACH.waist - BEACH.hem)))
  const low = printer(N, H, false, [140, 211, 216])
  let s = 11
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  for (let gy = 0; gy < 4; gy++) for (let gx = 0; gx < 3; gx++) groundSprig(low.put, (gx + (gy % 2) * 0.5 + rnd() * 0.55) * (N / 3), 34 + gy * 94 + (rnd() - 0.3) * 50, [0, 1, 2, 1, 0, 0, 2, 0, 1, 0, 1, 2][gy * 3 + gx], 1, rnd() > 0.5 ? 1 : -1)
  // the border is its own cloth: it starts on a straight line
  low.put(N / 2, (EDGE + H) / 2, N / 2, (_dx, dy) => (Math.abs(dy) <= (H - EDGE) / 2 ? [176, 224, 220] : null))
  const inside = (y: number, R: number) => Math.max(EDGE + R * 0.75, Math.min(H - R * 0.6, y))
  const clip: Put = (cx, cy, R, px) => low.put(cx, cy, R, (dx, dy) => (cy + dy < EDGE ? null : px(dx, dy)))
  const GREENS: RGB[] = [LEAF_DARK, [62, 142, 62], [136, 182, 66], [30, 92, 60]]
  for (let k = 0; k < 420; k++) frond(clip, rnd() * N, EDGE + rnd() * (H - EDGE), 20 + rnd() * 18, rnd() * 6.28, GREENS[k % 4])
  // flowers on a jittered honeycomb, big ones last (on top)
  const spots: [number, number][] = []
  for (let gy = 0; gy < 6; gy++) for (let gx = 0; gx < 13; gx++) spots.push([(gx + (gy % 2) / 2 + rnd() * 0.5) * (N / 13), EDGE + (gy + 0.2 + rnd() * 0.6) * ((H - EDGE) / 6)])
  const SMALL: [RGB, RGB][] = [[[222, 40, 48], [250, 214, 70]], [[236, 72, 150], [255, 236, 240]], [[46, 84, 196], [250, 226, 110]], [[198, 50, 150], [250, 206, 60]], [[248, 208, 52], [222, 100, 40]], [[242, 130, 178], [214, 40, 70]], [[122, 70, 178], [250, 220, 110]]]
  spots.forEach(([x, y], k) => {
    if (rnd() < 0.2) berries(clip, x, inside(y, 18), 17 + rnd() * 5, k % 2 ? [186, 92, 184] : [232, 96, 148], k % 2 ? [108, 40, 130] : [164, 24, 74])
    else posy(clip, x, inside(y, 16), 13 + rnd() * 9, ...SMALL[Math.floor(rnd() * SMALL.length)], rnd() * 6)
  })
  const BIG: [RGB, RGB][] = [[[255, 252, 246], [255, 255, 255]], [DAISY_RED, DAISY_TIP], [[238, 78, 156], [253, 214, 230]], [[255, 252, 246], [246, 168, 192]], [[232, 46, 40], [246, 110, 80]], [[250, 208, 60], [253, 236, 150]]]
  for (let k = 0; k < 10; k++) bloom(clip, (k + 0.3 + rnd() * 0.4) * (N / 10), EDGE + [0.24, 0.72, 0.46][k % 3] * (H - EDGE) + (rnd() - 0.5) * 20, 27 + rnd() * 11, 10 + (k % 4), ...BIG[(k * 5) % 6])
  low.put(N / 2, H - 2, N / 2, (_dx, dy) => (Math.abs(dy) <= 3 ? [44, 92, 190] : null))
  beachTex = {
    // the elastic draws in a dark line every 8 rows; the cloth puckers between, out of step from row to row
    smock: top.texture((i, j) => {
      const row = Math.floor(j / 8)
      const v = Math.sin(((j % 8) / 8) * Math.PI)
      const u = 0.5 + 0.5 * Math.sin((i / N) * Math.PI * 2 * 96 + row * 2.4 + Math.sin(i / 23 + row))
      return 0.78 + 0.2 * v + 0.07 * u * v - 0.03 * (1 - u)
    }),
    plain: top.texture(),
    skirt: low.texture(),
  }
  return beachTex
}
/** A gathered ruffle standing on a shell's cut edge (its boundary edges whose ends pass `onEdge`): h tall, waving in and out `waves` times round her */
function edgeRuffle(rig: BodyRig, g: Garment, onEdge: (p: V) => boolean, h: number, waves: number, map: THREE.Texture, uvScale: number): Garment {
  const src = g.mesh.geometry
  const idx = src.index!.array
  const N = src.attributes.normal
  const count = new Map<string, number[]>()
  for (let t = 0; t < idx.length; t += 3) {
    for (let j = 0; j < 3; j++) {
      const a = idx[t + j]
      const c = idx[t + ((j + 1) % 3)]
      const key = a < c ? `${a},${c}` : `${c},${a}`
      count.set(key, [...(count.get(key) ?? []), a, c])
    }
  }
  const at = (i: number) => new THREE.Vector3(g.rest[i * 3], g.rest[i * 3 + 1], g.rest[i * 3 + 2])
  const out = (i: number) => {
    const n = new THREE.Vector3().fromBufferAttribute(N, i).setY(0).normalize()
    const p = at(i)
    return n.x * p.x + n.z * p.z < 0 ? n.negate() : n
  }
  const P: number[] = []
  const C: number[] = []
  const UV: number[] = []
  const SI: number[] = []
  const SW: number[] = []
  const I: number[] = []
  const STEPS = 5
  const ROWS = [-0.2, 0.1, 0.55, 1]
  const ends = new Map<number, number>()
  const column = (a: number, c: number, u: number) => {
    const end = u === 0 ? a : u === 1 ? c : -1
    if (end >= 0 && ends.has(end)) return ends.get(end)!
    const k = P.length / 3
    if (end >= 0) ends.set(end, k)
    const p = at(a).lerp(at(c), u)
    const n = out(a).lerp(out(c), u).normalize()
    const wt = new Map<number, number>()
    for (const [i, f] of [[a, 1 - u], [c, u]]) for (let j = 0; j < 4; j++) wt.set(src.attributes.skinIndex.getComponent(i, j), (wt.get(src.attributes.skinIndex.getComponent(i, j)) ?? 0) + f * src.attributes.skinWeight.getComponent(i, j))
    const best = [...wt].sort((x, y) => y[1] - x[1]).slice(0, 4)
    const sum = best.reduce((x, b) => x + b[1], 0)
    const wave = Math.sin(Math.atan2(p.x, p.z) * waves)
    for (const t of ROWS) {
      const f = Math.max(0, t)
      const q = p.clone().addScaledVector(n, 0.0015 + f * (0.0028 * wave - 0.0008))
      q.y += h * t + 0.002 * f * Math.sin(Math.atan2(p.x, p.z) * waves * 0.5 + 1)
      P.push(q.x, q.y, q.z)
      const s = 1.12 - 0.2 * f * (0.5 - 0.5 * wave)
      C.push(s, s, s)
      UV.push(q.x * uvScale, q.y * uvScale)
      for (let j = 0; j < 4; j++) {
        SI.push(best[j]?.[0] ?? 0)
        SW.push((best[j]?.[1] ?? 0) / sum)
      }
    }
    return k
  }
  for (const e of count.values()) {
    if (e.length > 2 || !onEdge(at(e[0])) || !onEdge(at(e[1]))) continue
    for (let m = 0; m < STEPS; m++) {
      const a = column(e[0], e[1], m / STEPS)
      const c = column(e[0], e[1], (m + 1) / STEPS)
      for (let r = 0; r < ROWS.length - 1; r++) I.push(a + r, c + r + 1, c + r, a + r, a + r + 1, c + r + 1)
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
  return { mesh: skinned(geo, material(0.9, map), rig), rest: Float32Array.from(P), off: g.off, lo: g.lo, hi: g.hi, covers: [], shell: true }
}

/** Strapless beach dress in aqua cotton with red daisies: a smocked tube top with a small ruffle along its edge, gathered elastic at the waist, a loose flared skirt ending 7.5 cm above the knee in a wide border packed with bright flowers; tan sandals */
function beachDress(rig: BodyRig): Dressed {
  const { smock, plain, skirt: print } = beachCloth()
  const { waist, hem } = BEACH
  const SCALE = 2.34
  const top = (p: V) => 1.29 + 0.008 * ss(-0.02, 0.06, p.z)
  const bodice = shell(rig, {
    field: (p) => Math.min(p.y - waist + 0.012, top(p) - p.y, 0.19 - Math.abs(p.x)),
    offset: () => 0.006,
    color: () => '#ffffff',
    bridge: 'fit',
    off: 'up',
    lo: waist - 0.02,
    hi: 1.33,
    rough: 0.9,
    map: smock,
    uvScale: SCALE,
  })
  const ruffle = edgeRuffle(rig, bodice, (p) => p.y > 1.25, 0.013, 44, plain, SCALE)
  // the elastic at the waist: a gathered cord
  const elastic = trims(rig, [{ geo: hipRing(rig, waist + 0.001, 0.011, 0.005), color: (p: V) => (Math.sin(Math.atan2(p.x, p.z) * 70) > 0 ? '#a3dcde' : '#86c8cc'), bone: 1 }], 'up', waist - 0.1, waist + 0.05, 0.9)
  const ys = rowsDown(waist, hem, 30)
  const seam = outline(rig.geo, waist)
  const skirt = tubeMesh(
    rig,
    ys,
    // gathered into the elastic, falling loose and flaring, in soft folds toward the hem
    (y, k, r) => {
      const a = (k / ANG) * Math.PI * 2
      return Math.max(0.012, seam.r[k] + 0.01 + (waist - y) * 0.27 - r) + 0.004 * Math.abs(Math.sin(a * 22)) * ss(0.95, 1.1, y) + 0.011 * Math.sin(a * 9 + Math.sin(a * 2)) * ss(1.05, 0.7, y)
    },
    (y, a) => (Math.sin(a * 44) > 0.5 && y > 1.07 ? '#dcebec' : '#ffffff'),
    0.95,
    // four repeats of the print round the hem
    material(0.88, repeated(print, 4 / 6, ys.length / (2 * (ys.length - 1)) - 0.0005)),
    180,
  )
  // the skirt's first and last column meet at the center front: one normal, no line down the middle
  weldNormals(skirt.mesh.geometry.attributes.normal as THREE.BufferAttribute, ys.map((_, j) => [j * 181, j * 181 + 180]))
  return { garments: [bodice, ruffle, elastic, skirtGarment(skirt, 'up', hem, waist, thighCovers(rig, waist - 0.04, hem))], skirt }
}

/* ---------- swimwear ---------- */

/** Distance to the nearest of a tile's points, wrapping round its edges (n pixels a side) */
const wrapDist = (i: number, j: number, n: number, pts: [number, number][]) =>
  Math.min(...pts.map(([a, b]) => Math.hypot(Math.min(Math.abs(i - a), n - Math.abs(i - a)), Math.min(Math.abs(j - b), n - Math.abs(j - b)))))
let dotTex: THREE.Texture | null = null
/** Coral swim fabric with small white polka dots in a half drop (one tile is 5 cm) */
function polkaDots() {
  if (dotTex) return dotTex
  dotTex = tile(32, (i, j) => {
    const k = clamp01((wrapDist(i, j, 32, [[8, 8], [24, 24]]) - 3) / 1.2)
    return [255 - 4 * k, 255 - 138 * k, 255 - 150 * k]
  })
  return dotTex
}
let sailorTex: THREE.Texture | null = null
/** Navy and white stripes, 1.6 cm each (one tile is two stripes) */
function sailorStripes() {
  if (sailorTex) return sailorTex
  sailorTex = tile(32, (_, j) => (j < 16 ? [30, 44, 88] : [247, 245, 239]))
  return sailorTex
}
let crochetTex: THREE.Texture | null = null
/** Chunky crochet: rows of rounded stitches, staggered row to row, with deep gaps between them (one tile is 4 cm, four stitches) */
function crochet() {
  if (crochetTex) return crochetTex
  const N = 64
  crochetTex = tile(N, (i, j) => {
    const v = (j / N) * 4
    const row = Math.floor(v)
    const u = (i / N) * 4 + (row % 2 ? 0.5 : 0)
    const cu = u % 1
    const cv = v % 1
    const bump = Math.sin(cu * Math.PI) ** 0.5 * Math.sin(cv * Math.PI) ** 0.5
    const gap = Math.hypot(Math.min(cu, 1 - cu), Math.min(cv, 1 - cv)) < 0.13
    const s = gap ? 0.74 : 0.88 + 0.12 * bump
    return [255 * s, 251 * s, 244 * s]
  })
  return crochetTex
}

/** Triangle cups: from just under the bust up to a point below the collarbone, centered on each breast */
const CUP = { cx: 0.066, base: 1.212, apex: 1.35, half: 0.05 }
function cupField(p: V) {
  const t = (p.y - CUP.base) / (CUP.apex - CUP.base)
  // front only (a smooth limit: a hard cut threw the edge vertices round her side)
  return Math.min(p.y - CUP.base, CUP.apex - p.y, CUP.half * (1 - t) - Math.abs(Math.abs(p.x) - CUP.cx), p.z - 0.04)
}
/** A swim brief: from the leg openings (cut higher at the front by `rise`) up to `top`; the back stays fuller */
/** Crotch height (m) where the front leg openings meet */
const CROTCH = 0.905
function brief(top: (p: V) => number, rise: number) {
  return (p: V) => {
    const ax = Math.abs(p.x)
    // front: the leg opening follows the groin crease, a diagonal from the crotch up to the hip tie (the thighs stay bare);
    // back: the full seat, the leg line under the buttock. The switch sits behind the side of her thigh, so nothing of the
    // front reaches onto it
    const fr = ss(-0.06, -0.01, p.z)
    const front = CROTCH + (0.88 + rise - CROTCH) * Math.min(1, Math.max(0, (ax - 0.014) / 0.126))
    const back = 0.88 + 0.075 * ss(0.02, 0.13, ax)
    const leg = front * fr + back * (1 - fr)
    return Math.min(top(p) - p.y, p.y - leg, 0.2 - ax)
  }
}
/** Halter ties from the cup points round the back of her neck, and the band under the cups round her back */
function halterTies(rig: BodyRig, color: string, rough: number): Garment {
  const front = bodyFront(rig)
  const geos: THREE.BufferGeometry[] = []
  for (const s of [-1, 1]) {
    const pts = [
      [s * CUP.cx, CUP.apex - 0.004, front(s * CUP.cx, CUP.apex - 0.006) + 0.005],
      [s * 0.06, 1.38, 0.06],
      [s * 0.054, 1.408, 0.016],
      [s * 0.04, 1.418, -0.022],
      [0, 1.416, -0.034],
    ].map(([x, y, z]) => new THREE.Vector3(x, y, z))
    geos.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.0018, 5, false))
  }
  geos.push(hipRing(rig, CUP.base + 0.002, 0.006, 0.0018))
  return followBody(rig, mergeGeos(geos), () => color, rough, 0, 'up', 1.2, 1.44)
}
/** Tie sides: a string round her hips along the brief's top edge, with a small bow on each hip */
function tieSides(rig: BodyRig, y: number, color: string, rough: number): Garment {
  const geos: THREE.BufferGeometry[] = [hipRing(rig, y, 0.005, 0.0017)]
  const o = outline(rig.geo, y - 0.01)
  for (const s of [-1, 1]) {
    const r = o.r[s > 0 ? ANG / 4 : (3 * ANG) / 4] + 0.008
    for (const g of bowGeos(new THREE.Vector3(0, 0, 0), 0.02, 0.05)) {
      g.rotateY((s * Math.PI) / 2)
      g.translate(s * r, y - 0.008, o.zc)
      geos.push(g)
    }
  }
  return followBody(rig, mergeGeos(geos), () => color, rough, 0, 'down', 0.88, 1.0)
}

/** Coral polka dot triangle bikini: halter ties round the neck, a tie side brief with bows on the hips; barefoot */
function bikini(rig: BodyRig): Dressed {
  const map = polkaDots()
  const coral = '#ff7469'
  const top = shell(rig, { field: cupField, offset: () => 0.0045, color: () => '#ffffff', off: 'up', lo: 1.2, hi: 1.36, rough: 0.45, map, uvScale: 1 / 0.05 })
  const bottom = shell(rig, { field: brief((p) => 1.015 - 0.015 * ss(-0.05, 0.05, p.z), 0.13), offset: () => 0.004, color: () => '#ffffff', off: 'down', lo: 0.88, hi: 1.02, rough: 0.45, map, uvScale: 1 / 0.05 })
  return { garments: [top, halterTies(rig, coral, 0.5), bottom, tieSides(rig, 1.003, coral, 0.5)] }
}

/** Navy and white striped bandeau, twisted at the center front, with a matching mid rise brief; barefoot */
function strapless(rig: BodyRig): Dressed {
  const map = sailorStripes()
  const band = shell(rig, {
    field: (p) => {
      const ax = Math.abs(p.x)
      const fr = ss(-0.02, 0.04, p.z)
      // up over the upper bust in front, dropping 5 cm past the cups so it stays out of the armpits, a narrower band round the back
      const top = (1.33 - 0.05 * ss(0.07, 0.15, ax)) * fr + 1.255 * (1 - fr) - 0.012 * fr * ss(0.03, 0, ax)
      // ending where the cups end, no band under them
      return Math.min(p.y - 1.215, top - p.y, (p.y > 1.28 ? 0.16 : 0.2) - ax)
    },
    offset: () => 0.005,
    color: () => '#ffffff',
    bridge: 'fit',
    off: 'up',
    lo: 1.21,
    hi: 1.34,
    rough: 0.5,
    map,
    uvScale: 1 / 0.032,
  })
  // the twist: two wrapped loops crossing at the center front, gathering the band

  const geos: THREE.BufferGeometry[] = []
  for (const s of [-1, 1]) {
    const g = new THREE.TorusGeometry(0.014, 0.0055, 6, 16)
    g.scale(0.55, 1.45, 0.45)
    g.rotateZ(s * 0.55)
    g.translate(s * 0.004, 1.262, 0.156)
    geos.push(g)
  }
  const twist = followBody(rig, mergeGeos(geos), (p) => (Math.floor(p.y / 0.016) % 2 ? '#1e2c58' : '#f4f2ec'), 0.5, 0, 'up', 1.2, 1.34)
  const bottom = shell(rig, {
    field: brief((p) => 1.035 - 0.015 * ss(-0.05, 0.05, p.z), 0.085),
    offset: () => 0.0045,
    color: () => '#ffffff',
    off: 'down',
    lo: 0.88,
    hi: 1.04,
    rough: 0.5,
    map,
    uvScale: 1 / 0.032,
  })
  return { garments: [band, twist, bottom] }
}

/** Half discs along a line on her front (x, y pairs): the scalloped edge of a crochet piece, hanging down (or standing up) */
function scallops(rig: BodyRig, pts: [number, number][], r: number, up: boolean) {
  const front = bodyFront(rig)
  return pts.map(([x, y]) => {
    const g = new THREE.CircleGeometry(r, 8, up ? 0 : Math.PI, Math.PI)
    g.translate(x, y, front(x, y) + 0.0055)
    return g
  })
}
/** Cream chunky crochet bikini: triangle cups and a tie side brief with blush scalloped edges, cream ties; barefoot */
function knitBikini(rig: BodyRig): Dressed {
  const map = crochet()
  const cream = '#fbf1dc'
  const blush = '#f0bfb4'
  const top = shell(rig, { field: cupField, offset: () => 0.006, color: () => cream, off: 'up', lo: 1.2, hi: 1.36, rough: 0.97, map, uvScale: 1 / 0.04 })
  const bottom = shell(rig, { field: brief((p) => 1.015 - 0.015 * ss(-0.05, 0.05, p.z), 0.13), offset: () => 0.006, color: () => cream, off: 'down', lo: 0.88, hi: 1.02, rough: 0.97, map, uvScale: 1 / 0.04 })
  const cupEdge: [number, number][] = []
  for (const s of [-1, 1]) for (let k = -3; k <= 3; k++) cupEdge.push([s * (CUP.cx + k * 0.0145), CUP.base + 0.001])
  const topTrim = followBody(rig, mergeGeos(scallops(rig, cupEdge, 0.0075, false)), () => blush, 0.95, 0, 'up', 1.19, 1.25)
  const briefEdge = along(-0.095, 0.095, 13, () => 0.999)
  const bottomTrim = followBody(rig, mergeGeos(scallops(rig, briefEdge, 0.0075, true)), () => blush, 0.95, 0, 'down', 0.97, 1.02)
  return { garments: [top, topTrim, halterTies(rig, cream, 0.95), bottom, bottomTrim, tieSides(rig, 1.003, cream, 0.95)] }
}

/** Modest swim set (family friendly): a teal long sleeve rash guard with a crew neck, navy sleeves and white seam piping, navy swim shorts to above the knee; barefoot */
function swimSet(rig: BodyRig): Dressed {
  const teal = '#2f8c9a'
  const navy = '#26345a'
  const top = shell(rig, {
    field: (p) => Math.min(p.y - 0.95, sideNeck(p, 1.41, 1.435, 1.47), 0.598 - Math.abs(p.x)),
    // over the shorts' waistband
    offset: (p) => (p.y < 1.04 ? 0.011 : 0.004),
    color: (p) => {
      const ax = Math.abs(p.x)
      if (ax > 0.585) return '#f2f4f6'
      if (Math.abs(ax - 0.19) < 0.006) return '#f2f4f6'
      return ax > 0.19 ? navy : teal
    },
    bridge: 'fit',
    off: 'up',
    lo: 0.94,
    hi: 1.48,
    rough: 0.35,
  })
  const shorts = shell(rig, {
    field: (p) => Math.min(1.0 - p.y, p.y - 0.6, Math.abs(p.x) < 0.2 ? 1 : -1),
    offset: () => 0.005,
    color: (p) => (p.y < 0.615 ? teal : navy),
    off: 'down',
    lo: 0.59,
    hi: 1.01,
    rough: 0.4,
  })
  return { garments: [top, shorts] }
}

const MAKE: Record<Outfit, (rig: BodyRig) => Dressed> = { crop, hoodie, gown, sundress, henley, lbd, houndstooth: houndstoothDress, knit, chemise, nightgown, pajamas, redCorset, faire, cottonCorset, bustier, underbust, reindeer, romper, paisleyHalter, offShoulder, bohoSet, camiShorts, tennisDress, yogaBlue, laceUp, ribTank, laceBlouse, motoJacket, brownJacket, bodycon, denimDress, tommie, bustierJumpsuit, mangoDress, vestSuit, tropicalDress, roseGown, stripeTop, satinLace, blueBallGown, fairyGown, bikini, strapless, knitBikini, swimSet, lehenga: (rig) => bridal(rig, LEHENGA_RED), lehengaGold: (rig) => bridal(rig, LEHENGA_IVORY), khakiJacket, scoopTee, kurta, paisleyKurta, summerDress, whiteWrap, beachCoverup, boPeep, blueKurta, floralHalter, tieredMaxi, princess, laceTeeMaxi, sleepCami, medallionTop, silkSkirt, blueTank, genie, beachDress }
/**
 * A lining in the skirt's color from its waist (top) to mid thigh, never below a short skirt's hem: where a stride or a
 * seat pushes her thighs through the skirt, they look like the skirt instead of skin (bohoSet's slip, for every skirt)
 */
/**
 * Body triangles a skirt hides while worn: her hips and thighs from the waist (top) down to mid thigh, never below a short
 * hem; the arms are left out, so hands never vanish against the skirt. A leg that a stride or a seat pushes through the
 * skirt is not drawn there, so it cannot show through; below that the legs stay skin.
 */
function thighCovers(rig: BodyRig, top: number, hem: number) {
  const lo = Math.max(0.7, hem + 0.02)
  const bp = rig.geo.attributes.position
  const bi = rig.geo.attributes.skinIndex
  const bw = rig.geo.attributes.skinWeight
  const arm = (v: number) => {
    let k = 0
    for (let j = 1; j < 4; j++) if (bw.getComponent(v, j) > bw.getComponent(v, k)) k = j
    const b = bi.getComponent(v, k)
    return (b >= 8 && b <= 10) || b >= 14
  }
  const idx = rig.geo.index!.array
  const covers: number[] = []
  for (let t = 0; t < idx.length; t += 3) {
    let ok = true
    for (let k = 0; k < 3 && ok; k++) {
      const v = idx[t + k]
      if (bp.getY(v) > top || bp.getY(v) < lo || arm(v)) ok = false
    }
    if (ok) covers.push(t / 3)
  }
  return covers
}

/** Her clothes for an outfit; `slippers` false leaves her barefoot in nightwear */
export function dress(rig: BodyRig, outfit: Outfit, slippers = true): Dressed {
  braCups = BRA.includes(outfit)
  try {
    return { ...MAKE[outfit](rig), shoes: slippers || !SLEEPWEAR.includes(outfit) ? shoes(rig, outfit) : undefined }
  } finally {
    braCups = false
  }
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
