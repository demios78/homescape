import type CameraControlsImpl from 'camera-controls'
import type { Camera } from 'three'
import { create } from 'zustand'
import { bounds } from '@/model/geometry'
import { FLOOR_H, useLayout } from '@/model/layoutStore'
import type { Room } from '@/model/types'
import { panelSpace, sheetSpace } from '@/ui/panelState'
import { kick } from './frame'

/*
 * Camera API: access from outside the Canvas (UI buttons, dragging) and framing math.
 * In camera-controls setFocalOffset shifts the camera: +x moves the scene LEFT, +y moves the scene UP.
 */

let controls: CameraControlsImpl | null = null
/** No orbit controls in first person walk mode: FpsControls registers the camera (for the project test hook) */
let fpsCamera: Camera | null = null
export const FOV = 32
/** View direction from the target to the camera (isometric feel) */
const DIR = [0.55, 0.72, 0.68] as const
/** Vertical shift caused by the top bar and the bottom room bar (px) */
const BIAS_PX = 30
/** In edit mode the bottom build bar is this much taller than the room bar (px) */
const BUILD_BAR_EXTRA_PX = 120
/** Editing on a phone: shift to the middle of the gap between the top bar (~64) and the build bar (~190), and the total vertical margin */
const NARROW_EDIT_UP_PX = 64
const NARROW_EDIT_USED_PX = 260

export type FocusTarget = { kind: 'house' } | { kind: 'room'; id: string }
/** What a left drag does: rotates (default) or pans (hand button, remembered). */
export type LeftDrag = 'pan' | 'rotate'

// v2: the default became "rotate"; the key was renewed so an old "pan" choice is not carried over.
const LEFT_KEY = 'homescape-left-drag-v2'
const LITE_KEY = 'homescape-lite'
const INNER_KEY = 'homescape-inner-walls'
const PEOPLE_KEY = 'homescape-people'
const STREET_KEY = 'homescape-street'
const LABELS_KEY = 'homescape-labels'
const AUTO_KEY = 'homescape-auto-camera'

export interface StreetKinds {
  cars: boolean
  walkers: boolean
  kids: boolean
}
/** Saved roof types (by home id) */
function readRoofStyle(): Record<string, RoofStyle> {
  try {
    const v = JSON.parse(readPref(ROOF_STYLE_KEY) ?? '{}') as Record<string, RoofStyle>
    return v && typeof v === 'object' ? v : {}
  } catch {
    return {}
  }
}

/** Saved street life choice (all on when missing) */
function readStreet(): StreetKinds {
  const all = { cars: true, walkers: true, kids: true }
  try {
    const v = JSON.parse(readPref(STREET_KEY) ?? 'null') as Partial<StreetKinds> | null
    return v && typeof v === 'object' ? { ...all, ...v } : all
  } catch {
    return all
  }
}
const RESIDENTS_KEY = 'homescape-residents'
const OUTFITS_KEY = 'homescape-outfits'
/** What each household member wears (scene/humanModel.ts > Outfit; kept as plain strings so this file stays free of three) */
export type PersonOutfit = 'casual' | 'gown' | 'suit' | WomanOutfit
/** The realistic woman (scene/BaseHuman.tsx) in one of her outfits (scene/baseOutfits.ts) */
export type WomanOutfit = 'w-crop' | 'w-hoodie' | 'w-gown' | 'w-sundress' | 'w-henley' | 'w-lbd' | 'w-houndstooth' | 'w-knit' | 'w-redCorset' | 'w-faire' | 'w-cottonCorset' | 'w-bustier' | 'w-underbust' | 'w-reindeer' | 'w-romper' | 'w-paisleyHalter' | 'w-offShoulder' | 'w-bohoSet' | 'w-camiShorts' | 'w-tennisDress' | 'w-yogaBlue' | 'w-laceUp' | 'w-ribTank' | 'w-laceBlouse' | 'w-motoJacket' | 'w-brownJacket' | 'w-bodycon' | 'w-denimDress' | 'w-tommie' | 'w-bustierJumpsuit' | 'w-mangoDress' | 'w-vestSuit' | 'w-tropicalDress' | 'w-roseGown' | 'w-stripeTop' | 'w-satinLace' | 'w-blueBallGown' | 'w-fairyGown' | 'w-bikini' | 'w-strapless' | 'w-knitBikini' | 'w-swimSet' | 'w-lehenga' | 'w-lehengaGold' | 'w-khakiJacket' | 'w-scoopTee' | 'w-kurta' | 'w-paisleyKurta' | 'w-summerDress' | 'w-whiteWrap' | 'w-beachCoverup' | 'w-boPeep' | 'w-blueKurta' | 'w-floralHalter' | 'w-tieredMaxi' | 'w-princess' | 'w-laceTeeMaxi' | 'w-medallionTop' | 'w-silkSkirt' | 'w-blueTank' | 'w-genie' | 'w-beachDress'
export const WOMAN_OUTFITS: WomanOutfit[] = ['w-crop', 'w-hoodie', 'w-gown', 'w-sundress', 'w-henley', 'w-lbd', 'w-houndstooth', 'w-knit', 'w-redCorset', 'w-faire', 'w-cottonCorset', 'w-bustier', 'w-underbust', 'w-reindeer', 'w-romper', 'w-paisleyHalter', 'w-offShoulder', 'w-bohoSet', 'w-camiShorts', 'w-tennisDress', 'w-yogaBlue', 'w-laceUp', 'w-ribTank', 'w-laceBlouse', 'w-motoJacket', 'w-brownJacket', 'w-bodycon', 'w-denimDress', 'w-tommie', 'w-bustierJumpsuit', 'w-mangoDress', 'w-vestSuit', 'w-tropicalDress', 'w-roseGown', 'w-stripeTop', 'w-satinLace', 'w-blueBallGown', 'w-fairyGown', 'w-bikini', 'w-strapless', 'w-knitBikini', 'w-swimSet', 'w-lehenga', 'w-lehengaGold', 'w-khakiJacket', 'w-scoopTee', 'w-kurta', 'w-paisleyKurta', 'w-summerDress', 'w-whiteWrap', 'w-beachCoverup', 'w-boPeep', 'w-blueKurta', 'w-floralHalter', 'w-tieredMaxi', 'w-princess', 'w-laceTeeMaxi', 'w-medallionTop', 'w-silkSkirt', 'w-blueTank', 'w-genie', 'w-beachDress']
export const isWoman = (o: PersonOutfit | undefined): o is WomanOutfit => Boolean(o?.startsWith('w-'))
const KNOWN: PersonOutfit[] = ['gown', 'suit', ...WOMAN_OUTFITS]
const FAMILY_KEY = 'homescape-family'
const FOLLOW_KEY = 'homescape-follow'
/**
 * Her outfits (scene/baseOutfits.ts names) that show cleavage or a lot of skin: low or plunging necklines, corsets and
 * bustiers worn as tops, bare midriff sets, the reindeer sweater's window, the chemise and nightgown, the swimsuits but
 * the rash guard set. Family friendly mode never offers or picks them.
 */
