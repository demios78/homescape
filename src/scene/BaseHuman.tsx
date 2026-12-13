import { useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { PROP_AT } from './Human'
import { animateHuman, PROP_OF, type AnimState, type HumanRefs } from './humanAnim'
import { humanMaterial, propParts, type PropName } from './humanModel'
import { type BodyRig, dress, type Earring, EARRING_STYLES, EARRINGS, ONE_PIECE, type Dressed, type Garment, type Outfit, peel, towel, type Tube, wrapTowel } from './baseOutfits'
import { type Drape, drapeSeated, makeDrape, setDrape } from './skirtDrape'
import MESH from './baseMesh.json'
import { BED_FLORAL } from '@/model/catalog'
import { floralTexture } from './kit/textures'

/*
 * Experimental base character (developer lab only, #characters?base): the PolyOne "Free Pack - Female Base Mesh"
 * (CC BY 4.0, see THIRD_PARTY_NOTICES.md) skinned to the same group skeleton as scene/Human.tsx, so humanAnim drives it.
 * Bound in the mesh's T-pose (arms rotated out), then the arms are reset so rotation 0 hangs them down.
 * Weights: smooth blend zones centered on each joint (wide at the hips and shoulders), then smoothed over the mesh.
 * Hands: humanAnim's activity arm angles were made for the stylized skeleton (shorter torso, longer arms), so
 * animateBase also poses an invisible copy of that skeleton and bends her arms (two bone IK) to put her hands where
 * its hands are: the same world spot for work (lap, counter, keyboard), the same spot relative to the face near it.
 * Hair (shoulder length, raycast over the scalp) and eyebrows (ribbons on the brow) follow the head bone.
 */

/** Leg lengths for humanAnim (AnimState.leg): hip joint height, thigh, knee to sole */
export const BASE_LEG = { hip: 0.95, thigh: 0.47, sole: 0.48 }

const HIP = BASE_LEG.hip
const SPINE_Y = 0.1
const CHEST_Y = 0.17
const NECK_Y = 0.2
const HEAD: V3 = [0, 0.07, 0.01]
const ARM: V3 = [0.165, 0.115, -0.01]
const UPPER = 0.24
const FORE = 0.195
const THIGH_AT: V3 = [0.085, 0, 0]
const KNEE: V3 = [-0.01, -0.47, -0.03]
const FOOT: V3 = [-0.025, -0.39, -0.015]
/** Palm center in the hand's frame (the point the IK places) */
const GRIP = new THREE.Vector3(0, -0.07, 0.015)

type V3 = [number, number, number]
const clamp01 = (x: number) => Math.max(0, Math.min(1, x))
/** Smoothstep from a to b (a > b runs downward) */
const ss = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

function decode(m: { p: number[]; i: number[] }) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(m.p.map((v) => v * MESH.scale), 3))
  g.setIndex(m.i)
  g.computeVertexNormals()
  return g
}

/* ---------- skin weights ---------- */

/** Weights along a chain: f[k] is how far past joint k the vertex is (0-1) */
function chain(f: number[]) {
  const w: number[] = []
  let carry = 1
  for (const x of f) {
    w.push(carry * (1 - x))
    carry *= x
  }
  w.push(carry)
  return w
}

/**
 * Bone order: hips, spine, chest, neck, head, then per side (right x < 0, left): thigh, knee, foot, arm, elbow, hand;
 * then per side: fingers (knuckle), fingers (middle joint), thumb.
 */
function skinWeights(geo: THREE.BufferGeometry) {
  const pos = geo.attributes.position
  const n = pos.count
  const B = 23
  const w = new Float32Array(n * B)
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    const ax = Math.abs(x)
    const side = 5 + (x < 0 ? 0 : 6)
    const digits = 17 + (x < 0 ? 0 : 3)
    // shoulder: the arm takes over from 10 to 20 cm out, only above the armpit
    const armF = ss(0.1, 0.205, ax) * ss(1.2, 1.29, y)
    // hip: the thigh takes over from 1 m down to 86 cm (above the joint at 95 the belly follows a little)
    const legF = ss(1.0, 0.85, y) * (1 - armF)
    const torso = 1 - armF - legF
    const tw = chain([ss(1.02, 1.1, y), ss(1.16, 1.26, y), ss(1.4, 1.45, y), ss(1.445, 1.462, y + 0.45 * (z - 0.03))])
    tw.forEach((v, b) => (w[i * B + b] += torso * v))
    const lw = chain([ss(0.53, 0.43, y), ss(0.14, 0.07, y)])
    lw.forEach((v, b) => (w[i * B + side + b] += legF * v))
    const aw = chain([ss(0.38, 0.43, ax), ss(0.58, 0.62, ax)])
    aw.forEach((v, b) => (w[i * B + side + 3 + b] += armF * v))
    // the hand splits into the palm, the thumb (forward of the palm, before the fingers) and the fingers (two joints)
    const hand = armF * aw[2]
    if (hand > 0) {
      w[i * B + side + 5] -= hand
      const thumb = ax < 0.715 ? ss(0.025, 0.045, z) * ss(0.615, 0.64, ax) : 0
      w[i * B + digits + 2] += hand * thumb
      const fw = chain([ss(0.688, 0.704, ax), ss(0.724, 0.738, ax)])
      w[i * B + side + 5] += hand * (1 - thumb) * fw[0]
      w[i * B + digits] += hand * (1 - thumb) * fw[1]
      w[i * B + digits + 1] += hand * (1 - thumb) * fw[2]
    }
  }
  // a little smoothing over the mesh's edges (the mesh is welded: one vertex per position)
  const idx = geo.index!.array
  const nb: number[][] = Array.from({ length: n }, () => [])
  for (let t = 0; t < idx.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = idx[t + k]
      const b = idx[t + ((k + 1) % 3)]
      nb[a].push(b)
      nb[b].push(a)
    }
  }
  for (let it = 0; it < 2; it++) {
    const next = new Float32Array(w)
    for (let i = 0; i < n; i++) {
      if (!nb[i].length) continue
      for (let b = 0; b < B; b++) {
        let s = 0
        for (const j of nb[i]) s += w[j * B + b]
        next[i * B + b] = 0.5 * w[i * B + b] + (0.5 * s) / nb[i].length
      }
    }
    w.set(next)
  }
  const si = new Uint16Array(n * 4)
  const sw = new Float32Array(n * 4)
  for (let i = 0; i < n; i++) {
    const order = [...Array(B).keys()].sort((a, b) => w[i * B + b] - w[i * B + a]).slice(0, 4)
    let sum = 0
    order.forEach((b) => (sum += w[i * B + b]))
    order.forEach((b, k) => {
      si[i * 4 + k] = b
      sw[i * 4 + k] = w[i * B + b] / (sum || 1)
    })
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4))
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4))
}

/* ---------- face: small reshaping and skin tones (bind pose, before skinning) ---------- */

/** Softer features: the nose tip pulled back a little, the pointed ear tips rounded */
function sculpt(geo: THREE.BufferGeometry) {
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    const ax = Math.abs(x)
    const nose = ss(0.02, 0.008, ax) * ss(1.498, 1.508, y) * ss(1.545, 1.53, y)
    if (nose > 0 && z > 0.113) pos.setZ(i, z - 0.3 * nose * (z - 0.113))
    const ear = ss(1.53, 1.565, y) * ss(1.62, 1.6, y)
    if (ear > 0 && ax > 0.066 && z < 0.04) pos.setX(i, Math.sign(x) * (0.066 + (ax - 0.066) * (1 - 0.6 * ear)))
  }
  geo.computeVertexNormals()
}

/* ---------- eyes, hair, eyebrows (bind pose world coordinates, moved into the head's frame) ---------- */

/** Eyes: white, a brown iris and a dark pupil toward +z (vertex colors) */
function eye(g: THREE.BufferGeometry) {
  g.computeBoundingBox()
  const bb = g.boundingBox!
  const c = bb.getCenter(new THREE.Vector3())
  const r = (bb.max.z - bb.min.z) / 2
  const pos = g.attributes.position
  const col = new Float32Array(pos.count * 3)
  const v = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i)
    const f = (v.z - c.z) / r
    col.set(f > 0.95 ? [0.03, 0.02, 0.02] : f > 0.8 ? [0.33, 0.2, 0.12] : [0.93, 0.92, 0.9], i * 3)
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  return g
}

/** The head's triangles as a raycast target */
function headTarget(body: THREE.BufferGeometry) {
  const pos = body.attributes.position
  const idx = body.index!.array
  const keep: number[] = []
  for (let t = 0; t < idx.length; t += 3) if ([0, 1, 2].every((k) => pos.getY(idx[t + k]) > 1.42)) keep.push(idx[t], idx[t + 1], idx[t + 2])
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', pos)
  g.setIndex(keep)
  g.computeBoundingSphere()
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
  m.updateMatrixWorld(true)
  return m
}

