// Capy's boot guard (CapyOtaGuard.swift) as JavaScript sees it: confirm(version), said once the
// view's first screen is up (src/lib/ota.ts). Expo Modules API: Module, Function.
import ExpoModulesCore

public class CapyOtaModule: Module {
  public func definition() -> ModuleDefinition {
    Name("CapyOta")

    Function("confirm") { (version: String) -> Bool in
      CapyOtaGuard.confirm(version)
    }
  }
}