export const REVEALING = ['gown', 'sundress', 'chemise', 'nightgown', 'redCorset', 'cottonCorset', 'bustier', 'underbust', 'reindeer', 'romper', 'paisleyHalter', 'bohoSet', 'camiShorts', 'laceUp', 'ribTank', 'laceBlouse', 'brownJacket', 'tommie', 'bustierJumpsuit', 'mangoDress', 'vestSuit', 'stripeTop', 'bikini', 'strapless', 'knitBikini', 'lehenga', 'lehengaGold', 'khakiJacket', 'scoopTee', 'whiteWrap', 'beachCoverup', 'floralHalter', 'tieredMaxi', 'princess', 'sleepCami', 'blueTank', 'genie', 'beachDress']
/** Whether family friendly mode hides an outfit (either a woman outfit or one of her garment sets) */
export const isRevealing = (o: string) => REVEALING.includes(o.startsWith('w-') ? o.slice(2) : o)
/** What she changes into when family friendly mode turns on while she wears a revealing outfit */
export const MODEST_OUTFIT: WomanOutfit = 'w-henley'
function readOutfits(): PersonOutfit[] {
  try {
    const v = JSON.parse(readPref(OUTFITS_KEY) ?? '[]') as unknown
    return [0, 1, 2, 3].map((i) => (Array.isArray(v) && KNOWN.includes(v[i]) ? v[i] : 'casual'))
  } catch {
    return ['casual', 'casual', 'casual', 'casual']
  }
}
const LOWER_KEY = 'homescape-lower-floors'
// v2: the old roof button switched to "Always" (which turned off lifting on approach); the new button toggles between Auto and Hidden
const ROOF_KEY = 'homescape-roof-v2'
/**
 * Roof display: auto (visible from afar; lifts when zooming in, selecting a room, in edit mode and in the plan view),
 * always, off.
 */
export type RoofMode = 'auto' | 'on' | 'off'
/** Roof type: tiled hip roof or flat concrete roof */
export type RoofStyle = 'tile' | 'concrete'
const ROOF_STYLE_KEY = 'homescape-roof-style'
/** Interior walls: full height (default, hides what is behind) or low (like a floor plan). */
export type InnerWalls = 'full' | 'low'
function readPref(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function writePref(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* storage unavailable: valid for this session only */
  }
}
const readLeftDrag = (): LeftDrag => (readPref(LEFT_KEY) === 'pan' ? 'pan' : 'rotate')

