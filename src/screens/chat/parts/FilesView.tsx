// A message's photos, videos and files (7.2), as the desktop's files.js shows them: photos and videos
// in a grid of up to four (the worker's preview at once, the photo once this phone has all of it),
// a video with its poster, a play mark and its length, any other file as a card with its kind and
// size and Save (the share sheet), a sound with Play. While they come, a line over them says what
// the worker measured (incoming.js); a message freed up here says so, with Download again. A big
// file (13.20, over 10 MB since 1.0.15, a message of its own) is the desktop's: its card says so.
import { useEffect, useState } from 'react'
import { ActivityIndicator, Image, Pressable, View } from 'react-native'
import { useVideoPlayer, type VideoPlayer } from 'expo-video'
import * as bus from '../../../worker/bus'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import { Icon, T } from '../../../ui'
import { askLinks, retryFiles, saveToCache, useFiles, type FilesState } from '../lib/files'
import {
  GIF,
  PHOTO,
  VIDEO,
  AUDIO,
  incomingText,
  kindOf,
  percentOf,
  sizeOf,
  whatOf
} from '../lib/words'
import { DownloadCard } from './DownloadCard'
import { Sharing } from './native'
import { FitText } from './Fit'
import type { ViewerItem } from './Viewer'

const KINDS: [RegExp, string, string][] = [
  [/^(zip|rar|7z|tar|gz|tgz|bz2|xz)$/, 'zip', '#f5c86b'],
  [/^pdf$/, 'pdf', '#ff9a8a'],
  [/^(docx?|pages|odt|rtf|txt|md)$/, 'doc', '#8fb8ff'],
  [/^(xlsx?|numbers|ods|csv)$/, 'sheet', '#8fe0b0'],
  [/^(pptx?|key|odp)$/, 'slides', '#ffb37a']
]

// A file's badge: what kind it is, in a few letters (files.js fileIcon, files.css .file-icon)
export function FileIcon({ name, type, mine }: { name: string; type: string; mine?: boolean }) {
  const theme = useTheme()
  const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : ''
  const audio = AUDIO.test(type)
  const kind = audio ? null : KINDS.find(([pattern]) => pattern.test(ext))
  const label = audio ? '♪' : ext && ext.length <= 4 ? ext.toUpperCase() : t('FILE')
  return (
    <View
      style={{
        width: 40,
        height: 46,
        alignItems: 'center',
        justifyContent: 'center',
        borderTopStartRadius: 8,
        borderTopEndRadius: 14,
        borderBottomStartRadius: 8,
        borderBottomEndRadius: 8,
        backgroundColor: mine
          ? 'rgba(26,16,48,0.82)'
          : audio
            ? '#e6a6ff'
            : kind
              ? kind[2]
              : theme.accent
      }}
    >
      <T
        size={audio ? 18 : 10}
        weight={700}
        mono={!audio}
        color={mine ? theme.accentLight : theme.onAccent}
      >
        {label}
      </T>
    </View>
  )
}

function clockOf(seconds: number) {
  const whole = Math.round(seconds)
  return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0')
}

