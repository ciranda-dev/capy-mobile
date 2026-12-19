// Capy's worklets (src/worker/worklet.ts): Bare Kit's own BareWorklet and BareIPC, with each pipe
// read and written off the JavaScript thread (CapyWorkletHost). react-native-bare-kit's binding
// calls JavaScript back for every wake of a pipe's dispatch source, and a pipe stays readable
// until JavaScript gets to it, so a busy JavaScript thread was handed thousands of callbacks a
// second and a call froze the app; here JavaScript hears once per batch and takes it.
import ExpoModulesCore
import UIKit

public class CapyWorkletModule: Module {
  public func definition() -> ModuleDefinition {
    Name("CapyWorklet")

    Events("onReadable", "onLingerEnd")

    // A JavaScript runtime starts (the app opened, or reloaded for an update or a language) or
    // ends: the worklets an earlier one started end with it, as react-native-bare-kit's did
    OnCreate {
      CapyWorklets.endAll()
    }

    OnDestroy {
      CapyWorklets.endAll()
    }

    // A worklet with its pipe, not started yet (writes wait for it)
    Function("create") { (id: String, memoryLimit: Int, dropAbove: Int) in
      CapyWorklets.end(id)
      let host = CapyWorkletHost(
        memoryLimit: UInt(max(0, memoryLimit)), dropAbove: UInt(max(0, dropAbove))
      ) { [weak self] in
        self?.sendEvent("onReadable", ["id": id])
      }
      CapyWorklets.put(id, host)
    }

    // Off the JavaScript thread: Bare loads the bundle before this resolves (seconds for the AI's),
    // on a queue of the worklets' own: on Expo's one queue for every module's AsyncFunction it held
    // the camera's start, a photo or a PIN check back until the bundle was loaded
    AsyncFunction("start") { (id: String, filename: String, source: String, args: [String]) in
      guard let host = CapyWorklets.get(id) else {
        throw Exception(name: "ERR_WORKLET", description: "No worklet \(id)")
      }
      host.start(withFilename: filename, source: source, arguments: args)
    }.runOnQueue(CapyWorklets.starting)

    Function("write") { (id: String, data: Uint8Array) -> Bool in
      guard let host = CapyWorklets.get(id), data.byteLength > 0 else { return false }
      host.write(Data(bytes: data.rawPointer, count: data.byteLength))
      return true
    }

    // Every byte the worklet wrote since the last take, or null
    Function("take") { (id: String) -> ArrayBuffer? in
      guard let data = CapyWorklets.get(id)?.take(), !data.isEmpty else { return nil }
      return ArrayBuffer.wrap(dataWithoutCopy: data)
    }

    Function("suspend") { (id: String) in
      CapyWorklets.get(id)?.suspend()
    }

    Function("resume") { (id: String) in
      CapyWorklets.get(id)?.resume()
    }

    Function("terminate") { (id: String) in
      CapyWorklets.end(id)
    }

    // Capy leaving the screen with something on its way (src/worker/linger.ts): iOS's time to
    // finish it (a background task, about 30 s). JavaScript gives it back once it's done; if iOS
    // ends it first, the worklets are told to suspend here, at once, and JavaScript hears so
    AsyncFunction("lingerBegin") { () -> Int in
      var task: UIBackgroundTaskIdentifier = .invalid
      task = UIApplication.shared.beginBackgroundTask(withName: "capy-finish") { [weak self] in
        guard CapyLinger.take(task) else { return }
        CapyWorklets.suspendAll()
        self?.sendEvent("onLingerEnd", ["id": task.rawValue])
        UIApplication.shared.endBackgroundTask(task)
      }
      if task == .invalid { return -1 }
      CapyLinger.put(task)
      return task.rawValue
    }.runOnQueue(.main)

    AsyncFunction("lingerEnd") { (id: Int) in
      let task = UIBackgroundTaskIdentifier(rawValue: id)
      guard CapyLinger.take(task) else { return }
      UIApplication.shared.endBackgroundTask(task)
    }.runOnQueue(.main)
  }
}

// The background tasks given and not given back yet (each is ended once: by JavaScript, or by
// iOS's expiry)
enum CapyLinger {
  private static let lock = NSLock()
  private static var live = Set<Int>()

  static func put(_ task: UIBackgroundTaskIdentifier) {
    lock.lock()
    live.insert(task.rawValue)
    lock.unlock()
  }

  static func take(_ task: UIBackgroundTaskIdentifier) -> Bool {
    lock.lock()
    defer { lock.unlock() }
    return live.remove(task.rawValue) != nil
  }
}

// The worklets by id, for every runtime of this process
enum CapyWorklets {
  static let starting = DispatchQueue(label: "dev.ciranda.capy.worklet.start", qos: .userInitiated)
  private static let lock = NSLock()
  private static var hosts: [String: CapyWorkletHost] = [:]

  static func put(_ id: String, _ host: CapyWorkletHost) {
    lock.lock()
    hosts[id] = host
    lock.unlock()
  }

  static func get(_ id: String) -> CapyWorkletHost? {
    lock.lock()
    defer { lock.unlock() }
    return hosts[id]
  }

  static func end(_ id: String) {
    lock.lock()
    let host = hosts.removeValue(forKey: id)
    lock.unlock()
    host?.terminate()
  }

  static func suspendAll() {
    lock.lock()
    let all = Array(hosts.values)
    lock.unlock()
    for host in all { host.suspend() }
  }

  static func endAll() {
    lock.lock()
    let all = Array(hosts.values)
    hosts.removeAll()
    lock.unlock()
    for host in all { host.terminate() }
  }
}