interface ViewState {
  /** Top-down plan view */
  plan: boolean
  /** Space held: a left drag pans the camera, item/room interaction pauses */
  panKey: boolean
  /** ⌥ or ⇧ held: a left drag rotates the camera, item/room interaction pauses */
  rotateKey: boolean
  leftDrag: LeftDrag
  /** Lite mode (weak computers): no shadows, no ambient animations, 1x resolution. Remembered. */
  lite: boolean
  /** Height of interior walls (full height is not cut while the camera turns) */
  innerWalls: InnerWalls
  /** Whether people in the home are shown (scene/People.tsx; in view mode). Remembered. */
  people: boolean
  /**
   * Street life (scene/StreetLife.tsx), each kind can be turned on and off separately: cars passing on the road,
   * pedestrians and dog walkers on the sidewalk, children on the playground. Remembered.
   */
  street: StreetKinds
  /** Household: number of people at home when there is no motion (1-4, default 2). Remembered. */
  residents: number
  /** Outfit per household slot (four entries; casual, gothic gown or pinstripe suit). Remembered. */
  outfits: PersonOutfit[]
  /** Whether lower floors are drawn below the active floor (building view in a multi-storey home). Remembered. */
  lowerFloors: boolean
  /** Room names on the 3D view in view mode (remembered); edit mode always shows them with their size */
  labels: boolean
  /** Automatic camera: jumps to whatever changes (a light, a door, the faucet, the vacuum...; ui/autoCamera.ts). Remembered. */
  autoCamera: boolean
  /** Roof display (scene/Roofs.tsx). Remembered. */
  roof: RoofMode
  /** Roof type of the homes (by home id; tile when missing). Remembered. */
  roofStyle: Record<string, RoofStyle>
  /** Whether first person (FPS) walk mode is on (scene/FpsControls.tsx) */
  fps: boolean
  /** Whether the dashboard (control panel) is open (ui/Dashboard.tsx) */
  dashboard: boolean
  /** Latest framing request for CameraRig to carry out; nonce increases with every request */
  focus: FocusTarget
  nonce: number
  setPlan: (plan: boolean) => void
  setPanKey: (on: boolean) => void
  setRotateKey: (on: boolean) => void
  setLeftDrag: (mode: LeftDrag) => void
  setLite: (on: boolean) => void
  setInnerWalls: (v: InnerWalls) => void
  setPeople: (on: boolean) => void
  setStreet: (kind: keyof StreetKinds, on: boolean) => void
  setResidents: (n: number) => void
  setOutfit: (slot: number, outfit: PersonOutfit) => void
  /** Outfits picked in the People panel that people are on their way to a wardrobe for (scene/People.tsx); by slot */
  outfitPicks: Record<number, PersonOutfit>
  /** The last outfit put on at once (the same pick twice): who, and a count that tells one from the next */
  outfitNow: { slot: number; n: number }
  /** A pick in the People panel: they change at a wardrobe; the same pick again while they are at it changes them at once */
  pickOutfit: (slot: number, outfit: PersonOutfit) => void
  /** A pick is done (or dropped) */
  clearPick: (slot: number) => void
  /** Family friendly: no revealing outfits, changing clothes behind a pixelated block */
  family: boolean
  setFamily: (on: boolean) => void
  /** Automatic camera: follows the realistic woman (else person 1; ui/autoCamera.ts). Remembered. */
  follow: boolean
  setFollow: (on: boolean) => void
  /** The screen saver runs (ui/screenSaver.ts; not remembered) */
  saver: boolean
  setLowerFloors: (on: boolean) => void
  setLabels: (on: boolean) => void
  setAutoCamera: (on: boolean) => void
  setRoof: (mode: RoofMode) => void
  setRoofStyle: (homeId: string, style: RoofStyle) => void
  setFps: (on: boolean) => void
  setDashboard: (on: boolean) => void
  request: (focus: FocusTarget) => void
}

