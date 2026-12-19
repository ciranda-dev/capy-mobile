// Capy's device module (src/ai/README.md): what this iPhone can give the on-device AI right now, read
// here because JavaScript and the worklet can't. The worklet's own figure (bare-os availableMemory,
// libuv's host_statistics) is the whole system's free pages, not what iOS lets this app take before
// it ends it (jetsam); os_proc_available_memory() is that allowance (Apple: "Call the
// os_proc_available_memory function to determine the amount of memory available"). Also the app's
// footprint (task_vm_info's phys_footprint, what jetsam counts), the heat and power state, and the
// directory QVAC keeps its models in, marked out of iCloud and computer backups: the models come
// again from QVAC's registry, and Apple asks that re-downloadable files stay out of the backup
// ("Optimizing Your App's Data for iCloud Backup"). Everything is read on the phone and goes nowhere.
// Expo Modules API: Module, AsyncFunction.
import ExpoModulesCore
import Foundation
import UIKit
import os

public class CapyDeviceModule: Module {
  public func definition() -> ModuleDefinition {
    Name("CapyDevice")

    // { platform, total, allowance, footprint, simulator }: bytes; allowance 0 where iOS sets this
    // app no limit (a simulator), footprint -1 when it can't be read
    AsyncFunction("memory") { () -> [String: Any] in
      [
        "platform": "ios",
        "total": Double(ProcessInfo.processInfo.physicalMemory),
        "allowance": Double(os_proc_available_memory()),
        "footprint": CapyDeviceModule.footprint(),
        "simulator": CapyDeviceModule.simulator
      ]
    }

    // { lowPower, thermal, battery, charging }: Low Power Mode, 'nominal' | 'fair' | 'serious' |
    // 'critical', 0-1 or -1 when unknown (a simulator), and whether it's plugged in
    AsyncFunction("power") { () -> [String: Any] in
      let device = UIDevice.current
      device.isBatteryMonitoringEnabled = true
      let state = device.batteryState
      return [
        "lowPower": ProcessInfo.processInfo.isLowPowerModeEnabled,
        "thermal": CapyDeviceModule.thermal(ProcessInfo.processInfo.thermalState),
        "battery": Double(device.batteryLevel),
        "charging": state == .charging || state == .full
      ]
    }.runOnQueue(.main)

    // QVAC's HOME_DIR: the app's documents (where the models have always been, so nothing moves),
    // with its .qvac directory made and marked out of the backups. nil when it can't be found
    AsyncFunction("aiHome") { () -> String? in
      guard
        let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)
          .first
      else { return nil }
      let qvac = documents.appendingPathComponent(".qvac", isDirectory: true)
      try? FileManager.default.createDirectory(at: qvac, withIntermediateDirectories: true)
      _ = CapyDeviceModule.exclude(qvac)
      return documents.path
    }

    // The bytes QVAC's folder takes (every file under .qvac), -1 when it can't be read
    AsyncFunction("qvacSize") { () -> Double in
      guard let qvac = CapyDeviceModule.qvac() else { return -1 }
      return CapyDeviceModule.size(of: qvac)
    }

    // "Remove all models from this phone": QVAC's whole folder, once the worklet has let go of it
    AsyncFunction("qvacRemove") { () -> Bool in
      guard let qvac = CapyDeviceModule.qvac() else { return false }
      if !FileManager.default.fileExists(atPath: qvac.path) { return true }
      do {
        try FileManager.default.removeItem(at: qvac)
        return true
      } catch {
        return false
      }
    }

    // QVAC's registry store (.qvac/registry-corestore), with the worklet stopped: its client clears
    // a download's blocks, but they stay in its RocksDB log and blob files on the disk, about a
    // model's size each time. The models are files of their own and need none of it; QVAC makes
    // the store again for the next download
    AsyncFunction("qvacCacheRemove") { () -> Bool in
      guard let store = CapyDeviceModule.qvac()?.appendingPathComponent("registry-corestore")
      else { return false }
      if !FileManager.default.fileExists(atPath: store.path) { return true }
      do {
        try FileManager.default.removeItem(at: store)
        return true
      } catch {
        return false
      }
    }

    // Marks a directory (and so what is in it) out of the backups again: Apple says some file
    // operations can reset the mark, so it is set after each download too
    AsyncFunction("excludeFromBackup") { (path: String) -> Bool in
      CapyDeviceModule.exclude(URL(fileURLWithPath: path, isDirectory: true))
    }
  }

  static func qvac() -> URL? {
    FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first?
      .appendingPathComponent(".qvac", isDirectory: true)
  }

  static func size(of directory: URL) -> Double {
    guard
      let walk = FileManager.default.enumerator(
        at: directory, includingPropertiesForKeys: [.totalFileAllocatedSizeKey, .isRegularFileKey])
    else { return 0 }
    var total = 0.0
    for case let url as URL in walk {
      let values = try? url.resourceValues(forKeys: [.totalFileAllocatedSizeKey, .isRegularFileKey])
      if values?.isRegularFile == true { total += Double(values?.totalFileAllocatedSize ?? 0) }
    }
    return total
  }

  static var simulator: Bool {
    #if targetEnvironment(simulator)
      return true
    #else
      return false
    #endif
  }

  static func footprint() -> Double {
    var info = task_vm_info_data_t()
    var count = mach_msg_type_number_t(
      MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<integer_t>.size)
    let result = withUnsafeMutablePointer(to: &info) { pointer in
      pointer.withMemoryRebound(to: integer_t.self, capacity: Int(count)) { raw in
        task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), raw, &count)
      }
    }
    return result == KERN_SUCCESS ? Double(info.phys_footprint) : -1
  }

  static func thermal(_ state: ProcessInfo.ThermalState) -> String {
    switch state {
    case .nominal: return "nominal"
    case .fair: return "fair"
    case .serious: return "serious"
    case .critical: return "critical"
    @unknown default: return "nominal"
    }
  }

  static func exclude(_ directory: URL) -> Bool {
    var url = directory
    guard FileManager.default.fileExists(atPath: url.path) else { return false }
    var values = URLResourceValues()
    values.isExcludedFromBackup = true
    do {
      try url.setResourceValues(values)
      return true
    } catch {
      return false
    }
  }
}
