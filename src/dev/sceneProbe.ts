import * as THREE from 'three'
import { sceneRef } from '@/scene/frame'

/*
 * Scene probes for the test hooks (window.__homescape.pick, itemObject): first visible hit and an item's group in the
 * scene. Tests and debugging only; the app does not use them.
 */

const scene = () => sceneRef.scene as unknown as THREE.Scene | null

function visible(o: THREE.Object3D | null) {
  for (let p = o; p; p = p.parent) if (!p.visible) return false
  return true
}
function itemOf(o: THREE.Object3D | null): string | null {
  for (let p = o; p; p = p.parent) if (typeof p.userData.itemId === 'string') return p.userData.itemId
  return null
}

/** First visible hit from (x, y, z) in direction (dx, dy, dz): height, distance, item id */
export function pick(x: number, y: number, z: number, dx: number, dy: number, dz: number) {
  const s = scene()
  if (!s) return null
  const r = new THREE.Raycaster(new THREE.Vector3(x, y, z), new THREE.Vector3(dx, dy, dz).normalize())
  // Meshes only (raycasting a Sprite needs a camera)
  const meshes: THREE.Object3D[] = []
  s.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshes.push(o)
  })
  const hit = r.intersectObjects(meshes, false).find((h) => visible(h.object))
  return hit ? { y: hit.point.y, distance: hit.distance, itemId: itemOf(hit.object) } : null
}

/** An item's group in the scene: its uuid (changes when rebuilt) and world height */
export function itemObject(id: string) {
  const s = scene()
  if (!s) return null
  let found: THREE.Object3D | null = null
  s.traverse((o) => {
    if (!found && o.userData.itemId === id) found = o
  })
  if (!found) return null
  const o = found as THREE.Object3D
  const p = o.getWorldPosition(new THREE.Vector3())
  // World size of everything drawn for the item (glow and selection aids included): for comparing lengths
  const size = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3())
  return { uuid: o.uuid, y: p.y, visible: visible(o), size: [size.x, size.y, size.z] as [number, number, number] }
}

/** Glows, light cones, washes and other see-through aids never block the view */
function solid(o: THREE.Object3D) {
  const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined
  const mat = Array.isArray(m) ? m[0] : m
  if (!mat || mat.colorWrite === false) return false
  if (mat.blending === THREE.AdditiveBlending || mat.depthWrite === false) return false
  return !(mat.transparent && mat.opacity < 0.6)
}

/**
 * The solid visible meshes within `radius` of `center`, for the routine tour's sight test in a worker (sightWorker.ts):
 * each as its geometry's id and world matrix, plus the local triangles (9 floats each) of geometries the worker has not
 * had yet (`sent` remembers them), so furniture is copied once and later checks only send matrices. Skinned meshes
 * (people, pets) move and never block the view.
 */
export function nearbyMeshes(center: [number, number, number], radius: number, sent: WeakSet<THREE.BufferGeometry>) {
  const s = scene()
  const geos: { id: number; tris: Float32Array }[] = []
  const meshes: number[] = []
  if (!s) return { geos, meshes: new Float32Array(0) }
  const c = new THREE.Vector3(...center)
  const sphere = new THREE.Sphere()
  const im = new THREE.Matrix4()
  const add = (g: THREE.BufferGeometry, mat: THREE.Matrix4) => {
    const pos = g.attributes.position
    if (!pos) return
    const local = g.boundingSphere ?? (g.computeBoundingSphere(), g.boundingSphere)
    if (local && sphere.copy(local).applyMatrix4(mat).center.distanceTo(c) - sphere.radius > radius) return
    if (!sent.has(g)) {
      sent.add(g)
      const idx = g.index
      const n = idx ? idx.count : pos.count
      const tris = new Float32Array(n * 3)
      for (let k = 0; k < n; k++) {
        const v = idx ? idx.getX(k) : k
        tris[k * 3] = pos.getX(v)
        tris[k * 3 + 1] = pos.getY(v)
        tris[k * 3 + 2] = pos.getZ(v)
      }
      geos.push({ id: g.id, tris })
    }
    meshes.push(g.id, ...mat.elements)
  }
  s.traverse((o) => {
    const m = o as THREE.Mesh
    // fat lines (a leash) are meshes too and block nothing
    if (!m.isMesh || (m as THREE.SkinnedMesh).isSkinnedMesh || 'isLineSegments2' in o || !solid(o) || !visible(o)) return
    const inst = m as THREE.InstancedMesh
    if (!inst.isInstancedMesh) return add(m.geometry, m.matrixWorld)
    for (let k = 0; k < inst.count; k++) {
      inst.getMatrixAt(k, im)
      add(m.geometry, im.premultiply(m.matrixWorld))
    }
  })
  return { geos, meshes: new Float32Array(meshes) }
}
