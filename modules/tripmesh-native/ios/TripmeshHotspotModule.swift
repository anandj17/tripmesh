import ExpoModulesCore
import NetworkExtension

/// iOS half of the offline hotspot: iPhones can't host a hotspot from an app,
/// but they can join one (e.g. an Android host's) from a QR code.
public class TripmeshHotspotModule: Module {
  private var joinedSsid: String?

  public func definition() -> ModuleDefinition {
    Name("TripmeshHotspot")

    Events("onHostStopped", "onJoinLost")

    Function("canHost") { false }

    Function("isHosting") { false }

    AsyncFunction("startHost") { (promise: Promise) in
      promise.reject("UNSUPPORTED", "iPhones can't start a hotspot from an app. Let an Android phone host.")
    }

    AsyncFunction("stopHost") {}

    AsyncFunction("joinNetwork") { (ssid: String, password: String, security: String, promise: Promise) in
      let config: NEHotspotConfiguration
      if security == "open" || password.isEmpty {
        config = NEHotspotConfiguration(ssid: ssid)
      } else {
        config = NEHotspotConfiguration(ssid: ssid, passphrase: password, isWEP: false)
      }
      config.joinOnce = false
      NEHotspotConfigurationManager.shared.apply(config) { error in
        if let error = error as NSError? {
          if error.domain == NEHotspotConfigurationErrorDomain
            && error.code == NEHotspotConfigurationError.alreadyAssociated.rawValue {
            self.joinedSsid = ssid
            promise.resolve(nil)
            return
          }
          if error.domain == NEHotspotConfigurationErrorDomain
            && error.code == NEHotspotConfigurationError.userDenied.rawValue {
            promise.reject("JOIN_CANCELLED", "You cancelled joining \(ssid).")
            return
          }
          promise.reject("JOIN_FAILED", "Could not join \(ssid): \(error.localizedDescription)")
          return
        }
        self.joinedSsid = ssid
        promise.resolve(nil)
      }
    }

    AsyncFunction("leaveNetwork") {
      if let ssid = self.joinedSsid {
        NEHotspotConfigurationManager.shared.removeConfiguration(forSSID: ssid)
        self.joinedSsid = nil
      }
    }

    Function("localAddresses") { () -> [[String: String]] in
      return []
    }
  }
}
