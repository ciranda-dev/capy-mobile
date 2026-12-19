import { LogBox } from 'react-native'
import { registerRootComponent } from 'expo'

// a require, not an import: an import is hoisted above this line and the cycles are met as modules load
LogBox.ignoreLogs([/^Require cycle:/])

const App = require('./src/App').default

registerRootComponent(App)
