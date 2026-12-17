Pod::Spec.new do |s|
  s.name           = 'TripmeshNative'
  s.version        = '0.1.0'
  s.summary        = 'TripMesh offline networking: hotspot join and MultipeerConnectivity'
  s.description    = 'Joins a host phone hotspot from a QR code, and links iPhones directly with MultipeerConnectivity.'
  s.author         = ''
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.swift_version  = '5.9'

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'NetworkExtension', 'MultipeerConnectivity', 'CoreBluetooth', 'UserNotifications'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
