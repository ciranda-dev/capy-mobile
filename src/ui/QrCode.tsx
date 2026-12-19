// A QR code as the worker gives it ('get-invite-qr', 'device-link-start' → rows of '1' and '0', the
// desktop's encoder): one path on white with its quiet zone, and the capybara on a 9×9-module
// knockout in the middle, 7 modules wide with one of white around it (the code's error correction
// covers it). White in both themes, left to right in every language. Rows no QR code has make an
// empty light square. The room's Invite sheet and Add a device draw it
import { View } from 'react-native'
import Svg, { Path, Rect } from 'react-native-svg'
import { CapyLogo } from './Capy'

const QUIET = 4 // modules of light around a QR code, as the standard asks
const MAX_QR = 177 // modules a side of the biggest QR code (version 40)
const MARK = 9 // modules the centre knockout spans (81 of 1681 = 4.8 % of a v6 code)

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
  const marked = modules >= 21 // a code too small for a mark keeps all its modules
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
