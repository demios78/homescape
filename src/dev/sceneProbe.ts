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
 * A sight tester for the routine tour's camera looking for her head: the solid visible meshes within `radius` of `center`
 * are gathered once (walking the scene per ray cost the frame rate), then each call tells whether the straight line from
 * a to b is free of them, ignoring the last `near` meters before b (the person there). Tested both ways, so a camera
 * inside furniture counts as blocked.
 */
export function sightTester(center: [number, number, number], radius: number) {
  const s = scene()
  if (!s) return () => true
  const c = new THREE.Vector3(...center)
  const sphere = new THREE.Sphere()
  const meshes: THREE.Object3D[] = []
  s.updateMatrixWorld()
  s.traverse((o) => {
    // fat lines (a leash) are meshes too, but cannot be raycast without a camera and block nothing
    if (!(o as THREE.Mesh).isMesh || 'isLineSegments2' in o || !solid(o)) return
    const m = o as THREE.Mesh
    const local = (m as THREE.InstancedMesh).isInstancedMesh ? ((m as THREE.InstancedMesh).computeBoundingSphere(), (m as THREE.InstancedMesh).boundingSphere) : (m.geometry.boundingSphere ?? (m.geometry.computeBoundingSphere(), m.geometry.boundingSphere))
    if (local && sphere.copy(local).applyMatrix4(m.matrixWorld).center.distanceTo(c) - sphere.radius > radius) return
    meshes.push(o)
  })
  const r = new THREE.Raycaster()
  const A = new THREE.Vector3()
  const B = new THREE.Vector3()
  const dir = new THREE.Vector3()
  return (a: [number, number, number], b: [number, number, number], near = 0.3) => {
    A.set(...a)
    B.set(...b)
    const len = A.distanceTo(B)
    if (len <= near) return true
    r.set(A, dir.subVectors(B, A).normalize())
    r.near = 0
    r.far = len - near
    if (r.intersectObjects(meshes, false).some((h) => visible(h.object))) return false
    r.set(B, dir.negate())
    r.near = near
    r.far = len
    return !r.intersectObjects(meshes, false).some((h) => visible(h.object))
  }
}
