// Voice messages and the call's sounds. A voice message plays from a WAV file the codec worklet
// decoded it into (AVAudioPlayer: seek, and speed with enableRate); a tone is PCM JavaScript
// synthesized as the desktop's tones.js does, played once or looped. Outside a call the session is
// .playback for a message (it plays with the ring/silent switch off, as a voice note should) and
// .ambient for a ring (the silent switch silences it). Apple's docs: AVAudioPlayer, AVAudioSession.
import AVFoundation

final class CapyPlayers: NSObject, AVAudioPlayerDelegate {
  static let shared = CapyPlayers()
  private var players: [String: AVAudioPlayer] = [:]
  private var tones: [String: AVAudioPlayer] = [:]
  var onPlayer: ((String, String) -> Void)?

  func playbackSession() {
    if CapyAudio.shared.running { return } // a call's session plays it as it is
    let session = AVAudioSession.sharedInstance()
    try? session.setCategory(.playback, mode: .spokenAudio, options: [])
    try? session.setActive(true)
  }

  private func ambientSession() {
    if CapyAudio.shared.running { return }
    let session = AVAudioSession.sharedInstance()
    try? session.setCategory(.ambient, mode: .default, options: [.mixWithOthers])
    try? session.setActive(true)
  }

  // MARK: files

  func load(_ id: String, _ path: String) throws -> Double {
    let url = path.hasPrefix("file://") ? URL(string: path)! : URL(fileURLWithPath: path)
    let player = try AVAudioPlayer(contentsOf: url)
    player.enableRate = true
    player.delegate = self
    player.prepareToPlay()
    players[id]?.stop()
    players[id] = player
    return player.duration * 1000
  }

  func play(_ id: String) {
    guard let player = players[id] else { return }
    playbackSession()
    player.play()
    onPlayer?(id, "playing")
  }

  func pause(_ id: String) {
    guard let player = players[id] else { return }
    player.pause()
    onPlayer?(id, "paused")
  }

  func seek(_ id: String, _ ms: Double) {
    guard let player = players[id] else { return }
    player.currentTime = max(0, min(player.duration, ms / 1000))
  }

  func setRate(_ id: String, _ rate: Double) {
    players[id]?.rate = Float(max(0.5, min(2, rate)))
  }

  func state(_ id: String) -> [String: Any] {
    guard let player = players[id] else { return ["position": 0, "duration": 0, "playing": false] }
    return [
      "position": player.currentTime * 1000, "duration": player.duration * 1000,
      "playing": player.isPlaying
    ]
  }

  func release(_ id: String) {
    players[id]?.stop()
    players.removeValue(forKey: id)
  }

  // Every player and tone stops (a new JavaScript runtime holds none of them)
  func reset() {
    for player in players.values { player.stop() }
    players.removeAll()
    for player in tones.values { player.stop() }
    tones.removeAll()
  }

  func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
    guard let id = players.first(where: { $0.value === player })?.key else { return }
    player.currentTime = 0
    onPlayer?(id, "ended")
  }

  // MARK: tones

  // pcm: mono 48 kHz s16le; a loop repeats it whole (its length is the loop's period)
  func tone(_ id: String, _ pcm: Data, loop: Bool, ring: Bool) throws {
    stopTone(id)
    if ring { ambientSession() } else { playbackSession() }
    let player = try AVAudioPlayer(data: wav(pcm))
    player.numberOfLoops = loop ? -1 : 0
    player.prepareToPlay()
    player.play()
    tones[id] = player
  }

  func stopTone(_ id: String) {
    tones[id]?.stop()
    tones.removeValue(forKey: id)
  }

  private func wav(_ pcm: Data) -> Data {
    var data = Data()
    func u32(_ v: UInt32) { var x = v.littleEndian; withUnsafeBytes(of: &x) { data.append(contentsOf: $0) } }
    func u16(_ v: UInt16) { var x = v.littleEndian; withUnsafeBytes(of: &x) { data.append(contentsOf: $0) } }
    data.append(contentsOf: Array("RIFF".utf8))
    u32(UInt32(36 + pcm.count))
    data.append(contentsOf: Array("WAVEfmt ".utf8))
    u32(16)
    u16(1) // PCM
    u16(1) // mono
    u32(48000)
    u32(48000 * 2)
    u16(2)
    u16(16)
    data.append(contentsOf: Array("data".utf8))
    u32(UInt32(pcm.count))
    data.append(pcm)
    return data
  }
}
