import { useEffect, useRef, useState } from 'react'
import { RADAR_SKILLS, standing } from '../analytics/compare'
import type { Road } from '../analytics/road'
import type { SkillProfile } from '../analytics/weaknesses'
import { PLATFORM_LABEL } from '../lib/format'
import { SKILL } from '../lib/skills'
import type { Game } from '../types/game'
import { Card } from './ui'

const W = 1200
const H = 630
const BRAND = '#00d58c'
const FONT = '-apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'

interface CardData {
  username: string
  line: string
  them: string
  /** Standing per radar skill, −1…1, or null without enough data. */
  skills: { name: string; value: number | null }[]
  best: string | null
  worst: string | null
  road: string | null
}

function cardData(games: Game[], profile: SkillProfile, them: string, road: Road | null, targetRating: number): CardData {
  const g = games[0]
  const byId = new Map(profile.categories.map((c) => [c.id, c]))
  const skills = RADAR_SKILLS.map((id) => ({ name: SKILL[id].name, value: standing(byId.get(id)) }))
  const ranked = skills.filter((s) => s.value !== null).sort((a, b) => b.value! - a.value!)
  const mistakes = road && road.total.points > 0 ? Math.round(road.total.points / 5) * 5 : null
  return {
    username: usernameOf(games),
    line: `${PLATFORM_LABEL[g.platform]} ${g.timeClass} · rated ${g.ratingAfter} · ${profile.games} games analysed`,
    them,
    skills,
    best: ranked[0] && ranked[0].value! > 0.05 ? ranked[0].name : null,
    worst: ranked.at(-1) && ranked.at(-1)!.value! < -0.05 ? ranked.at(-1)!.name : null,
    road: mistakes !== null ? `Path to ${targetRating}: about ${mistakes} points are in my mistakes` : null,
  }
}

/** The username as the dashboard shows it (from the URL, which keeps the player's own spelling). */
function usernameOf(games: Game[]): string {
  const parts = location.pathname.split('/')
  return decodeURIComponent(parts[2] ?? '') || games[0].id
}

function draw(ctx: CanvasRenderingContext2D, d: CardData, logo: HTMLImageElement | null) {
  ctx.fillStyle = '#09090b'
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = '#18181b'
  roundRect(ctx, 32, 32, W - 64, H - 64, 28)
  ctx.fill()
  ctx.strokeStyle = '#27272a'
  ctx.lineWidth = 2
  ctx.stroke()

  // Brand
  let x = 80
  if (logo) {
    const h = 44
    const w = (logo.width / logo.height) * h || h
    ctx.drawImage(logo, x, 78, w, h)
    x += w + 12
  }
  ctx.font = `700 34px ${FONT}`
  ctx.fillStyle = '#f4f4f5'
  ctx.textBaseline = 'middle'
  ctx.fillText('Boost', x, 102)
  ctx.fillStyle = BRAND
  ctx.fillText('Elo', x + ctx.measureText('Boost').width, 102)

  // Player
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = '#f4f4f5'
  ctx.font = `700 54px ${FONT}`
  ctx.fillText(fit(ctx, d.username, 560), 80, 220)
  ctx.font = `400 24px ${FONT}`
  ctx.fillStyle = '#a1a1aa'
  ctx.fillText(d.line, 80, 262)

  ctx.font = `600 16px ${FONT}`
  ctx.fillStyle = '#71717a'
  ctx.fillText('MY CHESS FINGERPRINT', 80, 312)

  let y = 352
  const row = (label: string, value: string, colour: string) => {
    ctx.font = `400 22px ${FONT}`
    ctx.fillStyle = '#a1a1aa'
    ctx.fillText(label, 80, y)
    ctx.font = `600 26px ${FONT}`
    ctx.fillStyle = colour
    ctx.fillText(fit(ctx, value, 500), 80, y + 34)
    y += 80
  }
  if (d.best) row('Strongest against ' + d.them, d.best, '#00b878')
  if (d.worst) row('Most to gain', d.worst, '#e5484d')
  if (d.road) {
    ctx.font = `400 20px ${FONT}`
    ctx.fillStyle = '#d4d4d8'
    ctx.fillText(fit(ctx, d.road, 560), 80, Math.min(y + 6, 514))
  }

  ctx.font = `500 20px ${FONT}`
  ctx.fillStyle = BRAND
  ctx.fillText('boostelo.app', 80, H - 72)
  ctx.fillStyle = '#71717a'
  ctx.font = `400 18px ${FONT}`
  ctx.fillText('Free coaching from your own games', 80 + ctx.measureText('boostelo.app ').width + 40, H - 72)

  radar(ctx, d, 880, 330, 190)
}

