import CoreBluetooth
import ExpoModulesCore
import UIKit
import UserNotifications

/// Bluetooth "I'm nearby" beacons for iOS. Advertising and scanning keep running in the
/// background (bluetooth-peripheral / bluetooth-central background modes); a match posts a
/// local notification natively, so no JavaScript has to run.
public class TripmeshBeaconModule: Module {
  public func definition() -> ModuleDefinition {
    Name("TripmeshBeacon")

    Events("onNearby", "onError")

    OnCreate {
      BeaconManager.shared.emit = { [weak self] name, body in self?.sendEvent(name, body) }
      BeaconManager.shared.restore()
    }

    AsyncFunction("status") { (promise: Promise) in
      BeaconManager.shared.status { promise.resolve($0) }
    }

    AsyncFunction("apply") { (advertise: [String], watch: [[String: String]]) -> [String: Any] in
      return BeaconManager.shared.apply(advertise: advertise, watch: watch)
    }

    Function("setSuppressed") { (keys: [String]) in
      UserDefaults.standard.set(keys, forKey: BeaconManager.suppressedKey)
    }

    Function("setAppActive") { (active: Bool) in
      UserDefaults.standard.set(active, forKey: BeaconManager.activeKey)
    }

    AsyncFunction("requestNotifications") { (promise: Promise) in
      UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { granted, _ in
        promise.resolve(granted)
      }
    }
  }
}

final class BeaconManager: NSObject, CBCentralManagerDelegate, CBPeripheralManagerDelegate {
  static let shared = BeaconManager()
  static let watchKey = "tripmesh.beacon.watch"
  static let advertiseKey = "tripmesh.beacon.advertise"
  static let suppressedKey = "tripmesh.beacon.suppressed"
  static let activeKey = "tripmesh.beacon.appActive"
  static let lastKey = "tripmesh.beacon.last"
  private static let rateSeconds: TimeInterval = 30 * 60

  var emit: (String, [String: Any?]) -> Void = { _, _ in }

  private let queue = DispatchQueue(label: "tripmesh.beacon")
  private var central: CBCentralManager?
  private var peripheral: CBPeripheralManager?
  private var advertise: [CBUUID] = []
  private var watch: [CBUUID] = []

  /// Re-creates the managers if beacons were on, so iOS can restore them after a relaunch.
  func restore() {
    let adv = UserDefaults.standard.stringArray(forKey: Self.advertiseKey) ?? []
    let w = loadWatch()
    if !adv.isEmpty || !w.isEmpty {
      _ = apply(advertise: adv, watch: w, persist: false)
    }
  }

  func apply(advertise: [String], watch: [[String: String]], persist: Bool = true) -> [String: Any] {
    if persist {
      UserDefaults.standard.set(advertise, forKey: Self.advertiseKey)
      if let data = try? JSONSerialization.data(withJSONObject: watch) {
        UserDefaults.standard.set(data, forKey: Self.watchKey)
      }
    }
    let adv = advertise.compactMap { UUID(uuidString: $0) }.map { CBUUID(nsuuid: $0) }
    var seen = Set<String>()
    let w = watch.compactMap { $0["uuid"] }.filter { seen.insert($0.uppercased()).inserted }
      .compactMap { UUID(uuidString: $0) }.map { CBUUID(nsuuid: $0) }
    queue.async {
      self.advertise = adv
      self.watch = w
      if !adv.isEmpty && self.peripheral == nil {
        self.peripheral = CBPeripheralManager(
          delegate: self, queue: self.queue,
          options: [CBPeripheralManagerOptionRestoreIdentifierKey: "tripmesh.peripheral"])
      }
      if !w.isEmpty && self.central == nil {
        self.central = CBCentralManager(
          delegate: self, queue: self.queue,
          options: [CBCentralManagerOptionRestoreIdentifierKey: "tripmesh.central"])
      }
      self.refresh()
    }
    return ["ok": true, "advertising": adv.count, "scanning": !w.isEmpty]
  }

