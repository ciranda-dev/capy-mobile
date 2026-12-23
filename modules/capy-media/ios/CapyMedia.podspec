Pod::Spec.new do |s|
  s.name           = 'CapyMedia'
  s.version        = '1.0.0'
  s.summary        = "Capy's microphone, speaker, camera and pictures (src/media/README.md)"
  s.description    = "Capy's microphone, speaker, camera and pictures; the codecs run in Bare"
  s.license        = 'AGPL-3.0-only'
  s.author         = 'Ciranda'
  s.homepage       = 'https://capy.ciranda.dev'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.dependency 'CirandaBackdrop'

  s.frameworks = 'AVFoundation', 'AVKit', 'Accelerate', 'AudioToolbox', 'CallKit', 'CoreMedia', 'CoreVideo', 'PushKit', 'ReplayKit'
  s.source_files = '**/*.{h,m,swift}'
  # libDF for the noise suppression, when scripts/deepfilternet.sh has built it
  deepfilternet = File.exist?(File.join(__dir__, 'DeepFilterNet.xcframework'))
  s.vendored_frameworks = 'DeepFilterNet.xcframework' if deepfilternet
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule',
    'SWIFT_ACTIVE_COMPILATION_CONDITIONS' => deepfilternet ? '$(inherited) CAPY_DEEPFILTERNET' : '$(inherited)'
  }
end
