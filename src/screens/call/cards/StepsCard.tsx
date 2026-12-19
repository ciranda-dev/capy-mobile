import type { ReactNode } from 'react'
import { View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { Icon, T } from '../../../ui'

export type StepState = 'done' | 'waiting' | 'skipped'
export type Step = { name: string; state: StepState; line: string }

export function StepsCard({
  title,
  chip,
  steps,
  children
}: {
  title: string
  chip?: { text: string; kind: StepState } | null
  steps: Step[]
  children?: ReactNode
}) {
  const theme = useTheme()
  return (
    <View
      style={{
        padding: 14,
        borderRadius: 16,
        backgroundColor: theme.surface,
        borderWidth: 1,
        borderColor: theme.border,
        gap: 10
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 24 }}>
        <T size={15} weight={700} style={{ flex: 1 }} accessibilityRole='header'>
          {title}
        </T>
        {chip ? <StateWord text={chip.text} kind={chip.kind} /> : null}
      </View>
      {steps.map((step) => (
        <StepRow key={step.name} step={step} />
      ))}
      {children}
    </View>
  )
}

function StateWord({ text, kind }: { text: string; kind: StepState }) {
  const theme = useTheme()
  const look =
    kind === 'done'
      ? { bg: theme.successSoft, fg: theme.success, border: theme.successBorder }
      : kind === 'skipped'
        ? { bg: theme.warningSoft, fg: theme.warning, border: 'transparent' }
        : { bg: theme.surface2, fg: theme.text2, border: theme.border }
  return (
    <View
      style={{
        paddingVertical: 2,
        paddingHorizontal: 8,
        borderRadius: 999,
        backgroundColor: look.bg,
        borderWidth: 1,
        borderColor: look.border
      }}
    >
      <T size={12} weight={600} color={look.fg} numberOfLines={1}>
        {text}
      </T>
    </View>
  )
}

function StepRow({ step }: { step: Step }) {
  const theme = useTheme()
  const tile =
    step.state === 'done'
      ? { icon: 'check', bg: theme.successSoft, fg: theme.success }
      : step.state === 'skipped'
        ? { icon: 'x', bg: theme.dangerSoft, fg: theme.danger }
        : { icon: 'clock', bg: theme.surface2, fg: theme.text3 }
  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}
      accessible
      accessibilityLabel={step.name + ': ' + step.line}
    >
      <View
        style={{
          width: 30,
          height: 30,
          borderRadius: 8,
          backgroundColor: tile.bg,
          alignItems: 'center',
          justifyContent: 'center'
        }}
      >
        <Icon name={tile.icon} size={16} color={tile.fg} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={15} weight={600}>
          {step.name}
        </T>
        <T size={12.5} mono muted>
          {step.line}
        </T>
      </View>
    </View>
  )
}