// The words and the bar over a grid, or under the cards, while they come
export function StatusLine({
  state,
  author,
  over,
  onRetry
}: {
  state: FilesState | undefined
  author: string
  over?: boolean
  onRetry: () => void
}) {
  const theme = useTheme()
  const status = state?.status ?? null
  const text = incomingText(status, author)
  if (!text) return null
  const downloading = status?.state === 'downloading'
  const ink = over ? '#fff' : theme.text2
  return (
    <View
      accessibilityRole='progressbar'
      accessibilityLabel={text}
      accessibilityValue={downloading ? { min: 0, max: 100, now: percentOf(status) } : undefined}
      style={[
        { gap: 5, paddingVertical: 6, paddingHorizontal: 8 },
        over && {
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(5,4,12,0.62)'
        }
      ]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <T size={12} color={ink} numberOfLines={2} style={{ flex: 1 }}>
          {text}
        </T>
        {status?.state === 'failed' ? (
          <Pressable accessibilityRole='button' onPress={onRetry} hitSlop={8}>
            <T size={12} weight={700} color={over ? '#fff' : theme.accent}>
              {t('Try again')}
            </T>
          </Pressable>
        ) : null}
      </View>
      {downloading ? (
        <View style={{ height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.2)' }}>
          <View
            style={{
              width: `${percentOf(status)}%`,
              height: 3,
              borderRadius: 2,
              backgroundColor: theme.accent
            }}
          />
        </View>
      ) : null}
    </View>
  )
}

type Props = {
  roomId: string
  message: any
  mine: boolean
  author: string
  onOpen: (items: ViewerItem[], at: number) => void
  onLongPress: () => void
}

export function FilesView({ roomId, message, mine, author, onOpen, onLongPress }: Props) {
  const files: any[] = Array.isArray(message.files) ? message.files : []
  if (files[0]?.big) return <BigCard file={files[0]} mine={mine} />
  if (message.removedHere) return <Removed roomId={roomId} message={message} mine={mine} />
  return <Shared {...{ roomId, message, mine, author, onOpen, onLongPress }} />
}

function Shared({ roomId, message, mine, author, onOpen, onLongPress }: Props) {
  const theme = useTheme()
  const state = useFiles(roomId, message.id)
  useEffect(() => {
    if (!state?.asked) askLinks(roomId, message.id)
  }, [roomId, message.id, state?.asked])
  const files: any[] = message.files
  const media = files
    .map((file, index) => ({ file, index }))
    .filter(({ file }) => PHOTO.test(file?.type) || VIDEO.test(file?.type))
  const others = files
    .map((file, index) => ({ file, index }))
    .filter(({ file }) => !media.some((entry) => entry.file === file))
  const ready = state?.status?.state === 'done'
  const links = state?.links || null
  const again = state?.tries ? '&try=' + state.tries : ''
  const linkOf = (index: number) => (links?.[index] ? links[index] + again : null)

  const open = (at: number) => {
    const items: ViewerItem[] = media.map(({ file, index }) => {
      const video = VIDEO.test(file.type)
      const link = linkOf(index)
      return {
        uri: (video || ready) && link ? link : file.preview || link || '',
        video,
        name: String(file.name || ''),
        width: file.width,
        height: file.height,
        size: file.size,
        link: video ? null : link
      }
    })
    onOpen(items, at)
  }

  // Download automatically is off (16s): the attachments wait for their card's Download
  if (state?.status?.state === 'manual') {
    const total = files.reduce((sum, file) => sum + (Number(file?.size) || 0), 0)
    return (
      <DownloadCard
        roomId={roomId}
        messageId={message.id}
        mine={mine}
        icon={
          files.every((file) => PHOTO.test(file?.type))
            ? 'image'
            : files.every((file) => VIDEO.test(file?.type))
              ? 'video'
              : 'doc'
        }
        what={whatOf(files)}
        size={state.status.size || total || null}
      />
    )
  }

  const count = Math.min(media.length, 4)
  const first = media[0]?.file
  const ratio =
    count === 1 && first?.width && first?.height
      ? Math.min(1.9, Math.max(0.6, first.width / first.height))
      : 4 / 3
  const width = 240
  const cells = media.slice(0, 4)
  const rows: (typeof cells)[] =
    count === 1
      ? [cells]
      : count === 2
        ? [cells]
        : count === 3
          ? [[cells[0]], cells.slice(1)]
          : [cells.slice(0, 2), cells.slice(2, 4)]

  return (
    <View style={{ gap: 6 }}>
      {count > 0 ? (
        <View style={{ width, borderRadius: 14, overflow: 'hidden', gap: 3 }}>
          {rows.map((row, r) => (
            <View key={r} style={{ flexDirection: 'row', gap: 3 }}>
              {row.map(({ file, index }) => {
                const at = media.findIndex((entry) => entry.index === index)
                const video = VIDEO.test(file.type)
                const cellWidth = row.length === 1 ? width : (width - 3) / 2
                const cellHeight =
                  count === 1 ? width / ratio : count === 3 && r === 0 ? width / 2 : cellWidth
                const full = !video && ready ? linkOf(index) : null
                const source = full || file.preview
                return (
                  <Pressable
                    key={index}
                    accessibilityRole='imagebutton'
                    accessibilityLabel={
                      video
                        ? t('Play {name}', { name: file.name })
                        : t('Open {name}', { name: file.name })
                    }
                    onPress={() => open(at)}
                    onLongPress={onLongPress}
                    style={{
                      width: cellWidth,
                      height: cellHeight,
                      backgroundColor: theme.surface2,
                      overflow: 'hidden'
                    }}
                  >
                    {source ? (
                      <Image
                        source={{ uri: source }}
                        style={{ width: cellWidth, height: cellHeight }}
                        resizeMode='cover'
                        blurRadius={full || video ? 0 : 6}
                      />
                    ) : null}
                    {file.type === GIF ? (
                      <View style={[badge, { top: 6, start: 6 }]}>
                        <T size={10} weight={700} mono color='#fff'>
                          GIF
                        </T>
                      </View>
                    ) : null}
                    {video ? (
                      <View
                        pointerEvents='none'
                        style={{
                          position: 'absolute',
                          top: 0,
                          bottom: 0,
                          left: 0,
                          right: 0,
                          alignItems: 'center',
                          justifyContent: 'center'
                        }}
                      >
                        <View
                          style={{
                            width: 48,
                            height: 48,
                            borderRadius: 24,
                            backgroundColor: 'rgba(5,4,12,0.55)',
                            alignItems: 'center',
                            justifyContent: 'center'
                          }}
                        >
                          <Icon name='play' color='#fff' fill />
                        </View>
                      </View>
                    ) : null}
                    {video && file.duration ? (
                      <View style={[badge, { bottom: 6, end: 6 }]}>
                        <T size={11} mono color='#fff'>
                          {clockOf(file.duration)}
                        </T>
                      </View>
                    ) : null}
                    {at === 3 && media.length > 4 ? (
                      <View
                        style={{
                          position: 'absolute',
                          top: 0,
                          bottom: 0,
                          left: 0,
                          right: 0,
                          backgroundColor: 'rgba(5,4,12,0.55)',
                          alignItems: 'center',
                          justifyContent: 'center'
                        }}
                      >
                        <T size={22} weight={700} color='#fff'>
                          {'+' + (media.length - 4)}
                        </T>
                      </View>
                    ) : null}
                  </Pressable>
                )
              })}
            </View>
          ))}
          <StatusLine
            state={state}
            author={author}
            over
            onRetry={() => retryFiles(roomId, message.id)}
          />
        </View>
      ) : null}
      {others.map(({ file, index }) => (
        <FileCard
          key={index}
          file={file}
          link={linkOf(index)}
          mine={mine}
          onLongPress={onLongPress}
        />
      ))}
      {count === 0 ? (
        <StatusLine state={state} author={author} onRetry={() => retryFiles(roomId, message.id)} />
      ) : null}
    </View>
  )
}

const badge = {
  position: 'absolute' as const,
  paddingHorizontal: 6,
  paddingVertical: 2,
  borderRadius: 6,
  backgroundColor: 'rgba(5,4,12,0.62)'
}

function FileCard({
  file,
  link,
  mine,
  onLongPress
}: {
  file: any
  link: string | null
  mine: boolean
  onLongPress: () => void
}) {
  const theme = useTheme()
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const name = String(file?.name || '')
  const type = String(file?.type || '')
  const ink = mine ? theme.onAccent : theme.text
  const save = async () => {
    if (!link || saving) return
    setSaving(true)
    setFailed(false)
    try {
      const saved = await saveToCache(link, name)
      await Sharing.shareAsync(saved.uri, { dialogTitle: name, mimeType: type || undefined })
    } catch {
      setFailed(true)
    } finally {
      setSaving(false)
    }
  }
  return (
    <View
      style={{
        minWidth: 220,
        gap: 8,
        paddingVertical: 8,
        paddingStart: 10,
        paddingEnd: 8,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: mine ? 'rgba(26,16,48,0.16)' : theme.border,
        backgroundColor: mine ? 'rgba(26,16,48,0.14)' : theme.surface2
      }}
    >
      <Pressable
        onLongPress={onLongPress}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}
        accessible={false}
      >
        <FileIcon name={name} type={type} mine={mine} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T size={14} weight={600} color={ink} numberOfLines={1}>
            {name}
          </T>
          <FitText
            size={12}
            color={ink}
            style={{ opacity: 0.75 }}
            shown={
              failed
                ? t("Couldn't save it. Try again")
                : kindOf(file) + ' · ' + sizeOf(file?.size || 0)
            }
            variants={[
              t("Couldn't save it. Try again"),
              kindOf(file) + ' · ' + sizeOf(file?.size || 0)
            ]}
          />
        </View>
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={t('Save {name}', { name })}
          onPress={save}
          disabled={!link || saving}
          style={{
            width: 40,
            height: 40,
            borderRadius: 20,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: link ? 1 : 0.4
          }}
        >
          {saving ? (
            <ActivityIndicator color={ink} />
          ) : (
            <Icon name='download' size={20} color={ink} />
          )}
        </Pressable>
      </Pressable>
      {AUDIO.test(type) && link ? <AudioFile link={link} mine={mine} /> : null}
    </View>
  )
}

// A sound shared as a file plays in its card
function AudioFile({ link, mine }: { link: string; mine: boolean }) {
  const theme = useTheme()
  const player: VideoPlayer = useVideoPlayer(link)
  const [playing, setPlaying] = useState(false)
  useEffect(() => {
    const sub = player.addListener('playingChange', ({ isPlaying }) => setPlaying(isPlaying))
    return () => sub.remove()
  }, [player])
  const ink = mine ? theme.onAccent : theme.text
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={playing ? t('Pause') : t('Play')}
      onPress={() => (playing ? player.pause() : player.play())}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
    >
      <Icon name={playing ? 'pause' : 'play'} size={18} color={ink} fill />
      <T size={13} weight={600} color={ink}>
        {playing ? t('Pause') : t('Play')}
      </T>
    </Pressable>
  )
}

