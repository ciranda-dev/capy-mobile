import { useEffect, useMemo, useRef, useState } from 'react'
import { PanResponder, Pressable, View } from 'react-native'
import Svg, { Circle, G, Line, Path } from 'react-native-svg'
import { t } from '../../../i18n'
import { Icon } from '../../../ui'
import { useTheme } from '../../../theme/theme'
import { getMe } from '../../../store/me'
import { who } from '../state/calls'
import * as ink from '../state/ink'
import { fitIn, pointIn, type Point } from '../lib/inkModel'

export type Tool = 'laser' | 'pen' | null

const FRAME = 33
const INK_ON_SOLID = '#1a1030'

const lookOf = (looks: string[], roomId: string, key: string) =>
  looks[((who(roomId, key).look % 5) + 5) % 5]

function pathOf(points: Point[], width: number, height: number) {
  const d = points.map(([x, y], i) => (i ? 'L' : 'M') + x * width + ' ' + y * height).join(' ')
  return points.length === 1 ? d + ' l0.01 0' : d
}

export function InkLayer({
  roomId,
  screen,
  picture,
  scale,
  tool,
  pinned
}: {
  roomId: string
  screen: string
  picture: { width: number; height: number }
  scale: number
  tool: Tool
  pinned: boolean
}) {
  ink.signal.use()
  const theme = useTheme()
  const [box, setBox] = useState({ width: 0, height: 0 })
  const [, setFrame] = useState(0)
  const area = fitIn(box, picture)
  const live = useRef({ screen, tool, pinned, scale, area, from: [0, 0] })
  Object.assign(live.current, { screen, tool, pinned, scale, area })
  const drawn = ink.drawnOn(screen)

  useEffect(() => {
    if (!drawn.moving) return
    const timer = setTimeout(() => setFrame((n) => n + 1), FRAME)
    return () => clearTimeout(timer)
  })
  useEffect(() => () => ink.end(), [tool])

  const responder = useMemo(() => {
    // Android reads locationX on a move against whatever view is under the finger, so moves use the travel
    const point = (dx: number, dy: number) => {
      const { area, from, scale } = live.current
      return area ? pointIn(area, from[0] + dx / scale, from[1] + dy / scale) : null
    }
    return PanResponder.create({
      onStartShouldSetPanResponder: () => live.current.tool !== null && live.current.area !== null,
      onPanResponderTerminationRequest: (event) => event.nativeEvent.touches.length > 1,
      onPanResponderGrant: (event) => {
        const state = live.current
        state.from = [event.nativeEvent.locationX, event.nativeEvent.locationY]
        const at = point(0, 0)
        if (!at) return
        if (state.tool === 'pen') ink.start(state.screen, at, state.pinned)
        else ink.laser(state.screen, at)
      },
      onPanResponderMove: (_, gesture) => {
        const at = point(gesture.dx, gesture.dy)
        if (!at) return
        if (live.current.tool === 'pen') ink.move(at)
        else ink.laser(live.current.screen, at)
      },
      onPanResponderRelease: () => ink.end(),
      onPanResponderTerminate: () => ink.end()
    })
  }, [])

  const colorOf = (key: string) => lookOf(theme.looks, roomId, key)
  return (
    <View
      {...responder.panHandlers}
      collapsable={false}
      pointerEvents={tool ? 'auto' : 'none'}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout
        setBox({ width, height })
      }}
      style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }}
    >
      {area ? (
        <Svg
          pointerEvents='none'
          width={area.width}
          height={area.height}
          style={{ position: 'absolute', left: area.x, top: area.y }}
        >
          {drawn.lines.map((line) => (
            <Path
              key={line.key}
              d={pathOf(line.points, area.width, area.height)}
              fill='none'
              stroke={colorOf(line.from)}
              strokeOpacity={line.opacity}
              strokeWidth={4 / scale}
              strokeLinecap='round'
              strokeLinejoin='round'
            />
          ))}
          {drawn.lasers.map(({ from, points }) => {
            const color = colorOf(from)
            const head = points[points.length - 1]
            return (
              <G key={from}>
                {points.slice(1).map((p, i) => (
                  <Line
                    key={i}
                    x1={points[i].x * area.width}
                    y1={points[i].y * area.height}
                    x2={p.x * area.width}
                    y2={p.y * area.height}
                    stroke={color}
                    strokeOpacity={p.fresh}
                    strokeWidth={(1 + 5 * p.fresh) / scale}
                    strokeLinecap='round'
                  />
                ))}
                <Circle
                  cx={head.x * area.width}
                  cy={head.y * area.height}
                  r={11 / scale}
                  fill={color}
                  fillOpacity={0.25 * head.fresh}
                />
                <Circle
                  cx={head.x * area.width}
                  cy={head.y * area.height}
                  r={5 / scale}
                  fill={color}
                  fillOpacity={head.fresh}
                />
              </G>
            )
          })}
        </Svg>
      ) : null}
    </View>
  )
}

export function InkTools({
  roomId,
  screen,
  tool,
  pinned,
  onTool,
  onPinned
}: {
  roomId: string
  screen: string
  tool: Tool
  pinned: boolean
  onTool: (tool: Tool) => void
  onPinned: (pinned: boolean) => void
}) {
  const theme = useTheme()
  const me = getMe()
  const color = me ? lookOf(theme.looks, roomId, me.key) : theme.looks[0]
  const pick = (next: Tool) => onTool(tool === next ? null : next)
  return (
    <View
      pointerEvents='box-none'
      style={{ position: 'absolute', top: 52, bottom: 0, end: 8, justifyContent: 'center' }}
    >
      <View
        style={{
          gap: 4,
          padding: 4,
          borderRadius: 999,
          backgroundColor: 'rgba(10,9,18,0.72)',
          borderWidth: 1,
          borderColor: 'rgba(255,255,255,0.12)'
        }}
      >
        <ToolButton
          icon='laser'
          label={t('Laser')}
          on={tool === 'laser'}
          color={color}
          onPress={() => pick('laser')}
        />
        <ToolButton
          icon='pencil'
          label={t('Pen')}
          on={tool === 'pen'}
          color={color}
          onPress={() => pick('pen')}
        />
        <ToolButton
          icon='pin'
          label={t('Keep')}
          on={pinned}
          color={color}
          onPress={() => onPinned(!pinned)}
        />
        <ToolButton
          icon='trash'
          label={t('Clear')}
          color={color}
          onPress={() => ink.clear(screen)}
        />
      </View>
    </View>
  )
}

function ToolButton({
  icon,
  label,
  on,
  color,
  onPress
}: {
  icon: string
  label: string
  on?: boolean
  color: string
  onPress: () => void
}) {
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={label}
      accessibilityState={on === undefined ? undefined : { selected: on }}
      onPress={onPress}
      hitSlop={3}
      style={({ pressed }) => ({
        width: 34,
        height: 34,
        borderRadius: 17,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: on ? color : pressed ? 'rgba(51,47,74,0.95)' : 'transparent'
      })}
    >
      <Icon name={icon} size={18} color={on ? INK_ON_SOLID : '#f2eef8'} />
    </Pressable>
  )
}
