Pod::Spec.new do |s|
  s.name           = 'CapyMedia'
  s.version        = '1.0.0'
  s.summary        = "Capy's microphone, speaker, camera and pictures (src/media/README.md)"
  s.description    = "Capy's microphone, speaker, camera and pictures; the codecs run in Bare"
  s.license        = 'AGPL-3.0-only'
  s.author         = 'Ciranda'
  s.homepage       = 'https://capy.ciranda.dev'
  s.platforms      = { :ios => '15.1' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  # 1.0.20: the background effect's engine, which CapyCamera calls before it packs a frame
  s.dependency 'CirandaBackdrop'

  s.frameworks = 'AVFoundation', 'Accelerate', 'AudioToolbox', 'CoreMedia', 'CoreVideo', 'ReplayKit'
  s.source_files = '**/*.{h,m,swift}'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