/** Strand texture: fine light and dark streaks along v */
function strandTexture() {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 64
  const x = c.getContext('2d')!
  x.fillStyle = '#808080'
  x.fillRect(0, 0, 256, 64)
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < 520; i++) {
    const v = 90 + rnd() * 110
    x.fillStyle = `rgb(${v},${v},${v})`
    x.fillRect(rnd() * 256, 0, 0.6 + rnd() * 1.4, 64)
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

const HAIR_END = 1.415
/**
 * Shoulder length hair: a cap over the scalp (rays from inside the head, the outermost hit plus volume), a face
 * opening below the hairline, and a curtain at the sides and back falling straight down to just above the shoulders.
 */
function hair(head: THREE.Mesh) {
  const C = new THREE.Vector3(0, 1.565, 0.012)
  const ray = new THREE.Raycaster()
  const COLS = 72
  const CAP = 26
  const DROP = 10
  const PHI_MAX = 1.95
  const dir = (th: number, ph: number) => new THREE.Vector3(Math.sin(ph) * Math.sin(th), Math.cos(ph), Math.sin(ph) * Math.cos(th))
  // per column: how far down the cap reaches (the hairline in front, just above the ears at the sides, low at the back) and
  // how much of the curtain hangs from it (none over the face; tucked behind the ears, so her earrings show)
  const thOf = (c: number) => (c / COLS) * Math.PI * 2
  const frontOf = (c: number) => Math.abs(Math.atan2(Math.sin(thOf(c)), Math.cos(thOf(c))))
  const phEnd = (c: number) => 1.08 + 0.24 * ss(0.7, 1.25, frontOf(c)) + (PHI_MAX - 1.32) * ss(1.72, 2.02, frontOf(c))
  const hang = (c: number) => ss(1.72, 2.02, frontOf(c))
  const r: number[][] = []
  for (let j = 0; j <= CAP; j++) {
    const row: number[] = []
    for (let c = 0; c < COLS; c++) {
      ray.set(C, dir(thOf(c), (j / CAP) * phEnd(c)))
      const hits = ray.intersectObject(head)
      row.push(hits.length ? hits[hits.length - 1].distance : 0.08)
    }
    r.push(row)
  }
  // smooth around (ears and the jaw make bumps), never inside the scalp
  for (let j = 0; j <= CAP; j++) {
    const row = r[j]
    const wide = j / CAP > 0.45
    for (let it = 0; it < (wide ? 6 : 2); it++) {
      const s = row.map((_, c) => (row[(c + COLS - 1) % COLS] + 2 * row[c] + row[(c + 1) % COLS]) / 4)
      for (let c = 0; c < COLS; c++) row[c] = wide ? Math.max(s[c], row[c] * 0.97) : s[c]
    }
  }
  const pts: THREE.Vector3[][] = []
  for (let j = 0; j <= CAP; j++) {
    pts.push(
      r[j].map((rad, c) => {
        const ph = (j / CAP) * phEnd(c)
        // volume grows down the head; thin at the hairline so the edge sits on the skin
        const vol = (0.01 + 0.011 * ss(0.4, 1.3, ph)) * (1 - 0.6 * (1 - hang(c)) * ss(0.7, 1, j / CAP))
        return C.clone().addScaledVector(dir(thOf(c), ph), rad + vol)
      }),
    )
  }
  // the curtain falls from the lowest ring
  const last = pts[CAP]
  for (let k = 1; k <= DROP; k++) {
    const f = k / DROP
    pts.push(
      last.map((p, c) => {
        const h = hang(c)
        const out = new THREE.Vector3(Math.sin(thOf(c)), 0, Math.cos(thOf(c)))
        const q = new THREE.Vector3(p.x, p.y + (HAIR_END - p.y) * f * h, p.z)
        // a slight flare toward the ends, the tips turn in
        return q.addScaledVector(out, (0.012 * f - 0.01 * ss(0.85, 1, f)) * h)
      }),
    )
  }
  const rows = pts.length
  const P: number[] = []
  const UV: number[] = []
  for (let j = 0; j < rows; j++) {
    for (let c = 0; c <= COLS; c++) {
      const p = pts[j][c % COLS]
      P.push(p.x, p.y, p.z)
      UV.push((c / COLS) * 5, j / rows)
    }
  }
  const I: number[] = []
  const at = (j: number, c: number) => j * (COLS + 1) + c
  for (let j = 0; j < rows - 1; j++) {
    for (let c = 0; c < COLS; c++) I.push(at(j, c), at(j + 1, c), at(j, c + 1), at(j, c + 1), at(j + 1, c), at(j + 1, c + 1))
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2))
  g.setIndex(I)
  g.computeVertexNormals()
  return g
}

/* ---------- earrings ---------- */

const GOLD = '#d6a84c'
const PEARL = '#f3ecdc'
const RUBY = '#a8122a'
/** Her earlobes (bind pose, the left one; the right is mirrored) */
const LOBE = new THREE.Vector3(0.075, 1.527, 0.014)
let earMat: THREE.MeshStandardMaterial | null = null

/** One geometry from colored parts (vertex colors, the parts' own normals) */
function jewel(bits: [THREE.BufferGeometry, string][]) {
  const parts = bits.map(([g, c]) => [g.index ? g.toNonIndexed() : g, new THREE.Color(c)] as const)
  const n = parts.reduce((t, [g]) => t + g.attributes.position.count, 0)
  const P = new Float32Array(n * 3)
  const N = new Float32Array(n * 3)
  const C = new Float32Array(n * 3)
  let o = 0
  for (const [g, c] of parts) {
    const k = g.attributes.position.count
    P.set(g.attributes.position.array as Float32Array, o * 3)
    N.set(g.attributes.normal.array as Float32Array, o * 3)
    for (let i = 0; i < k; i++) C.set([c.r, c.g, c.b], (o + i) * 3)
    o += k
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
  out.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3))
  out.setAttribute('color', new THREE.Float32BufferAttribute(C, 3))
  return out
}
const ball = (r: number, x: number, y: number, z: number) => new THREE.SphereGeometry(r, 10, 8).translate(x, y, z)

/** Everyday earrings: a gold ball stud with a small pearl drop on a short gold bar */
function studs() {
  const bits: [THREE.BufferGeometry, string][] = []
  for (const s of [-1, 1]) {
    const x = s * LOBE.x
    bits.push([ball(0.0032, x, LOBE.y, LOBE.z), GOLD])
    bits.push([new THREE.CylinderGeometry(0.0007, 0.0007, 0.008, 5).translate(x, LOBE.y - 0.006, LOBE.z), GOLD])
    bits.push([ball(0.0028, x, LOBE.y - 0.012, LOBE.z), PEARL])
  }
  return jewel(bits)
}

/** Medium gold hoops through the lobes, along the side of her head */
function hoops() {
  return jewel([-1, 1].map((s) => [new THREE.TorusGeometry(0.012, 0.0015, 6, 28).rotateY(Math.PI / 2).translate(s * (LOBE.x + 0.002), LOBE.y - 0.0105, LOBE.z), GOLD]))
}

/** Small silver drops: a stud, a short bar and a white stone */
function drops() {
  const bits: [THREE.BufferGeometry, string][] = []
  for (const s of [-1, 1]) {
    const x = s * LOBE.x
    bits.push([ball(0.0026, x, LOBE.y, LOBE.z), '#d4d7dc'])
    bits.push([new THREE.CylinderGeometry(0.0007, 0.0007, 0.012, 5).translate(x, LOBE.y - 0.007, LOBE.z), '#d4d7dc'])
    bits.push([ball(0.0036, x, LOBE.y - 0.016, LOBE.z).scale(1, 1, 1), '#f4f4f6'])
  }
  return jewel(bits)
}

/**
 * Bridal jhumkas (about 6.5 cm): a gold stud with a ruby, a short chain of beads, a gold bell shaped dome with a ruby band
 * and a beaded rim, tiny pearls hanging all round its edge
 */
function jhumkas() {
  const bits: [THREE.BufferGeometry, string][] = []
  // the dome's profile from its top down (radius, drop)
  const bell = [[0.0025, 0], [0.006, -0.003], [0.0092, -0.008], [0.0115, -0.014], [0.0128, -0.02], [0.0132, -0.024]].map(([r, y]) => new THREE.Vector2(r, y))
  for (const s of [-1, 1]) {
    const x = s * LOBE.x
    const { y, z } = LOBE
    bits.push([ball(0.0042, x, y, z), GOLD])
    bits.push([ball(0.0024, x + s * 0.003, y, z), RUBY])
    for (let k = 1; k <= 4; k++) bits.push([ball(k === 4 ? 0.0028 : 0.0019, x, y - 0.0045 - k * 0.0055, z), k === 2 ? RUBY : GOLD])
    const top = y - 0.032
    bits.push([new THREE.CylinderGeometry(0.0045, 0.0045, 0.0025, 12).translate(x, top + 0.001, z), GOLD])
    bits.push([new THREE.LatheGeometry(bell, 18).translate(x, top, z), GOLD])
    bits.push([new THREE.TorusGeometry(0.0098, 0.0011, 5, 20).rotateX(Math.PI / 2).translate(x, top - 0.01, z), RUBY])
    bits.push([new THREE.TorusGeometry(0.0132, 0.0014, 5, 24).rotateX(Math.PI / 2).translate(x, top - 0.024, z), GOLD])
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2
      bits.push([ball(0.0021, x + Math.sin(a) * 0.0128, top - 0.0285, z + Math.cos(a) * 0.0128), PEARL])
    }
    bits.push([ball(0.0034, x, top - 0.016, z), GOLD])
  }
  return jewel(bits)
}

/** Dreamcatcher earrings (about 6 cm): a small gold hoop with a white web and a bead in the middle, three white tassels hanging from it */
function dreamcatchers() {
  const bits: [THREE.BufferGeometry, string][] = []
  for (const s of [-1, 1]) {
    const x = s * (LOBE.x + 0.002)
    const { y, z } = LOBE
    const c = y - 0.022
    bits.push([ball(0.0018, x, y, z), GOLD])
    bits.push([new THREE.CylinderGeometry(0.0006, 0.0006, 0.009, 4).translate(x, y - 0.005, z), GOLD])
    bits.push([new THREE.TorusGeometry(0.0115, 0.0012, 6, 28).rotateY(Math.PI / 2).translate(x, c, z), GOLD])
    // the web: strands across the hoop and a bead where they meet
    for (const a of [0, Math.PI / 3, (2 * Math.PI) / 3]) bits.push([new THREE.CylinderGeometry(0.0003, 0.0003, 0.022, 3).rotateX(a).translate(x, c, z), '#f6f4ee'])
    bits.push([new THREE.TorusGeometry(0.0055, 0.0004, 4, 18).rotateY(Math.PI / 2).translate(x, c, z), '#f6f4ee'])
    bits.push([ball(0.0018, x, c, z), '#e8d9b8'])
    // the tassels from the bottom of the hoop
    for (const dz of [-0.006, 0, 0.006]) {
      const top = c - Math.sqrt(0.0115 ** 2 - dz * dz)
      const len = dz ? 0.022 : 0.028
      bits.push([ball(0.0016, x, top - 0.002, z + dz), GOLD])
      bits.push([new THREE.CylinderGeometry(0.0009, 0.0016, len, 5).translate(x, top - 0.004 - len / 2, z + dz), '#fbfaf6'])
    }
  }
  return jewel(bits)
}

