import ExpoModulesCore

public class CapyOtaModule: Module {
  public func definition() -> ModuleDefinition {
    Name("CapyOta")

    Function("confirm") { (version: String) -> Bool in
      CapyOtaGuard.confirm(version)
    }
  }
}
