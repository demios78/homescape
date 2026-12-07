import * as THREE from 'three'
import type { Garment, Tube } from './baseOutfits'

/**
 * Seated skirts. Skinned to the thighs, a long or full skirt turns with them when she sits and stands out round her
 * like a stiff disk. Instead, for the seated pose the skirt (and the panels hanging over it: scarf and dupatta ends)
 * gets a morph target worked out in her bind pose: each column of the skirt runs from the waist over her lap to the
 * edge of her thighs and knees, then falls straight down with a soft bell, onto the seat beside her or past the knees
 * toward the floor; what is left lies bunched on the seat or the floor. The morph is computed once per seat height
 * (skinning inverted per vertex) and blended in by how far she sits.
 */
export interface Drape {
  tube: Tube
  /** The skirt and the panels hanging over it */
  layers: Garment[]
  /** Seat height the morph was last computed for */
  key: string
  /** Per tube column: radius and arc length from the waist per row (bind pose) */
  r: Float32Array[]
  len: Float32Array[]
  /** Bell: how full the skirt is (0 straight, 1 a wide flare) */
  full: number
}

const ss = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Bone indices in BaseHuman's skeleton: hips, then per leg thigh, knee */
const THIGH = [5, 11]
const KNEE = [6, 12]
/** Thigh radius at the hip and at the knee, the cloth's clearance, the seat's front edge (share of the thigh from the hip) */
const R_HIP = 0.095
const R_KNEE = 0.066
const EASE = 0.014
const SEAT_EDGE = 0.42

/** A drape for a long or full skirt (hem below the knee line); null for short ones */
export function makeDrape(tube: Tube, garments: Garment[]): Drape | null {
  const skirt = garments.find((g) => g.mesh === tube.mesh)
  if (!skirt || tube.ys[tube.ys.length - 1] > 0.75) return null
  const top = tube.ys[0]
  const layers = [skirt, ...garments.filter((g) => g.mesh.userData.hang && g.lo < top - 0.05)]
  const cols = tube.cols
  const r: Float32Array[] = []
  const len: Float32Array[] = []
  for (let c = 0; c <= cols; c++) {
    const rc = new Float32Array(tube.rows)
    const lc = new Float32Array(tube.rows)
    for (let j = 0; j < tube.rows; j++) {
      const v = (j * (cols + 1) + c) * 3
      const x = skirt.rest[v]
      const y = skirt.rest[v + 1]
      const z = skirt.rest[v + 2] - tube.zc[j]
      rc[j] = Math.hypot(x, z)
      if (j) {
        const u = ((j - 1) * (cols + 1) + c) * 3
        lc[j] = lc[j - 1] + Math.hypot(x - skirt.rest[u], y - skirt.rest[u + 1], skirt.rest[v + 2] - skirt.rest[u + 2])
      }
    }
    r.push(rc)
    len.push(lc)
  }
  let hem = 0
  let waist = 0
  for (let c = 0; c < cols; c++) {
    hem += r[c][tube.rows - 1] / cols
    waist += r[c][0] / cols
  }
  for (const g of layers) {
    const geo = g.mesh.geometry
    geo.morphAttributes.position = [new THREE.Float32BufferAttribute(new Float32Array(g.rest.length), 3)]
    geo.morphTargetsRelative = true
    g.mesh.updateMorphTargets()
    g.mesh.morphTargetInfluences![0] = 0
  }
  return { tube, layers, key: '', r, len, full: Math.min(1, Math.max(0.2, (hem - waist) / 0.25)) }
}

/** Blends the seated drape in (0 standing or walking, 1 seated) */
export function setDrape(d: Drape, w: number) {
  for (const g of d.layers) if (g.mesh.morphTargetInfluences) g.mesh.morphTargetInfluences[0] = w
}

interface Path {
  p: THREE.Vector3[]
  /** Cloth length used up to each point (a bunched run uses more cloth than it covers) */
  l: number[]
  n: THREE.Vector3[]
}

