import { Box, BrickWall, ChevronDown, CircleHelp, Hand, House, Map, Minus, MonitorPlay, PanelRightClose, PanelRightOpen, Plus, Rotate3d, RotateCcw, RotateCw, ScanEye, Tag, Users, Warehouse, X } from 'lucide-react'
import { useState } from 'react'
import { cameraApi, isRevealing, type PersonOutfit, type StreetKinds, toggleRoof, useView } from '@/scene/camera'
import { usePeoplePlan } from '@/scene/People'
import { t, tn } from '@/i18n'
import { useLayout } from '@/model/layoutStore'
import { usePanel } from './panelState'
import { SaverCard } from './SaverCard'

// Key names (Q, F, Esc, ...) stay untranslated
const KEYS: [string, string][] = [
  [t('Left click + drag'), t('Rotate (the hand button above switches it to pan)')],
  [t('Right or middle click + drag'), t('Pan')],
  [t('Space + drag'), t('Pan (even over an item)')],
  [t('⌥ or ⇧ + left drag'), t('Rotate (in hand mode)')],
  [t('Trackpad: two fingers sideways'), t('Rotate')],
  [t('Wheel / pinch'), t('Zoom (toward the cursor)')],
  [t('WASD / arrow keys'), t('Pan (faster with ⇧)')],
  ['Q / E', t('Rotate 45°')],
  ['+ / -', t('Zoom in / out')],
  [t('Double click'), t('Focus on a room or item')],
  ['F', t('Focus on the selected room or the home')],
  ['Esc', t('Leave placement, the tool or the selection')],
]

const EDIT_KEYS: [string, string][] = [
  [t('Drag a card from the bottom bar'), t('Place it (green fits, red does not)')],
  [t('Click a card, then the scene'), t('Click to place; several in a row with ⇧')],
  [t('Right click'), t('Cancel placement')],
  [t('Drag an item'), t('Move it (wall items stick to the wall)')],
  [t('Select a room, then drag'), t('Move the room with its contents')],
  [t('Arrow keys'), t('Nudge the selected item 5 cm (25 cm with ⇧); a wall item moves ← → along the wall, ↑ ↓ up / down')],
  ['R / ⇧R', t('Rotate 90° (the placement ghost or the selection)')],
  ['Page Up / Page Down', t('Move the selected wall item 5 cm up / down (25 cm with ⇧); you can also drag the arrow next to it')],
  ['Delete', t('Delete (a selected room goes with its contents)')],
  [t('Area select tool + drag'), t('Select the rooms and items in the area; Delete removes them all')],
  ['⌘Z / ⇧⌘Z', t('Undo / redo')],
]

