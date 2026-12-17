package expo.modules.tripmeshnative

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.net.wifi.SoftApConfiguration
import android.net.wifi.WifiConfiguration
import android.net.wifi.WifiManager
import android.net.wifi.WifiNetworkSpecifier
import android.os.Build
import android.os.Handler
import android.os.Looper
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.net.Inet4Address
import java.net.NetworkInterface
import java.util.concurrent.Executor

/**
 * Offline networking for TripMesh on Android:
 *  - host: start a local-only hotspot (no internet, no mobile data) and report SSID/password/IPs
 *  - join: connect to a host's hotspot and bind this app's sockets to it
 */
class TripmeshHotspotModule : Module() {
  private var reservation: WifiManager.LocalOnlyHotspotReservation? = null
  /** True when the running hotspot uses our fixed name/password (not a random one). */
  private var reservationFixed = false
  private var joinCallback: ConnectivityManager.NetworkCallback? = null
  private val main = Handler(Looper.getMainLooper())

  private val context: Context
    get() = appContext.reactContext?.applicationContext
      ?: throw CodedException("NO_CONTEXT", "Android context is not available", null)

  private val wifi: WifiManager
    get() = context.getSystemService(Context.WIFI_SERVICE) as WifiManager

  private val connectivity: ConnectivityManager
    get() = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager

  override fun definition() = ModuleDefinition {
    Name("TripmeshHotspot")

    Events("onHostStopped", "onJoinLost")

    Function("canHost") { Build.VERSION.SDK_INT >= Build.VERSION_CODES.O }

    Function("isHosting") { reservation != null }

    AsyncFunction("startHost") { promise: Promise -> startHost(promise, null) }

    // Same, but asks for a fixed network name and password so phones that joined before
    // reconnect by themselves. Android 13+ only; otherwise (or if the system refuses) it
    // falls back to a random network and reports fixed = false.
    AsyncFunction("startHostFixed") { ssid: String, passphrase: String, promise: Promise ->
      startHost(promise, Pair(ssid, passphrase))
    }

    AsyncFunction("stopHost") { stopHost() }

    AsyncFunction("joinNetwork") { ssid: String, password: String, security: String, promise: Promise ->
      joinNetwork(ssid, password, security, promise)
    }

    AsyncFunction("leaveNetwork") { leaveNetwork() }

    Function("localAddresses") { localAddresses() }

    OnDestroy {
      stopHost()
      leaveNetwork()
    }
  }

  // ------------------------------------------------------------------ hosting

