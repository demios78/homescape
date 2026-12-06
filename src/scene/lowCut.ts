import * as THREE from 'three'

/**
 * Low furniture: with low interior walls and in plan view, large tall furniture (model/catalog.ts > lowCutKind) is cut at
 * CUT_H, so the rooms behind it show. One world plane for every cut item; LowCut (Scene) eases its height like the walls.
 * Materials are shared per color, so the plane never goes on them: each cut mesh draws a clipped copy of its material,
 * kept in step with the original every frame (lit materials change in place). The active floor is drawn at y 0, and the
 * floors below stay under the plane. Thumbnails and the placement ghost do not go through ItemNode, so they stay whole.
 */
export const CUT_H = 1.15
/** The plane's height when nothing is cut (above any item) */
export const CUT_OFF = 3.2
export const cutPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), CUT_OFF)

/** Item groups registered by ItemNode (cut kinds on the active floor and what stands on them), by item id */
const roots = new Map<string, THREE.Object3D>()
export function addCutRoot(id: string, o: THREE.Object3D) {
  roots.set(id, o)
}
export function removeCutRoot(id: string) {
  const o = roots.get(id)
  roots.delete(id)
  if (o) restore(o)
}
/** Whether an item is one that is cut with low walls (the selection box ends at the cut) */
export function isCutRoot(id: string) {
  return roots.has(id)
}

type Copy = { orig: THREE.Material; version: number; frame: number }
const copies = new WeakMap<THREE.Material, THREE.Material>()
const info = new WeakMap<THREE.Material, Copy>()
let frame = 0

function sync(c: THREE.Material, k: Copy) {
  if (k.frame === frame) return
  k.frame = frame
  const { orig } = k
  const side = c.side
  c.copy(orig)
  c.side = side
  c.clippingPlanes = [cutPlane]
  c.clipShadows = true
  if (orig.version !== k.version) {
    k.version = orig.version
    c.needsUpdate = true
  }
}

function copyOf(m: THREE.Material) {
  let c = copies.get(m)
  if (c) return c
  c = m.clone()
  // The cut opens the body: inner faces show, so a cabinet reads as hollow instead of see-through
  if (m.side === THREE.FrontSide) c.side = THREE.DoubleSide
  if (Object.prototype.hasOwnProperty.call(m, 'onBeforeCompile')) c.onBeforeCompile = m.onBeforeCompile
  if (Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey')) c.customProgramCacheKey = m.customProgramCacheKey
  c.clippingPlanes = [cutPlane]
  c.clipShadows = true
  const k: Copy = { orig: m, version: m.version, frame: -1 }
  c.onBeforeRender = () => sync(c, k)
  copies.set(m, c)
  info.set(c, k)
  return c
}

/** Hits above the plane are on parts that are not drawn: rays pass to what is behind */
// The meshes' own raycast (React may replace userData, so it is kept here)
const ownRaycast = new WeakMap<THREE.Mesh, THREE.Mesh['raycast']>()
function cutRaycast(this: THREE.Mesh, rc: THREE.Raycaster, out: THREE.Intersection[]) {
  const n = out.length
  ;(ownRaycast.get(this) ?? THREE.Mesh.prototype.raycast).call(this, rc, out)
  for (let i = out.length - 1; i >= n; i--) if (out[i].point.y > cutPlane.constant + 0.002) out.splice(i, 1)
}

function swap(o: THREE.Object3D) {
  o.traverse((x) => {
    const m = x as THREE.Mesh
    if (!m.isMesh || Array.isArray(m.material)) return
    const mat = m.material as THREE.Material
    // Shader materials keep their own uniforms (screens, the selection outline): the outline gets the plane itself
    if ((mat as THREE.ShaderMaterial).isShaderMaterial) {
      if (m.userData.selectionAid && !mat.clippingPlanes?.length) mat.clippingPlanes = [cutPlane]
      return
    }
    if (info.has(mat)) return
    m.material = copyOf(mat)
    if (m.raycast !== cutRaycast) {
      ownRaycast.set(m, m.raycast)
      m.raycast = cutRaycast
    }
  })
}

function restore(o: THREE.Object3D) {
  o.traverse((x) => {
    const m = x as THREE.Mesh
    if (!m.isMesh || Array.isArray(m.material)) return
    const mat = m.material as THREE.Material
    if ((mat as THREE.ShaderMaterial).isShaderMaterial) {
      if (m.userData.selectionAid && mat.clippingPlanes?.[0] === cutPlane) mat.clippingPlanes = null
      return
    }
    const k = info.get(mat)
    if (k) m.material = k.orig
    if (m.raycast === cutRaycast) m.raycast = ownRaycast.get(m) ?? THREE.Mesh.prototype.raycast
  })
}

let swapped = false
/** Every rendered frame: put the clipped copies on (new meshes and materials included) or take them off once uncut */
export function applyCut() {
  frame++
  const on = cutPlane.constant < CUT_OFF - 0.01
  if (on) for (const o of roots.values()) swap(o)
  else if (swapped) for (const o of roots.values()) restore(o)
  swapped = on
}