export const useView = create<ViewState>()((set, get) => ({
  plan: false,
  panKey: false,
  rotateKey: false,
  leftDrag: readLeftDrag(),
  lite: readPref(LITE_KEY) === '1',
  innerWalls: readPref(INNER_KEY) === 'low' ? 'low' : 'full',
  people: readPref(PEOPLE_KEY) !== '0',
  street: readStreet(),
  residents: Math.min(4, Math.max(1, Number(readPref(RESIDENTS_KEY)) || 2)),
  outfits: readOutfits(),
  family: readPref(FAMILY_KEY) === '1',
  follow: readPref(FOLLOW_KEY) === '1',
  setFollow: (follow) => {
    writePref(FOLLOW_KEY, follow ? '1' : '0')
    set({ follow })
  },
  saver: false,
  lowerFloors: readPref(LOWER_KEY) !== '0',
  labels: readPref(LABELS_KEY) !== '0',
  autoCamera: readPref(AUTO_KEY) === '1',
  roof: (['auto', 'on', 'off'] as const).find((m) => m === readPref(ROOF_KEY)) ?? 'auto',
  roofStyle: readRoofStyle(),
  fps: false,
  dashboard: false,
  focus: { kind: 'house' },
  nonce: 0,
  setPlan: (plan) => set({ plan, nonce: get().nonce + 1 }),
  setPanKey: (panKey) => set({ panKey }),
  setRotateKey: (rotateKey) => set({ rotateKey }),
  setLeftDrag: (leftDrag) => {
    writePref(LEFT_KEY, leftDrag)
    set({ leftDrag })
  },
  setLite: (lite) => {
    writePref(LITE_KEY, lite ? '1' : '0')
    set({ lite })
  },
  setInnerWalls: (innerWalls) => {
    writePref(INNER_KEY, innerWalls)
    set({ innerWalls })
  },
  setPeople: (people) => {
    writePref(PEOPLE_KEY, people ? '1' : '0')
    set({ people })
  },
  setStreet: (kind, on) => {
    const street = { ...get().street, [kind]: on }
    writePref(STREET_KEY, JSON.stringify(street))
    set({ street })
  },
  setResidents: (residents) => {
    writePref(RESIDENTS_KEY, String(residents))
    set({ residents })
  },
  setOutfit: (slot, outfit) => {
    if (get().family && isRevealing(outfit)) return
    const outfits = get().outfits.map((o, i) => (i === slot ? outfit : o))
    writePref(OUTFITS_KEY, JSON.stringify(outfits))
    set({ outfits })
  },
  outfitPicks: {},
  outfitNow: { slot: -1, n: 0 },
  pickOutfit: (slot, outfit) => {
    const s = get()
    if (s.family && isRevealing(outfit)) return
    if (s.people && s.outfitPicks[slot] !== outfit) {
      set({ outfitPicks: { ...s.outfitPicks, [slot]: outfit } })
      kick()
      return
    }
    s.clearPick(slot)
    s.setOutfit(slot, outfit)
    set({ outfitNow: { slot, n: s.outfitNow.n + 1 } })
  },
  clearPick: (slot) => {
    if (!(slot in get().outfitPicks)) return
    const outfitPicks = { ...get().outfitPicks }
    delete outfitPicks[slot]
    set({ outfitPicks })
  },
  setFamily: (family) => {
    writePref(FAMILY_KEY, family ? '1' : '0')
    set({ family })
    if (family) set({ outfitPicks: Object.fromEntries(Object.entries(get().outfitPicks).filter(([, o]) => !isRevealing(o))) })
    // whoever wears a revealing outfit changes into a modest one
    if (family && get().outfits.some((o) => isWoman(o) && isRevealing(o))) {
      const outfits = get().outfits.map((o) => (isWoman(o) && isRevealing(o) ? MODEST_OUTFIT : o))
      writePref(OUTFITS_KEY, JSON.stringify(outfits))
      set({ outfits })
    }
  },
  setLowerFloors: (lowerFloors) => {
    writePref(LOWER_KEY, lowerFloors ? '1' : '0')
    set({ lowerFloors })
  },
  setAutoCamera: (autoCamera) => {
    writePref(AUTO_KEY, autoCamera ? '1' : '0')
    set({ autoCamera })
  },
  setLabels: (labels) => {
    writePref(LABELS_KEY, labels ? '1' : '0')
    set({ labels })
  },
  setRoof: (roof) => {
    writePref(ROOF_KEY, roof)
    set({ roof })
  },
  setRoofStyle: (homeId, style) => {
    const roofStyle = { ...get().roofStyle, [homeId]: style }
    writePref(ROOF_STYLE_KEY, JSON.stringify(roofStyle))
    set({ roofStyle })
  },
  setFps: (fps) => set({ fps, ...(fps ? { plan: false, dashboard: false } : { nonce: get().nonce + 1 }) }),
  setDashboard: (dashboard) => set({ dashboard }),
  request: (focus) => set({ focus, nonce: get().nonce + 1 }),
}))

/** Whether a camera key is held (Space pans, ⌥/⇧ rotates): items and rooms cannot be dragged or selected meanwhile. */
export const cameraKey = () => {
  const v = useView.getState()
  return v.panKey || v.rotateKey
}

/** Minimum movement for a drag not to count as a click (px). */
export const DRAG_PX = 4
/**
 * Maximum slip that still counts as a click: a finger slides a few pixels while tapping (on iPad a tap counted as a drag
 * and the item did not toggle), so touch and pen get a wider margin.
 */
export const clickSlop = (pointerType?: string) => (pointerType === 'touch' || pointerType === 'pen' ? 14 : DRAG_PX)

/**
 * Kind of the last press (mouse, touch, pen): written on the window in the capture phase at press time. The click event's
 * own type cannot be trusted: on iPad WebKit can report a click from a finger tap as "mouse"; the tap then took the
 * "select" path instead of "toggle" and the quick pill never showed in a live home.
 */
export const pointerKind = { last: 'mouse' }
if (typeof window !== 'undefined')
  window.addEventListener(
    'pointerdown',
    (e) => {
      pointerKind.last = e.pointerType || 'mouse'
    },
    { capture: true, passive: true },
  )
/** Whether the last press was a finger (or a pen) */
export const isTouchPointer = () => pointerKind.last === 'touch' || pointerKind.last === 'pen'

/**
 * The person moving the camera themselves (a drag, the wheel, touch): while the automatic camera follows someone only its
 * target moves meanwhile, and the result is the new view of them. `at` is the last input (ms), so the wheel's
 * smoothing and a drag's release settle first.
 */
