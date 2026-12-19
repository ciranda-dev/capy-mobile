import ExpoModulesCore
import Foundation
import UIKit
import os

public class CapyDeviceModule: Module {
  public func definition() -> ModuleDefinition {
    Name("CapyDevice")

    AsyncFunction("memory") { () -> [String: Any] in
      [
        "platform": "ios",
        "total": Double(ProcessInfo.processInfo.physicalMemory),
        "allowance": Double(os_proc_available_memory()),
        "footprint": CapyDeviceModule.footprint(),
        "simulator": CapyDeviceModule.simulator
      ]
    }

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

    AsyncFunction("qvacSize") { () -> Double in
      guard let qvac = CapyDeviceModule.qvac() else { return -1 }
      return CapyDeviceModule.size(of: qvac)
    }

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

    // Apple says some file operations reset the backup exclusion, so it is set after each download too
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
