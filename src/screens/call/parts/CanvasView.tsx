// The call's canvas drawn on a phone, view only (the phone's M9·c; the desktop's canvas/draw.js and
// model.js geometry, without the editing): shapes, stickies, cards, lanes, frames, text, the system
// design pieces, arrows that stay attached and pen strokes, in the board's own colours. It shows
// the leader's view while someone leads ("Following Ana"), else the whole board; pinch, double-tap
// and drag zoom and pan here only (ZoomBox). Nothing is drawn, moved or sent from the phone.
import { useState } from 'react'
import { View } from 'react-native'
import Svg, { Ellipse, G, Path, Polygon, Rect, Text as SvgText } from 'react-native-svg'
import { t } from '../../../i18n'
import { fonts } from '../../../theme/tokens'
import * as canvas from '../state/canvas'
import { nameOf } from '../state/calls'
import { ZoomBox, Chip } from './ZoomBox'

const COLORS: Record<string, string> = {
  ink: '#ece9f7',
  lilac: '#c7a6ff',
  mint: '#7fd8b4',
  honey: '#f2c47a',
  sky: '#8cc8ff',
  rose: '#ff9ec4',
  teal: '#6fdcd6',
  red: '#ff8f8f',
  gray: '#8e88a8'
}
const INK_ON_SOLID = '#1a1030'
const BOARD_BG = '#0a0912'
const CARD_BG = '#1d1a2b'
const CARD_LINE = '#36304d'
const LINES = new Set(['arrow', 'line'])

const colorOf = (name: unknown) =>
  (typeof name === 'string' && Object.hasOwn(COLORS, name) && COLORS[name]) || COLORS.ink

type Box = { x: number; y: number; w: number; h: number }

function boundsOf(data: any): Box {
  if (LINES.has(data.type) || data.type === 'pen') {
    const points: number[][] = data.points || []
    if (points.length === 0) return { x: 0, y: 0, w: 0, h: 0 }
    const xs = points.map((p) => p[0])
    const ys = points.map((p) => p[1])
    const x = Math.min(...xs)
    const y = Math.min(...ys)
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
  }
  return {
    x: Math.min(data.x, data.x + data.w),
    y: Math.min(data.y, data.y + data.h),
    w: Math.abs(data.w),
    h: Math.abs(data.h)
  }
}

function centerOf(data: any) {
  const box = boundsOf(data)
  return [box.x + box.w / 2, box.y + box.h / 2]
}

function edgePoint(data: any, [tx, ty]: number[], gap = 6) {
  const box = boundsOf(data)
  const cx = box.x + box.w / 2
  const cy = box.y + box.h / 2
  const dx = tx - cx
  const dy = ty - cy
  if (dx === 0 && dy === 0) return [cx, cy]
  const hw = box.w / 2
  const hh = box.h / 2
  const scale =
    data.type === 'ellipse'
      ? 1 / Math.sqrt((dx / hw) ** 2 + (dy / hh) ** 2)
      : data.type === 'diamond'
        ? 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh)
        : Math.min(hw / Math.abs(dx || 1e-9), hh / Math.abs(dy || 1e-9))
  const out = scale + gap / Math.hypot(dx, dy)
  return [cx + dx * out, cy + dy * out]
}

function lineEnds(data: any, all: Map<string, any>) {
  const points: number[][] = data.points || []
  const startShape = data.start && all.get(data.start.id)
  const endShape = data.end && all.get(data.end.id)
  const startRef = startShape ? centerOf(startShape) : points[0] || [0, 0]
  const endRef = endShape ? centerOf(endShape) : points[points.length - 1] || [0, 0]
  return [
    startShape ? edgePoint(startShape, endRef) : startRef,
    endShape ? edgePoint(endShape, startRef) : endRef
  ]
}

function arrowHead(from: number[], end: number[], width: number) {
  const angle = Math.atan2(end[1] - from[1], end[0] - from[0])
  const size = 10 + width * 2
  const spread = Math.PI / 7
  return [
    end,
    [end[0] - size * Math.cos(angle - spread), end[1] - size * Math.sin(angle - spread)],
    [end[0] - size * Math.cos(angle + spread), end[1] - size * Math.sin(angle + spread)]
  ]
}

function penPath(points: number[][]) {
  if (points.length === 0) return ''
  if (points.length < 3) return 'M' + points.map(([x, y]) => x + ' ' + y).join(' L')
  let d = 'M' + points[0][0] + ' ' + points[0][1]
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i]
    const [nx, ny] = points[i + 1]
    d += ` Q${x} ${y} ${(x + nx) / 2} ${(y + ny) / 2}`
  }
  const last = points[points.length - 1]
  return d + ` L${last[0]} ${last[1]}`
}