const userInput = { dragging: false, at: 0, nudges: 0, pans: 0 }
/** A button or key turned or zoomed the camera: its smooth motion takes a little longer to settle than a drag */
const nudge = () => {
  userInput.nudges++
  userInput.at = performance.now() + 500
}
const onStart = () => ((userInput.dragging = true), (userInput.at = performance.now()))
const onEnd = () => ((userInput.dragging = false), (userInput.at = performance.now()))
const onControl = () => void (userInput.at = performance.now())
if (typeof window !== 'undefined') window.addEventListener('wheel', onControl, { capture: true, passive: true })
/** How long after the last input the camera counts as still moved by the person (ms) */
const INPUT_SETTLE = 600

export function registerControls(c: CameraControlsImpl | null) {
  if (controls) {
    controls.removeEventListener('controlstart', onStart)
    controls.removeEventListener('controlend', onEnd)
    controls.removeEventListener('control', onControl)
  }
  controls = c
  if (c) {
    c.addEventListener('controlstart', onStart)
    c.addEventListener('controlend', onEnd)
    c.addEventListener('control', onControl)
  }
}

/** Where the automatic camera should look from (like `cameraApi.view`); `leftPx`: a panel on the left to center beside */
export type CameraGoal = { x: number; y: number; z: number; azimuth: number; polar: number; distance: number; leftPx?: number }
/** How it gets there: time constants (s) of the move and the turn, the fastest turn (rad/s), at once, or the target only */
export type CameraEase = { time?: number; turnTime?: number; turnSpeed?: number; cut?: boolean; free?: boolean }

/** The automatic camera's pose: the zoom is the logarithm of the distance, the offsets are in screen pixels */
type Rig = { x: number; y: number; z: number; azimuth: number; polar: number; zoom: number; sideways: number; upward: number }
const STILL: Rig = { x: 0, y: 0, z: 0, azimuth: 0, polar: 0, zoom: 0, sideways: 0, upward: 0 }
const rig = { active: false, floor: 0, at: { ...STILL }, speed: { ...STILL } }
/** The longest step of one frame (s): after a slow frame the camera goes on from where it was */
const MAX_STEP = 0.04

/** Critically damped spring with a speed limit: the next value and speed */
function damp(from: number, to: number, speed: number, time: number, max: number, dt: number): [number, number] {
  const w = 2 / Math.max(1e-4, time)
  const x = w * dt
  const k = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x)
  const off = Math.min(max * time, Math.max(-max * time, from - to))
  const goal = from - off
  const v = (speed + w * off) * dt
  let next = goal + (off + v) * k
  let after = (speed - w * v) * k
  if (to - from > 0 === next > to) {
    next = to
    after = 0
  }
  return [next, after]
}

const floorOf = (s: ReturnType<typeof useLayout.getState>) => s.layout?.levels.find((l) => l.id === s.levelId)?.elevation ?? 0
// The viewed floor is always drawn at y 0: when the automatic camera changes floors, the home moves by a floor's height
// and the camera moves with it in the same frame, so the picture stays
useLayout.subscribe((s, p) => {
  if (!rig.active || !controls || s.levelId === p.levelId) return
  const floor = floorOf(s)
  const dy = (rig.floor - floor) * FLOOR_H
  rig.floor = floor
  rig.at.y += dy
  const t = controls.getTarget(controls.camera.position.clone(), false)
  const c = controls.getPosition(controls.camera.position.clone(), false)
  void controls.setLookAt(c.x, c.y + dy, c.z, t.x, t.y + dy, t.z, false)
})

function viewport() {
  const w = window.innerWidth
  const h = window.innerHeight
  const edit = useLayout.getState().mode === 'edit'
  const wide = w >= 1024
  // Extra vertical space taken by the UI (px): the framing fits into an area that much shorter.
  const used = !edit ? 0 : wide ? BUILD_BAR_EXTRA_PX : NARROW_EDIT_USED_PX
  return { w, h, wide, edit, used }
}

/** Space of the right panel and the bottom card: none while the screen saver hides them */
const panelPx = (w?: number) => (useView.getState().saver ? 0 : panelSpace(w))
const sheetPart = () => (useView.getState().saver ? 0 : sheetSpace())

const tanHalf = Math.tan((FOV * Math.PI) / 360)
const worldPerPx = (d: number, h: number) => (2 * d * tanHalf) / h

function panelOffset(d: number): [number, number, number] {
  const { h, wide, edit, used } = viewport()
  const wpp = worldPerPx(d, h)
  // +y moves the scene up. On a wide screen by half the build bar's extra height;
  // on a phone above the bottom card in view mode, between the top bar and the build bar in edit mode.
  // With the right panel (ui/panelState.ts) open the scene moves left by half the panel width; centered when closed
  if (wide) return [(panelPx() / 2) * wpp, (-BIAS_PX + used / 2) * wpp, 0]
  // On a narrow screen the scene moves up while the bottom card is open (proportional to the card height), centered when closed
  return [0, (edit ? NARROW_EDIT_UP_PX : Math.min(0.5, sheetPart()) * 0.4 * h) * wpp, 0]
}

