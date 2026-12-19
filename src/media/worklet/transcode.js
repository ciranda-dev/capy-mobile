// A video message for iOS's player: AVFoundation plays neither WebM nor VP8, so the desktop's
// WebM (VP8 + Opus) is made an MP4 of H.264 (VideoToolbox, the phone's own encoder, through
// bare-ffmpeg's h264_videotoolbox) and AAC (FFmpeg's own encoder), fragmented so it is written
// front to back with no seeking. Android plays the WebM itself and never comes here.
const ff = require('bare-ffmpeg')

const { sampleFormats, pixelFormats, mediaTypes, formatFlags, codecFlags } = ff.constants
const RATE = 48000
const AAC_FRAME = 1024

function toMp4(buffer) {
  const input = new ff.InputFormatContext(new ff.IOContext(buffer))
  const chunks = []
  const io = new ff.IOContext(65536, {
    onwrite: (chunk) => {
      chunks.push(Buffer.from(chunk))
    }
  })
  const format = new ff.OutputFormat('mp4')
  const output = new ff.OutputFormatContext(format, io)
  const packet = new ff.Packet()
  const frame = new ff.Frame()
  const made = []
  let width = 0
  let height = 0
  try {
    const videoIn = input.getBestStream(mediaTypes.VIDEO)
    const audioIn = input.getBestStream(mediaTypes.AUDIO)
    if (!videoIn) throw new Error('The recording has no picture')
    const videoDecoder = videoIn.decoder()
    videoDecoder.open()
    made.push(videoDecoder)
    width = videoIn.codecParameters.width
    height = videoIn.codecParameters.height

    const video = new ff.CodecContext(new ff.Encoder('h264_videotoolbox'))
    video.width = width
    video.height = height
    video.pixelFormat = pixelFormats.YUV420P
    video.timeBase = new ff.Rational(1, 1000)
    video.frameRate = new ff.Rational(30, 1)
    video.gopSize = 60
    if (format.flags & formatFlags.GLOBALHEADER) video.flags |= codecFlags.GLOBAL_HEADER
    const videoOptions = ff.Dictionary.from({ b: '2000000', allow_sw: '1', realtime: '0' })
    try {
      video.open(videoOptions)
    } finally {
      videoOptions.destroy()
    }
    made.push(video)
    const videoOut = output.createStream()
    videoOut.codecParameters.fromContext(video)
    videoOut.timeBase = video.timeBase

    let audio = null
    let audioOut = null
    let audioDecoder = null
    let resampler = null
    let fifo = null
    if (audioIn) {
      audioDecoder = audioIn.decoder()
      audioDecoder.open()
      made.push(audioDecoder)
      audio = new ff.CodecContext(new ff.Encoder('aac'))
      audio.sampleRate = RATE
      audio.sampleFormat = sampleFormats.FLTP
      audio.channelLayout = 'MONO'
      audio.timeBase = new ff.Rational(1, RATE)
      if (format.flags & formatFlags.GLOBALHEADER) audio.flags |= codecFlags.GLOBAL_HEADER
      const audioOptions = ff.Dictionary.from({ b: '96000' })
      try {
        audio.open(audioOptions)
      } finally {
        audioOptions.destroy()
      }
      made.push(audio)
      audioOut = output.createStream()
      audioOut.codecParameters.fromContext(audio)
      audioOut.timeBase = audio.timeBase
      fifo = new ff.AudioFIFO(sampleFormats.FLTP, 1, AAC_FRAME * 4)
    }

    const header = ff.Dictionary.from({ movflags: 'frag_keyframe+empty_moov+default_base_moof' })
    try {
      output.writeHeader(header)
    } finally {
      header.destroy()
    }

    const out = new ff.Packet()
    const write = (encoder, stream) => {
      while (encoder.receivePacket(out)) {
        out.streamIndex = stream.index
        out.rescaleTimestamps(encoder.timeBase, stream.timeBase)
        output.writeFrame(out)
        out.unref()
      }
    }
    const inBase = videoIn.timeBase
    let lastPts = -1
    const sendVideo = (picture) => {
      if (picture) {
        let pts = Math.round((picture.pts * 1000 * inBase.numerator) / inBase.denominator)
        if (!Number.isFinite(pts) || pts <= lastPts) pts = lastPts + 1
        lastPts = pts
        picture.pts = pts
      }
      if (video.sendFrame(picture)) write(video, videoOut)
    }
    let samples = 0
    const converted = new ff.Frame()
    const chunk = new ff.Frame()
    const sendAudio = (sound, flush = false) => {
      if (sound) {
        if (!resampler) {
          resampler = new ff.Resampler(
            audioDecoder.sampleRate,
            audioDecoder.channelLayout,
            audioDecoder.sampleFormat,
            RATE,
            'MONO',
            sampleFormats.FLTP
          )
        }
        converted.unref()
        converted.format = sampleFormats.FLTP
        converted.channelLayout = 'MONO'
        converted.sampleRate = RATE
        converted.nbSamples = sound.nbSamples + 64
        converted.alloc()
        converted.nbSamples = resampler.convert(sound, converted)
        fifo.write(converted)
      }
      while (fifo.size >= AAC_FRAME || (flush && fifo.size > 0)) {
        const n = Math.min(AAC_FRAME, fifo.size)
        chunk.unref()
        chunk.format = sampleFormats.FLTP
        chunk.channelLayout = 'MONO'
        chunk.sampleRate = RATE
        chunk.nbSamples = n
        chunk.alloc()
        fifo.read(chunk, n)
        chunk.pts = samples
        samples += n
        if (audio.sendFrame(chunk)) write(audio, audioOut)
      }
      if (flush && audio.sendFrame(null)) write(audio, audioOut)
    }

    while (input.readFrame(packet)) {
      if (packet.streamIndex === videoIn.index) {
        if (videoDecoder.sendPacket(packet)) {
          while (videoDecoder.receiveFrame(frame)) sendVideo(frame)
        }
      } else if (audioIn && packet.streamIndex === audioIn.index) {
        if (audioDecoder.sendPacket(packet)) {
          while (audioDecoder.receiveFrame(frame)) sendAudio(frame)
        }
      }
      packet.unref()
    }
    sendVideo(null)
    if (audio) sendAudio(null, true)
    output.writeTrailer()
    out.destroy()
    converted.destroy()
    chunk.destroy()
    resampler?.destroy()
    fifo?.destroy()
    return { data: Buffer.concat(chunks), width, height }
  } finally {
    for (const item of made) item.destroy()
    output.destroy()
    input.destroy()
    packet.destroy()
    frame.destroy()
  }
}

module.exports = { toMp4 }
