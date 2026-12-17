const noop = () => {};
const unsub = () => noop;
export const offlineNetwork: any = { state: { mode: 'idle' }, subscribe: unsub, canHost: () => true, lastWarning: null, dismissWarning: noop };
export const setHostTrip = noop, startHosting = async () => {}, stopHosting = async () => {}, leaveNetwork = async () => {}, refreshHostQr = noop, joinFromQr = async () => null;
export const diag: any = { published: 'ok', engineError: null, localNetwork: 'granted', subscribe: unsub, log: noop, lines: [] };
export const saveToGallery = async () => true, pickAndAddPhotos = async () => 0, saveManyToGallery = async () => ({ saved: 0, failed: 0 });
export const checkLocalNetwork = noop, defaultCurrency = () => 'INR', rememberCurrency = noop;
export const getSyncSettings = () => ({}), setSyncSettings = noop, subscribeSyncSettings = unsub, saveIdentityName = noop;
export const createIdentity = (name: string) => ({ deviceId: 'me', name }), loadIdentity = () => null, startServices = async () => ({});
export class FileStore {}
