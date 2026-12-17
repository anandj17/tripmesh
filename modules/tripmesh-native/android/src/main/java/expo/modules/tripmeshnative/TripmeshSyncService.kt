package expo.modules.tripmeshnative

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.wifi.WifiManager
import android.os.Build
import android.os.IBinder
import android.os.PowerManager

/**
 * Keeps TripMesh (and its JavaScript sync engine) running while the app is in the
 * background, with a visible notification and a Stop button.
 */
class TripmeshSyncService : Service() {
  companion object {
    const val CHANNEL = "tripmesh_sync"
    const val NOTIFICATION_ID = 4711
    const val ACTION_START = "expo.modules.tripmeshnative.START"
    const val ACTION_UPDATE = "expo.modules.tripmeshnative.UPDATE"
    const val ACTION_BUSY = "expo.modules.tripmeshnative.BUSY"
    const val ACTION_STOP_BY_USER = "expo.modules.tripmeshnative.STOP_BY_USER"

    @Volatile var running = false
    /** Told when the service stops on its own or by the user ("user" / "system"). */
    @Volatile var listener: ((String) -> Unit)? = null
  }

  private var wifiLock: WifiManager.WifiLock? = null
  private var wakeLock: PowerManager.WakeLock? = null
  private var stopReason: String? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_STOP_BY_USER -> {
        stopReason = "user"
        stopSelf()
        return START_NOT_STICKY
      }
      ACTION_BUSY -> {
        setBusy(intent.getBooleanExtra("busy", false))
        return START_NOT_STICKY
      }
      else -> {
        val title = intent?.getStringExtra("title") ?: "TripMesh"
        val text = intent?.getStringExtra("text") ?: "Syncing with your trips in the background"
        val n = buildNotification(title, text)
        if (!running) {
          startInForeground(n)
          acquireWifiLock()
          running = true
        } else {
          (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(NOTIFICATION_ID, n)
        }
      }
    }
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    running = false
    setBusy(false)
    try {
      wifiLock?.let { if (it.isHeld) it.release() }
    } catch (_: Exception) {}
    wifiLock = null
    listener?.invoke(stopReason ?: "stopped")
    super.onDestroy()
  }

  private fun startInForeground(n: Notification) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(NOTIFICATION_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE)
    } else {
      startForeground(NOTIFICATION_ID, n)
    }
  }

  @Suppress("DEPRECATION")
  private fun buildNotification(title: String, text: String): Notification {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      if (nm.getNotificationChannel(CHANNEL) == null) {
        val ch = NotificationChannel(CHANNEL, "Background sync", NotificationManager.IMPORTANCE_LOW)
        ch.description = "Shown while TripMesh keeps syncing in the background."
        nm.createNotificationChannel(ch)
      }
    }
    val open = packageManager.getLaunchIntentForPackage(packageName)?.let {
      PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }
    val stop = PendingIntent.getService(
      this,
      1,
      Intent(this, TripmeshSyncService::class.java).setAction(ACTION_STOP_BY_USER),
      PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
    )
    val b = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(this, CHANNEL) else Notification.Builder(this)
    b.setSmallIcon(android.R.drawable.stat_notify_sync)
      .setContentTitle(title)
      .setContentText(text)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .addAction(Notification.Action.Builder(null, "Stop", stop).build())
    if (open != null) b.setContentIntent(open)
    return b.build()
  }

  @Suppress("DEPRECATION")
  private fun acquireWifiLock() {
    try {
      val wm = applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
      wifiLock = wm.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "tripmesh:sync").apply {
        setReferenceCounted(false)
        acquire()
      }
    } catch (_: Exception) {}
  }

  /** Keeps the CPU awake only while files are moving (released automatically after 10 min). */
  private fun setBusy(busy: Boolean) {
    try {
      if (busy) {
        if (wakeLock == null) {
          val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
          wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "tripmesh:transfer").apply { setReferenceCounted(false) }
        }
        wakeLock?.acquire(10L * 60L * 1000L)
      } else {
        wakeLock?.let { if (it.isHeld) it.release() }
      }
    } catch (_: Exception) {}
  }
}
