import { Pressable, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import { Icon, T } from '../../../ui'
import { nameOf, type Room } from '../../../store/rooms'
import { measuredParts, sizeOf } from '../../chat/lib/words'
import { useDevPress } from '../../../dev/press'
import {
  stateOf,
  type FileNode,
  type FolderNode,
  type Transfer,
  type Upload
} from '../lib/roomFiles'

export function Crumbs({
  crumbs,
  onTop,
  onFolder
}: {
  crumbs: FolderNode[]
  onTop: () => void
  onFolder: (id: string) => void
}) {
  const theme = useTheme()
  const parts = [
    { id: '', name: t('Files') },
    ...crumbs.map((one) => ({ id: one.id, name: one.shownAs }))
  ]
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 4,
        marginHorizontal: 16,
        marginTop: 2
      }}
    >
      {parts.map((part, i) => {
        const last = i === parts.length - 1
        return (
          <View
            key={part.id || 'top'}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
          >
            {i > 0 ? <Icon name='chev-r' size={14} color={theme.text4} /> : null}
            <Pressable
              accessibilityRole='button'
              accessibilityState={{ selected: last }}
              disabled={last}
              onPress={() => (part.id ? onFolder(part.id) : onTop())}
              hitSlop={8}
            >
              <T size={13.5} weight={last ? 600 : 500} color={last ? theme.text : theme.text3}>
                {part.name}
              </T>
            </Pressable>
          </View>
        )
      })}
    </View>
  )
}

export function AddTo({ here, inFolder }: { here: string; inFolder: boolean }) {
  const theme = useTheme()
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 8,
        marginHorizontal: 16,
        marginTop: 6
      }}
    >
      <View
        accessibilityLabel={t('Add to:') + ' ' + (here || t('The top of Files'))}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          paddingHorizontal: 10,
          minHeight: 28,
          borderRadius: 999,
          backgroundColor: theme.accentSoft,
          borderWidth: 1,
          borderColor: theme.accentBorder
        }}
      >
        <Icon name='folder' size={14} color={theme.accent} />
        <T size={12.5} weight={600} color={theme.accent} numberOfLines={1}>
          {t('Add to:') + ' ' + (here || t('The top of Files'))}
        </T>
      </View>
      {inFolder ? (
        <T size={12.5} color={theme.text3} style={{ flexShrink: 1 }}>
          {t('· tap “Files” to add at the top')}
        </T>
      ) : null}
    </View>
  )
}

export function Rows({ children }: { children: React.ReactNode }) {
  const theme = useTheme()
  return (
    <View
      style={
        theme.ios
          ? {
              marginHorizontal: 16,
              marginTop: 8,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: theme.border,
              backgroundColor: theme.surface,
              overflow: 'hidden'
            }
          : { marginTop: 4 }
      }
    >
      {children}
    </View>
  )
}

export function Row({
  icon,
  tint,
  title,
  line,
  progress,
  onPress,
  onLongPress
}: {
  icon: string
  tint?: boolean
  title: string
  line: string
  progress?: number | null
  onPress: () => void
  onLongPress?: () => void
}) {
  const theme = useTheme()
  useDevPress(title, onPress)
  useDevPress('Menu ' + title, onLongPress)
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={title + ', ' + line}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 60,
        paddingVertical: 10,
        paddingHorizontal: theme.android ? 20 : 14,
        backgroundColor: pressed ? theme.rowPressed : 'transparent',
        borderBottomWidth: 1,
        borderColor: theme.border
      })}
    >
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: theme.android ? 20 : 10,
          backgroundColor: tint ? theme.accentSoft : theme.surface2,
          alignItems: 'center',
          justifyContent: 'center'
        }}
      >
        <Icon name={icon} size={20} color={tint ? theme.accent : theme.text2} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T size={16} weight={600} numberOfLines={1}>
          {title}
        </T>
        <T size={13} color={theme.text3} numberOfLines={2}>
          {line}
        </T>
        {progress !== null && progress !== undefined ? (
          <View
            style={{ height: 3, borderRadius: 2, backgroundColor: theme.borderMuted, marginTop: 3 }}
          >
            <View
              style={{
                width: `${progress}%`,
                height: 3,
                borderRadius: 2,
                backgroundColor: theme.accent
              }}
            />
          </View>
        ) : null}
      </View>
      <Icon name='chev-r' size={18} color={theme.text4} />
    </Pressable>
  )
}

export function FileRow({
  room,
  file,
  transfers,
  onPress
}: {
  room: Room
  file: FileNode
  transfers: Transfer[]
  onPress: () => void
}) {
  const { state, transfer } = stateOf(file, transfers)
  const parts = [sizeOf(file.size)]
  let progress: number | null = null
  if (state === 'downloading' && transfer) {
    progress = transfer.total
      ? Math.min(100, Math.floor((100 * transfer.bytes) / transfer.total))
      : 0
    parts.push(
      [
        t('{got} of {size}', { got: sizeOf(transfer.bytes), size: sizeOf(transfer.total) }),
        ...measuredParts({ speed: transfer.speed, left: transfer.left, sources: transfer.sources })
      ].join(' · ')
    )
  } else if (state === 'waiting' && transfer) {
    parts.push(
      transfer.needsKey
        ? t('Waiting for its key from a member')
        : transfer.relayed
          ? t('Waiting for a direct connection to {name}', { name: nameOf(room, transfer.from) })
          : t('No direct connection to anyone who has it')
    )
  } else if (state === 'paused' && transfer) {
    parts.push(
      t('Paused') +
        ' · ' +
        t('{got} of {size}', { got: sizeOf(transfer.bytes), size: sizeOf(transfer.total) })
    )
  } else if (state === 'failed' && transfer) {
    parts.push(t('Didn’t finish: {reason}', { reason: t(transfer.error || 'it stopped') }))
  } else if (state === 'downloaded') {
    parts.push(t('On this phone'))
  } else if (file.removed) {
    parts.push(t('Removed from this device'))
  }
  if (file.versions > 1) parts.push(t('{count} versions', { count: file.versions }))
  return (
    <Row
      icon={/^image\//.test(file.type) ? 'image' : /^video\//.test(file.type) ? 'video' : 'doc'}
      title={file.shownAs}
      line={parts.join(' · ')}
      progress={progress}
      onPress={onPress}
    />
  )
}

export function UploadLine({ upload }: { upload: Upload }) {
  const theme = useTheme()
  const percent = upload.total ? Math.min(100, Math.floor((100 * upload.bytes) / upload.total)) : 0
  const words = [
    t('Adding · {got} of {size}', { got: sizeOf(upload.bytes), size: sizeOf(upload.total) }),
    ...measuredParts({ speed: upload.speed ?? null, left: upload.left ?? null })
  ].join(' · ')
  return (
    <View
      accessibilityRole='progressbar'
      accessibilityLabel={words}
      accessibilityValue={{ min: 0, max: 100, now: percent }}
      style={{ marginHorizontal: 16, marginTop: 12, gap: 6 }}
    >
      <T size={13} color={theme.text2}>
        {words}
      </T>
      <View style={{ height: 3, borderRadius: 2, backgroundColor: theme.borderMuted }}>
        <View
          style={{
            width: `${percent}%`,
            height: 3,
            borderRadius: 2,
            backgroundColor: theme.accent
          }}
        />
      </View>
    </View>
  )
}