function fit(b: ReturnType<typeof bounds>, plan: boolean) {
  const { w, h, wide, used } = viewport()
  const free = wide ? w - panelPx(w) - 24 : w
  const vfree = (h - used) / h
  const bw = b.maxX - b.minX
  const bd = b.maxZ - b.minZ
  if (plan) {
    // KPI cards on top, the room bar at the bottom: a wider vertical margin.
    const dW = (bw * 1.22) / (2 * tanHalf * (free / h))
    const dH = (bd * 1.6) / (2 * tanHalf * vfree)
    return Math.max(dW, dH, 6)
  }
  const span = (bw * 0.78 + bd * 0.63) * 1.08
  const vspan = (bw * 0.45 + bd * 0.62) * 0.75 + 2.4
  return Math.max(span / (2 * tanHalf * (free / h)), (vspan / (2 * tanHalf * vfree)) * 1.25, 7)
}

export const cameraApi = {
  setEnabled: (on: boolean) => {
    if (controls) controls.enabled = on
  },
  /**
   * Mouse mapping (default: rotate):
   * - left drag rotates, pans or (while placing / drawing a room) does nothing, according to `left`;
   * - right and middle drag do the opposite of the user's left button choice (`base`): if left rotates, they pan.
   * Touch: one finger acts like the left button; two fingers zoom and do what one finger does not.
   * ACTION comes from the scene (this file is in the main bundle; keeps three/drei out of it).
   * camera-controls 3: SCREEN_PAN pans in the ground plane (horizontal = sideways, vertical = forward);
   * TRUCK lifts the target instead and does not feel like a map. verticalDragToForward no longer exists.
   */
  mapButtons: (left: LeftDrag | 'none', base: LeftDrag, ACTION: typeof CameraControlsImpl.ACTION) => {
    if (!controls) return
    controls.mouseButtons.left = left === 'none' ? ACTION.NONE : left === 'rotate' ? ACTION.ROTATE : ACTION.SCREEN_PAN
    const other = base === 'rotate' ? ACTION.SCREEN_PAN : ACTION.ROTATE
    controls.mouseButtons.middle = other
    controls.mouseButtons.right = other
    controls.touches.one = left === 'none' ? ACTION.NONE : left === 'rotate' ? ACTION.TOUCH_ROTATE : ACTION.TOUCH_SCREEN_PAN
    // TOUCH_DOLLY_SCREEN_PAN exists at runtime but is missing from the camera-controls 3.1 type definitions.
    // (TOUCH_DOLLY_TRUCK is not used: vertical movement lifts the target off the ground.)
    const dollyPan = ACTION.TOUCH_DOLLY_SCREEN_PAN as unknown as typeof ACTION.TOUCH_DOLLY_ROTATE
    controls.touches.two = base === 'rotate' ? dollyPan : ACTION.TOUCH_DOLLY_ROTATE
  },
  /** Test hook: the camera's target and angles. */
  debug: () => {
    if (!controls) return null
    // Copy the vector from the camera to keep three out of the main bundle.
    const t = controls.getTarget(controls.camera.position.clone())
    return {
      target: [t.x, t.y, t.z],
      azimuth: controls.azimuthAngle,
      polar: controls.polarAngle,
      distance: controls.distance,
      buttons: { left: controls.mouseButtons.left, right: controls.mouseButtons.right },
    }
  },
  /** Walk mode camera (FpsControls registers it on enter and clears it on exit). */
  setFpsCamera: (cam: Camera | null) => {
    fpsCamera = cam
  },
  /**
   * Audio listener (audio/engine.ts): the eye in walk mode; in the bird's eye view a third of the way from the look-at point
   * towards the camera (at least 2.5 m): when zooming in the listener comes down into the room and that room's sounds
   * stand out. The orientation is the camera's.
   */
  pose: () => {
    const fps = useView.getState().fps
    const cam = fps ? fpsCamera : controls?.camera
    if (!cam) return null
    const f = cam.getWorldDirection(cam.position.clone())
    const u = cam.position.clone().set(0, 1, 0).applyQuaternion(cam.quaternion)
    let { x, y, z } = cam.position
    if (!fps && controls) {
      const t = controls.getTarget(cam.position.clone())
      const d = Math.hypot(x - t.x, y - t.y, z - t.z) || 1
      const k = Math.min(d, Math.max(2.5, d * 0.32)) / d
      x = t.x + (x - t.x) * k
      y = t.y + (y - t.y) * k
      z = t.z + (z - t.z) * k
    }
    return { x, y, z, fx: f.x, fy: f.y, fz: f.z, ux: u.x, uy: u.y, uz: u.z }
  },
  /** Test hook: screen position of a world point (the canvas fills the window); from the eye camera in walk mode. */
  project: (x: number, y: number, z: number) => {
    const cam = controls?.camera ?? fpsCamera
    if (!cam) return null
    const v = cam.position.clone().set(x, y, z).project(cam)
    return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight }
  },
  /** Distance from the camera to its look-at point (bird's eye view; automatic roof display) */
  distance: () => controls?.distance ?? null,
  /** When the panel opens, closes or resizes: the framing stays, only the scene's center on screen shifts */
  reoffset: () => {
    if (!controls || useView.getState().fps) return
    void controls.setFocalOffset(...panelOffset(controls.distance), true)
  },
  /** How often the person turned or zoomed the camera with a button, key or trackpad swipe (ui/autoCamera.ts) */
  nudges: () => userInput.nudges,
  /** The same for moving it aside (the arrow keys, WASD, the close-up of an item) */
  pans: () => userInput.pans,
  zoomIn: () => {
    nudge()
    void controls?.dolly(3, true)
  },
  zoomOut: () => {
    nudge()
    void controls?.dolly(-3, true)
  },
  /** Two-finger horizontal swipe on a trackpad: instant rotation in radians. */
  rotateBy: (rad: number) => {
    nudge()
    if (controls) void controls.rotate(rad, 0, true)
  },
  /** Q / E: rotate the camera by degrees. */
  rotate: (deg: number) => {
    nudge()
    if (controls) void controls.rotate((deg * Math.PI) / 180, 0, true)
  },
  /** Panning with the arrow keys: x right, z forward (in the ground plane). */
  pan: (x: number, z: number) => {
    userInput.pans++
    if (!controls) return
    if (x) void controls.truck(x, 0, true)
    if (z) void controls.forward(z, true)
  },

  /**
   * Framing: target, camera position (before the focal offset) and focal offset. `frame` applies it; the flight between
   * homes (scene/HomeFlight.tsx) uses it as the arrival framing.
   */
  framePose: (rooms: Room[], pad = 0) => {
    const b = bounds(rooms)
    const bb = { minX: b.minX - pad, maxX: b.maxX + pad, minZ: b.minZ - pad, maxZ: b.maxZ + pad }
    const plan = useView.getState().plan
    const d = fit(bb, plan)
    const cx = (bb.minX + bb.maxX) / 2
    const cz = (bb.minZ + bb.maxZ) / 2
    const len = Math.hypot(...DIR)
    const position: [number, number, number] = plan ? [cx, d, cz + 0.001] : [cx + (DIR[0] / len) * d, (DIR[1] / len) * d, cz + (DIR[2] / len) * d]
    return { target: [cx, 0, cz] as [number, number, number], position, focal: panelOffset(d) }
  },
  /** Fits the given rooms (or the whole home) into the area not covered by the cards. */
  frame: (rooms: Room[], pad = 0, smooth = true) => {
    if (!controls) return
    const f = cameraApi.framePose(rooms, pad)
    controls.setLookAt(...f.position, ...f.target, smooth)
    controls.setFocalOffset(...f.focal, smooth)
  },

  /** Where the camera looks right now: target, angles and distance (`end`: the target it is moving to) */
  view: (end = false) => {
    if (!controls) return null
    const t = controls.getTarget(controls.camera.position.clone(), end)
    return { x: t.x, y: t.y, z: t.z, azimuth: controls.azimuthAngle, polar: controls.polarAngle, distance: controls.distance }
  },
  /**
   * The automatic camera's only way to move (ui/autoCamera.ts, the routine tour through scene/follow.ts): one step of `dt`
   * seconds from where the camera is toward `goal`, speeding up and slowing down smoothly with limited speeds. The goal may
   * move or change at any time: the motion goes on from the current pose and speed, so nothing jumps. Returns whether it is
   * about there. `free`: the person turns or zooms the camera, only its target follows.
   */
  steer: (goal: CameraGoal, dt: number, ease: CameraEase = {}) => {
    if (!controls || useView.getState().plan) return false
    cameraApi.beginSteer()
    const { h, wide } = viewport()
    const s = rig.at
    // a slow frame must not make the camera skip ahead
    const step = ease.cut ? 0 : Math.min(MAX_STEP, dt)
    if (ease.free) {
      s.azimuth = controls.azimuthAngle
      s.polar = controls.polarAngle
      s.zoom = Math.log(controls.distance)
      rig.speed.azimuth = rig.speed.polar = rig.speed.zoom = 0
    }
    const { time = 0.9, turnTime = time, turnSpeed = 0.8 } = ease
    const before = { ...s }
    const to = { ...goal, azimuth: s.azimuth + Math.atan2(Math.sin(goal.azimuth - s.azimuth), Math.cos(goal.azimuth - s.azimuth)), polar: Math.min(1.25, Math.max(0.25, goal.polar)), zoom: Math.log(Math.max(1, goal.distance)) }
    const ease1 = (k: keyof Rig, target: number, tau: number, max: number) => {
      if (ease.cut) {
        s[k] = target
        rig.speed[k] = 0
      } else if (step > 0) [s[k], rig.speed[k]] = damp(s[k], target, rig.speed[k], tau, max, step)
    }
    if (!ease.free) {
      ease1('azimuth', to.azimuth, turnTime, turnSpeed)
      ease1('polar', to.polar, turnTime, 0.5)
      ease1('zoom', to.zoom, time, 1.1)
    }
    const d = Math.exp(s.zoom)
    // the three directions share the speed limit, so the target goes straight
    const far = Math.hypot(to.x - s.x, to.y - s.y, to.z - s.z)
    const max = Math.max(5, d * 0.5)
    for (const k of ['x', 'y', 'z'] as const) ease1(k, to[k], time, far > 1e-6 ? Math.max(0.05, (max * Math.abs(to[k] - s[k])) / far) : max)
    const wpp = worldPerPx(d, h)
    const f = panelOffset(d)
    ease1('sideways', f[0] / wpp - (wide ? (goal.leftPx ?? 0) / 2 : 0), 0.5, Infinity)
    ease1('upward', f[1] / wpp, 0.5, Infinity)
    if (ease.free) void controls.moveTo(s.x, s.y, s.z, false)
    else {
      const flat = Math.sin(s.polar) * d
      void controls.setLookAt(s.x + Math.sin(s.azimuth) * flat, s.y + Math.cos(s.polar) * d, s.z + Math.cos(s.azimuth) * flat, s.x, s.y, s.z, false)
    }
    void controls.setFocalOffset(s.sideways * wpp, s.upward * wpp, 0, false)
    if (ease.cut || (Object.keys(s) as (keyof Rig)[]).some((k) => Math.abs(s[k] - before[k]) > 1e-5)) kick()
    return far < 0.15 + d * 0.03 && Math.abs(to.azimuth - s.azimuth) < 0.1 && Math.abs(to.polar - s.polar) < 0.08 && Math.abs(to.zoom - s.zoom) < 0.08
  },
  /** The automatic camera takes the camera over, from its pose right now (nothing happens when it already has it) */
  beginSteer: () => {
    if (!controls || rig.active) return
    const v = cameraApi.view()
    if (!v) return
    const f = controls.getFocalOffset(controls.camera.position.clone(), false)
    const wpp = worldPerPx(v.distance, viewport().h)
    rig.at = { x: v.x, y: v.y, z: v.z, azimuth: v.azimuth, polar: v.polar, zoom: Math.log(v.distance), sideways: f.x / wpp, upward: f.y / wpp }
    rig.speed = { ...STILL }
    rig.active = true
    rig.floor = floorOf(useLayout.getState())
  },
  /** The camera is the person's again, where it is */
  endSteer: () => void (rig.active = false),
  /** The target the automatic camera has set */
  steered: () => (rig.active ? rig.at : null),
  /** Whether the automatic camera has the camera (CameraRig then leaves it alone on floor changes and window resizes) */
  steering: () => rig.active,
  /** Sideways focal offset (m along the camera's right vector) at a distance, with a panel `leftPx` wide on the left */
  sideShift: (d: number, leftPx: number) => {
    const { h, wide } = viewport()
    return panelOffset(d)[0] - (wide ? (leftPx / 2) * worldPerPx(d, h) : 0)
  },
  /** Whether the person is moving the camera (or just did: the motion is still settling) */
  userMoving: () => userInput.dragging || performance.now() - userInput.at < INPUT_SETTLE,
  /** Whether a drag is moving the camera right now (the wheel does not count) */
  dragging: () => userInput.dragging,
  /** Close-up of an item (or, nearer, of a person: the routine tour). */
  focusPoint: (x: number, y: number, z: number, d = 9) => {
    userInput.pans++
    cameraApi.endSteer()
    if (!controls || useView.getState().plan) return
    const len = Math.hypot(...DIR)
    controls.setLookAt(x + (DIR[0] / len) * d, y + (DIR[1] / len) * d, z + (DIR[2] / len) * d, x, y, z, true)
    controls.setFocalOffset(...panelOffset(d), true)
  },
}

