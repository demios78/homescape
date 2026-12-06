import { OrbitControls } from '@react-three/drei'
import { Canvas, useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { Activity } from '@/model/people'
import { Human } from '@/scene/Human'
import { animateHuman, type AnimState, type HumanRefs } from '@/scene/humanAnim'
import { GOWN_LOOK, LOOKS, SUIT_LOOK } from '@/scene/humanModel'
import { animateBase, BASE_LEG, BaseHuman, undressTime } from '@/scene/BaseHuman'
import { type Outfit, OUTFITS } from '@/scene/baseOutfits'

/*
 * Character lab (developer tool; #characters in the address bar): four people on a bright, plain floor, each with a
 * different motion (walking, seated activity, standing activity). For inspecting looks and motion and taking screenshots;
 * the rest of the app is not loaded. Query: #characters?is=cook (same activity for all), ?walk (all walk), ?close=2
 * (close-up of the 2nd person's face), ?side (side view), ?back (from behind), ?gown (everyone in the gothic gown), ?suit (everyone in the pinstripe suit),
 * ?base (the experimental skinned base mesh character, scene/BaseHuman.tsx): ?outfit=crop|hoodie|gown|none (default: one
 * each), ?routine (undressing into a towel twice, showering, soaking in a tub), ?is=towelOff, ?wear=towel, ?family (the censor block while she changes).
 */

interface Slot {
  activity: Activity
  sit: number
  walk: boolean
  seatY: number
  lean: number
  lie?: number
  outfit?: Outfit
  /** Seconds before the activity starts again */
  cycle?: number
  tub?: boolean
}

const SLOTS: Slot[] = [
  { activity: 'idle', sit: 0, walk: true, seatY: 0, lean: 0 },
  { activity: 'phone', sit: 1, walk: false, seatY: 0.48, lean: 0.12 },
  { activity: 'cook', sit: 0, walk: false, seatY: 0, lean: 0 },
  { activity: 'read', sit: 1, walk: false, seatY: 0.49, lean: 0 },
]

const BASE = location.hash.includes('base')
const ROUTINE: Slot[] = [
  { activity: 'undress', sit: 0, walk: false, seatY: 0, lean: 0, outfit: 'crop', cycle: undressTime('crop') + 2.5 },
  { activity: 'undress', sit: 0, walk: false, seatY: 0, lean: 0, outfit: 'gown', cycle: undressTime('gown') + 2.5 },
  { activity: 'shower', sit: 0, walk: false, seatY: 0, lean: 0 },
  { activity: 'soak', sit: 1, walk: false, seatY: 0.12, lean: 0, tub: true },
]
const query = new URLSearchParams(location.hash.split('?')[1] ?? '')
const OUTFIT = query.get('outfit')
const AT = query.has('at') ? Number(query.get('at')) : null
const WEAR = (query.get('wear') ?? 'clothes') as 'clothes' | 'towel' | 'none'
/** ?family: the family friendly censor block while she changes */
const FAMILY = query.has('family')

function Person({ i, slot }: { i: number; slot: Slot }) {
  const refs = useRef<HumanRefs | null>(null)
  const register = useMemo(() => (r: HumanRefs | null) => void (refs.current = r), [])
  useFrame(({ clock }) => {
    const r = refs.current
    if (!r) return
    r.root.visible = true
    r.root.position.set((i - 1.5) * 1.1, 0, 0)
    // ?at=4.5 freezes the clock (screenshots of one moment)
    const t = AT ?? clock.elapsedTime
    const s: AnimState = {
      t: t + i * 3,
      walk: slot.walk ? 1 : 0,
      phase: t * 6,
      pace: 1,
      sit: slot.sit,
      lie: slot.lie ?? 0,
      seatY: slot.seatY,
      lean: slot.lean,
      activity: slot.activity,
      act: slot.walk ? 0 : 1,
      actAge: t % (slot.cycle ?? 6),
      reach: 0.5 + ((i * 0.33) % 1.05),
      lookYaw: 0.2 * Math.sin(t * 0.5 + i),
      lookPitch: 0,
      blink: t % 4 < 0.13,
      seed: i * 1.7,
      leg: BASE ? BASE_LEG : undefined,
    }
    if (BASE) animateBase(r, s, WEAR, FAMILY)
    else animateHuman(r, s)
  })
  return (
    <>
      {BASE ? <BaseHuman register={register} outfit={OUTFIT === 'none' ? null : ((OUTFIT as Outfit | null) ?? slot.outfit ?? OUTFITS[i % OUTFITS.length])} /> : <Human look={location.hash.includes('gown') ? GOWN_LOOK : location.hash.includes('suit') ? SUIT_LOOK : LOOKS[i % LOOKS.length]} register={register} />}
      {slot.tub && <Tub x={(i - 1.5) * 1.1} />}
      {(slot.sit > 0 || (slot.lie ?? 0) > 0) && !slot.tub && (
        <mesh position={[(i - 1.5) * 1.1, slot.seatY / 2, slot.lie ? 0 : -0.12]} castShadow receiveShadow>
          <boxGeometry args={[0.55, slot.seatY, slot.lie ? 1.9 : 0.5]} />
          <meshStandardMaterial color="#c9cde0" />
        </mesh>
      )}
    </>
  )
}

/** A plain tub (1.6 x 0.75 m, rim at 0.55 m) she sits at the back end of, with water up to her chest */
function Tub({ x }: { x: number }) {
  // [x, y, z, width, height, depth]: floor, sides, ends
  const parts: [number, number, number, number, number, number][] = [
    [0, 0.06, 0, 0.75, 0.12, 1.6],
    [-0.345, 0.275, 0, 0.06, 0.55, 1.6],
    [0.345, 0.275, 0, 0.06, 0.55, 1.6],
    [0, 0.275, -0.77, 0.75, 0.55, 0.06],
    [0, 0.275, 0.77, 0.75, 0.55, 0.06],
  ]
  return (
    <group position={[x, 0, 0.47]}>
      {parts.map(([px, py, pz, w, h, d], k) => (
        <mesh key={k} position={[px, py, pz]} castShadow receiveShadow>
          <boxGeometry args={[w, h, d]} />
          <meshStandardMaterial color="#f4f4f6" />
        </mesh>
      ))}
      <mesh position={[0, 0.5, 0]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[0.63, 1.48]} />
        <meshStandardMaterial color="#9cc9df" transparent opacity={0.8} roughness={0.08} />
      </mesh>
    </group>
  )
}

export default function HumanLab() {
  const q = new URLSearchParams(location.hash.split('?')[1] ?? '')
  const all = q.get('is') as Activity | null
  const walkAll = q.has('walk')
  // ?stand: everyone standing; ?lie=0.6: everyone lying on a 42 cm bench, propped up by that much (radians)
  const lieLean = q.has('lie') ? Number(q.get('lie') || 0) : null
  const slots = (q.has('routine') ? ROUTINE : SLOTS)
    .map((s) => (walkAll ? { ...s, walk: true, sit: 0 } : all ? { ...s, activity: all, walk: false } : s))
    .map((s) => (q.has('stand') ? { ...s, sit: 0, seatY: 0 } : lieLean != null ? { ...s, sit: 0, lie: 1, seatY: 0.42, lean: lieLean } : s))
  const close = q.get('close')
  const cx = close ? (Number(close) - 1.5) * 1.1 : 0
  const side = q.has('side')
  // ?y=1.0 moves a close-up to another height (hands)
  const cy = Number(q.get('y') ?? 1.4)
  // ?back: seen from behind (the same distances)
  const back = q.has('back') ? -1 : 1
  const cam: [number, number, number] = close ? [cx + (side ? 0.9 : 0), cy + 0.05, side ? 0 : 0.95 * back] : side ? [3.6, 1.3, 0.2] : [0, 1.45, 3.4 * back]
  const target: [number, number, number] = close ? [cx, cy, 0] : [0, 0.95, 0]
  return (
    <div style={{ position: 'fixed', inset: 0, background: '#e9ebf3' }}>
      <Canvas shadows camera={{ position: cam, fov: 40 }} onCreated={({ gl }) => (gl.toneMapping = THREE.NeutralToneMapping)}>
        <color attach="background" args={['#e9ebf3']} />
        <hemisphereLight args={['#ffffff', '#c6cbea', 1.1]} />
        <directionalLight position={[3, 6, 4]} intensity={2.2} castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004} />
        <mesh rotation-x={-Math.PI / 2} receiveShadow>
          <planeGeometry args={[20, 20]} />
          <meshStandardMaterial color="#dde1f3" />
        </mesh>
        {slots.map((s, i) => (
          <Person key={i} i={i} slot={s} />
        ))}
        <OrbitControls target={target} />
      </Canvas>
      {BASE && <OutfitBar />}
    </div>
  )
}

