Pod::Spec.new do |s|
  s.name           = 'CapyOta'
  s.version        = '1.0.0'
  s.summary        = "Capy's boot guard for the over-the-air bundle"
  s.description    = "Boots the app's own bundle when an over-the-air bundle stopped before it said it had started"
  s.license        = 'AGPL-3.0-only'
  s.author         = 'Ciranda'
  s.homepage       = 'https://capy.ciranda.dev'
  s.platforms      = { :ios => '15.1' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.{h,m,swift}'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
