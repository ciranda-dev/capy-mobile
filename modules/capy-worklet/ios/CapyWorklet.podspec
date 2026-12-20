Pod::Spec.new do |s|
  s.name           = 'CapyWorklet'
  s.version        = '1.0.0'
  s.summary        = "Capy's Bare worklets, their pipes read and written off the JavaScript thread"
  s.description    = "Bare Kit's worklets (Worklet, IPC) with their IPC read and written off the JavaScript thread, handed to JavaScript in batches (src/worker/worklet.ts)"
  s.license        = 'AGPL-3.0-only'
  s.author         = 'Ciranda'
  s.homepage       = 'https://capy.ciranda.dev'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  spm_dependency(s,
    url: 'https://github.com/holepunchto/bare-kit-swift',
    requirement: { kind: 'upToNextMajorVersion', minimumVersion: '2.6.0' },
    products: ['BareKit']
  )

  s.source_files = '**/*.{h,m,swift}'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