// A big file (13.20) is the desktop's: its card names it, and where to get it
function BigCard({ file, mine }: { file: any; mine: boolean }) {
  const theme = useTheme()
  const ink = mine ? theme.onAccent : theme.text
  const name = String(file?.name || '')
  return (
    <View
      style={{
        minWidth: 220,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 8,
        paddingStart: 10,
        paddingEnd: 10,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: mine ? 'rgba(26,16,48,0.16)' : theme.border,
        backgroundColor: mine ? 'rgba(26,16,48,0.14)' : theme.surface2
      }}
    >
      <FileIcon name={name} type={String(file?.type || '')} mine={mine} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T size={14} weight={600} color={ink} numberOfLines={1}>
          {name}
        </T>
        <T size={12} color={ink} style={{ opacity: 0.75 }}>
          {kindOf(file) + ' · ' + sizeOf(file?.size || 0)}
        </T>
        <T size={12} color={ink} style={{ opacity: 0.85 }}>
          {t('A big file: download it in Capy on a computer')}
        </T>
      </View>
    </View>
  )
}

// Freed up on this device (9.9): the message stays for everyone; Download again brings it back from
// someone who has it (restore-files, answered by files-restored, or an error when nobody online
// has it)
export function Removed({
  roomId,
  message,
  mine
}: {
  roomId: string
  message: any
  mine: boolean
}) {
  const theme = useTheme()
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle')
  bus.useWorker('error', (m) => {
    if (m.request === 'restore-files' && m.roomId === roomId && state === 'busy') setState('failed')
  })
  const ink = mine ? theme.onAccent : theme.text2
  return (
    <View style={{ gap: 8, paddingVertical: 4, minWidth: 200 }}>
      <T size={13} color={ink} style={{ fontStyle: 'italic' }}>
        {state === 'failed'
          ? t('Nothing came in 10 s from the devices connected to you. Try again.')
          : t('Removed from this device to free up space')}
      </T>
      <Pressable
        accessibilityRole='button'
        disabled={state === 'busy'}
        onPress={() => {
          setState('busy')
          bus.send({ type: 'restore-files', roomId, messageId: message.id })
        }}
        style={{
          alignSelf: 'flex-start',
          minHeight: 36,
          paddingHorizontal: 14,
          borderRadius: 18,
          justifyContent: 'center',
          borderWidth: 1,
          borderColor: mine ? 'rgba(26,16,48,0.2)' : theme.accentBorder,
          backgroundColor: mine ? 'rgba(26,16,48,0.1)' : theme.accentSoft
        }}
      >
        <FitText
          size={13}
          weight={600}
          color={mine ? theme.onAccent : theme.accent}
          shown={state === 'busy' ? t('Downloading…') : t('Download again')}
          variants={[t('Downloading…'), t('Download again')]}
        />
      </Pressable>
    </View>
  )
}
