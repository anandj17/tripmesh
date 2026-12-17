package expo.modules.tripmeshnative

import android.bluetooth.le.BluetoothLeScanner
import android.bluetooth.le.ScanResult
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Receives Bluetooth scan matches from the system, even when the app isn't running. */
class BeaconScanReceiver : BroadcastReceiver() {
  @Suppress("DEPRECATION")
  override fun onReceive(context: Context, intent: Intent) {
    val results: ArrayList<ScanResult>? = intent.getParcelableArrayListExtra(BluetoothLeScanner.EXTRA_LIST_SCAN_RESULT)
    val uuids = mutableSetOf<String>()
    results?.forEach { r -> r.scanRecord?.serviceUuids?.forEach { uuids.add(it.uuid.toString().uppercase()) } }
    if (uuids.isNotEmpty()) NearbyNotifier.handleUuids(context, uuids)
  }
}