// Text wrapped to a width, by an estimate of the font's average letter (no measuring on a phone)
function wrap(text: string, font: number, width: number) {
  const per = Math.max(1, Math.floor(width / (font * 0.55)))
  const out: string[] = []
  for (const paragraph of String(text).split('\n')) {
    let line = ''
    for (const word of paragraph.split(/\s+/)) {
      const next = line ? line + ' ' + word : word
      if (next.length > per && line) {
        out.push(line)
        line = word
      } else line = next
    }
    out.push(line)
  }
  return out.slice(0, 40)
}

function Lines({
  text,
  font = 16,
  width,
  x,
  y,
  anchor,
  middle,
  color,
  weight = 500
}: {
  text: string
  font?: number
  width: number
  x: number
  y: number
  anchor: 'start' | 'middle' | 'end'
  middle?: boolean
  color: string
  weight?: 500 | 600 | 700
}) {
  const rows = width === Infinity ? String(text).split('\n') : wrap(text, font, width)
  const lineHeight = font * 1.3
  const top = middle ? y - (rows.length * lineHeight) / 2 : y
  return (
    <>
      {rows.map((row, i) => (
        <SvgText
          key={i}
          x={x}
          y={top + lineHeight * (i + 0.78)}
          fontSize={font}
          fontFamily={weight >= 700 ? fonts[700] : weight >= 600 ? fonts[600] : fonts[500]}
          fill={color}
          textAnchor={anchor}
        >
          {row}
        </SvgText>
      ))}
    </>
  )
}

function paintOf(data: any, stroke: string) {
  return {
    stroke,
    fill: data.fill === 'solid' || data.fill === 'soft' ? stroke : 'none',
    fillOpacity: data.fill === 'solid' ? 0.92 : data.fill === 'soft' ? 0.14 : 0,
    strokeWidth: Number(data.width) || 2,
    strokeLinejoin: 'round' as const
  }
}

function Element({ data, all }: { data: any; all: Map<string, any> }) {
  const stroke = colorOf(data.stroke)
  const { x, y, w, h } = boundsOf(data)
  const font = Number(data.font) || 16
  switch (data.type) {
    case 'rect':
    case 'ellipse':
    case 'diamond': {
      const paint = paintOf(data, stroke)
      const label = data.text ? (
        <Lines
          text={data.text}
          font={font}
          width={Math.max(20, w - (data.type === 'diamond' ? w / 2 : 28))}
          x={x + w / 2}
          y={y + h / 2}
          anchor='middle'
          middle
          color={data.fill === 'solid' ? INK_ON_SOLID : COLORS.ink}
        />
      ) : null
      if (data.type === 'ellipse') {
        return (
          <G>
            <Ellipse cx={x + w / 2} cy={y + h / 2} rx={w / 2} ry={h / 2} {...paint} />
            {label}
          </G>
        )
      }
      if (data.type === 'diamond') {
        const points = [
          [x + w / 2, y],
          [x + w, y + h / 2],
          [x + w / 2, y + h],
          [x, y + h / 2]
        ]
        return (
          <G>
            <Polygon points={points.map((p) => p.join(',')).join(' ')} {...paint} />
            {label}
          </G>
        )
      }
      return (
        <G>
          <Rect x={x} y={y} width={w} height={h} rx={10} {...paint} />
          {label}
        </G>
      )
    }
    case 'sticky':
      return (
        <G>
          <Rect x={x + 3} y={y + 5} width={w} height={h} rx={6} fill='#000' fillOpacity={0.35} />
          <Rect x={x} y={y} width={w} height={h} rx={6} fill={stroke} />
          {data.text ? (
            <Lines
              text={data.text}
              font={font}
              width={w - 28}
              x={x + 14}
              y={y + 14}
              anchor='start'
              color={INK_ON_SOLID}
            />
          ) : null}
        </G>
      )
    case 'card':
      return (
        <G>
          <Rect x={x + 2} y={y + 4} width={w} height={h} rx={10} fill='#000' fillOpacity={0.3} />
          <Rect
            x={x}
            y={y}
            width={w}
            height={h}
            rx={10}
            fill={CARD_BG}
            stroke={CARD_LINE}
            strokeWidth={1.2}
          />
          {data.stroke && data.stroke !== 'ink' ? (
            <Rect x={x} y={y + 8} width={4} height={Math.max(0, h - 16)} rx={2} fill={stroke} />
          ) : null}
          {data.text ? (
            <Lines
              text={data.text}
              font={15}
              width={w - 28}
              x={x + 14}
              y={y + 14}
              anchor='start'
              color={COLORS.ink}
              weight={600}
            />
          ) : null}
        </G>
      )
    case 'lane':
    case 'frame':
      return (
        <G>
          <Rect
            x={x}
            y={y}
            width={w}
            height={h}
            rx={18}
            fill={stroke}
            fillOpacity={0.05}
            stroke={stroke}
            strokeOpacity={0.55}
            strokeWidth={Number(data.width) || 1.5}
          />
          {data.text ? (
            <Lines
              text={data.text}
              font={18}
              width={Math.max(20, w - 36)}
              x={x + 18}
              y={y + 16}
              anchor='start'
              color={stroke}
              weight={700}
            />
          ) : null}
        </G>
      )
    case 'component':
      return (
        <G>
          <Rect
            x={x}
            y={y}
            width={w}
            height={h}
            rx={14}
            fill={stroke}
            fillOpacity={data.fill === 'none' ? 0 : data.fill === 'solid' ? 0.3 : 0.1}
            stroke={stroke}
            strokeWidth={Number(data.width) || 2}
          />
          {data.text ? (
            <Lines
              text={data.text}
              font={font}
              width={Math.max(20, w - 28)}
              x={x + 14}
              y={y + h / 2}
              anchor='start'
              middle
              color={COLORS.ink}
              weight={600}
            />
          ) : null}
        </G>
      )
    case 'text':
      return (
        <Lines
          text={data.text || ''}
          font={font}
          width={Infinity}
          x={x + 4}
          y={y + 4}
          anchor='start'
          color={stroke}
        />
      )
    case 'stamp':
      return (
        <SvgText
          x={x + w / 2}
          y={y + h * 0.75}
          fontSize={Math.max(16, h * 0.8)}
          textAnchor='middle'
        >
          {String(data.text || '')}
        </SvgText>
      )
    case 'arrow':
    case 'line': {
      const [start, end] = lineEnds(data, all)
      const width = Number(data.width) || 2
      return (
        <G>
          <Path
            d={`M${start[0]} ${start[1]} L${end[0]} ${end[1]}`}
            fill='none'
            stroke={stroke}
            strokeWidth={width}
            strokeLinecap='round'
          />
          {data.type === 'arrow' ? (
            <Polygon
              points={arrowHead(start, end, width)
                .map((p) => p.join(','))
                .join(' ')}
              fill={stroke}
              stroke={stroke}
              strokeWidth={1}
            />
          ) : null}
          {data.text ? (
            <Lines
              text={data.text}
              font={font}
              width={220}
              x={(start[0] + end[0]) / 2}
              y={(start[1] + end[1]) / 2}
              anchor='middle'
              middle
              color={COLORS.ink}
            />
          ) : null}
        </G>
      )
    }
    case 'pen':
      return (
        <Path
          d={penPath(data.points || [])}
          fill='none'
          stroke={stroke}
          strokeWidth={Number(data.width) || 2}
          strokeLinecap='round'
          strokeLinejoin='round'
        />
      )
    default:
      return null
  }
}