/** Gold drops: a stud, a short chain and a gold teardrop with a small red stone */
function goldDrops() {
  const bits: [THREE.BufferGeometry, string][] = []
  for (const s of [-1, 1]) {
    const x = s * LOBE.x
    const { y, z } = LOBE
    bits.push([ball(0.003, x, y, z), GOLD])
    for (let k = 1; k <= 3; k++) bits.push([ball(0.0014, x, y - 0.003 - k * 0.0035, z), GOLD])
    bits.push([new THREE.SphereGeometry(0.0055, 12, 10).scale(0.8, 1.6, 0.8).translate(x, y - 0.025, z), GOLD])
    bits.push([ball(0.0022, x + s * 0.004, y - 0.023, z), RUBY])
  }
  return jewel(bits)
}

/** Long antique silver filigree leaves (about 5 cm) on a hook: an openwork outline with a vein and side veins, a small purple stone near the top */
function leaves() {
  const SILVER = '#a9acb4'
  const bits: [THREE.BufferGeometry, string][] = []
  for (const s of [-1, 1]) {
    const x = s * (LOBE.x + 0.002)
    const { y, z } = LOBE
    const c = y - 0.034
    // the hook through the lobe
    bits.push([new THREE.TorusGeometry(0.0035, 0.0006, 4, 12, Math.PI).rotateY(Math.PI / 2).translate(x, y - 0.001, z - 0.0035), SILVER])
    bits.push([new THREE.CylinderGeometry(0.0006, 0.0006, 0.008, 4).translate(x, y - 0.006, z), SILVER])
    // the outline: a ring squeezed into a leaf, standing along the side of her head
    bits.push([new THREE.RingGeometry(0.0082, 0.01, 28).scale(0.5, 2.4, 1).rotateY(Math.PI / 2).translate(x, c, z), SILVER])
    bits.push([new THREE.CylinderGeometry(0.0005, 0.0005, 0.044, 3).translate(x, c, z), SILVER])
    for (let k = -3; k <= 3; k++) {
      for (const d of [-1, 1]) {
        const v = new THREE.CylinderGeometry(0.00035, 0.00035, 0.007, 3)
        v.translate(0, 0.0035, 0)
        v.rotateX(d * 1.0)
        bits.push([v.translate(x, c + k * 0.0055 - 0.002, z), SILVER])
      }
    }
    bits.push([ball(0.0022, x + s * 0.0006, c + 0.019, z), '#6a2c8e'])
  }
  return jewel(bits)
}

/** Eyebrows: a tapered arch above each eye, laid on the brow 1.5 mm off the skin */
function brows(head: THREE.Mesh, eyes: THREE.Vector3[]) {
  const ray = new THREE.Raycaster()
  const P: number[] = []
  const I: number[] = []
  const N = 12
  for (const e of eyes) {
    const s = Math.sign(e.x)
    for (let k = 0; k <= N; k++) {
      const t = k / N
      const x = e.x + s * (-0.017 + 0.045 * t)
      const y = e.y + 0.017 + 0.0065 * Math.sin(Math.PI * Math.min(1, t * 1.25)) - 0.004 * t
      const half = 0.0022 * (1 - 0.65 * t) + 0.0006
      for (const dy of [half, -half]) {
        ray.set(new THREE.Vector3(x, y + dy, 0.4), new THREE.Vector3(0, 0, -1))
        const hit = ray.intersectObject(head)[0]
        const p = hit ? hit.point.clone().addScaledVector(hit.face!.normal, 0.0015) : new THREE.Vector3(x, y + dy, e.z + 0.01)
        P.push(p.x, p.y, p.z)
      }
      if (k < N) {
        const b = P.length / 3 - 2
        I.push(b, b + 1, b + 2, b + 2, b + 1, b + 3)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
  g.setIndex(I)
  g.computeVertexNormals()
  return g
}

/**
 * Upper lashes: for each column across the eye, rays from the front find where the lid ends and the eyeball shows;
 * a dark band sits on the lid edge and its lashes stand out forward and up, longer toward the outer corner.
 */
function lashes(head: THREE.Mesh, eyes: THREE.Mesh[], centers: THREE.Vector3[]) {
  const ray = new THREE.Raycaster()
  const P: number[] = []
  const I: number[] = []
  const N = 14
  eyes.forEach((eyeMesh, k) => {
    const e = centers[k]
    const s = Math.sign(e.x)
    let started = false
    for (let j = 0; j <= N; j++) {
      const u = j / N
      const x = e.x + s * (-0.015 + 0.031 * u)
      // walk down until the eyeball is in front of the skin
      let edge: THREE.Vector3 | null = null
      let n: THREE.Vector3 | null = null
      for (let y = e.y + 0.016; y > e.y - 0.006; y -= 0.0004) {
        ray.set(new THREE.Vector3(x, y, 0.4), new THREE.Vector3(0, 0, -1))
        const skin = ray.intersectObject(head)[0]
        const ball = ray.intersectObject(eyeMesh)[0]
        if (ball && (!skin || ball.distance < skin.distance - 0.0003)) break
        if (skin) {
          edge = skin.point.clone()
          n = skin.face!.normal.clone()
        }
      }
      if (!edge || !n) continue
      const base = edge.clone().addScaledVector(n, 0.0007)
      const len = 0.0022 + 0.0022 * u
      const tip = edge.clone().add(new THREE.Vector3(s * 0.0008 * u, len * 0.75, len))
      P.push(base.x, base.y - 0.0005, base.z, tip.x, tip.y, tip.z)
      if (started) {
        const b = P.length / 3 - 4
        I.push(b, b + 1, b + 2, b + 2, b + 1, b + 3)
      }
      started = true
    }
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
  g.setIndex(I)
  g.computeVertexNormals()
  return g
}

/**
 * Skin, with lipstick drawn per pixel from the bind pose position (attribute rest): the lip outline follows the mesh's
 * vermilion border (cupid's bow at the top, corners at 2.37 cm), a satin finish and a slightly darker line where the
 * lips meet. Per pixel so its edge stays crisp on a low poly face (vertex colors smeared into a blotch).
 */
const SKIN = new THREE.MeshStandardMaterial({ color: '#d7a27f', roughness: 0.62 })
SKIN.onBeforeCompile = function (sh, renderer) {
  // room lights first (scene/roomLights.ts patches every standard material through the prototype), the lipstick on top
  THREE.MeshStandardMaterial.prototype.onBeforeCompile.call(this, sh, renderer)
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec3 rest;\nvarying vec3 vRest;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = rest;')
  sh.fragmentShader = sh.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
varying vec3 vRest;
float lipMask(out float seam) {
  float ax = abs(vRest.x);
  float y = vRest.y;
  float u = clamp(ax / 0.0237, 0.0, 1.0);
  float mid = 1.4888;
  float top = mid + 0.0078 * pow(max(1.0 - u * u, 0.0), 0.7) + 0.0013 * exp(-pow((ax - 0.0068) / 0.0042, 2.0)) - 0.0016 * exp(-pow(ax / 0.0026, 2.0));
  // lower lip: fuller in the middle, slimming quickly toward the corners, its edge rising a little at the center
  float bot = mid - 0.0118 * pow(max(1.0 - u * u, 0.0), 0.85) * (1.0 - 0.06 * exp(-pow(ax / 0.004, 2.0)));
  float d = max(min(top - y, y - mid), min(y - bot, mid - y));
  d = max(d, min(top - y, y - bot));
  float aa = fwidth(y) * 1.2 + 1e-5;
  float front = smoothstep(0.086, 0.091, vRest.z);
  seam = (1.0 - smoothstep(0.0003, 0.0009 + aa, abs(y - mid))) * step(ax, 0.0235) * front;
  return smoothstep(-aa, aa, d) * smoothstep(0.0243, 0.0225, ax) * front;
}`,
    )
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
float lipSeam;
float lip = lipMask(lipSeam);
vec3 lipstick = vec3(0.46, 0.12, 0.14);
lipstick *= 0.85 + 0.3 * smoothstep(1.4888, 1.4848, vRest.y) * smoothstep(1.4772, 1.4805, vRest.y);
diffuseColor.rgb = mix(diffuseColor.rgb, lipstick, lip * 0.85);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.03, 0.04), lipSeam * 0.75);`,
    )
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.34, lip);')
}
const EYE = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2 })
const LASH = new THREE.MeshStandardMaterial({ color: '#1a1210', roughness: 0.8, side: THREE.DoubleSide })
const SHADOW = new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.18, depthWrite: false })
/**
 * Hair and brows by household slot (about the casual looks' hair, humanModel.ts > LOOKS): brown, blonde, red, black.
 * `light` lifts the hair color over the gray strand texture it is multiplied with.
 */
