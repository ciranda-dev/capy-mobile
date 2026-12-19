// Capy's shared components (foundation-owned). Each mirrors a class of the design's mobile.css,
// named in its comment, with the iOS and Android variants spec §7 asks for.
export { T } from './Text'
export { Icon } from './Icon'
export { Button, ButtonRow, IconButton, Row, BUTTON_SIZES } from './Button'
export { HoldButton, HOLD_MS } from './Hold'
export { Avatar, initialOf, lookOf, isPhoto, type Presence } from './Avatar'
export { Group, GroupHeader, Cell, Switch } from './List'
export {
  Chip,
  Badge,
  Strip,
  Input,
  Steps,
  Spinner,
  Segmented,
  CapySays,
  EmptyState,
  Dot,
  Eyebrow
} from './Bits'
export { Screen, TopBar, LargeTitle, Sheet } from './Chrome'
export { CapyLogo } from './Capy'
export { confirm, type Ask } from './confirm'
export { ConfirmHost } from './ConfirmHost'
export { ConfirmSheet, Warning, type SheetAnswer } from './ConfirmSheet'
export { CheckMark, CheckRow } from './Check'
export {
  MenuSheet,
  MenuRows,
  MenuRow,
  MenuSeparator,
  MenuCancel,
  useAfterClose,
  type MenuItem
} from './Menu'
export { presentPicker, whenSettled, isPickInProgress, rawOf } from './present'
export { usePresentation } from './usePresentation'
export { Flag } from './Flag'
export { AiNotice, aiNoticeText } from './AiNotice'
export { LanguageSelect } from './LanguageSelect'
export { Fit, type Said } from './Fit'
export { Measure } from './Measure'
export { ChoiceRow, StageTile, StatusRow, OrRule, Hero, SaysItIs, type StageKind } from './Flow'
export { PinCells, Keypad, PIN_LENGTH } from './Pin'