// What the phone shows of the board: the leader's view, else every element
function viewBoxOf(list: [string, any][], lead: canvas.View | null): canvas.View {
  if (lead) return lead
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const [, data] of list) {
    if (data.type === 'problem' || data.type === 'timer') continue
    const box = boundsOf(data)
    minX = Math.min(minX, box.x)
    minY = Math.min(minY, box.y)
    maxX = Math.max(maxX, box.x + box.w)
    maxY = Math.max(maxY, box.y + box.h)
  }
  if (!Number.isFinite(minX)) return { x: 0, y: 0, w: 800, h: 600 }
  const margin = 40
  return {
    x: minX - margin,
    y: minY - margin,
    w: maxX - minX + margin * 2,
    h: maxY - minY + margin * 2
  }
}

export function CanvasView({
  roomId,
  corner,
  people
}: {
  roomId: string
  corner?: React.ReactNode
  people: string // "Ana +2", who is on it
}) {
  canvas.signal.use()
  const [size, setSize] = useState({ width: 1, height: 1 })
  const list = canvas.elements()
  const leader = canvas.leader()
  const box = viewBoxOf(list, leader?.view ?? null)
  const all = new Map(list)
  return (
    <View
      style={{ flex: 1, backgroundColor: BOARD_BG }}
      onLayout={(event) => setSize(event.nativeEvent.layout)}
    >
      <ZoomBox
        label={t('Canvas · {name}', { name: people }) + ', ' + t('view only')}
        corner={corner}
        before={
          leader ? (
            <Chip icon='eye' text={t('Following {name}', { name: nameOf(roomId, leader.key) })} />
          ) : null
        }
      >
        <Svg
          width={size.width}
          height={size.height}
          viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
          preserveAspectRatio='xMidYMid meet'
        >
          {list.map(([id, data]) => (
            <Element key={id} data={data} all={all} />
          ))}
        </Svg>
      </ZoomBox>
    </View>
  )
}
