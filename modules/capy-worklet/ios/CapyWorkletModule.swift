import ExpoModulesCore
import UIKit

public class CapyWorkletModule: Module {
  public func definition() -> ModuleDefinition {
    Name("CapyWorklet")

    Events("onReadable", "onLingerEnd")

    OnCreate {
      CapyWorklets.endAll()
    }

    OnDestroy {
      CapyWorklets.endAll()
    }

    Function("create") { (id: String, memoryLimit: Int, dropAbove: Int) in
      CapyWorklets.end(id)
      let host = CapyWorkletHost(
        memoryLimit: UInt(max(0, memoryLimit)), dropAbove: UInt(max(0, dropAbove))
      ) { [weak self] in
        self?.sendEvent("onReadable", ["id": id])
      }
      CapyWorklets.put(id, host)
    }

    // not Expo's shared AsyncFunction queue: loading a bundle there held the camera, photos and PIN checks
    AsyncFunction("start") { (id: String, filename: String, source: String, args: [String]) in
      guard let host = CapyWorklets.get(id) else {
        throw Exception(name: "ERR_WORKLET", description: "No worklet \(id)")
      }
      try host.start(filename: filename, source: source, arguments: args)
    }.runOnQueue(CapyWorklets.starting)

    Function("write") { (id: String, data: Uint8Array) -> Bool in
      guard let host = CapyWorklets.get(id), data.byteLength > 0 else { return false }
      host.write(Data(bytes: data.rawPointer, count: data.byteLength))
      return true
    }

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
