require 'json'

properties = File.join(__dir__, '..', '..', '..', 'ios', 'Podfile.properties.json')
push = File.exist?(properties) && JSON.parse(File.read(properties))['capy.push'] == 'true'

Pod::Spec.new do |s|
  s.name           = 'CapyPush'
  s.version        = '1.0.0'
  s.summary        = "Capy's push topics and the table its notification extension reads (src/push/index.ts)"
  s.description    = "Capy's push on iOS: Firebase Messaging's topics for blind-push, started only when the person turns it on"
  s.license        = 'AGPL-3.0-only'
  s.author         = 'Ciranda'
  s.homepage       = 'https://capy.ciranda.dev'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  if push
    s.dependency 'FirebaseCore'
    s.dependency 'FirebaseInstallations'
    s.dependency 'FirebaseMessaging'
  end

  s.source_files = '**/*.{h,m,swift}'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