/** The base lab's outfits as a row of buttons along the top: a click switches everyone to that outfit (the hash is read once, so it reloads) */
function OutfitBar() {
  const pick = (o: string | null) => {
    const q = new URLSearchParams(location.hash.split('?')[1] ?? '')
    if (o) q.set('outfit', o)
    else q.delete('outfit')
    history.replaceState(null, '', `${location.hash.split('?')[0]}?${q.toString().replace(/=(&|$)/g, '$1')}`)
    location.reload()
  }
  const button = (o: string | null, label: string) => (
    <button
      key={label}
      onClick={() => pick(o)}
      ref={OUTFIT === o ? (el) => el?.scrollIntoView({ inline: 'center' }) : undefined}
      style={{
        flex: 'none',
        padding: '6px 12px',
        borderRadius: 999,
        border: '1px solid #c3c8e0',
        background: OUTFIT === o ? '#3346c4' : '#ffffff',
        color: OUTFIT === o ? '#ffffff' : '#262b45',
        font: '500 13px system-ui, sans-serif',
        cursor: 'pointer',
      }}
    >
      {label}
    </button>
  )
  return (
    <div style={{ position: 'fixed', top: 0, left: 0, right: 0, display: 'flex', gap: 6, padding: 8, overflowX: 'auto', background: 'rgba(233, 235, 243, 0.85)', backdropFilter: 'blur(6px)' }}>
      {button(null, 'Mixed')}
      {button('none', 'None')}
      {OUTFITS.map((o) => button(o, o))}
    </div>
  )
}
