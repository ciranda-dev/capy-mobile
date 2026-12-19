import { Platform } from 'react-native'
import * as ios from './ios'
import * as stay from './stay'
import * as background from './background'

export { usePushStatus } from './state'

export function init() {
  if (Platform.OS === 'ios') ios.init()
  if (Platform.OS === 'android') {
    stay.init()
    background.init()
  }
}

export const available = () => (Platform.OS === 'ios' ? ios.available() : stay.available())
export const turnOn = () => (Platform.OS === 'ios' ? ios.turnOn() : stay.turnOn())
export const turnOff = () =>
  Platform.OS === 'ios' ? ios.turnOff() : Promise.resolve(stay.turnOff())