  func status(_ done: @escaping ([String: Any]) -> Void) {
    UNUserNotificationCenter.current().getNotificationSettings { settings in
      let notifications: String
      switch settings.authorizationStatus {
      case .authorized, .provisional, .ephemeral: notifications = "granted"
      case .denied: notifications = "denied"
      default: notifications = "undetermined"
      }
      self.queue.async {
        let bluetooth: String
        switch CBManager.authorization {
        case .denied, .restricted: bluetooth = "unauthorized"
        case .notDetermined: bluetooth = "undetermined"
        default:
          let state = self.central?.state ?? self.peripheral?.state ?? .unknown
          bluetooth = state == .poweredOn ? "on" : state == .poweredOff ? "off" : state == .unsupported ? "unsupported" : "unknown"
        }
        done([
          "bluetooth": bluetooth,
          "notifications": notifications,
          "advertising": self.advertise.count,
          "scanning": !self.watch.isEmpty && self.central?.state == .poweredOn,
        ])
      }
    }
  }

  /// Must run on `queue`.
  private func refresh() {
    if let p = peripheral, p.state == .poweredOn {
      p.stopAdvertising()
      if !advertise.isEmpty {
        p.startAdvertising([CBAdvertisementDataServiceUUIDsKey: advertise])
      }
    }
    if let c = central, c.state == .poweredOn {
      c.stopScan()
      if !watch.isEmpty {
        c.scanForPeripherals(withServices: watch, options: nil)
      }
    }
  }

  private func loadWatch() -> [[String: String]] {
    guard let data = UserDefaults.standard.data(forKey: Self.watchKey),
      let arr = try? JSONSerialization.jsonObject(with: data) as? [[String: String]]
    else { return [] }
    return arr
  }

  // MARK: delegates

  func peripheralManagerDidUpdateState(_ peripheral: CBPeripheralManager) {
    refresh()
  }

  func peripheralManager(_ peripheral: CBPeripheralManager, willRestoreState dict: [String: Any]) {}

  func peripheralManagerDidStartAdvertising(_ peripheral: CBPeripheralManager, error: Error?) {
    if let error = error {
      emit("onError", ["message": "Bluetooth broadcast failed: \(error.localizedDescription)"])
    }
  }

  func centralManagerDidUpdateState(_ central: CBCentralManager) {
    refresh()
  }

  func centralManager(_ central: CBCentralManager, willRestoreState dict: [String: Any]) {}

  func centralManager(
    _ central: CBCentralManager, didDiscover peripheral: CBPeripheral,
    advertisementData: [String: Any], rssi RSSI: NSNumber
  ) {
    let main = advertisementData[CBAdvertisementDataServiceUUIDsKey] as? [CBUUID] ?? []
    let overflow = advertisementData[CBAdvertisementDataOverflowServiceUUIDsKey] as? [CBUUID] ?? []
    let ids = Set((main + overflow).map { $0.uuidString.uppercased() })
    if !ids.isEmpty { handle(ids) }
  }

  private func handle(_ ids: Set<String>) {
    let defaults = UserDefaults.standard
    let suppressed = Set(defaults.stringArray(forKey: Self.suppressedKey) ?? [])
    let last = defaults.dictionary(forKey: Self.lastKey) as? [String: Double] ?? [:]
    let now = Date().timeIntervalSince1970
    var handled = Set<String>()
    var toPost: [(String, String, String)] = []
    for w in loadWatch() {
      guard let uuid = w["uuid"]?.uppercased(), ids.contains(uuid), let key = w["key"] else { continue }
      if !handled.insert(key).inserted { continue }
      emit("onNearby", ["key": key, "tripId": w["tripId"], "deviceId": w["deviceId"]])
      if suppressed.contains(key) { continue }
      if now - (last[key] ?? 0) < Self.rateSeconds { continue }
      toPost.append((key, w["title"] ?? "A trip member is nearby", w["body"] ?? "Open TripMesh to sync."))
    }
    if toPost.isEmpty { return }
    DispatchQueue.main.async {
      // When TripMesh is open it syncs by itself; no need to notify.
      if UIApplication.shared.applicationState == .active { return }
      var updated = last
      for (key, title, body) in toPost {
        updated[key] = now
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        content.sound = .default
        UNUserNotificationCenter.current().add(
          UNNotificationRequest(identifier: "tripmesh-nearby-\(key)", content: content, trigger: nil))
      }
      UserDefaults.standard.set(updated, forKey: Self.lastKey)
    }
  }
}