function Help({ onClose }: { onClose: () => void }) {
  return (
    <div className="glass absolute right-[52px] top-0 w-[300px] rounded-2xl p-4">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-[13px] font-semibold">{t('Controls')}</p>
        <button type="button" onClick={onClose} className="grid size-7 place-items-center rounded-lg text-ink-3 hover:bg-surface-2" title={t('Close')}>
          <X size={15} />
        </button>
      </div>
      {[
        [t('Navigation'), KEYS],
        [t('In edit mode'), EDIT_KEYS],
      ].map(([title, rows]) => (
        <div key={title as string} className="mb-2.5 last:mb-0">
          <p className="mb-1 font-mono text-[10px] font-medium uppercase tracking-wider text-ink-3">{title as string}</p>
          <dl className="grid gap-1">
            {(rows as [string, string][]).map(([k, v]) => (
              <div key={k} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-2 text-[12px]">
                <dt className="font-semibold text-ink">{k}</dt>
                <dd className="m-0 text-ink-2">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  )
}

const MODE_LABEL = { home: t('At home'), sleep: t('Asleep'), away: t('Out') } as const

/** Kinds of street life that turn on and off separately (scene/StreetLife.tsx) */
/** Outfits a household member can wear (People panel) */
const OUTFITS: [PersonOutfit, string, string][] = [
  ['casual', t('Casual'), t('Casual')],
  ['gown', t('Gown'), t('Gothic gown')],
  ['suit', t('Suit'), t('Pinstripe suit')],
]
/** The realistic woman's outfits (she also takes a shower or a bath while the shower runs) */
const WOMAN: [PersonOutfit, string, string][] = [
  ['w-crop', t('Crop top'), t('Woman: crop top and jeans')],
  ['w-hoodie', t('Hoodie'), t('Woman: hoodie and sweatpants')],
  ['w-gown', t('Gown'), t('Woman: gothic gown')],
  ['w-sundress', t('Sundress'), t('Woman: green linen sundress')],
  ['w-henley', t('Tank'), t('Woman: henley tank and floral shorts')],
  ['w-lbd', t('Black dress'), t('Woman: little black dress')],
  ['w-houndstooth', t('Houndstooth'), t('Woman: shirt and houndstooth corset skirt')],
  ['w-knit', t('Knit'), t('Woman: off the shoulder knit and pinstripe trousers')],
  ['w-redCorset', t('Red corset'), t('Woman: red lace corset and ripped jeans')],
  ['w-faire', t('Faire'), t('Woman: peasant blouse, lace corset and tiered skirt')],
  ['w-cottonCorset', t('Peplum'), t('Woman: white corset top with a peplum and jeans')],
  ['w-bustier', t('Bustier'), t('Woman: white bustier and beige trousers')],
  ['w-underbust', t('Underbust'), t('Woman: tube top, red underbust corset and black trousers')],
  ['w-reindeer', t('Reindeer'), t('Woman: reindeer Christmas sweater and gold glitter pajama pants')],
  ['w-romper', t('Romper'), t('Woman: paisley romper with a tie belt and balloon sleeves')],
  ['w-paisleyHalter', t('Paisley halter'), t('Woman: pink paisley halter mini dress with a ruffled skirt')],
  ['w-offShoulder', t('Off shoulder'), t('Woman: off-shoulder striped shirt and denim mini skirt')],
  ['w-bohoSet', t('Boho set'), t('Woman: white boho crop top and embroidered maxi skirt')],
  ['w-camiShorts', t('Cami and shorts'), t('Woman: embroidered white cami and denim shorts')],
  ['w-tennisDress', t('Tennis dress'), t('Woman: black V neck tennis dress with white piping')],
  ['w-yogaBlue', t('Yoga set'), t('Woman: slate blue sports bra and leggings')],
  ['w-laceUp', t('Laced workout set'), t('Woman: navy laced crop top and laced leggings')],
  ['w-ribTank', t('Ribbed tank'), t('Woman: cream ribbed button tank and light jeans')],
  ['w-laceBlouse', t('Lace blouse'), t('Woman: black lace button blouse and dark jeans')],
  ['w-motoJacket', t('Moto jacket'), t('Woman: cropped black leather moto jacket, white crop tank and black jeans')],
  ['w-brownJacket', t('Leather jacket and white skirt'), t('Woman: cropped brown leather jacket, full white midi skirt and gold wedges')],
  ['w-bodycon', t('Bodycon dress'), t('Woman: cream long sleeve bodycon dress with a mandarin collar')],
  ['w-denimDress', t('Denim dress'), t('Woman: gray acid wash denim mini dress with a zip front and white sneakers')],
  ['w-tommie', t('Denim corset'), t('Woman: indigo denim halter corset with mustard corduroy and low rise jeans')],
  ['w-bustierJumpsuit', t('Bustier jumpsuit'), t('Woman: burgundy bustier jumpsuit with a gold buckle belt and wide legs')],
  ['w-mangoDress', t('Mango sundress'), t('Woman: butter yellow halter mini dress with blue mangoes')],
  ['w-vestSuit', t('Butter vest suit'), t('Woman: butter yellow V neck vest with wide trousers and gold buttons')],
  ['w-tropicalDress', t('Tropical sundress'), t('Woman: ivory square neck midi sundress with a blue tropical print and a ruffle hem')],
  ['w-roseGown', t('Rose corset gown'), t('Woman: black strapless corset with ivory rosettes over a floor length ivory pleated skirt')],
  ['w-blueBallGown', t('Blue ball gown'), t('Woman: strapless royal blue ball gown with golden roses on the bodice')],
  ['w-fairyGown', t('Fairy ball gown'), t('Woman: sky blue ball gown with golden roses on a golden vine, a tiara and fairy wings')],
  ['w-lehenga', t('Wedding lehenga'), t('Woman: red bridal lehenga with gold zari embroidery and a green border, an emerald dupatta over both shoulders, jhumkas, a choker and bangles')],
  ['w-lehengaGold', t('Ivory wedding lehenga'), t('Woman: ivory lehenga with gold embroidery and gold hem bands, a sheer veil, a layered gold necklace and gold bangles')],
  ['w-khakiJacket', t('Khaki jacket and jeans'), t('Woman: open khaki cotton jacket over a black camisole, dark straight jeans and gold hoops')],
  ['w-scoopTee', t('Jeans and black top'), t('Woman: black scoop neck top with three quarter sleeves, stone washed wide leg jeans, silver flip flops and gold hoops')],
  ['w-kurta', t('Polka dot kurta'), t('Woman: turquoise polka dot kurta with side slits and a bandhani border, maroon leggings and a maroon dupatta')],
  ['w-paisleyKurta', t('Black and white kurta'), t('Woman: black anarkali kurta in a white paisley print with a striped fringed scarf, black leggings, white slides and a silver watch')],
  ['w-summerDress', t('Summer dress'), t('Woman: babydoll dress with an empire bodice and a black flower print flare, a taupe skort, a teal block print shawl and a silver watch')],
  ['w-whiteWrap', t('White wrap dress'), t('Woman: sleeveless cream wrap dress with a full skirt, a striped shawl over the shoulders and gold hoops')],
  ['w-beachCoverup', t('Beach cover-up'), t('Woman: satin halter beach cover-up with a deep V, a brown center panel and paisley sides, a handkerchief hem, barefoot')],
  ['w-boPeep', t('Bo Peep costume'), t('Woman: shepherdess costume: pink top, white laced vest with a blue stomacher, a full pink satin skirt and a bow at the throat')],
  ['w-blueKurta', t('Blue embroidered kurta'), t('Woman: cobalt kurta with kantha star embroidery, a piped button placket, violet leggings, a sheer ombre scarf and a gold watch')],
  ['w-floralHalter', t('Floral halter dress'), t('Woman: white voile halter sundress with a watercolor floral border, a drawstring under the bust and a fine gold chain')],
  ['w-tieredMaxi', t('Tiered maxi dress'), t('Woman: marigold tiered maxi with a daisy trimmed V neck, a sash bow, dreamcatcher earrings and gold platform flip flops')],
  ['w-genie', t('Genie costume'), t('Woman: red ric rac trimmed bolero, a pink bandeau, pink harem pants with a red V yoke, a pillbox hat with a sheer chiffon scarf and gold coin cuffs')],
  ['w-princess', t('Arabian princess costume'), t('Woman: shiny teal bandeau, a gold trimmed bolero, harem pants, a gold collar and cuffs')],
  ['w-laceTeeMaxi', t('Lace top and maxi skirt'), t('Woman: ivory tee with crochet lace on the shoulders and a tribal print jersey maxi skirt')],
  ['w-medallionTop', t('Patterned top and jeans'), t('Woman: lavender suzani medallion knit top, wide jeans and silver leaf earrings')],
  ['w-silkSkirt', t('Satin top and silk skirt'), t('Woman: champagne satin blouse and a floor length plum brocade skirt')],
  ['w-blueTank', t('Blue top and high waist slacks'), t('Woman: sky blue rib tank and cream high waisted slacks')],
  ['w-bikini', t('Polka dot bikini'), t('Woman: coral polka dot triangle bikini with halter ties and a tie side bottom')],
  ['w-strapless', t('Striped bandeau bikini'), t('Woman: navy and white striped strapless bandeau with a twist front and a mid rise bottom')],
  ['w-knitBikini', t('Crochet bikini'), t('Woman: cream crochet triangle bikini with blush scalloped edges and tie sides')],
  ['w-swimSet', t('Rash guard swim set'), t('Woman: teal long sleeve rash guard and navy swim shorts')],
  ['w-stripeTop', t('Striped lace top'), t('Woman: cropped multicolor striped rib knit with brown lace trim, a drawstring tie and blue jeans')],
  ['w-satinLace', t('Satin and lace set'), t('Woman: black satin long sleeve peplum blouse and mermaid maxi skirt edged in white lace')],
]

const outfitOf = (o: PersonOutfit) => [...OUTFITS, ...WOMAN].find(([k]) => k === o) ?? OUTFITS[0]

const STREET_ROWS: [keyof StreetKinds, string][] = [
  ['cars', t('Passing cars')],
  ['walkers', t('Pedestrians and dog walkers')],
  ['kids', t('Children at the playground')],
]

/**
 * People in the home (scene/People.tsx, model/people.ts): show / hide, household size (people at home when there is no
 * motion) and the current state: mode, how many people, rooms with motion.
 */
function PeoplePanel({ onClose }: { onClose: () => void }) {
  const show = useView((s) => s.people)
  const setShow = useView((s) => s.setPeople)
  const follow = useView((s) => s.follow)
  const residents = useView((s) => s.residents)
  const setResidents = useView((s) => s.setResidents)
  const outfits = useView((s) => s.outfits)
  const setOutfit = useView((s) => s.setOutfit)
  const family = useView((s) => s.family)
  const street = useView((s) => s.street)
  const setStreet = useView((s) => s.setStreet)
  const { plan, level } = usePeoplePlan()
  // whose outfit list is open (one at a time; closed at first, the list is long)
  const [picking, setPicking] = useState<number | null>(null)
  const nameOf = (id: string) => level?.rooms.find((r) => r.id === id)?.name
  const names = (plan?.active ?? []).map((id) => nameOf(id) && (plan?.desk.includes(id) ? t('{room} (at the computer)', { room: nameOf(id)! }) : plan?.sink === id ? t('{room} (washing dishes)', { room: nameOf(id)! }) : nameOf(id))).filter(Boolean)
  const litNames = (plan?.lit ?? []).map(nameOf).filter(Boolean)
  const seg = (on: boolean) => `min-h-9 flex-1 rounded-lg text-[12.5px] font-semibold ${on ? 'bg-brand text-white' : 'bg-surface-2 text-ink-2 hover:text-ink'}`
  return (
    <div className="glass absolute right-[52px] top-0 grid max-h-[calc(100dvh-170px)] w-[280px] gap-3 overflow-y-auto rounded-2xl p-4" id="people-panel">
      <div className="flex items-center justify-between">
        <p className="text-[13px] font-semibold">{t('People')}</p>
        <button type="button" onClick={onClose} className="grid size-7 place-items-center rounded-lg text-ink-3 hover:bg-surface-2" title={t('Close')}>
          <X size={15} />
        </button>
      </div>
      <div className="flex gap-1.5">
        <button type="button" className={seg(show)} onClick={() => setShow(true)}>
          {t('Show')}
        </button>
        <button type="button" className={seg(!show)} onClick={() => setShow(false)}>
          {t('Hide')}
        </button>
      </div>
      <label className="flex min-h-8 cursor-pointer items-center gap-2 text-[12.5px] text-ink-2" title={t('Keep the camera on her (or person 1) as she moves, also across floors')}>
        <input type="checkbox" id="people-follow" checked={follow} onChange={(e) => useView.getState().setFollow(e.target.checked)} className="size-4 accent-[var(--color-brand,#3346c4)]" />
        {t('Follow')}
      </label>
      <div className="grid gap-1.5">
        <span className="text-[12px] font-semibold text-ink-2">{t('Household')}</span>
        <div className="flex gap-1.5">
          {[1, 2, 3, 4].map((n) => (
            <button key={n} type="button" className={seg(residents === n)} onClick={() => setResidents(n)}>
              {n}
            </button>
          ))}
        </div>
      </div>
      <div className="grid gap-1.5" id="people-outfits">
        <span className="text-[12px] font-semibold text-ink-2">{t('Outfits')}</span>
        <div className="flex items-center justify-between gap-3">
          <span className={`text-[12.5px] ${family ? 'text-ink' : 'text-ink-3'}`}>{t('Family friendly')}</span>
          <button
            type="button"
            id="family-toggle"
            role="switch"
            aria-checked={family}
            aria-label={t('Family friendly')}
            title={t('Family friendly: no revealing outfits, and changing clothes happens behind a pixelated block')}
            onClick={() => useView.getState().setFamily(!family)}
            className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${family ? 'bg-brand' : 'bg-line'}`}
          >
            <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-[left] ${family ? 'left-[18px]' : 'left-0.5'}`} />
          </button>
        </div>
        {family && <p className="text-[11px] leading-relaxed text-ink-3">{t('Revealing outfits are unavailable while family friendly is on.')}</p>}
        {Array.from({ length: residents }, (_, i) => (
          <div key={i} className="grid gap-1">
            <button
              type="button"
              id={`outfit-open-${i}`}
              aria-expanded={picking === i}
              title={outfitOf(outfits[i])[2]}
              className="flex min-h-9 items-center gap-2 rounded-lg bg-surface-2 px-3 text-[12.5px] text-ink-2 hover:text-ink"
              onClick={() => setPicking(picking === i ? null : i)}
            >
              <span className="shrink-0 text-ink-3">{t('Person {n}', { n: i + 1 })}</span>
              <span className="min-w-0 flex-1 truncate text-right font-semibold">{outfitOf(outfits[i])[1]}</span>
              <ChevronDown size={14} className={`shrink-0 transition-transform ${picking === i ? 'rotate-180' : ''}`} />
            </button>
            {picking === i && (
              <div className="grid max-h-60 gap-1.5 overflow-y-auto pr-1">
                <div className="flex gap-1.5">
                  {OUTFITS.map(([k, label, full]) => (
                    <button key={k} type="button" id={`outfit-${i}-${k}`} title={full} className={`${seg(outfits[i] === k)} truncate px-1`} onClick={() => setOutfit(i, k)}>
                      {label}
                    </button>
                  ))}
                </div>
                <span className="truncate text-[11px] text-ink-3">{t('Realistic woman')}</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {WOMAN.map(([k, label, full]) => {
                    const off = family && isRevealing(k)
                    return (
                      <button
                        key={k}
                        type="button"
                        id={`outfit-${i}-${k}`}
                        title={off ? t('{outfit} (unavailable in family friendly mode)', { outfit: full }) : full}
                        disabled={off}
                        className={`${seg(outfits[i] === k)} truncate px-1 ${off ? 'cursor-not-allowed opacity-35' : ''}`}
                        onClick={() => setOutfit(i, k)}
                      >
                        {label}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
      {plan && (
        <p className="rounded-xl bg-surface-2 px-3 py-2 text-[12px] leading-relaxed text-ink-2" id="people-status">
          <b className="text-ink">{MODE_LABEL[plan.mode]}</b> · {tn(plan.count, '{count} person', '{count} people')}
          {' · '}
          {names.length ? t('activity: {rooms}', { rooms: names.join(', ') }) : t('no activity right now')}
          {litNames.length ? ` · ${t('lights on: {rooms}', { rooms: litNames.join(', ') })}` : ''}
        </p>
      )}
      <details className="text-[11px] leading-relaxed text-ink-3">
        <summary className="cursor-pointer text-[12px] text-ink-2">{t('How it works')}</summary>
        {t(
          'With the alarm set to Away everyone is out; set to Night (or with no motion between 23:00 and 07:00) everyone is in bed. Someone is in every room with motion or a light just turned on (20 min) and leaves when the light goes off. Someone sits at a computer that is on (Ping). With activity in more rooms than people, the newest rooms come first. Shown in view mode.',
        )}
        <span className="mt-2 block">
          {t(
            'On a plan with a road a car passes now and then; pedestrians and people walking a dog on a leash use the sidewalk; children play at the playground during the day. Less at night, no children in the rain. What you turn off disappears at once.',
          )}
        </span>
      </details>
      <div className="grid gap-2 border-t border-line pt-3" id="street-panel">
        <span className="text-[12px] font-semibold text-ink-2">{t('Outside')}</span>
        {STREET_ROWS.map(([k, label]) => (
          <div key={k} className="flex items-center justify-between gap-3">
            <span className={`text-[12.5px] ${street[k] ? 'text-ink' : 'text-ink-3'}`}>{label}</span>
            <button
              type="button"
              id={`street-${k}`}
              role="switch"
              aria-checked={street[k]}
              aria-label={label}
              onClick={() => setStreet(k, !street[k])}
              className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${street[k] ? 'bg-brand' : 'bg-line'}`}
            >
              <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-[left] ${street[k] ? 'left-[18px]' : 'left-0.5'}`} />
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}

export default function MapControls() {
  const plan = useView((s) => s.plan)
  const setPlan = useView((s) => s.setPlan)
  const request = useView((s) => s.request)
  const [help, setHelp] = useState(false)
  const [people, setPeople] = useState(false)
  const [saver, setSaver] = useState(false)
  const view = useLayout((s) => s.mode === 'view')
  const leftDrag = useView((s) => s.leftDrag)
  const innerWalls = useView((s) => s.innerWalls)
  const roof = useView((s) => s.roof)
  const labels = useView((s) => s.labels)
  const autoCamera = useView((s) => s.autoCamera)
  const setInnerWalls = useView((s) => s.setInnerWalls)
  const setLeftDrag = useView((s) => s.setLeftDrag)
  const panelOpen = usePanel((s) => s.open)
  const btn = 'grid size-9 place-items-center text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink'
  const seg = (on: boolean) => `grid size-9 place-items-center transition-colors ${on ? 'bg-brand text-white' : 'text-ink-2 hover:bg-surface-2 hover:text-ink'}`
  return (
    // Left of the right panel; moves with it when the panel closes or narrows (ui/panelState.ts, --panel)
    <div className="pointer-events-auto absolute right-4 top-4 z-30 hidden transition-[right] duration-200 ease-out lg:right-(--panel) lg:block">
      {/* Two columns on short screens (so it does not end up behind the bottom bar) */}
      <div className="glass flex flex-col overflow-hidden rounded-xl [@media(max-height:820px)]:grid [@media(max-height:820px)]:grid-cols-2">
        {/* Close / open the right panel (P) */}
        <button
          type="button"
          id="panel-toggle"
          className={`${btn} ${panelOpen ? '' : 'text-brand'}`}
          onClick={() => usePanel.getState().toggle()}
          title={panelOpen ? t('Close the right panel (P); drag its edge to make it narrower or wider') : t('Open the right panel (P)')}
          aria-pressed={panelOpen}
        >
          {panelOpen ? <PanelRightClose size={16} /> : <PanelRightOpen size={16} />}
        </button>
        <div className="mx-2 h-px bg-line [@media(max-height:820px)]:hidden" />
        {/* What a left drag does: pan or rotate (remembered) */}
        <button type="button" className={seg(leftDrag === 'rotate')} onClick={() => setLeftDrag('rotate')} title={t('Left drag: rotate (to pan, drag with the right button or with Space held)')} aria-pressed={leftDrag === 'rotate'}>
          <Rotate3d size={16} />
        </button>
        <button type="button" className={seg(leftDrag === 'pan')} onClick={() => setLeftDrag('pan')} title={t('Left drag: pan (to rotate, use the right button or ⌥ / ⇧)')} aria-pressed={leftDrag === 'pan'}>
          <Hand size={16} />
        </button>
        <div className="mx-2 h-px bg-line [@media(max-height:820px)]:hidden" />
        <button type="button" className={btn} onClick={cameraApi.zoomIn} title={t('Zoom in (+)')}>
          <Plus size={17} />
        </button>
        <button type="button" className={btn} onClick={cameraApi.zoomOut} title={t('Zoom out (-)')}>
          <Minus size={17} />
        </button>
        <button type="button" className={btn} onClick={() => cameraApi.rotate(45)} title={t('Rotate left (Q)')}>
          <RotateCcw size={16} />
        </button>
        <button type="button" className={btn} onClick={() => cameraApi.rotate(-45)} title={t('Rotate right (E)')}>
          <RotateCw size={16} />
        </button>
        <div className="mx-2 h-px bg-line [@media(max-height:820px)]:hidden" />
        <button type="button" className={`${btn} ${plan ? 'text-brand' : ''}`} onClick={() => setPlan(!plan)} title={plan ? t('3D view') : t("Plan view (bird's-eye)")}>
          {plan ? <Box size={16} /> : <Map size={16} />}
        </button>
        <button
          type="button"
          className={`${btn} ${innerWalls === 'low' ? 'text-brand' : ''}`}
          onClick={() => setInnerWalls(innerWalls === 'full' ? 'low' : 'full')}
          title={innerWalls === 'full' ? t('Inner walls at full height (they hide what is behind). Click: low, like a sketch') : t('Inner walls low (sketch). Click: full height')}
          aria-pressed={innerWalls === 'low'}
        >
          <BrickWall size={16} />
        </button>
        <button type="button" className={btn} onClick={() => request({ kind: 'house' })} title={t('Whole home (F)')}>
          <House size={16} />
        </button>
        {/* Roof: hide / show with one click (scene/roof.ts > toggleRoof); Automatic is in the floor menu */}
        <button
          type="button"
          id="roof-toggle"
          className={`${btn} ${roof === 'off' ? 'text-ink-3' : 'text-brand'}`}
          onClick={() => toggleRoof()}
          title={roof === 'off' ? t('Roof removed. Click to bring it back (visible from afar, lifts as you come closer) (T)') : t('Remove the roof completely (T)')}
          aria-pressed={roof !== 'off'}
        >
          <Warehouse size={16} />
        </button>
        {/* Room names in view mode (remembered); edit mode always shows them */}
        <button
          type="button"
          id="labels-toggle"
          className={`${btn} ${labels ? 'text-brand' : 'text-ink-3'}`}
          onClick={() => useView.getState().setLabels(!labels)}
          title={labels ? t('Room names are shown. Click to hide them (edit mode always shows them)') : t('Room names are hidden. Click to show them')}
          aria-pressed={labels}
        >
          <Tag size={16} />
        </button>
        {/* Auto camera (ui/autoCamera.ts): flies to whatever changes (remembered) */}
        <button
          type="button"
          id="auto-camera-toggle"
          className={`${btn} ${autoCamera ? 'text-brand' : 'text-ink-3'}`}
          onClick={() => useView.getState().setAutoCamera(!autoCamera)}
          title={autoCamera ? t('Auto camera is on: the view moves to whatever changes. Click to turn it off') : t('Auto camera: move the view to whatever changes (lights, doors, water, vacuum...)')}
          aria-pressed={autoCamera}
        >
          <ScanEye size={16} />
        </button>
        {/* Screen saver (ui/screenSaver.ts): start and settings */}
        {view && (
          <button type="button" id="saver-toggle" className={`${btn} ${saver ? 'text-brand' : ''}`} onClick={() => (setSaver((v) => !v), setPeople(false), setHelp(false))} title={t('Screen saver')} aria-pressed={saver}>
            <MonitorPlay size={16} />
          </button>
        )}
        <div className="mx-2 h-px bg-line [@media(max-height:820px)]:hidden" />
        <button type="button" className={`${btn} ${people ? 'text-brand' : ''}`} onClick={() => (setPeople((v) => !v), setHelp(false), setSaver(false))} title={t('People: at home and outside (cars, pedestrians)')} aria-pressed={people}>
          <Users size={16} />
        </button>
        <button type="button" className={`${btn} ${help ? 'text-brand' : ''}`} onClick={() => (setHelp((h) => !h), setPeople(false), setSaver(false))} title={t('Controls and shortcuts')}>
          <CircleHelp size={16} />
        </button>
      </div>
      {help && <Help onClose={() => setHelp(false)} />}
      {people && <PeoplePanel onClose={() => setPeople(false)} />}
      {saver && view && (
        <div className="glass absolute right-[52px] top-0 grid max-h-[calc(100dvh-170px)] w-[280px] gap-3 overflow-y-auto rounded-2xl p-4 [@media(max-height:820px)]:right-[88px]" id="saver-panel">
          <div className="flex items-center justify-between">
            <p className="text-[13px] font-semibold">{t('Screen saver')}</p>
            <button type="button" onClick={() => setSaver(false)} className="grid size-7 place-items-center rounded-lg text-ink-3 hover:bg-surface-2" title={t('Close')}>
              <X size={15} />
            </button>
          </div>
          <SaverCard onStart={() => setSaver(false)} />
        </div>
      )}
    </div>
  )
}
