export const NetworkStateType = { WIFI: 'WIFI', CELLULAR: 'CELLULAR', UNKNOWN: 'UNKNOWN' };
export const getNetworkStateAsync = async () => ({ type: 'WIFI' });
export const getIpAddressAsync = async () => '192.168.1.42';
export const addNetworkStateListener = () => ({ remove() {} });
export const StatusBar = () => null;
export const useFonts = () => [true, null];
// The demo video sets __camera to draw what the camera sees.
export const CameraView = (props: any) => (globalThis as any).__camera?.(props) ?? null;
export const useCameraPermissions = () => [{ granted: true }, async () => ({ granted: true })];
export const SafeAreaProvider = ({ children }: any) => children;
export const SafeAreaView = ({ children }: any) => children;
export const useSafeAreaInsets = () => ({ top: 0, bottom: 0, left: 0, right: 0 });
