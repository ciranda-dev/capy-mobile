// A video message in its bubble (3.1, the desktop's clips.js): a frame of it before you press Play,
// at its own shape, its length, and Play; it plays from its pieces in order, following the pieces
// as they come while they're on their way. What this phone has of them is said as the files say it
// (incoming.js), and Play waits while nobody has them. The playing is the media area's.
import { useEffect, useState } from 'react'
import { Image, Pressable, View } from 'react-native'
import { t } from '../../../i18n'
import { Icon, T } from '../../../ui'
import { askClip, useClip } from '../lib/clips'
import { retryFiles, useFiles } from '../lib/files'
import { StatusLine } from './FilesView'
import { DownloadCard } from './DownloadCard'
import { clock } from '../lib/words'
import { getMedia } from './media'

const WIDTH = 220
const posters = new Map<string, { uri: string; width: number; height: number }>()

export function ClipPlayer({
  roomId,
  message,
  mine,
  author,
  onLongPress
}: {
  roomId: string
  message: any
  mine: boolean
  author: string
  onLongPress: () => void
}) {
  const clip = useClip(message.id)
  const files = useFiles(roomId, message.id)
  const [poster, setPoster] = useState(posters.get(message.id) || null)
  const [shape, setShape] = useState<number>(poster ? poster.width / poster.height : 4 / 3)
  const [playing, setPlaying] = useState(false)
  const [problem, setProblem] = useState('')
  const media = getMedia()

  useEffect(() => {
    askClip(roomId, message.id)
  }, [roomId, message.id])

  // the poster once its piece is here or coming
  const first = clip?.links[0] || null
  const state = files?.status?.state
  useEffect(() => {
    if (poster || !first || !media?.posterOf) return
    if (clip?.done && state !== 'done' && state !== 'downloading') return
    let live = true
    media
      .posterOf(first)
      .then((frame) => {
        if (!live || !frame) return
        posters.set(message.id, frame)
        setPoster(frame)
        if (frame.width && frame.height) setShape(frame.width / frame.height)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [first, state, clip?.done, poster, media, message.id])

  const count = clip?.links.filter(Boolean).length ?? 0
  const blocked = state === 'waiting' || state === 'locked' || state === 'failed'
  const height = Math.round(WIDTH / Math.min(1.9, Math.max(0.56, shape)))
  const note = problem
    ? problem
    : !clip?.known
      ? t('Loading…')
      : count > 0 || blocked
        ? ''
        : clip.done
          ? t('Nothing was recorded')
          : mine
            ? t('Sending…')
            : t('Loading…')
  // its measured length when the clip carries one; a count of its pieces is no length (P7)
  const length = clip?.meta?.duration ? clock(clip.meta.duration) : ''

  // Download automatically is off (16s), or this sender's clips passed the minute's: it waits
  if (state === 'manual') {
    return (
      <DownloadCard
        roomId={roomId}
        messageId={message.id}
        mine={mine}
        icon='video'
        what={t('Video message')}
        length={length || null}
        size={files?.status?.size || null}
      />
    )
  }

  return (
    <View
      style={{
        width: WIDTH,
        height,
        borderRadius: 14,
        overflow: 'hidden',
        backgroundColor: '#05040a'
      }}
    >
      {playing && media ? (
        <media.ClipVideo
          links={clip?.links || []}
          done={!!clip?.done}
          playing
          style={{ width: WIDTH, height }}
          onEnded={() => setPlaying(false)}
          onSize={(w, h) => w && h && setShape(w / h)}
          onError={() => {
            setPlaying(false)
            setProblem(t("This video message can't play"))
          }}
        />
      ) : (
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={t('Play video message')}
          accessibilityState={{ disabled: blocked }}
          onPress={() => {
            if (!media) {
              setProblem(t("Can't play"))
              return
            }
            if (!blocked && count > 0) setPlaying(true)
          }}
          onLongPress={onLongPress}
          style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}
        >
          {poster ? (
            <Image
              source={{ uri: poster.uri }}
              style={{ position: 'absolute', width: WIDTH, height }}
              resizeMode='cover'
            />
          ) : null}
          <View
            style={{
              width: 52,
              height: 52,
              borderRadius: 26,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: 'rgba(5,4,12,0.55)'
            }}
          >
            <Icon name='play' color='#fff' fill />
          </View>
          {note ? (
            <T size={12} color='#fff' style={{ marginTop: 8, opacity: 0.85 }}>
              {note}
            </T>
          ) : null}
        </Pressable>
      )}
      {length && !playing ? (
        <View
          pointerEvents='none'
          style={{
            position: 'absolute',
            top: 8,
            start: 8,
            paddingHorizontal: 6,
            paddingVertical: 2,
            borderRadius: 6,
            backgroundColor: 'rgba(5,4,12,0.62)',
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4
          }}
        >
          <Icon name='video' size={12} color='#fff' />
          <T size={11} mono color='#fff'>
            {length}
          </T>
        </View>
      ) : null}
      {!playing ? (
        <StatusLine
          state={files}
          author={author}
          over
          onRetry={() => retryFiles(roomId, message.id)}
        />
      ) : null}
    </View>
  )
}
