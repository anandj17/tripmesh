import ExpoModulesCore
import UIKit

/// iOS can't keep syncing in the background, but it gives an app ~30 seconds to finish
/// what it was doing. Android's background service API is mirrored as no-ops.
public class TripmeshBackgroundModule: Module {
  private var taskId: UIBackgroundTaskIdentifier = .invalid

  public func definition() -> ModuleDefinition {
    Name("TripmeshBackground")

    Events("onServiceStopped", "onBackgroundExpiring")

    Function("supportsService") { false }
    Function("isServiceRunning") { false }
    AsyncFunction("startService") { (_: String, _: String) in }
    Function("updateService") { (_: String, _: String) in }
    Function("setBusy") { (_: Bool) in }
    Function("stopService") {}

    /// Starts a finite-length background task. Returns false if iOS refused.
    Function("beginBackgroundTask") { () -> Bool in
      if self.taskId != .invalid { return true }
      self.taskId = UIApplication.shared.beginBackgroundTask(withName: "TripMesh finishing transfers") { [weak self] in
        self?.sendEvent("onBackgroundExpiring", [:])
        self?.end()
      }
      return self.taskId != .invalid
    }

    Function("endBackgroundTask") {
      self.end()
    }
  }

  private func end() {
    if taskId != .invalid {
      UIApplication.shared.endBackgroundTask(taskId)
      taskId = .invalid
    }
  }
}
