import { View } from 'react-native'
import Svg, { Path, Rect } from 'react-native-svg'
import { CapyLogo } from './Capy'

const QUIET = 4
const MAX_QR = 177
const MARK = 9

export type Qr = { size: number; rows: string[] }

export function QrCode({ qr, size, label }: { qr: Qr; size: number; label: string }) {
  const rows = (Array.isArray(qr.rows) ? qr.rows : [])
    .slice(0, MAX_QR)
    .map((row) => (typeof row === 'string' ? row.slice(0, MAX_QR) : ''))
  const modules = Math.min(MAX_QR, Math.max(0, Math.floor(qr.size || rows.length)))
  const total = modules + QUIET * 2
  let d = ''
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] === '1') d += `M${x + QUIET} ${y + QUIET}h1v1h-1z`
    }
  })
  const unit = size / total
  const start = QUIET + (modules - MARK) / 2
  const marked = modules >= 21
  return (
    <View
      accessible
      accessibilityRole='image'
      accessibilityLabel={label}
      style={{ width: size, height: size, direction: 'ltr' }}
    >
      <Svg width={size} height={size} viewBox={`0 0 ${total} ${total}`}>
        <Rect width={total} height={total} fill='#ffffff' />
        <Path d={d} fill='#0a0912' />
        {marked ? (
          <Rect x={start} y={start} width={MARK} height={MARK} rx={1.6} fill='#ffffff' />
        ) : null}
      </Svg>
      {marked ? (
        <View
          pointerEvents='none'
          style={{ position: 'absolute', left: (start + 1) * unit, top: (start + 1) * unit }}
        >
          <CapyLogo size={(MARK - 2) * unit} />
        </View>
      ) : null}
    </View>
  )
}