function radar(ctx: CanvasRenderingContext2D, d: CardData, cx: number, cy: number, R: number) {
  const n = d.skills.length
  const angle = (i: number) => -Math.PI / 2 + (i / n) * Math.PI * 2
  const at = (i: number, v: number) => {
    const r = (R * (v + 1)) / 2
    return [cx + r * Math.cos(angle(i)), cy + r * Math.sin(angle(i))] as const
  }
  // Rings: three times worse, level, three times better.
  for (const v of [-1, -0.5, 0, 0.5, 1]) {
    ctx.beginPath()
    for (let i = 0; i <= n; i++) {
      const [px, py] = at(i % n, v)
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.strokeStyle = v === 0 ? '#71717a' : '#27272a'
    ctx.lineWidth = v === 0 ? 2 : 1
    ctx.setLineDash(v === 0 ? [6, 6] : [])
    ctx.stroke()
  }
  ctx.setLineDash([])
  for (let i = 0; i < n; i++) {
    const [px, py] = at(i, 1)
    ctx.beginPath()
    ctx.moveTo(cx, cy)
    ctx.lineTo(px, py)
    ctx.strokeStyle = '#27272a'
    ctx.lineWidth = 1
    ctx.stroke()
  }
  // The player's shape; skills without data sit on the level ring.
  ctx.beginPath()
  d.skills.forEach((s, i) => {
    const [px, py] = at(i, s.value ?? 0)
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  })
  ctx.closePath()
  ctx.fillStyle = 'rgba(0, 213, 140, 0.22)'
  ctx.fill()
  ctx.strokeStyle = BRAND
  ctx.lineWidth = 3
  ctx.stroke()
  d.skills.forEach((s, i) => {
    if (s.value === null) return
    const [px, py] = at(i, s.value)
    ctx.beginPath()
    ctx.arc(px, py, 6, 0, Math.PI * 2)
    ctx.fillStyle = BRAND
    ctx.fill()
    ctx.strokeStyle = '#18181b'
    ctx.lineWidth = 2
    ctx.stroke()
  })
  // Labels
  ctx.font = `500 17px ${FONT}`
  ctx.textBaseline = 'middle'
  d.skills.forEach((s, i) => {
    const a = angle(i)
    const lx = cx + (R + 26) * Math.cos(a)
    const ly = cy + (R + 22) * Math.sin(a)
    ctx.textAlign = Math.abs(Math.cos(a)) < 0.2 ? 'center' : Math.cos(a) > 0 ? 'left' : 'right'
    ctx.fillStyle = s.value === null ? '#71717a' : '#d4d4d8'
    ctx.fillText(s.name, lx, ly)
  })
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.font = `400 15px ${FONT}`
  ctx.fillStyle = '#a1a1aa'
  ctx.fillText(`Dashed ring: ${d.them}. Further out is better.`, cx, cy + R + 70)
  ctx.textAlign = 'left'
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

/** Shortens text with an ellipsis to fit a width. */
function fit(ctx: CanvasRenderingContext2D, text: string, width: number): string {
  if (ctx.measureText(text).width <= width) return text
  let t = text
  while (t.length > 1 && ctx.measureText(`${t}…`).width > width) t = t.slice(0, -1)
  return `${t}…`
}

/** A shareable image of the player's skills against players at their rating. */
export function Fingerprint({ games, profile, them, road, targetRating }: {
  games: Game[]
  profile: SkillProfile
  them: string
  road: Road | null
  targetRating: number
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [logo, setLogo] = useState<HTMLImageElement | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const data = cardData(games, profile, them, road, targetRating)
  const key = JSON.stringify(data)

  useEffect(() => {
    const img = new Image()
    img.onload = () => setLogo(img)
    img.src = '/logo.svg'
  }, [])

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (ctx) draw(ctx, JSON.parse(key) as CardData, logo)
  }, [key, logo])

  const file = () =>
    new Promise<File | null>((resolve) =>
      canvas.current?.toBlob((b) => resolve(b && new File([b], `boostelo-${data.username}.png`, { type: 'image/png' })), 'image/png'),
    )

  async function download() {
    const f = await file()
    if (!f) return
    const url = URL.createObjectURL(f)
    const a = document.createElement('a')
    a.href = url
    a.download = f.name
    a.click()
    URL.revokeObjectURL(url)
  }

  async function share() {
    const f = await file()
    if (!f) return
    const payload = { files: [f], title: 'My chess fingerprint', text: 'My chess skills, from BoostElo: boostelo.app' }
    if (navigator.canShare?.(payload)) {
      try {
        await navigator.share(payload)
      } catch {
        // Cancelled.
      }
    } else {
      await download()
      setMessage("Your browser can't share images directly, so the card was downloaded instead.")
    }
  }

  return (
    <Card
      title="Your chess fingerprint"
      aside={
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void share()}
            className="rounded-lg bg-brand px-3.5 py-1.5 text-sm font-semibold text-zinc-950 hover:bg-brand-hover"
          >
            Share
          </button>
          <button
            type="button"
            onClick={() => void download()}
            className="rounded-lg bg-zinc-800 px-3.5 py-1.5 text-sm font-semibold text-zinc-100 hover:bg-zinc-700"
          >
            Download
          </button>
        </div>
      }
    >
      <canvas
        ref={canvas}
        width={W}
        height={H}
        className="h-auto w-full rounded-lg"
        role="img"
        aria-label={`Skill radar against ${them}${data.best ? `; strongest: ${data.best}` : ''}${data.worst ? `; most to gain: ${data.worst}` : ''}`}
      />
      <p className="mt-2 text-xs text-zinc-500">
        Each spoke is a skill against {them}: on the dashed ring you're level, further out is better (up to three
        times fewer mistakes), further in is worse. The image holds no data beyond what's shown.
      </p>
      {message && <p className="mt-1 text-xs text-zinc-400">{message}</p>}
    </Card>
  )
}
