import ExpoModulesCore
import MultipeerConnectivity

/// Exposes Apple's MultipeerConnectivity as a simple message pipe:
/// find peers (with their discovery info), invite, send/receive reliable messages.
/// iPhone-to-iPhone only; works with no Wi-Fi network (peer-to-peer Wi-Fi + Bluetooth).
public class TripmeshMultipeerModule: Module {
  private let manager = MultipeerManager()

  public func definition() -> ModuleDefinition {
    Name("TripmeshMultipeer")

    Events("onPeerFound", "onPeerLost", "onPeerState", "onData", "onError")

    OnCreate {
      self.manager.emit = { [weak self] name, body in
        self?.sendEvent(name, body)
      }
    }

    Function("start") { (deviceId: String, info: [String: String]) in
      self.manager.start(deviceId: deviceId, info: info)
    }

    Function("stop") {
      self.manager.stop()
    }

    Function("invite") { (peer: String) in
      try self.manager.invite(peer)
    }

    Function("send") { (peer: String, base64: String) in
      try self.manager.send(peer, base64: base64)
    }

    Function("disconnect") { (peer: String) in
      self.manager.disconnect(peer)
    }

    Function("state") { (peer: String) -> String in
      return self.manager.state(peer)
    }

    OnDestroy {
      self.manager.stop()
    }
  }
}