/** Whether a flight between homes is running (written by scene/HomeFlight.tsx): meanwhile CameraRig does not apply framing requests */
export const homeFlight = { active: false }

/** Test hook (window.__homescape.homeFlight) */
export const flightDebug = {
  stage: 'idle' as 'idle' | 'out' | 'cruise' | 'in',
  runs: 0,
  last: null as null | {
    homeBefore: string
    homeAfter: string
    startD: number
    peakD: number
    endD: number
    /** Whether the old home at the switch and the new home in the first frame were in frame (with the real camera's frustum) */
    oldInView: boolean
    newInView: boolean
    switchMs: number
    totalMs: number
    dir: number
  },
}

/**
 * Whether the active floor's roof is down (written by scene/Roofs.tsx; kept in this three-free file so the UI bundle does
 * not pull in three): while it is down, exterior walls facing the camera are not cut (RoomMesh > Wall)
 */
export const roofView = { covered: false, alpha: {} as Record<string, number> }

/**
 * Removes the roof completely / brings it back (roof button in the right tool column and T): from Hidden to Auto (down
 * from afar, lifts on approach), otherwise to Hidden. "Always" is in the floor menu.
 */
export function toggleRoof() {
  const v = useView.getState()
  v.setRoof(v.roof === 'off' ? 'auto' : 'off')
  return v.roof !== 'off'
}