  private fun startHost(promise: Promise, fixed: Pair<String, String>?) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
      promise.reject("UNSUPPORTED", "Hosting needs Android 8 or newer", null)
      return
    }
    reservation?.let {
      promise.resolve(describe(it))
      return
    }
    var settled = false
    fun settle(block: () -> Unit) {
      if (!settled) {
        settled = true
        block()
      }
    }

    fun callback(configured: Boolean): WifiManager.LocalOnlyHotspotCallback =
      object : WifiManager.LocalOnlyHotspotCallback() {
        override fun onStarted(res: WifiManager.LocalOnlyHotspotReservation) {
          reservation = res
          reservationFixed = configured
          // The access point interface takes a moment to get its IPv4 address.
          main.postDelayed({ settle { promise.resolve(describe(res)) } }, 1200)
        }

        override fun onStopped() {
          reservation = null
          sendEvent("onHostStopped", mapOf("reason" to "The hotspot was stopped by the system"))
        }

        override fun onFailed(reason: Int) {
          reservation = null
          if (configured && !settled) {
            // The system wouldn't take our configuration: start an ordinary one instead.
            main.post { startPlain(::callback, promise) { settled = true } }
            return
          }
          val text = when (reason) {
            WifiManager.LocalOnlyHotspotCallback.ERROR_NO_CHANNEL -> "No Wi-Fi channel available"
            WifiManager.LocalOnlyHotspotCallback.ERROR_INCOMPATIBLE_MODE -> "Turn off the regular mobile hotspot (tethering) first"
            WifiManager.LocalOnlyHotspotCallback.ERROR_TETHERING_DISALLOWED -> "Hotspots are disabled on this device (policy)"
            else -> "The hotspot could not start (error $reason)"
          }
          if (!settled) settle { promise.reject("HOST_FAILED", text, null) }
          else sendEvent("onHostStopped", mapOf("reason" to text))
        }
      }

    if (fixed != null && Build.VERSION.SDK_INT >= 33) {
      try {
        startConfigured(fixed.first, fixed.second, callback(true))
        return
      } catch (e: Exception) {
        // Hidden API blocked, or the platform changed: fall through to a random network.
        android.util.Log.w("TripmeshHotspot", "fixed hotspot unavailable: ${e.cause ?: e}")
      }
    }
    startPlain(::callback, promise) { settled = true }
  }

  private fun startPlain(
    callback: (Boolean) -> WifiManager.LocalOnlyHotspotCallback,
    promise: Promise,
    markSettled: () -> Unit
  ) {
    try {
      wifi.startLocalOnlyHotspot(callback(false), main)
    } catch (e: SecurityException) {
      markSettled()
      promise.reject("PERMISSION", "Missing permission to start a hotspot (Nearby devices / Location)", e)
    } catch (e: IllegalStateException) {
      // Thrown if this app already has an active request.
      markSettled()
      promise.reject("HOST_FAILED", e.message ?: "Hotspot already starting", e)
    }
  }

  /**
   * Android 13+ accepts a configuration for a local-only hotspot from apps holding
   * NEARBY_WIFI_DEVICES, but the overload isn't in the public SDK, so it's called by
   * reflection. Throws if anything about it is unavailable.
   */
  @android.annotation.TargetApi(33)
  private fun startConfigured(ssid: String, passphrase: String, cb: WifiManager.LocalOnlyHotspotCallback) {
    val builderClass = Class.forName("android.net.wifi.SoftApConfiguration\$Builder")
    val builder = builderClass.getConstructor().newInstance()
    builderClass.getMethod("setSsid", String::class.java).invoke(builder, ssid)
    // 1 = SECURITY_TYPE_WPA2_PSK: joinable by every iPhone and Android phone.
    builderClass.getMethod("setPassphrase", String::class.java, Int::class.javaPrimitiveType).invoke(builder, passphrase, 1)
    try {
      // 1 = BAND_2GHZ: widest compatibility and range.
      builderClass.getMethod("setBand", Int::class.javaPrimitiveType).invoke(builder, 1)
    } catch (_: Exception) {
      // keep the system's band choice
    }
    val config = builderClass.getMethod("build").invoke(builder) as SoftApConfiguration
    val executor: Executor = context.mainExecutor
    WifiManager::class.java
      .getMethod(
        "startLocalOnlyHotspot",
        SoftApConfiguration::class.java,
        Executor::class.java,
        WifiManager.LocalOnlyHotspotCallback::class.java
      )
      .invoke(wifi, config, executor, cb)
  }

  private fun stopHost() {
    reservation?.close()
    reservation = null
    reservationFixed = false
  }

  @Suppress("DEPRECATION")
  private fun describe(res: WifiManager.LocalOnlyHotspotReservation): Map<String, Any?> {
    var ssid: String? = null
    var password: String? = null
    var security = "wpa2"
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      val c = res.softApConfiguration
      ssid = c.ssid
      password = c.passphrase
      security = when (c.securityType) {
        SoftApConfiguration.SECURITY_TYPE_OPEN -> "open"
        SoftApConfiguration.SECURITY_TYPE_WPA3_SAE -> "wpa3"
        else -> "wpa2" // WPA2 or WPA3 transition mode: WPA2 works for joiners
      }
    } else {
      val c = res.wifiConfiguration
      ssid = c?.SSID
      password = c?.preSharedKey
    }
    return mapOf(
      "ssid" to ssid?.removeSurrounding("\""),
      "password" to password?.removeSurrounding("\""),
      "security" to security,
      "fixed" to reservationFixed,
      "addresses" to localAddresses()
    )
  }

  /** IPv4 addresses of all up, non-loopback interfaces, as {address, iface}. */
  private fun localAddresses(): List<Map<String, String>> {
    val out = mutableListOf<Map<String, String>>()
    try {
      for (ni in NetworkInterface.getNetworkInterfaces()) {
        if (!ni.isUp || ni.isLoopback) continue
        for (addr in ni.inetAddresses) {
          if (addr is Inet4Address && !addr.isLoopbackAddress) {
            out.add(mapOf("address" to (addr.hostAddress ?: continue), "iface" to ni.name))
          }
        }
      }
    } catch (_: Exception) {
      // no interfaces readable
    }
    return out
  }

  // ------------------------------------------------------------------ joining

  private fun joinNetwork(ssid: String, password: String, security: String, promise: Promise) {
    leaveNetwork()
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
      joinLegacy(ssid, password, promise)
      return
    }
    val builder = WifiNetworkSpecifier.Builder().setSsid(ssid)
    when {
      security == "open" || password.isEmpty() -> {}
      security == "wpa3" -> builder.setWpa3Passphrase(password)
      else -> builder.setWpa2Passphrase(password)
    }
    val request = NetworkRequest.Builder()
      .addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
      .removeCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
      .setNetworkSpecifier(builder.build())
      .build()

    var settled = false
    val cm = connectivity
    val cb = object : ConnectivityManager.NetworkCallback() {
      override fun onAvailable(network: Network) {
        // Route this app's sockets over the hotspot even though it has no internet.
        cm.bindProcessToNetwork(network)
        if (!settled) {
          settled = true
          promise.resolve(null)
        }
      }

      override fun onUnavailable() {
        joinCallback = null
        if (!settled) {
          settled = true
          promise.reject("JOIN_FAILED", "Could not connect to $ssid (cancelled, or out of range)", null)
        }
      }

      override fun onLost(network: Network) {
        cm.bindProcessToNetwork(null)
        sendEvent("onJoinLost", mapOf("ssid" to ssid))
      }
    }
    joinCallback = cb
    try {
      cm.requestNetwork(request, cb, 60_000)
    } catch (e: SecurityException) {
      joinCallback = null
      promise.reject("PERMISSION", "Missing permission to change Wi-Fi networks", e)
    }
  }

  @Suppress("DEPRECATION")
  private fun joinLegacy(ssid: String, password: String, promise: Promise) {
    try {
      val conf = WifiConfiguration().apply {
        SSID = "\"" + ssid + "\""
        if (password.isEmpty()) {
          allowedKeyManagement.set(WifiConfiguration.KeyMgmt.NONE)
        } else {
          preSharedKey = "\"" + password + "\""
        }
      }
      val w = wifi
      if (!w.isWifiEnabled) w.isWifiEnabled = true
      val id = w.addNetwork(conf)
      if (id == -1) {
        promise.reject("JOIN_FAILED", "Android refused the network configuration", null)
        return
      }
      w.disconnect()
      w.enableNetwork(id, true)
      w.reconnect()
      promise.resolve(null)
    } catch (e: Exception) {
      promise.reject("JOIN_FAILED", e.message ?: "Could not join $ssid", e)
    }
  }

  private fun leaveNetwork() {
    val cb = joinCallback ?: return
    joinCallback = null
    val cm = connectivity
    try {
      cm.unregisterNetworkCallback(cb)
    } catch (_: Exception) {
      // already unregistered
    }
    cm.bindProcessToNetwork(null)
  }
}
