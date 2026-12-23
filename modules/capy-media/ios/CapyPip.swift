import AVKit
import UIKit

final class CapyPip: NSObject, AVPictureInPictureControllerDelegate {
  static let shared = CapyPip()
  var onState: ((Bool) -> Void)?
  private var controller: AVPictureInPictureController?
  private weak var source: UIView?
  private var content: AVPictureInPictureVideoCallViewController?
  private var video: CapyVideoView?
  private var initial: UILabel?
  private var name: UILabel?
  private var recording: UIStackView?
  private var recordingText: UILabel?

  func supported() -> Bool {
    return AVPictureInPictureController.isPictureInPictureSupported()
  }

  func set(on: Bool, stream: String?, name text: String, wide: Bool, recording note: String = "") {
    guard on else { return stop() }
    // a reload or a new root view leaves the controller on a view that is gone
    if controller != nil && source !== sourceView() { stop() }
    if controller == nil { make() }
    guard let content = content else { return }
    video?.setStream(stream)
    video?.isHidden = stream == nil
    initial?.text = text.first.map { String($0).uppercased() } ?? "?"
    name?.text = text
    recordingText?.text = note
    recording?.accessibilityLabel = note
    recording?.isHidden = note.isEmpty
    content.preferredContentSize =
      wide ? CGSize(width: 1920, height: 1080) : CGSize(width: 1080, height: 1920)
  }

  private func make() {
    guard supported(), let source = sourceView() else {
      NSLog("capy-media: no picture in picture: \(supported() ? "no window yet" : "not supported")")
      return
    }
    let content = AVPictureInPictureVideoCallViewController()
    content.view.backgroundColor = UIColor(red: 7 / 255, green: 6 / 255, blue: 13 / 255, alpha: 1)
    let initial = UILabel()
    initial.font = .systemFont(ofSize: 24, weight: .bold)
    initial.textColor = .white
    initial.textAlignment = .center
    initial.backgroundColor = UIColor(white: 1, alpha: 0.14)
    initial.layer.cornerRadius = 28
    initial.clipsToBounds = true
    let name = UILabel()
    name.font = .systemFont(ofSize: 14, weight: .semibold)
    name.textColor = UIColor(red: 242 / 255, green: 238 / 255, blue: 248 / 255, alpha: 1)
    name.textAlignment = .center
    name.adjustsFontSizeToFitWidth = true
    name.minimumScaleFactor = 0.7
    let face = UIStackView(arrangedSubviews: [initial, name])
    face.axis = .vertical
    face.alignment = .center
    face.spacing = 8
    let video = CapyVideoView()
    // nobody is recorded without seeing it, in the small window too
    let dot = UIView()
    dot.backgroundColor = .systemRed
    dot.layer.cornerRadius = 4
    let recordingText = UILabel()
    recordingText.font = .systemFont(ofSize: 11, weight: .bold)
    recordingText.textColor = .white
    let recording = UIStackView(arrangedSubviews: [dot, recordingText])
    recording.axis = .horizontal
    recording.alignment = .center
    recording.spacing = 4
    recording.isLayoutMarginsRelativeArrangement = true
    recording.layoutMargins = UIEdgeInsets(top: 2, left: 6, bottom: 2, right: 6)
    recording.backgroundColor = UIColor(white: 0, alpha: 0.55)
    recording.layer.cornerRadius = 9
    recording.isHidden = true
    recording.isAccessibilityElement = true
    for view in [face, video, recording] as [UIView] {
      view.translatesAutoresizingMaskIntoConstraints = false
      content.view.addSubview(view)
    }
    NSLayoutConstraint.activate([
      initial.widthAnchor.constraint(equalToConstant: 56),
      initial.heightAnchor.constraint(equalToConstant: 56),
      face.centerXAnchor.constraint(equalTo: content.view.centerXAnchor),
      face.centerYAnchor.constraint(equalTo: content.view.centerYAnchor),
      face.leadingAnchor.constraint(greaterThanOrEqualTo: content.view.leadingAnchor, constant: 8),
      face.trailingAnchor.constraint(lessThanOrEqualTo: content.view.trailingAnchor, constant: -8),
      video.topAnchor.constraint(equalTo: content.view.topAnchor),
      video.bottomAnchor.constraint(equalTo: content.view.bottomAnchor),
      video.leadingAnchor.constraint(equalTo: content.view.leadingAnchor),
      video.trailingAnchor.constraint(equalTo: content.view.trailingAnchor),
      dot.widthAnchor.constraint(equalToConstant: 8),
      dot.heightAnchor.constraint(equalToConstant: 8),
      recording.topAnchor.constraint(equalTo: content.view.topAnchor, constant: 8),
      recording.leadingAnchor.constraint(equalTo: content.view.leadingAnchor, constant: 8)
    ])
    let made = AVPictureInPictureController(
      contentSource: .init(activeVideoCallSourceView: source, contentViewController: content))
    made.canStartPictureInPictureAutomaticallyFromInline = true
    made.delegate = self
    controller = made
    self.source = source
    self.content = content
    self.video = video
    self.initial = initial
    self.name = name
    self.recording = recording
    self.recordingText = recordingText
  }

  private func stop() {
    guard let made = controller else { return }
    let active = made.isPictureInPictureActive
    made.delegate = nil
    if active { made.stopPictureInPicture() }
    video?.setStream(nil)
    controller = nil
    content = nil
    video = nil
    initial = nil
    name = nil
    recording = nil
    recordingText = nil
    if active { onState?(false) }
  }

  private func sourceView() -> UIView? {
    let windows = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap { $0.windows }
    return (windows.first { $0.isKeyWindow } ?? windows.first)?.rootViewController?.view
  }

  func pictureInPictureControllerDidStartPictureInPicture(_ made: AVPictureInPictureController) {
    onState?(true)
  }

  func pictureInPictureControllerDidStopPictureInPicture(_ made: AVPictureInPictureController) {
    onState?(false)
  }

  func pictureInPictureController(
    _ made: AVPictureInPictureController,
    failedToStartPictureInPictureWithError error: Error
  ) {
    NSLog("capy-media: no picture in picture: \(error.localizedDescription)")
  }
}
