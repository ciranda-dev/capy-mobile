Pod::Spec.new do |s|
  s.name           = 'CapyDevice'
  s.version        = '1.0.0'
  s.summary        = "What this phone can give Capy's on-device AI (src/ai/README.md)"
  s.description    = "The app's memory allowance and footprint, the power and heat state, and QVAC's home kept out of backups"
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
