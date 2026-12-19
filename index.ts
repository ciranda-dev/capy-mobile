import { LogBox } from 'react-native'
import { registerRootComponent } from 'expo'

// Dev builds: the known require cycles between the areas' index files are not a warning worth a
// toast over the bottom of every screen (the call bar, a card's actions); Metro's log still has
// them. Said before the app's modules load (a require, not an import, which would be hoisted
// above this line), since the cycles are met while they do
LogBox.ignoreLogs([/^Require cycle:/])

const App = require('./src/App').default

registerRootComponent(App)
