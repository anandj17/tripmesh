package expo.modules.tripmeshnative

import android.Manifest
import android.app.PendingIntent
import android.bluetooth.BluetoothManager
import android.bluetooth.le.AdvertiseCallback
import android.bluetooth.le.AdvertiseData
import android.bluetooth.le.AdvertiseSettings
import android.bluetooth.le.ScanFilter
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.ParcelUuid
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import org.json.JSONObject

/**
 * Bluetooth "I'm nearby" beacons for Android:
 *  - advertises this phone's per-trip beacon UUIDs (one advertiser each)
 *  - registers a system scan (PendingIntent) for other members' UUIDs, which keeps
 *    working when the app is in the background or killed; matches post a notification.
 */
class TripmeshBeaconModule : Module() {
  private val advertisers = mutableListOf<AdvertiseCallback>()

  private val context: Context
    get() = appContext.reactContext?.applicationContext
      ?: throw CodedException("NO_CONTEXT", "Android context is not available", null)

  override fun definition() = ModuleDefinition {
    Name("TripmeshBeacon")

    Events("onNearby", "onError")

    OnCreate {
      NearbyNotifier.listener = { body -> sendEvent("onNearby", body) }
    }

    OnDestroy {
      NearbyNotifier.listener = null
      try {
        stopAdvertising(context)
      } catch (_: Exception) {}
    }

    AsyncFunction("status") { status(context) }

    AsyncFunction("apply") { advertise: List<String>, watch: List<Map<String, String>> ->
      apply(context, advertise, watch)
    }

    Function("setSuppressed") { keys: List<String> ->
      NearbyNotifier.prefs(context).edit().putStringSet("suppressed", keys.toSet()).apply()
    }

    Function("setAppActive") { active: Boolean ->
      NearbyNotifier.prefs(context).edit().putBoolean("appActive", active).apply()
    }

    // Android asks for notification permission from JS (PermissionsAndroid); report state here.
    AsyncFunction("requestNotifications") { notificationsGranted(context) }
  }

  private fun has(ctx: Context, perm: String) = ctx.checkSelfPermission(perm) == PackageManager.PERMISSION_GRANTED

  private fun canAdvertise(ctx: Context) = Build.VERSION.SDK_INT < 31 || has(ctx, Manifest.permission.BLUETOOTH_ADVERTISE)

  private fun canScan(ctx: Context) =
    if (Build.VERSION.SDK_INT >= 31) has(ctx, Manifest.permission.BLUETOOTH_SCAN) else has(ctx, Manifest.permission.ACCESS_FINE_LOCATION)

  private fun notificationsGranted(ctx: Context) = Build.VERSION.SDK_INT < 33 || has(ctx, Manifest.permission.POST_NOTIFICATIONS)

  private fun status(ctx: Context): Map<String, Any?> {
    val adapter = ctx.getSystemService(BluetoothManager::class.java)?.adapter
    val bluetooth = when {
      adapter == null -> "unsupported"
      !canAdvertise(ctx) || !canScan(ctx) -> "unauthorized"
      !adapter.isEnabled -> "off"
      else -> "on"
    }
    return mapOf(
      "bluetooth" to bluetooth,
      "notifications" to if (notificationsGranted(ctx)) "granted" else "denied",
      "advertising" to advertisers.size,
      "scanning" to NearbyNotifier.prefs(ctx).getBoolean("scanning", false)
    )
  }

  private fun apply(ctx: Context, advertise: List<String>, watch: List<Map<String, String>>): Map<String, Any?> {
    val arr = JSONArray()
    watch.forEach { arr.put(JSONObject(it)) }
    NearbyNotifier.prefs(ctx).edit().putString("watch", arr.toString()).apply()

    stopAdvertising(ctx)
    stopScan(ctx)
    val adapter = ctx.getSystemService(BluetoothManager::class.java)?.adapter
      ?: return mapOf("ok" to false, "reason" to "unsupported")
    if (!adapter.isEnabled) return mapOf("ok" to false, "reason" to "bluetooth_off")

    var advertising = 0
    var scanning = false
    val errors = mutableListOf<String>()

    if (advertise.isNotEmpty()) {
      if (!canAdvertise(ctx)) {
        errors.add("no permission to advertise")
      } else {
        val adv = adapter.bluetoothLeAdvertiser
        if (adv == null) {
          errors.add("this phone can't broadcast Bluetooth beacons")
        } else {
          val settings = AdvertiseSettings.Builder()
            .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_BALANCED)
            .setTxPowerLevel(AdvertiseSettings.ADVERTISE_TX_POWER_MEDIUM)
            .setConnectable(false)
            .setTimeout(0)
            .build()
          for (u in advertise) {
            val data = AdvertiseData.Builder()
              .addServiceUuid(ParcelUuid.fromString(u))
              .setIncludeDeviceName(false)
              .setIncludeTxPowerLevel(false)
              .build()
            val cb = object : AdvertiseCallback() {
              override fun onStartFailure(errorCode: Int) {
                sendEvent("onError", mapOf("message" to "Bluetooth broadcast failed (code $errorCode)"))
              }
            }
            try {
              adv.startAdvertising(settings, data, cb)
              advertisers.add(cb)
              advertising++
            } catch (e: Exception) {
              errors.add(e.message ?: "advertise failed")
            }
          }
        }
      }
    }

    if (watch.isNotEmpty()) {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
        errors.add("background Bluetooth scanning needs Android 8 or newer")
      } else if (!canScan(ctx)) {
        errors.add("no permission to scan")
      } else {
        val scanner = adapter.bluetoothLeScanner
        if (scanner != null) {
          val filters = watch.mapNotNull { it["uuid"] }.distinct().map {
            ScanFilter.Builder().setServiceUuid(ParcelUuid.fromString(it)).build()
          }
          val settings = ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_POWER).build()
          try {
            val code = scanner.startScan(filters, settings, scanIntent(ctx))
            scanning = code == 0
            if (!scanning) errors.add("scan failed (code $code)")
          } catch (e: Exception) {
            errors.add(e.message ?: "scan failed")
          }
        }
      }
    }
    NearbyNotifier.prefs(ctx).edit().putBoolean("scanning", scanning).apply()
    NearbyNotifier.ensureChannel(ctx)
    return mapOf("ok" to errors.isEmpty(), "advertising" to advertising, "scanning" to scanning, "errors" to errors)
  }

  private fun scanIntent(ctx: Context): PendingIntent {
    val i = Intent(ctx, BeaconScanReceiver::class.java).setAction("expo.modules.tripmeshnative.BEACON_SCAN")
    // The system adds scan results to this intent, so it must be mutable on Android 12+.
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
    return PendingIntent.getBroadcast(ctx, 7, i, flags)
  }

  private fun stopAdvertising(ctx: Context) {
    val adv = ctx.getSystemService(BluetoothManager::class.java)?.adapter?.bluetoothLeAdvertiser
    if (adv != null && canAdvertise(ctx)) {
      for (cb in advertisers) {
        try {
          adv.stopAdvertising(cb)
        } catch (_: Exception) {}
      }
    }
    advertisers.clear()
  }

  private fun stopScan(ctx: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val scanner = ctx.getSystemService(BluetoothManager::class.java)?.adapter?.bluetoothLeScanner ?: return
    if (!canScan(ctx)) return
    try {
      scanner.stopScan(scanIntent(ctx))
    } catch (_: Exception) {}
  }
}