const HAIRS = [
  { hair: '#7a5640', light: 1, brow: '#2e1f17' },
  { hair: '#e6bd78', light: 2, brow: '#7d5c38' },
  { hair: '#b84f24', light: 1.5, brow: '#5a2a16' },
  { hair: '#2b2625', light: 1, brow: '#14100f' },
]
const hairMats: { hair: THREE.MeshStandardMaterial; brow: THREE.MeshStandardMaterial }[] = []
let strands: THREE.Texture | null = null
function hairMaterials(slot: number) {
  const k = slot % HAIRS.length
  const c = HAIRS[k]
  strands ??= strandTexture()
  return (hairMats[k] ??= {
    hair: new THREE.MeshStandardMaterial({ color: new THREE.Color(c.hair).multiplyScalar(c.light), map: strands, roughness: 0.48, side: THREE.DoubleSide }),
    brow: new THREE.MeshStandardMaterial({ color: c.brow, roughness: 0.9, side: THREE.DoubleSide }),
  })
}

/* ---------- skeletons ---------- */

const G = () => new THREE.Group()
type Pair = [THREE.Group, THREE.Group]
const pair = () => [G(), G()] as Pair

interface Dims {
  hip: number
  hipAt: V3
  knee: V3
  foot: V3
  spineY: number
  chestY: number
  neckY: number
  head: V3
  headScale: number
  arm: V3
  upper: number
  fore: number
}

const BASE_DIMS: Dims = { hip: HIP, hipAt: THIGH_AT, knee: KNEE, foot: FOOT, spineY: SPINE_Y, chestY: CHEST_Y, neckY: NECK_Y, head: HEAD, headScale: 1, arm: ARM, upper: UPPER, fore: FORE }
/** The stylized people's skeleton (scene/Human.tsx, build 1): the reference for the hand targets */
const OLD_DIMS: Dims = { hip: 0.82, hipAt: [0.095, -0.02, 0], knee: [0, -0.37, 0], foot: [0, -0.37, 0], spineY: 0.06, chestY: 0.18, neckY: 0.2, head: [0, 0.07, 0.005], headScale: 1.1, arm: [0.2, 0.13, 0], upper: 0.27, fore: 0.235 }

function skeleton(d: Dims): HumanRefs {
  const root = G()
  const body = G()
  const hips = G()
  const spine = G()
  const chest = G()
  const neck = G()
  const head = G()
  const tail = G()
  const thigh = pair()
  const knee = pair()
  const foot = pair()
  const arm = pair()
  const elbow = pair()
  const hand = pair()
  const lids = pair()
  root.add(body)
  body.add(hips)
  hips.position.y = d.hip
  hips.add(spine)
  spine.position.y = d.spineY
  spine.add(chest)
  chest.position.y = d.chestY
  chest.add(neck)
  neck.position.y = d.neckY
  neck.add(head)
  head.position.set(...d.head)
  head.scale.setScalar(d.headScale)
  head.add(tail)
  ;[-1, 1].forEach((s, i) => {
    hips.add(thigh[i])
    thigh[i].position.set(s * d.hipAt[0], d.hipAt[1], d.hipAt[2])
    thigh[i].add(knee[i])
    knee[i].position.set(s * d.knee[0], d.knee[1], d.knee[2])
    knee[i].add(foot[i])
    foot[i].position.set(s * d.foot[0], d.foot[1], d.foot[2])
    chest.add(arm[i])
    arm[i].position.set(s * d.arm[0], d.arm[1], d.arm[2])
    arm[i].add(elbow[i])
    elbow[i].position.y = -d.upper
    elbow[i].add(hand[i])
    hand[i].position.y = -d.fore
    head.add(lids[i])
  })
  const props = Object.fromEntries(Object.keys(PROP_AT).map((k) => [k, G()])) as unknown as Record<PropName, THREE.Object3D>
  return { root, body, hips, spine, chest, neck, head, tail, thigh, knee, foot, arm, elbow, hand, lids, props, blanket: G(), zzz: G(), shadow: G() }
}

interface Base {
  refs: HumanRefs
  old: HumanRefs
  /** Face point in the head's frame (between the eyes, a little lower) */
  face: THREE.Vector3
  /** Per side: fingers at the knuckles, fingers at the middle joint, thumb */
  digits: [THREE.Group, THREE.Group, THREE.Group][]
  rig: BodyRig
  /** All body triangles (some are hidden under worn clothes) */
  bodyIndex: number[]
  bodyKey: string
  outfit: Outfit | null
  dressed: Dressed | null
  towel: Tube
  /** Last applied peel / wrap amounts (geometry is only rewritten on change) */
  state: Map<object, number>
  /** With nightwear: slippers (else barefoot) */
  slippers: boolean
  /** Whether her shoes were on last frame, and shoes left on the floor per outfit */
  shoesOn: boolean
  parked: Map<Outfit, THREE.Group>
  /** Her earrings: small studs every day, else what the outfit wears (EARRINGS) */
  ears: Record<Earring, THREE.Mesh>
  /** The blanket in bed and the edge it was last draped for */
  blanket: THREE.Mesh
  drape: string
  /** A long or full skirt's seated drape (null without one) */
  skirtDrape: Drape | null
  /** Hides her below the blanket's edge in bed (world plane on her skin, clothes and shoes; far away otherwise) */
  clip: THREE.Plane
  /** Family friendly: the pixelated block over her while she changes, and the world points it spans (neck, between the knees) */
  censor: THREE.Mesh
  neckAt: THREE.Vector3
  kneesAt: THREE.Vector3
}

function build(slot: number): Base {
  const refs = skeleton(BASE_DIMS)
  const { root, hips, spine, chest, neck, head, thigh, knee, foot, arm, elbow, hand } = refs
  // bind pose: the mesh's T-pose
  arm[0].rotation.z = -Math.PI / 2
  arm[1].rotation.z = Math.PI / 2
  root.updateMatrixWorld(true)
  // finger joints (bind pose world points, mirrored for the right hand)
  const digits = [0, 1].map((i) => {
    const s = i ? 1 : -1
    const f1 = G()
    const f2 = G()
    const thumb = G()
    hand[i].add(f1, thumb)
    f1.add(f2)
    f1.position.copy(hand[i].worldToLocal(new THREE.Vector3(s * 0.7, 1.33, 0)))
    thumb.position.copy(hand[i].worldToLocal(new THREE.Vector3(s * 0.625, 1.325, 0.025)))
    f1.updateMatrixWorld(true)
    f2.position.copy(f1.worldToLocal(new THREE.Vector3(s * 0.732, 1.332, 0)))
    return [f1, f2, thumb] as [THREE.Group, THREE.Group, THREE.Group]
  })
  root.updateMatrixWorld(true)
  const bones: THREE.Object3D[] = [hips, spine, chest, neck, head]
  ;[0, 1].forEach((i) => bones.push(thigh[i], knee[i], foot[i], arm[i], elbow[i], hand[i]))
  digits.forEach((d) => bones.push(...d))
  const geo = decode(MESH.Body)
  sculpt(geo)
  skinWeights(geo)
  geo.setAttribute('rest', geo.attributes.position.clone())
  const clip = new THREE.Plane(new THREE.Vector3(0, 1, 0), OFF)
  const mesh = clipped(new THREE.SkinnedMesh(geo, SKIN), clip)
  mesh.castShadow = true
  mesh.frustumCulled = false
  root.add(mesh)
  mesh.bind(new THREE.Skeleton(bones as THREE.Bone[])) // groups serve as bones: Skeleton only reads matrixWorld

  // rigid head parts, built in bind world coordinates and moved into the head's frame
  const toHead = new THREE.Matrix4().copy(head.matrixWorld).invert()
  const target = headTarget(geo)
  const eyes = [MESH.Eye_L, MESH.Eye_R].map((m) => eye(decode(m)))
  const centers = eyes.map((g) => g.boundingBox!.getCenter(new THREE.Vector3()))
  const hairy = hairMaterials(slot)
  const lash = lashes(
    target,
    eyes.map((g) => new THREE.Mesh(g, EYE)),
    centers,
  )
  const parts: [THREE.BufferGeometry, THREE.Material][] = [
    ...eyes.map((g) => [g, EYE] as [THREE.BufferGeometry, THREE.Material]),
    [brows(target, centers), hairy.brow],
    [lash, LASH],
    [hair(target), hairy.hair],
  ]
  for (const [g, m] of parts) {
    g.applyMatrix4(toHead)
    const o = new THREE.Mesh(g, m)
    o.castShadow = m !== EYE
    head.add(o)
  }
  earMat ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.4, side: THREE.DoubleSide })
  const make: Record<Earring, () => THREE.BufferGeometry> = { stud: studs, jhumka: jhumkas, hoop: hoops, drop: drops, dreamcatcher: dreamcatchers, goldDrop: goldDrops, leaf: leaves }
  const ears = Object.fromEntries(EARRING_STYLES.map((k) => [k, new THREE.Mesh(make[k]().applyMatrix4(toHead), earMat!)])) as unknown as Record<Earring, THREE.Mesh>
  for (const k of EARRING_STYLES) {
    ears[k].visible = k === 'stud'
    head.add(ears[k])
  }
  const face = centers[0].clone().add(centers[1]).multiplyScalar(0.5).add(new THREE.Vector3(0, -0.025, 0.02)).applyMatrix4(toHead)
  arm[0].rotation.z = arm[1].rotation.z = 0

  // held props in the right hand (the stylized people's props and grips)
  const geoms = propParts()
  for (const k of Object.keys(PROP_AT) as PropName[]) {
    const m = new THREE.Mesh(geoms[k], humanMaterial)
    m.position.set(...PROP_AT[k].p)
    // her fist closes lower in the hand and over the palm, not in front of it
    if (k !== 'book') m.position.add(PROP_SHIFT)
    m.rotation.set(...PROP_AT[k].r)
    m.visible = false
    hand[0].add(m)
    refs.props[k] = m
  }
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.28, 32), SHADOW)
  shadow.rotation.x = -Math.PI / 2
  shadow.position.y = 0.004
  root.add(shadow)
  refs.shadow = shadow
  root.add(refs.blanket, refs.zzz)
  const blanket = blanketMesh()
  refs.blanket.add(blanket)
  const rig: BodyRig = { geo, skeleton: mesh.skeleton, bindMatrix: mesh.bindMatrix }
  const tw = towel(rig)
  clipped(tw.mesh, clip)
  root.add(tw.mesh)
  wrapTowel(tw, 0)
  const b: Base = { refs, old: skeleton(OLD_DIMS), face, digits, rig, bodyIndex: Array.from(geo.index!.array), bodyKey: '', outfit: null, dressed: null, towel: tw, state: new Map(), slippers: true, shoesOn: false, parked: new Map(), ears, blanket, drape: '', skirtDrape: null, clip, censor: null!, neckAt: new THREE.Vector3(), kneesAt: new THREE.Vector3() }
  b.censor = censorBlock(b)
  root.add(b.censor)
  return b
}