const v1 = new THREE.Vector3()
const v2 = new THREE.Vector3()
const m1 = new THREE.Matrix4()
const m2 = new THREE.Matrix4()

/**
 * Computes the seated morph for the skeleton's current pose (call with her fully seated, matrices updated). seatY: the
 * seat's height in her own frame.
 */
export function drapeSeated(d: Drape, seatY: number) {
  d.key = seatY.toFixed(3)
  const { tube } = d
  const mesh = tube.mesh
  const bones = mesh.skeleton.bones
  const local = (b: number) => mesh.worldToLocal(bones[b].getWorldPosition(new THREE.Vector3()))
  const H = THIGH.map(local)
  const K = KNEE.map(local)
  const hm = H[0].clone().add(H[1]).multiplyScalar(0.5)
  const km = K[0].clone().add(K[1]).multiplyScalar(0.5)
  // along the thighs (horizontal), their horizontal length
  const ux = km.x - hm.x
  const uz = km.z - hm.z
  const thighLen = Math.hypot(ux, uz) || 0.4
  const u = [ux / thighLen, uz / thighLen]
  const along = (x: number, z: number) => ((x - hm.x) * u[0] + (z - hm.z) * u[1]) / thighLen
  // her lap seen from above: the pelvis and both thighs to the knees, as one convex outline
  const cx = hm.x - u[0] * 0.02
  const cz = hm.z - u[1] * 0.02
  const pts: [number, number][] = []
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2
    const s = Math.sin(a)
    const c = Math.cos(a)
    // pelvis: 0.185 across, 0.13 front to back (along the thighs)
    pts.push([cx + u[1] * s * 0.185 + u[0] * c * 0.13, cz - u[0] * s * 0.185 + u[1] * c * 0.13])
    for (const i of [0, 1]) {
      pts.push([H[i].x + s * R_HIP, H[i].z + c * R_HIP])
      pts.push([K[i].x + s * R_KNEE, K[i].z + c * R_KNEE])
    }
  }
  const hull = convexHull(pts)
  const reach = (dx: number, dz: number) => {
    let best = 0
    for (let h = 0; h < hull.length; h++) {
      const [ax, az] = hull[h]
      const [bx, bz] = hull[(h + 1) % hull.length]
      const ex = bx - ax
      const ez = bz - az
      const den = dx * ez - dz * ex
      if (Math.abs(den) < 1e-9) continue
      const t = ((ax - cx) * ez - (az - cz) * ex) / den
      const w = ((ax - cx) * dz - (az - cz) * dx) / den
      if (t > 0 && w >= -1e-6 && w <= 1 + 1e-6) best = Math.max(best, t)
    }
    return best
  }
  // the top of her lap at a point: the thighs' upper surface, sloping from the hips to the knees
  const top = (x: number, z: number) => {
    const t = Math.min(1, Math.max(0, along(x, z)))
    return { y: hm.y + (km.y - hm.y) * t + R_HIP + (R_KNEE - R_HIP) * t, rad: R_HIP + (R_KNEE - R_HIP) * t }
  }

  const cols = tube.cols
  const skirt = d.layers[0]
  const paths: Path[] = []
  for (let c = 0; c <= cols; c++) {
    const a = (c / cols) * Math.PI * 2
    const dx = Math.sin(a)
    const dz = Math.cos(a)
    const w = mesh.applyBoneTransform(c, v1.fromArray(skirt.rest, c * 3)).clone()
    const p: THREE.Vector3[] = [w]
    const l: number[] = [0]
    const add = (q: THREE.Vector3, used?: number) => {
      const last = p[p.length - 1]
      l.push(l[l.length - 1] + (used ?? q.distanceTo(last)))
      p.push(q)
    }
    // over the lap to its edge
    const R = reach(dx, dz) + EASE
    const wr = (w.x - cx) * dx + (w.z - cz) * dz
    let qx = cx + dx * R
    let qz = cz + dz * R
    const edge = top(qx, qz)
    let qy = edge.y - 0.4 * edge.rad
    if (wr >= R) {
      qx = w.x
      qz = w.z
      qy = w.y
    } else {
      for (let k = 1; k <= 16; k++) {
        const f = k / 16
        const x = w.x + (qx - w.x) * f
        const z = w.z + (qz - w.z) * f
        const ro = ((x - cx) * dx + (z - cz) * dz) / R
        const tp = top(x, z)
        add(new THREE.Vector3(x, Math.max(w.y + (qy - w.y) * f, tp.y + EASE - tp.rad * 0.4 * ss(0.8, 1, ro)), z))
      }
    }
    // then down: onto the seat while over it (bunched toward the side, over its front edge if it gets there), else to the floor
    const onSeat = along(qx, qz) < SEAT_EDGE
    const bell = d.full * 0.22
    const fall = (x: number, y0: number, z: number, y1: number) => {
      const n = Math.max(2, Math.ceil((y0 - y1) / 0.03))
      for (let k = 1; k <= n; k++) {
        const dd = ((y0 - y1) * k) / n
        add(new THREE.Vector3(x + dx * bell * dd, y0 - dd, z + dz * bell * dd))
      }
    }
    // spare cloth piles up in soft folds close to where it lands instead of spreading out flat
    const bunch = (from: THREE.Vector3, cap: number, run: number, steps: number, lift = 0.025) => {
      for (let k = 1; k <= steps; k++) {
        const s = (run * k) / steps
        const o = cap * (1 - Math.exp(-s / cap))
        add(new THREE.Vector3(from.x + dx * o, from.y + lift * (1 - Math.exp(-s / 0.15)), from.z + dz * o), run / steps)
      }
    }
    if (onSeat) {
      fall(qx, qy, qz, seatY + 0.008)
      const at = p[p.length - 1].clone()
      const du = dx * u[0] + dz * u[1]
      const cap = 0.045
      const toEdge = du > 0.05 ? ((SEAT_EDGE - along(at.x, at.z)) * thighLen) / du : Infinity
      if (toEdge < cap * 0.9) {
        // slides off the seat's front edge and hangs to the floor
        const run = -cap * Math.log(1 - toEdge / cap)
        bunch(at, cap, run, 4)
        const e = p[p.length - 1]
        fall(e.x, e.y, e.z, 0.006)
        bunch(p[p.length - 1].clone(), 0.12, 1, 12)
      } else bunch(at, cap, 1, 16)
    } else {
      fall(qx, qy, qz, 0.006)
      bunch(p[p.length - 1].clone(), 0.12, 1, 12)
    }
    // normals: the tangent turned up and out
    const n = p.map((_, i) => {
      const t = p[Math.min(i + 1, p.length - 1)].clone().sub(p[Math.max(i - 1, 0)])
      const th = t.x * dx + t.z * dz
      const nv = new THREE.Vector3(-t.y * dx, th, -t.y * dz)
      return nv.lengthSq() < 1e-10 ? new THREE.Vector3(0, 1, 0) : nv.normalize()
    })
    paths.push({ p, l, n })
  }
  const at = (path: Path, L: number, out: THREE.Vector3, nrm: THREE.Vector3) => {
    const { p, l, n } = path
    let i = 0
    while (i < l.length - 2 && l[i + 1] < L) i++
    const f = Math.min(1, Math.max(0, (L - l[i]) / (l[i + 1] - l[i] || 1)))
    out.copy(p[i]).lerp(p[i + 1], f)
    nrm.copy(n[i]).lerp(n[i + 1], f).normalize()
  }

  const { ys, zc } = tube
  const rows = tube.rows
  const pa = new THREE.Vector3()
  const pb = new THREE.Vector3()
  const na = new THREE.Vector3()
  const nb = new THREE.Vector3()
  const target = new THREE.Vector3()
  const naive = new THREE.Vector3()
  for (const g of d.layers) {
    const gm = g.mesh
    const si = gm.geometry.attributes.skinIndex
    const sw = gm.geometry.attributes.skinWeight
    const morph = gm.geometry.morphAttributes.position![0] as THREE.BufferAttribute
    const out = morph.array as Float32Array
    const n = g.rest.length / 3
    for (let i = 0; i < n; i++) {
      const x = g.rest[i * 3]
      const y = g.rest[i * 3 + 1]
      const z = g.rest[i * 3 + 2]
      // row bracket and column of the skirt under this point
      let j = 0
      while (j < rows - 2 && ys[j + 1] > y) j++
      const fy = Math.min(1, Math.max(0, (ys[j] - y) / (ys[j] - ys[j + 1])))
      const zcy = zc[j] + (zc[j + 1] - zc[j]) * fy
      const a = Math.atan2(x, z - zcy)
      const cf = ((((a / (Math.PI * 2)) * cols) % cols) + cols) % cols
      const c0 = Math.floor(cf)
      const c1 = c0 + 1
      const fc = cf - c0
      const rowAt = (arr: Float32Array[], c: number) => arr[c][j] + (arr[c][j + 1] - arr[c][j]) * fy
      const above = y >= ys[0]
      const L = above ? 0 : rowAt(d.len, c0) * (1 - fc) + rowAt(d.len, c1) * fc
      const wB = ss(0.015, 0.12, L)
      if (wB <= 0) {
        out[i * 3] = out[i * 3 + 1] = out[i * 3 + 2] = 0
        continue
      }
      // thickness over the skirt (panels lie on it) and the skirt's own folds (its radius against its neighbors)
      const rT = rowAt(d.r, c0) * (1 - fc) + rowAt(d.r, c1) * fc
      let mean = 0
      for (let k = -6; k <= 6; k++) mean += rowAt(d.r, (((c0 + k) % cols) + cols) % cols) / 13
      const thick = Math.max(0, Math.hypot(x, z - zcy) - rT) + 0.6 * (rT - mean) + 0.003
      at(paths[c0], L, pa, na)
      at(paths[c1], L, pb, nb)
      target.copy(pa).lerp(pb, fc).addScaledVector(na.lerp(nb, fc).normalize(), thick)
      naive.set(x, y, z)
      blend(gm, si, sw, i, m1)
      naive.applyMatrix4(m1)
      target.lerp(naive, 1 - wB)
      // back into the bind pose through the inverse of this vertex's skinning
      v2.copy(target).applyMatrix4(m2.copy(m1).invert())
      out[i * 3] = v2.x - x
      out[i * 3 + 1] = v2.y - y
      out[i * 3 + 2] = v2.z - z
    }
    morph.needsUpdate = true
    // the renderer keeps morph targets in a texture it only builds once per geometry: drop it so it is built again
    gm.geometry.dispose()
  }
}

const mb = new THREE.Matrix4()
/** The vertex's blended skinning matrix in the mesh's own frame (bind position in, posed position out) */
function blend(mesh: THREE.SkinnedMesh, si: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, sw: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number, out: THREE.Matrix4) {
  const sk = mesh.skeleton
  const e = out.elements
  e.fill(0)
  for (let q = 0; q < 4; q++) {
    const w = sw.getComponent(i, q)
    if (!w) continue
    const b = si.getComponent(i, q)
    mb.multiplyMatrices(sk.bones[b].matrixWorld, sk.boneInverses[b])
    for (let k = 0; k < 16; k++) e[k] += mb.elements[k] * w
  }
  out.premultiply(mesh.bindMatrixInverse).multiply(mesh.bindMatrix)
  return out
}

function convexHull(pts: [number, number][]) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1])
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
