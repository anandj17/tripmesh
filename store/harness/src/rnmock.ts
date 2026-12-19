const noop = () => {};
const unsub = () => noop;
export const offlineNetwork: any = { state: { mode: 'idle' }, subscribe: unsub, canHost: () => true, canJoin: () => true, lastWarning: null, dismissWarning: noop, lastNetwork: () => null, forgetLastNetwork: noop };
export const setHostTrip = noop, startHosting = async () => {}, stopHosting = async () => {}, leaveNetwork = async () => {}, refreshHostQr = noop, joinFromQr = async () => null;
export const diag: any = { bluetoothSeen: new Map(), published: 'ok', engineError: null, localNetwork: 'granted', subscribe: unsub, log: noop, lines: [] };
export const saveToGallery = async () => true, pickAndAddPhotos = async () => 0, saveManyToGallery = async () => ({ saved: 0, failed: 0 });
export const checkLocalNetwork = noop, defaultCurrency = () => 'INR', rememberCurrency = noop;
export const getSimplifyDebts = () => true, setSimplifyDebts = noop;
export const getSyncSettings = () => ({}), setSyncSettings = noop, subscribeSyncSettings = unsub, saveIdentityName = noop;
export const createIdentity = (name: string) => ({ deviceId: 'me', name }), loadIdentity = () => null, startServices = async () => ({});
export class FileStore {}
export const rejoinLastNetwork = async () => ({ reachable: true }), tryLastHost = async () => {};
export const PREFERRED_PORT = 47300, probe = async () => ({ destroy: noop });
export const myAddresses = async () => ['192.168.1.42'];
export const scanLocalNetwork = async () => ({ connected: [], strangers: [], scanned: 253 });
export const retryKnownAddresses = async () => ({ connected: [], strangers: [], scanned: 0 });
export const connectToTypedAddress = async () => ({ connected: [], strangers: [], scanned: 1 });