final class MultipeerManager: NSObject, MCSessionDelegate, MCNearbyServiceAdvertiserDelegate,
  MCNearbyServiceBrowserDelegate
{
  /// Must match NSBonjourServices: _tripmesh-mpc._tcp and _tripmesh-mpc._udp
  static let serviceType = "tripmesh-mpc"

  var emit: (String, [String: Any?]) -> Void = { _, _ in }

  private let lock = NSRecursiveLock()
  private var me: MCPeerID?
  private var info: [String: String] = [:]
  private var advertiser: MCNearbyServiceAdvertiser?
  private var browser: MCNearbyServiceBrowser?
  private var found: [String: MCPeerID] = [:]
  private var sessions: [String: MCSession] = [:]

  private func locked<T>(_ body: () throws -> T) rethrows -> T {
    lock.lock()
    defer { lock.unlock() }
    return try body()
  }

  // MARK: lifecycle

  func start(deviceId: String, info: [String: String]) {
    var oldAdvertiser: MCNearbyServiceAdvertiser?
    var newAdvertiser: MCNearbyServiceAdvertiser?
    var newBrowser: MCNearbyServiceBrowser?
    if locked({ me != nil && me!.displayName != deviceId }) {
      stop()
      locked { me = nil }
    }
    locked {
      if me == nil { me = MCPeerID(displayName: deviceId) }
      self.info = info
      oldAdvertiser = advertiser
      let a = MCNearbyServiceAdvertiser(peer: me!, discoveryInfo: info, serviceType: Self.serviceType)
      a.delegate = self
      advertiser = a
      newAdvertiser = a
      if browser == nil {
        let b = MCNearbyServiceBrowser(peer: me!, serviceType: Self.serviceType)
        b.delegate = self
        browser = b
        newBrowser = b
      }
    }
    oldAdvertiser?.stopAdvertisingPeer()
    newAdvertiser?.startAdvertisingPeer()
    newBrowser?.startBrowsingForPeers()
  }

  func stop() {
    let (a, b, ss): (MCNearbyServiceAdvertiser?, MCNearbyServiceBrowser?, [MCSession]) = locked {
      let out = (advertiser, browser, Array(sessions.values))
      advertiser = nil
      browser = nil
      sessions.removeAll()
      found.removeAll()
      return out
    }
    a?.stopAdvertisingPeer()
    b?.stopBrowsingForPeers()
    for s in ss { s.disconnect() }
  }

  // MARK: commands

  func invite(_ peer: String) throws {
    let (b, id, s): (MCNearbyServiceBrowser?, MCPeerID?, MCSession?) = locked {
      guard let id = found[peer], let b = browser else { return (nil, nil, nil) }
      let s = sessions[peer] ?? makeSession(for: peer)
      return (b, id, s)
    }
    guard let browser = b, let peerID = id, let session = s else {
      throw Exception(name: "PeerNotFound", description: "Peer \(peer) is not nearby", code: "ERR_PEER_NOT_FOUND")
    }
    if session.connectedPeers.contains(peerID) { return }
    browser.invitePeer(peerID, to: session, withContext: nil, timeout: 15)
  }

  func send(_ peer: String, base64: String) throws {
    guard let data = Data(base64Encoded: base64) else {
      throw Exception(name: "BadData", description: "Payload is not base64", code: "ERR_BAD_DATA")
    }
    let s: MCSession? = locked { sessions[peer] }
    guard let session = s, let target = session.connectedPeers.first(where: { $0.displayName == peer }) else {
      throw Exception(name: "NotConnected", description: "Not connected to \(peer)", code: "ERR_NOT_CONNECTED")
    }
    try session.send(data, toPeers: [target], with: .reliable)
  }

  func disconnect(_ peer: String) {
    let s: MCSession? = locked { sessions.removeValue(forKey: peer) }
    s?.disconnect()
  }

  func state(_ peer: String) -> String {
    let s: MCSession? = locked { sessions[peer] }
    guard let session = s else { return "notConnected" }
    return session.connectedPeers.contains(where: { $0.displayName == peer }) ? "connected" : "connecting"
  }

  /// Caller must hold the lock.
  private func makeSession(for peer: String) -> MCSession {
    let s = MCSession(peer: me!, securityIdentity: nil, encryptionPreference: .required)
    s.delegate = self
    sessions[peer] = s
    return s
  }

  // MARK: MCSessionDelegate

  func session(_ session: MCSession, peer peerID: MCPeerID, didChange state: MCSessionState) {
    let name = peerID.displayName
    let text: String
    switch state {
    case .connected: text = "connected"
    case .connecting: text = "connecting"
    case .notConnected: text = "notConnected"
    @unknown default: text = "notConnected"
    }
    if state == .notConnected {
      locked {
        if sessions[name] === session { sessions[name] = nil }
      }
    }
    emit("onPeerState", ["peer": name, "state": text])
  }

  func session(_ session: MCSession, didReceive data: Data, fromPeer peerID: MCPeerID) {
    emit("onData", ["peer": peerID.displayName, "data": data.base64EncodedString()])
  }

  func session(_ session: MCSession, didReceive stream: InputStream, withName streamName: String, fromPeer peerID: MCPeerID) {}

  func session(_ session: MCSession, didStartReceivingResourceWithName resourceName: String, fromPeer peerID: MCPeerID, with progress: Progress) {}

  func session(_ session: MCSession, didFinishReceivingResourceWithName resourceName: String, fromPeer peerID: MCPeerID, at localURL: URL?, withError error: Error?) {}

  // MARK: MCNearbyServiceAdvertiserDelegate

  func advertiser(
    _ advertiser: MCNearbyServiceAdvertiser, didReceiveInvitationFromPeer peerID: MCPeerID,
    withContext context: Data?, invitationHandler: @escaping (Bool, MCSession?) -> Void
  ) {
    // Anyone may open a link; the album handshake on top authenticates (wrong key = closed).
    let name = peerID.displayName
    let (session, stale): (MCSession?, MCSession?) = locked {
      guard me != nil else { return (nil, nil) }
      let existing = sessions[name]
      if let e = existing, e.connectedPeers.contains(peerID) { return (nil, nil) }
      sessions[name] = nil
      return (makeSession(for: name), existing)
    }
    stale?.disconnect()
    invitationHandler(session != nil, session)
  }

  func advertiser(_ advertiser: MCNearbyServiceAdvertiser, didNotStartAdvertisingPeer error: Error) {
    emit("onError", ["message": "advertising failed: \(error.localizedDescription)"])
  }

  // MARK: MCNearbyServiceBrowserDelegate

  func browser(_ browser: MCNearbyServiceBrowser, foundPeer peerID: MCPeerID, withDiscoveryInfo info: [String: String]?) {
    locked { found[peerID.displayName] = peerID }
    emit("onPeerFound", ["peer": peerID.displayName, "info": info ?? [:]])
  }

  func browser(_ browser: MCNearbyServiceBrowser, lostPeer peerID: MCPeerID) {
    locked {
      if found[peerID.displayName] === peerID { found[peerID.displayName] = nil }
    }
    emit("onPeerLost", ["peer": peerID.displayName])
  }

  func browser(_ browser: MCNearbyServiceBrowser, didNotStartBrowsingForPeers error: Error) {
    emit("onError", ["message": "browsing failed: \(error.localizedDescription)"])
  }
}
