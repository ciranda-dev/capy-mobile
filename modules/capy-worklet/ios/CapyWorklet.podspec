Pod::Spec.new do |s|
  s.name           = 'CapyWorklet'
  s.version        = '1.0.0'
  s.summary        = "Capy's Bare worklets, their pipes read and written off the JavaScript thread"
  s.description    = "Bare Kit's worklets (BareWorklet, BareIPC) with their IPC handled on queues of their own, handed to JavaScript in batches (src/worker/worklet.ts)"
  s.license        = 'AGPL-3.0-only'
  s.author         = 'Ciranda'
  s.homepage       = 'https://capy.ciranda.dev'
  s.platforms      = { :ios => '15.1' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  # Bare Kit's framework (BareKit.xcframework, its public BareWorklet and BareIPC), as
  # react-native-bare-kit vendors it with the worklets' linked addons
  s.dependency 'react-native-bare-kit'

  s.source_files = '**/*.{h,m,swift}'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