/** The mosaic's blocks across and down: each a few centimeters of her */
const MOSAIC_W = 6
const MOSAIC_H = 10
/** The layer her own meshes are drawn on for the mosaic pass (the scene's lights join it while it shows) */
const MOSAIC_LAYER = 7

/** Censor block size (m): her width, the margins above the neck (under the chin) and below the knees, and how far it stands toward the camera */
const CENSOR_W = 0.5
const CENSOR_TOP = 0.03
const CENSOR_LOW = 0.08
const CENSOR_OUT = 0.32
const cz = new THREE.Vector3()
const cy = new THREE.Vector3()
const cx = new THREE.Vector3()
const cc = new THREE.Vector3()
const cp = new THREE.Vector3()
const clearColor = new THREE.Color()

/**
 * The mosaic's look: a block next to her outline takes a neighbour's color, so the blocks cover her a block beyond her
 * edge (nothing of her peeks out between them); a block with no part of her around it stays clear (alphaTest)
 */
function dilate(shader: THREE.WebGLProgramParametersWithUniforms) {
  shader.uniforms.texel = { value: new THREE.Vector2(1 / MOSAIC_W, 1 / MOSAIC_H) }
  shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
    vec4 sampledDiffuseColor = texture2D( map, vMapUv );
    for ( int k = 0; k < 8; k ++ ) {
      if ( sampledDiffuseColor.a > 0.5 ) break;
      vec2 o = vec2( float( k % 3 ) - 1.0, float( k / 3 ) - 1.0 );
      if ( k >= 4 ) o = vec2( float( ( k + 1 ) % 3 ) - 1.0, float( ( k + 1 ) / 3 ) - 1.0 );
      sampledDiffuseColor = texture2D( map, vMapUv + o * texel );
    }
    diffuseColor *= sampledDiffuseColor;
  `).replace('void main() {', 'uniform vec2 texel;\nvoid main() {')
}

/**
 * Family friendly: a live mosaic of her from the shoulders to the knees, shown only while she changes
 * (scene/camera.ts > useView.family). Just before the block draws, her own meshes are drawn from the same view into a tiny
 * render target (a few centimeters per pixel, lit like the room), which the block shows block by block; the block faces
 * every camera and stands in front of her, so the full resolution body behind it never shows.
 */
function censorBlock(b: Base) {
  const target = new THREE.WebGLRenderTarget(MOSAIC_W, MOSAIC_H, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, depthBuffer: true })
  const mat = new THREE.MeshBasicMaterial({ map: target.texture, alphaTest: 0.5 })
  mat.onBeforeCompile = dilate
  mat.clippingPlanes = [b.clip]
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat)
  m.castShadow = false
  m.frustumCulled = false
  m.visible = false
  m.raycast = () => {}
  const eye = new THREE.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, 0.01, 6)
  eye.matrixAutoUpdate = false
  eye.matrixWorldAutoUpdate = false
  eye.layers.set(MOSAIC_LAYER)
  let lit: THREE.Scene | null = null
  m.onBeforeRender = (renderer, scene, camera) => {
    cc.addVectors(b.neckAt, b.kneesAt).multiplyScalar(0.5)
    cp.setFromMatrixPosition(camera.matrixWorld)
    cz.subVectors(cp, cc).normalize()
    // up along her body as the camera sees it (or the camera's up when the camera looks along her)
    cy.subVectors(b.neckAt, b.kneesAt)
    const len = cy.length()
    cy.addScaledVector(cz, -cy.dot(cz))
    if (cy.lengthSq() < 1e-4) cy.setFromMatrixColumn(camera.matrixWorld, 1).addScaledVector(cz, -cy.dot(cz))
    cy.normalize()
    cx.crossVectors(cy, cz).normalize()
    const h = len + CENSOR_TOP + CENSOR_LOW
    cc.addScaledVector(cy, (CENSOR_TOP - CENSOR_LOW) / 2)
    // the mosaic pass: her meshes (and the scene's lights) on their own layer, seen square on from the block's center
    if (lit !== scene) {
      lit = scene
      scene.traverse((o) => void ((o as THREE.Light).isLight && o.layers.enable(MOSAIC_LAYER)))
    }
    b.refs.root.traverse((o) => void (o !== m && o !== b.refs.shadow && o !== b.refs.zzz && o.layers.enable(MOSAIC_LAYER)))
    eye.left = -CENSOR_W / 2
    eye.right = CENSOR_W / 2
    eye.top = h / 2
    eye.bottom = -h / 2
    eye.updateProjectionMatrix()
    eye.matrixWorld.makeBasis(cx, cy, cz).setPosition(cp.copy(cc).addScaledVector(cz, 3))
    eye.matrixWorldInverse.copy(eye.matrixWorld).invert()
    const was = renderer.getRenderTarget()
    const background = scene.background
    const alpha = renderer.getClearAlpha()
    renderer.getClearColor(clearColor)
    scene.background = null
    renderer.setClearColor(0x000000, 0)
    renderer.setRenderTarget(target)
    renderer.clear()
    renderer.render(scene, eye)
    renderer.setRenderTarget(was)
    renderer.setClearColor(clearColor, alpha)
    scene.background = background
    // the block itself, a little in front of her
    cc.addScaledVector(cz, CENSOR_OUT)
    m.matrixWorld.set(cx.x * CENSOR_W, cy.x * h, cz.x, cc.x, cx.y * CENSOR_W, cy.y * h, cz.y, cc.y, cx.z * CENSOR_W, cy.z * h, cz.z, cc.z, 0, 0, 0, 1)
  }
  return m
}

/** The clipping plane constant that hides nothing (out of bed) */
const OFF = 1e6
/** Each person's own copies of the shared skin and fabrics (by their plane): one in bed must not cut another off */
const copies = new WeakMap<THREE.Plane, WeakMap<THREE.Material, THREE.Material>>()
function ownMaterial(m: THREE.Material, clip: THREE.Plane): THREE.Material {
  let mine = copies.get(clip)
  if (!mine) copies.set(clip, (mine = new WeakMap()))
  let c = mine.get(m)
  if (!c) {
    c = m.clone()
    // clone() leaves out a material's own shader changes
    if (Object.hasOwn(m, 'onBeforeCompile')) c.onBeforeCompile = m.onBeforeCompile
    if (Object.hasOwn(m, 'customProgramCacheKey')) c.customProgramCacheKey = m.customProgramCacheKey
    c.clippingPlanes = [clip]
    mine.set(m, c)
  }
  return c
}
/** Her materials take the plane that hides her under the blanket */
function clipped<T extends THREE.Object3D>(o: T, clip: THREE.Plane): T {
  o.traverse((c) => {
    const mesh = c as THREE.Mesh
    if (Array.isArray(mesh.material)) mesh.material = mesh.material.map((m) => ownMaterial(m, clip))
    else if (mesh.material) mesh.material = ownMaterial(mesh.material, clip)
  })
  return o
}

/** Prop offset from the stylized hand's grip to hers (right hand: the palm faces +x) */
const PROP_SHIFT = new THREE.Vector3(0.01, -0.027, -0.03)

/* ---------- hands: two bone IK toward the stylized skeleton's hand ---------- */

const OLD_GRIP = new THREE.Vector3(0.01, -0.065, 0.03)
const OLD_FACE = new THREE.Vector3(0, 0.09, 0.115)
const bases = new WeakMap<HumanRefs, Base>()
const v1 = new THREE.Vector3()
const v2 = new THREE.Vector3()
const v3 = new THREE.Vector3()
const mA = new THREE.Matrix4()
const mB = new THREE.Matrix4()
const qIK = new THREE.Quaternion()

function wrap(a: number) {
  return Math.atan2(Math.sin(a), Math.cos(a))
}

/** Activities where the eyes are on the held thing: the hand stays this far from the face (the stylized pose holds it 14 cm away) */
const VIEW: Partial<Record<string, number>> = { phone: 0.3, read: 0.34 }

/**
 * Two bone IK: turns the arm and bends the elbow so the palm reaches `target` (world), the elbow toward `pole` (chest
 * frame, from the shoulder); `w` blends from the current pose.
 */
function solveArm(r: HumanRefs, i: number, target: THREE.Vector3, pole: THREE.Vector3, w: number) {
  const T = r.chest.worldToLocal(target.clone()).sub(r.arm[i].position)
  // elbow angle so that shoulder to palm is |T| (the palm in the elbow's frame with the current hand rotation)
  const ge = GRIP.clone().applyQuaternion(r.hand[i].quaternion).add(r.hand[i].position)
  const rho = Math.hypot(ge.y, ge.z)
  const phi = Math.atan2(ge.z, ge.y)
  const D = Math.min(T.length(), UPPER + rho - 0.002)
  const c = Math.max(-1, Math.min(1, (ge.x * ge.x + UPPER * UPPER + rho * rho - D * D) / (2 * UPPER) / rho))
  const cur = r.elbow[i].rotation.x
  const e1 = wrap(Math.acos(c) - phi)
  const e2 = wrap(-Math.acos(c) - phi)
  const e = e1 <= 0 && (e2 > 0 || Math.abs(e1 - cur) < Math.abs(e2 - cur)) ? e1 : e2
  const elbowE = cur + (e - cur) * w
  r.elbow[i].rotation.x = e
  r.elbow[i].updateMatrix()
  // turn the arm so the palm points at the target with the elbow toward the pole
  const P = ge.clone().applyMatrix4(r.elbow[i].matrix)
  const a1 = P.clone().normalize()
  const a2 = new THREE.Vector3(0, -UPPER, 0).addScaledVector(a1, UPPER * a1.y).normalize()
  const b1 = T.clone().normalize()
  const b2 = pole.clone().addScaledVector(b1, -pole.dot(b1)).normalize()
  mA.makeBasis(a1, a2, a1.clone().cross(a2))
  mB.makeBasis(b1, b2, b1.clone().cross(b2))
  qIK.setFromRotationMatrix(mB.multiply(mA.transpose()))
  r.arm[i].quaternion.slerp(qIK, w)
  r.elbow[i].rotation.x = elbowE
}

/** Activity poses made for the stylized skeleton: her hand goes where its hand is (near the face: relative to the face) */
function reachArm(b: Base, i: number, w: number, activity: string) {
  const { refs: r, old: o } = b
  const s = i ? -1 : 1
  const og = o.hand[i].localToWorld(v1.set(OLD_GRIP.x * s, OLD_GRIP.y, OLD_GRIP.z))
  const of = o.head.localToWorld(v2.copy(OLD_FACE))
  const near = ss(0.42, 0.22, og.distanceTo(of))
  const nf = r.head.localToWorld(v3.copy(b.face))
  const off = og.clone().sub(of)
  const view = VIEW[activity]
  if (view) off.setLength(Math.max(off.length(), view))
  const target = og.clone().lerp(nf.add(off), near)
  const pole = o.chest.worldToLocal(o.elbow[i].getWorldPosition(new THREE.Vector3())).sub(o.arm[i].position)
  solveArm(r, i, target, pole, w)
}

/** Finger curl per grip: knuckles, middle joints, thumb (radians) */
type Curl = [number, number, number]
const RELAXED: Curl = [0.2, 0.3, 0.1]
const GRIPS: Partial<Record<PropName, Curl>> = {
  knife: [1.35, 1.45, 0.9],
  brush: [1.3, 1.4, 0.8],
  mug: [0.95, 1.05, 0.6],
  glass: [0.85, 0.95, 0.65],
  phone: [0.85, 1.05, 0.5],
  book: [0.4, 0.55, 0.5],
  bowl: [0.35, 0.4, 0.25],
}
/** The other hand: supporting the phone, the other side of the book, holding food on the board */
const OTHER: Partial<Record<string, Curl>> = { phone: [0.8, 1.0, 0.4], read: [0.4, 0.55, 0.5], cook: [0.7, 0.9, 0.4], fridge: [0.9, 1.0, 0.5], fold: [0.5, 0.6, 0.3] }

function curl(b: Base, s: AnimState) {
  const k = s.act * (1 - s.walk)
  const prop = PROP_OF[s.activity]
  ;[0, 1].forEach((i) => {
    const want = (i === 0 ? prop && GRIPS[prop] : OTHER[s.activity]) ?? RELAXED
    const sg = i ? 1 : -1
    const [f1, f2, thumb] = b.digits[i]
    const v = want.map((x, j) => RELAXED[j] + (x - RELAXED[j]) * k)
    // the curl axis is the hand's z (across the knuckles); toward the palm is -x on the left hand, +x on the right
    f1.rotation.z = -sg * v[0]
    f2.rotation.z = -sg * v[1]
    thumb.rotation.y = -sg * v[2]
  })
}

/* ---------- the bathroom routine: undressing, the towel, showering, soaking ---------- */

/** What she has on outside the routine ('barefoot': her clothes, her shoes or slippers left on the floor) */
export type Wear = 'clothes' | 'barefoot' | 'towel' | 'none'

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
/** 0-1 over [a, b] */
const span = (t: number, a: number, b: number) => ss(a, b, t)

/**
 * Seconds the undressing takes: the top over the head, the trousers down (if separate), then the towel wrapped on (for
 * the bath; a change of outfit has no towel)
 */
export function undressTime(outfit: Outfit | null, towel = true) {
  return (outfit && ONE_PIECE.includes(outfit) ? 5.4 : 8.2) - (towel ? 0 : TOWEL_ON_TIME)
}
/** Seconds to bend down, step out of her slippers beside the bed and stand up again */
export const SLIPPERS_OFF_TIME = 2.4
/**
 * The blanket's leading edge in her lying frame (z: 0.82 - body height) over time in bed: it comes up over her legs to the
 * thighs, her hands take it there and draw it to her waist, then rest on her stomach.
 */
const EDGE = { feet: 0.9, thighs: 0.1, waist: -0.26 }
const edgeAt = (age: number) => (age < 1.25 ? lerp(EDGE.feet, EDGE.thighs, span(age, 0.35, 1.2)) : lerp(EDGE.thighs, EDGE.waist, span(age, 1.25, 2.4)))
/** Seconds to wrap the towel on after the shower or bath (the end of undressing) */
export const TOWEL_ON_TIME = 2.5
/** Seconds to unwrap the towel and hang it up */
export const TOWEL_OFF_TIME = 2.6

interface Look {
  /** per garment: 0 worn, 1 off */
  peel: Map<Garment, number>
  towel: number
  /** The heels on (1) or off (0): she steps out of them first when undressing and into them last when dressing */
  shoes: number
}

/** A hand target in her own frame (x right, y up, z forward) */
function handTo(b: Base, i: number, x: number, y: number, z: number, pole: [number, number, number], w: number) {
  if (w < 0.01) return
  const s = i ? 1 : -1
  b.refs.root.updateMatrixWorld(true)
  solveArm(b.refs, i, b.refs.root.localToWorld(new THREE.Vector3(s * x, y, z)), new THREE.Vector3(s * pole[0], pole[1], pole[2]), w)
}

function bend(r: HumanRefs, lean: number, crouch: number) {
  r.spine.rotation.x += lean * 0.6
  r.chest.rotation.x += lean * 0.4
  r.hips.position.z -= lean * 0.06
  r.hips.position.y -= 0.095 * crouch
  for (const i of [0, 1]) {
    r.thigh[i].rotation.x -= 0.45 * crouch
    r.knee[i].rotation.x += 0.9 * crouch
    r.foot[i].rotation.x -= 0.45 * crouch
  }
  r.head.rotation.x += lean * 0.3
}

/** Undressing: poses and what comes off when (t in seconds from the start); `towel`: wrapped on at the end */
function undress(b: Base, t: number, look: Look, towel = true) {
  const r = b.refs
  const gs = b.dressed?.garments ?? []
  const tops = gs.filter((g) => g.off === 'up')
  const bottoms = gs.filter((g) => g.off === 'down')
  const hem = tops.length ? Math.min(...tops.map((g) => g.lo)) : 1.1
  // the top: arms cross down to the hem, lift it over the head, come down
  const grab = span(t, 0, 0.7) * (1 - span(t, 2.3, 2.9))
  const lift = span(t, 0.75, 2.2)
  for (const i of [0, 1]) {
    const y = lerp(Math.max(hem, 0.92) + 0.02, 1.84, lift)
    handTo(b, i, lerp(-0.07, 0.06, lift), y, lerp(0.13, 0.03, lift), lift > 0.5 ? [0.7, 0.3, 0] : [0.4, -0.6, -0.2], grab)
  }
  r.head.rotation.x += 0.25 * grab * (1 - lift) - 0.1 * lift * grab
  const topOff = span(t, 0.8, 2.25)
  for (const g of tops) look.peel.set(g, topOff)
  let t2 = t - 2.9
  if (bottoms.length) {
    // the trousers: hands at the waist, bend down pushing them to the ankles, step out and stand up
    const hold = span(t2, 0, 0.6) * (1 - span(t2, 2.2, 2.8))
    const down = span(t2, 0.6, 2.0)
    const lean = Math.min(1, down * 1.3) * (1 - span(t2, 2.0, 2.7))
    bend(r, 0.95 * lean, 0.6 * lean)
    for (const i of [0, 1]) handTo(b, i, 0.16 - 0.03 * down, lerp(1.02, 0.32, down), lerp(0.02, 0.14, down), [0.5, -0.2, -0.4], hold)
    for (const g of bottoms) look.peel.set(g, span(t2, 0.65, 2.05))
    t2 -= 2.8
  }
  look.shoes = t < 0.35 ? 1 : 0
  if (!towel) return
  // the towel: opened behind the back, wrapped around to the front, the end tucked in at the chest
  const open = span(t2, 0, 0.5) * (1 - span(t2, 2.0, 2.5))
  const wrapT = span(t2, 0.45, 1.75)
  look.towel = t2 < 0 ? 0 : 0.12 * span(t2, 0, 0.45) + 0.88 * wrapT
  for (const i of [0, 1]) {
    const tuck = span(t2, 1.75, 2.0) * (i === 0 ? 1 : 0)
    const x = lerp(0.42, 0.02, wrapT) + (i === 0 ? -0.02 : 0.05) * tuck
    const y = lerp(1.22, 1.28, wrapT)
    const z = lerp(-0.08, 0.16, Math.sqrt(wrapT))
    handTo(b, i, x, y, z, [0.6, -0.5, -0.3], open)
  }
}

/** Out of the slippers: bends down, a hand to each heel, slips them off, stands up again */
function slippersOff(b: Base, t: number, look: Look) {
  const down = span(t, 0, 0.75) * (1 - span(t, 1.6, 2.35))
  bend(b.refs, 0.95 * down, 0.5 * down)
  for (const i of [0, 1]) handTo(b, i, 0.07, lerp(0.95, 0.13, down), lerp(0.08, 0.02, down), [0.5, -0.2, -0.4], down)
  look.shoes = t < 1.15 ? 1 : 0
}

/**
 * The blanket over her in bed, in her own frame while lying (feet toward +z, head toward -z): from below her feet up to
 * `edge`, draped over her legs and hips and falling to the mattress at the sides; the leading edge folded over.
 */
const DRAPE = { cols: 18, rows: 26, half: 0.46, foot: 1.04 }
/** Her front above the seat height along her lying body (measured on the mesh: toes up, shins, knees, thighs, hips, stomach) */
const PROFILE = [[1.04, 0.05], [0.9, 0.17], [0.8, 0.2], [0.68, 0.15], [0.5, 0.15], [0.32, 0.165], [0.1, 0.2], [-0.1, 0.235], [-0.24, 0.255], [-0.4, 0.26]]
const bodyAt = (z: number) => {
  for (let i = 1; i < PROFILE.length; i++)
    if (z >= PROFILE[i][0]) return PROFILE[i][1] + ((PROFILE[i - 1][1] - PROFILE[i][1]) * (z - PROFILE[i][0])) / (PROFILE[i - 1][0] - PROFILE[i][0])
  return PROFILE[PROFILE.length - 1][1]
}
/** The blanket's top over her at z (its thickness over her front) */
const blanketTop = (seatY: number, z: number) => seatY + bodyAt(z) + 0.025
function drapeBlanket(g: THREE.BufferGeometry, seatY: number, edge: number) {
  const { cols, rows, half, foot } = DRAPE
  const body = bodyAt
  const pos = g.attributes.position as THREE.BufferAttribute
  for (let r = 0; r <= rows; r++) {
    const v = r / rows
    const z = foot + (edge - foot) * v
    const top = body(z)
    for (let c = 0; c <= cols; c++) {
      const x = -half + (2 * half * c) / cols
      const fall = ss(0.44, 0.18, Math.abs(x))
      // a rolled fold along the leading edge
      const fold = r === rows ? 0.02 : r === rows - 1 ? 0.014 : 0
      pos.setXYZ(r * (cols + 1) + c, x, seatY + 0.04 + (top - 0.015) * fall + fold, z)
    }
  }
  pos.needsUpdate = true
  g.computeVertexNormals()
  g.computeBoundingSphere()
}
function blanketMesh() {
  const { cols, rows } = DRAPE
  const g = new THREE.PlaneGeometry(1, 1, cols, rows)
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#8f9ef0', roughness: 0.95, side: THREE.DoubleSide }))
  // receives the room's shadows but casts none (self-shadowing striped it and made it darker than the duvet)
  m.receiveShadow = true
  m.raycast = () => {}
  return m
}

/** The blanket's color: the duvet of the bed she sleeps in (a texture for patterned bedding) */
let floral: THREE.Texture | null = null
export function setBlanket(r: HumanRefs, color: string) {
  const b = bases.get(r)
  if (!b) return
  if (color === BED_FLORAL && !floral) {
    floral = floralTexture().clone()
    floral.repeat.set(1.5, 2)
    floral.needsUpdate = true
  }
  const map = color === BED_FLORAL ? floral : null
  const m = b.blanket.material as THREE.MeshStandardMaterial
  if (m.map === map && m.color.getHexString() === new THREE.Color(map ? '#ffffff' : color).getHexString()) return
  m.color.set(map ? '#ffffff' : color)
  m.map = map
  m.needsUpdate = true
}

/** Shoes she stepped out of stay on the floor where she took them off, until she puts the same pair on again */
function park(b: Base) {
  const shoes = b.dressed?.shoes
  const parent = b.refs.root.parent
  if (!shoes || !parent || !b.outfit) return
  unpark(b, b.outfit)
  const g = new THREE.Group()
  for (const m of shoes.meshes) {
    // their own material: her clipping plane must not cut them off on the floor
    const c = new THREE.Mesh(m.geometry.clone(), (m.material as THREE.Material).clone())
    ;(c.material as THREE.Material).clippingPlanes = null
    c.castShadow = true
    c.raycast = () => {}
    g.add(c)
  }
  b.refs.root.updateMatrixWorld(true)
  parent.updateMatrixWorld(true)
  new THREE.Matrix4().copy(parent.matrixWorld).invert().multiply(b.refs.root.matrixWorld).decompose(g.position, g.quaternion, g.scale)
  parent.add(g)
  b.parked.set(b.outfit, g)
}
function unpark(b: Base, outfit: Outfit) {
  const g = b.parked.get(outfit)
  if (!g) return
  g.removeFromParent()
  g.children.forEach((c) => {
    ;(c as THREE.Mesh).geometry.dispose()
    ;((c as THREE.Mesh).material as THREE.Material).dispose()
  })
  b.parked.delete(outfit)
}
/** Takes away shoes left on the floor except those of these outfits (her day outfit changed) */
export function keepParked(r: HumanRefs, keep: Outfit[]) {
  const b = bases.get(r)
  if (!b) return
  for (const o of [...b.parked.keys()]) if (!keep.includes(o)) unpark(b, o)
}

/** Unwrapping the towel: hands to the tuck, opened out wide, then hung up to the right */
function towelOff(b: Base, t: number, look: Look) {
  const reach = span(t, 0, 0.5) * (1 - span(t, 2.0, 2.6))
  const open = span(t, 0.6, 1.5)
  look.towel = 1 - open
  for (const i of [0, 1]) {
    const hang = i === 1 ? span(t, 1.5, 2.0) : 0
    handTo(b, i, lerp(0.03, 0.42, open) + 0.08 * hang, lerp(1.27, 1.2, open) + 0.35 * hang, lerp(0.15, -0.04, open), [0.6, -0.5, -0.3], reach)
  }
}

/** Showering: hands working shampoo into the hair, now and then rinsing with the head tipped back */
function shower(b: Base, t: number) {
  const r = b.refs
  const rinse = span(Math.sin(t * 0.35), 0.55, 0.85)
  r.head.rotation.x -= 0.35 * rinse
  for (const i of [0, 1]) {
    const a = t * 3.2 + i * Math.PI
    const y = lerp(1.66, 1.6, rinse) + 0.012 * Math.sin(a)
    handTo(b, i, lerp(0.075, 0.05, rinse) + 0.01 * Math.cos(a), y, lerp(0.0, 0.03, rinse) + 0.012 * Math.cos(a), [0.8, 0.1, -0.1], 1)
  }
}

/** Soaking in the tub: leaning back against the end, legs out under the water, arms resting on the rim */
function soak(b: Base, seat: number, t: number) {
  const r = b.refs
  r.spine.rotation.x = -0.72
  r.chest.rotation.x = -0.08 + 0.015 * Math.sin(t * 1.3)
  r.head.rotation.x = 0.42
  r.neck.rotation.x = 0.15
  for (const i of [0, 1]) {
    r.thigh[i].rotation.x = -1.32
    r.thigh[i].rotation.z = (i ? 1 : -1) * 0.04
    r.knee[i].rotation.x = 0.38
    r.foot[i].rotation.x = 0.2
    handTo(b, i, 0.33, seat + 0.43, -0.14, [0.6, -0.4, -0.5], 1)
  }
}

/**
 * Front crawl (her root is turned face down along the lane, so her own y points ahead and +z down into the water): the
 * arms take turns, pulling under her from overhead to the hip and swinging back over the water, a small flutter kick,
 * the body rolling toward the pulling arm and the head lifted to look ahead.
 */
function swimStroke(b: Base, t: number) {
  const r = b.refs
  const a = t * 3.1
  r.spine.rotation.y = 0.16 * Math.sin(a)
  r.chest.rotation.y = 0.12 * Math.sin(a)
  r.head.rotation.x = -0.55
  r.neck.rotation.x = -0.25
  r.head.rotation.y = -0.12 * Math.sin(a)
  for (const i of [0, 1]) {
    const k = Math.sin(t * 8.5 + i * Math.PI)
    r.thigh[i].rotation.x = 0.06 + 0.22 * k
    r.thigh[i].rotation.z = (i ? 1 : -1) * 0.05
    r.knee[i].rotation.x = 0.12 + 0.16 * Math.max(0, -k)
    r.foot[i].rotation.x = 0.75
    // the stroke: phase 0 overhead, the pull under her (z > 0) back to the hip, then over the water (z < 0) to overhead
    const p = a + i * Math.PI
    const pull = Math.sin(p) > 0
    const y = 1.42 + 0.52 * Math.cos(p)
    const z = pull ? 0.24 * Math.sin(p) : 0.2 * Math.sin(p)
    handTo(b, i, pull ? 0.12 : 0.2, y, z, [0.8, 0, pull ? 0.2 : -0.6], 1)
  }
}

/** In the hot tub: sitting on the bench leaning back, arms out along the rim, breathing slowly */
function hotTubPose(b: Base, seat: number, t: number) {
  const r = b.refs
  r.spine.rotation.x -= 0.22
  r.chest.rotation.x += 0.02 * Math.sin(t * 1.2)
  r.head.rotation.x += 0.18
  for (const i of [0, 1]) handTo(b, i, 0.52, seat + 0.46, -0.16, [0.9, -0.2, -0.4], 1)
}

function applyLook(b: Base, look: Look) {
  const covered: number[] = []
  for (const g of b.dressed?.garments ?? []) {
    const t = look.peel.get(g) ?? 0
    if (b.state.get(g) !== t) {
      peel(g, t)
      b.state.set(g, t)
    }
    if (t === 0) covered.push(...g.covers)
  }
  if (b.state.get(b.towel) !== look.towel) {
    wrapTowel(b.towel, look.towel)
    b.state.set(b.towel, look.towel)
  }
  const shoes = b.dressed?.shoes
  if (shoes) {
    for (const m of shoes.meshes) m.visible = look.shoes > 0.5
    if (look.shoes > 0.5) covered.push(...shoes.covers)
  }
  // body triangles under worn clothes are not drawn
  const key = `${b.outfit}:${covered.length}`
  if (key !== b.bodyKey) {
    b.bodyKey = key
    const hide = new Set(covered)
    const idx: number[] = []
    for (let t = 0; t < b.bodyIndex.length / 3; t++) if (!hide.has(t)) idx.push(b.bodyIndex[t * 3], b.bodyIndex[t * 3 + 1], b.bodyIndex[t * 3 + 2])
    b.rig.geo.setIndex(idx)
  }
}

/** Puts on an outfit (null: none); the clothes are built once per outfit */
export function setOutfit(r: HumanRefs, outfit: Outfit | null, slippers = true) {
  const b = bases.get(r)
  if (!b || (b.outfit === outfit && b.slippers === slippers)) return
  b.slippers = slippers
  for (const g of b.dressed?.garments ?? []) {
    g.mesh.removeFromParent()
    g.mesh.geometry.dispose()
  }
  for (const m of b.dressed?.shoes?.meshes ?? []) {
    m.removeFromParent()
    m.geometry.dispose()
  }
  b.outfit = outfit
  const ears = (outfit && EARRINGS[outfit]) ?? 'stud'
  for (const k of EARRING_STYLES) b.ears[k].visible = k === ears
  // garments count body triangles in the full index (the last outfit may have left some out)
  b.rig.geo.setIndex(Array.from(b.bodyIndex))
  b.dressed = outfit ? dress(b.rig, outfit, slippers) : null
  b.skirtDrape = b.dressed?.skirt ? makeDrape(b.dressed.skirt, b.dressed.garments) : null
  b.shoesOn = false
  for (const g of b.dressed?.garments ?? []) b.refs.root.add(clipped(g.mesh, b.clip))
  for (const m of b.dressed?.shoes?.meshes ?? []) b.refs.root.add(clipped(m, b.clip))
  b.state.clear()
  b.bodyKey = ''
}

/**
 * humanAnim for the base character: the pose, the hands moved to where the stylized skeleton's hands are, fingers
 * curled to the grip; the bathroom routine's own poses; what she wears (`wear` outside the routine). `towel`: undressing
 * ends in the towel and dressing starts from it (the bath); off for a plain change of outfit.
 */
export function animateBase(r: HumanRefs, s: AnimState, wear: Wear = 'clothes', censor = false, towel = true) {
  const b = bases.get(r)
  // a long or full skirt drapes over her lap when she sits: worked out once per seat height in the fully seated pose
  const seated = s.sit * (1 - s.walk) * (1 - s.lie)
  if (b?.skirtDrape && seated > 0.01 && b.skirtDrape.key !== s.seatY.toFixed(3)) {
    animateHuman(r, { ...s, sit: 1, walk: 0, lie: 0 })
    r.root.updateMatrixWorld(true)
    drapeSeated(b.skirtDrape, s.seatY)
  }
  if (b?.skirtDrape) setDrape(b.skirtDrape, seated)
  animateHuman(r, s)
  if (!b) return
  curl(b, s)
  const look: Look = { peel: new Map(), towel: 0, shoes: 0 }
  const all = (v: number) => b.dressed?.garments.forEach((g) => look.peel.set(g, v))
  const routine = s.activity === 'undress' || s.activity === 'dressOn' || s.activity === 'towelOff' || s.activity === 'towelOn' || s.activity === 'shower' || s.activity === 'soak' || s.activity === 'slippersOff'
  if (routine && s.walk < 0.5) {
    r.root.updateMatrixWorld(true)
    if (s.activity === 'undress') undress(b, s.actAge, look, towel)
    // dressing: the undressing backwards (the towel unwraps, then the clothes go on)
    if (s.activity === 'dressOn') undress(b, Math.max(0, undressTime(b.outfit, towel) - s.actAge), look, towel)
    if (s.activity === 'towelOn') undress(b, undressTime(b.outfit) - TOWEL_ON_TIME + Math.min(s.actAge, TOWEL_ON_TIME), look)
    if (s.activity === 'towelOff') {
      all(1)
      towelOff(b, s.actAge, look)
    }
    if (s.activity === 'shower') {
      all(1)
      shower(b, s.t)
    }
    if (s.activity === 'soak') {
      all(1)
      soak(b, s.seatY, s.t)
    }
    if (s.activity === 'slippersOff') slippersOff(b, s.actAge, look)
  } else if (s.activity === 'swim' || (s.activity === 'hotTub' && s.sit > 0.5 && s.walk < 0.5)) {
    // swimwear stays on; barefoot
    all(0)
    r.root.updateMatrixWorld(true)
    if (s.activity === 'swim') swimStroke(b, s.t)
    else hotTubPose(b, s.seatY, s.t)
  } else {
    all(wear === 'clothes' || wear === 'barefoot' ? 0 : 1)
    look.towel = wear === 'towel' ? 1 : 0
    // no shoes in bed
    look.shoes = wear === 'clothes' && s.lie < 0.5 ? 1 : 0
    const w = (1 - s.walk) * (1 - s.lie) * Math.max(s.sit, s.act)
    if (w > 0.01) {
      animateHuman(b.old, { ...s, leg: undefined })
      b.old.root.position.copy(r.root.position)
      b.old.root.quaternion.copy(r.root.quaternion)
      b.old.root.updateMatrixWorld(true)
      r.root.updateMatrixWorld(true)
      reachArm(b, 0, w, s.activity)
      reachArm(b, 1, w, s.activity)
    }
  }
  // in bed: the blanket comes up over her legs, her hands take its edge at her thighs and draw it to her waist, then rest
  // on her stomach; whatever of her is under the blanket is not drawn (the plane follows the edge)
  r.blanket.position.set(0, 0, 0)
  r.blanket.scale.set(1, 1, 1)
  b.clip.set(v1.set(0, 1, 0), OFF)
  if (r.blanket.visible) {
    const age = s.activity === 'sleep' ? s.actAge * Math.min(1, s.act * 2) : 0
    const edge = s.activity === 'sleep' ? edgeAt(age) : EDGE.feet
    const key = `${s.seatY.toFixed(3)}:${edge.toFixed(3)}`
    if (key !== b.drape) {
      b.drape = key
      drapeBlanket(b.blanket.geometry, s.seatY, edge)
    }
    r.root.updateMatrixWorld(true)
    const grip = s.lie * span(age, 0.85, 1.25) * (1 - span(age, 2.4, 2.9))
    const rest = s.lie * span(age, 2.5, 3.3)
    for (const i of [0, 1]) {
      handTo(b, i, 0.17, blanketTop(s.seatY, edge) + 0.02, edge - 0.05, [0.8, -0.2, -0.5], grip)
      handTo(b, i, 0.1, s.seatY + 0.27, -0.34 + (i ? 0.04 : 0), [0.9, -0.3, -0.5], rest)
    }
    // the plane: hides z > edge (a little under the fold) in her own frame
    const axis = v2.setFromMatrixColumn(r.root.matrixWorld, 2).normalize()
    const origin = v3.setFromMatrixPosition(r.root.matrixWorld)
    b.clip.set(axis.clone().negate(), axis.dot(origin) + edge + 0.02)
  }
  // in the hot tub the water (a translucent surface 0.82 m up) hides her from the chest down
  if (s.activity === 'hotTub' && s.sit > 0.5) b.clip.set(v1.set(0, 1, 0), -(v3.setFromMatrixPosition(r.root.matrixWorld).y + 0.8))
  applyLook(b, look)
  // family friendly: the pixelated block while any garment is off or coming off and the towel is not fully on
  const bare = !b.dressed || b.dressed.garments.some((g) => (look.peel.get(g) ?? 0) > 0)
  b.censor.visible = censor && bare && look.towel < 1
  if (b.censor.visible) {
    r.root.updateMatrixWorld(true)
    b.neckAt.setFromMatrixPosition(r.neck.matrixWorld)
    b.kneesAt.setFromMatrixPosition(r.knee[0].matrixWorld).add(v1.setFromMatrixPosition(r.knee[1].matrixWorld)).multiplyScalar(0.5)
  }
  // stepping out of her shoes leaves them on the floor; putting the same pair on picks them up
  const on = look.shoes > 0.5 && Boolean(b.dressed?.shoes)
  if (b.shoesOn && !on && s.walk < 0.3 && s.lie < 0.1) park(b)
  if (on && !b.shoesOn && b.outfit) unpark(b, b.outfit)
  b.shoesOn = on
}

/** Local clipping planes on (the one hiding her under the blanket); a module function, the renderer comes from a hook */
function enableClipping(gl: THREE.WebGLRenderer) {
  gl.localClippingEnabled = true
}

export function BaseHuman({ register, outfit = 'crop', slippers = true, slot = 0 }: { register: (r: HumanRefs | null) => void; outfit?: Outfit | null; slippers?: boolean; slot?: number }) {
  const base = useMemo(() => build(slot), [slot])
  // the plane hiding her under the blanket is a local clipping plane
  const gl = useThree((s) => s.gl)
  useEffect(() => enableClipping(gl), [gl])
  useEffect(() => {
    bases.set(base.refs, base)
    register(base.refs)
    return () => {
      register(null)
      for (const o of [...base.parked.keys()]) unpark(base, o)
    }
  }, [base, register])
  useEffect(() => setOutfit(base.refs, outfit, slippers), [base, outfit, slippers])
  return <primitive object={base.refs.root} />
}
