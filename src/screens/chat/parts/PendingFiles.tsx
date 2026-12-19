// Your files on their way into the room (the desktop's files.js pendingRow), as your newest message:
// the photos and videos as this phone has them, the other files as cards, a bar and what the worker
// said: "Adding report.pdf · 42%", and once it measured the read, "3.2 of 7.6 MB · 38 MB/s · about
// 5 s left". None of it has reached anyone yet, so it is "adding", never "sending". A send that
// failed says so, with Retry and Remove.
import { Image, Pressable, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import { Icon, T } from '../../../ui'
import { removeJob, retryJob, type Job } from '../lib/files'
import { PHOTO, VIDEO, kindOf, measuredParts, sizeOf } from '../lib/words'
import { FileIcon } from './FilesView'

function sendText(job: Job, percent: number) {
  if (!(job.speed && job.speed > 0)) return percent + '%'
  const left = job.steady ? Math.ceil((job.total - job.sent) / job.speed) : null
  const done = t('{done} of {size}', { done: sizeOf(job.sent), size: sizeOf(job.total) })
  return [percent + '%', done, ...measuredParts({ speed: job.speed, left })].join(' · ')
}

export function PendingFiles({ job }: { job: Job }) {
  const theme = useTheme()
  const media = job.items.filter(
    (item) => PHOTO.test(item.picked.type) || VIDEO.test(item.picked.type)
  )
  const others = job.items.filter((item) => !media.includes(item))
  // an unknown size is no 100%: the bar waits at 0 until the worker counts bytes (P6)
  const percent = job.total ? Math.min(100, Math.round((job.sent / job.total) * 100)) : 0
  const what =
    job.items.length === 1
      ? t('Adding {name}', { name: job.items[0].picked.name })
      : t('Adding {count} files', { count: job.items.length })
  const failed = job.state === 'failed'
  const side = media.length === 1 ? 200 : 98
  return (
    <View style={{ alignSelf: 'flex-end', maxWidth: '86%', alignItems: 'flex-end', gap: 4 }}>
      <View
        style={{
          padding: 5,
          gap: 5,
          borderRadius: 18,
          borderBottomEndRadius: 6,
          backgroundColor: theme.isDark ? theme.accentLight : theme.accent,
          opacity: failed ? 1 : 0.8
        }}
      >
        {media.length > 0 ? (
          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              gap: 3,
              width: media.length === 1 ? side : side * 2 + 3
            }}
          >
            {media.slice(0, 4).map((item, i) => (
              <View
                key={i}
                style={{
                  width: side,
                  height: side,
                  borderRadius: 12,
                  overflow: 'hidden',
                  backgroundColor: theme.surface2
                }}
              >
                {PHOTO.test(item.picked.type) ? (
                  <Image source={{ uri: item.picked.uri }} style={{ width: side, height: side }} />
                ) : (
                  <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name='video' color={theme.text3} />
                  </View>
                )}
              </View>
            ))}
          </View>
        ) : null}
        {others.map((item, i) => (
          <View
            key={i}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              padding: 8,
              borderRadius: 14,
              backgroundColor: 'rgba(26,16,48,0.14)'
            }}
          >
            <FileIcon name={item.picked.name} type={item.picked.type} mine />
            <View style={{ flexShrink: 1 }}>
              <T size={14} weight={600} color={theme.onAccent} numberOfLines={1}>
                {item.picked.name}
              </T>
              <T size={12} color={theme.onAccent} style={{ opacity: 0.75 }}>
                {kindOf(item.picked) + ' · ' + sizeOf(item.picked.size)}
              </T>
            </View>
          </View>
        ))}
        {!failed ? (
          <View
            accessibilityRole='progressbar'
            accessibilityLabel={t('Adding to the room')}
            accessibilityValue={{ min: 0, max: 100, now: percent, text: sendText(job, percent) }}
            style={{
              height: 3,
              borderRadius: 2,
              backgroundColor: 'rgba(26,16,48,0.2)',
              marginHorizontal: 4
            }}
          >
            <View
              style={{
                width: `${percent}%`,
                height: 3,
                borderRadius: 2,
                backgroundColor: theme.onAccent
              }}
            />
          </View>
        ) : null}
        {job.caption ? (
          <T size={16} color={theme.onAccent} style={{ paddingHorizontal: 8, paddingBottom: 4 }}>
            {job.caption}
          </T>
        ) : null}
      </View>
      {failed ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Icon name='warn' size={14} color={theme.danger} />
          <T size={12} color={theme.danger}>
            {t("Couldn't send")}
          </T>
          <Pressable accessibilityRole='button' hitSlop={10} onPress={() => retryJob(job)}>
            <T size={12} weight={700} color={theme.accent}>
              {t('Retry')}
            </T>
          </Pressable>
          <Pressable accessibilityRole='button' hitSlop={10} onPress={() => removeJob(job)}>
            <T size={12} weight={700} color={theme.text3}>
              {t('Remove')}
            </T>
          </Pressable>
        </View>
      ) : (
        <T size={11.5} color={theme.text4} numberOfLines={1}>
          {what + (job.state === 'sent' ? '' : ' · ' + sendText(job, percent))}
        </T>
      )}
    </View>
  )
}
