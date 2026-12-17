// Polyfill crypto.getRandomValues before any module that uses @noble/*.
import './src/rn/polyfills';
// Moves data saved under the app's old name before anything reads it.
import './src/rn/migrate';
import { registerRootComponent } from 'expo';
import App from './src/ui/App';

registerRootComponent(App);
