const fs = require('fs')
const path = require('path')
const { withDangerousMod, withXcodeProject } = require('expo/config-plugins')

const PHASE = 'Strip symbols from embedded code'

// prebuilt frameworks (QVAC, Bare addons, Hermes) and the watch app arrive with their local and debug
// symbols, which Xcode's own stripping never touches: the App Store download carries them for nothing
const SCRIPT = [
  '[ "$CONFIGURATION" = Release ] || exit 0',
  'app="$TARGET_BUILD_DIR/$WRAPPER_NAME"',
  'changed=$(mktemp)',
  'find "$app/Frameworks" "$app/Watch" -type f -not -path "*.dSYM/*" 2>/dev/null | while IFS= read -r bin; do',
  '  file -b "$bin" | grep -q "Mach-O" || continue',
  '  case "$(dirname "$bin")" in *.framework | *.app | *.appex) bundle=$(dirname "$bin") ;; *) bundle=$bin ;; esac',
  '  case "$bin" in "$app"/Watch/*) side=Watch- ;; *) side= ;; esac',
  // a loose binary is named by its path, so two of one name don't share a dSYM
  '  name=$(basename "$bundle")',
  '  [ "$bundle" = "$bin" ] && name=$(echo "${bin#"$app"/}" | tr / _)',
  '  [ "$bundle" = "$bin" ] || [ "$(basename "$bin")" = "${name%.*}" ] || name="$name-$(basename "$bin")"',
  '  dsym="$DWARF_DSYM_FOLDER_PATH/$side$name.dSYM"',
  // a dSYM left by an earlier build of another version would not match: made again
  '  uuid=$(xcrun dwarfdump --uuid "$bin" 2>/dev/null | awk \'{ print $2 }\' | sort | tr -d "\\n")',
  '  [ -d "$dsym" ] && [ "$(xcrun dwarfdump --uuid "$dsym" 2>/dev/null | awk \'{ print $2 }\' | sort | tr -d "\\n")" != "$uuid" ] && rm -rf "$dsym"',
  '  if [ ! -d "$dsym" ] && ! xcrun dsymutil "$bin" -o "$dsym" >/dev/null 2>&1; then',
  '    echo "warning: no dSYM for $bin: left with its symbols"',
  '    continue',
  '  fi',
  '  before=$(cksum < "$bin")',
  '  xcrun strip -x -S "$bin" || { echo "warning: could not strip $bin"; continue; }',
  // a slice of a universal binary can change with its size kept by the padding: any change is signed again
  '  [ "$(cksum < "$bin")" != "$before" ] || continue',
  '  echo "$bundle" >> "$changed"',
  // a second binary in a bundle is signed itself, before its bundle
  '  [ "$bundle" = "$bin" ] || [ "$(basename "$bin")" = "$(basename "${bundle%.*}")" ] || echo "$bin" >> "$changed"',
  // a binary deeper in a bundle changes the bundle's seal too
  '  outer=$(dirname "$bundle")',
  '  while [ "$outer" != "$app" ] && [ "$outer" != / ]; do',
  '    case "$outer" in *.framework | *.app | *.appex) echo "$outer" >> "$changed" && break ;; esac',
  '    outer=$(dirname "$outer")',
  '  done',
  'done',
  // a stripped binary loses its signature: sign again from the deepest bundle out, and stop the build if that fails
  'if [ -n "$EXPANDED_CODE_SIGN_IDENTITY" ]; then',
  '  [ -d "$app/Watch/CapyWatch.app" ] && grep -q "/Watch/" "$changed" && echo "$app/Watch/CapyWatch.app" >> "$changed"',
  '  sort -u "$changed" | awk -F/ \'{ print NF "\\t" $0 }\' | sort -rn | cut -f2- | while IFS= read -r bundle; do',
  '    codesign --force --sign "$EXPANDED_CODE_SIGN_IDENTITY" --preserve-metadata=identifier,entitlements,flags --timestamp=none "$bundle" || exit 1',
  '  done || { rm -f "$changed"; exit 1; }',
  'fi',
  'rm -f "$changed"'
].join('\n')

// CocoaPods adds its embed phase after prebuild: once it has, the strip moves to the end
const LAST = [
  'post_integrate do |installer|',
  '  installer.aggregate_targets.map(&:user_project).uniq.each do |project|',
  '    project.targets.each do |target|',
  `      phase = target.shell_script_build_phases.find { |p| p.name == '${PHASE}' }`,
  '      next unless phase',
  '      target.build_phases.delete(phase)',
  '      target.build_phases << phase',
  '    end',
  '    project.save',
  '  end',
  'end'
].join('\n')

function withStripLast(config) {
  return withDangerousMod(config, [
    'ios',
    (mod) => {
      const podfile = path.join(mod.modRequest.platformProjectRoot, 'Podfile')
      const text = fs.readFileSync(podfile, 'utf8')
      if (!text.includes(LAST)) fs.writeFileSync(podfile, text.trimEnd() + '\n\n' + LAST + '\n')
      return mod
    }
  ])
}

// it has no outputs to check: always out of date, so Xcode runs it every build without a warning
function addStripPhase(project) {
  const phases = project.hash.project.objects.PBXShellScriptBuildPhase || {}
  const found = Object.values(phases).find((phase) => phase?.name === `"${PHASE}"`)
  if (found) found.alwaysOutOfDate = 1
  else {
    project.addBuildPhase([], 'PBXShellScriptBuildPhase', PHASE, project.getFirstTarget().uuid, {
      shellPath: '/bin/sh',
      shellScript: SCRIPT,
      alwaysOutOfDate: 1
    })
  }
  return project
}

module.exports = function withStripSymbols(config) {
  config = withStripLast(config)
  return withXcodeProject(config, (mod) => {
    addStripPhase(mod.modResults)
    return mod
  })
}
module.exports.SCRIPT = SCRIPT
module.exports.LAST = LAST
module.exports.addStripPhase = addStripPhase
