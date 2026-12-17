package expo.modules.tripmeshnative

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.SharedPreferences
import android.content.pm.PackageManager
import android.os.Build
import org.json.JSONArray

/**
 * Shared by the beacon module and the scan receiver. Posts "X is nearby" notifications
 * natively, so they work while the app (and its JavaScript) isn't running.
 */
object NearbyNotifier {
  const val CHANNEL = "tripmesh_nearby"
  private const val RATE_MS = 30L * 60L * 1000L

  /** Set while the JS module is alive, to forward sightings to the app. */
  @Volatile var listener: ((Map<String, Any?>) -> Unit)? = null

  fun prefs(ctx: Context): SharedPreferences = ctx.getSharedPreferences("tripmesh_native", Context.MODE_PRIVATE)

  fun ensureChannel(ctx: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (nm.getNotificationChannel(CHANNEL) != null) return
    val ch = NotificationChannel(CHANNEL, "Trip members nearby", NotificationManager.IMPORTANCE_DEFAULT)
    ch.description = "When someone from your trip is close by, so you can open TripMesh and sync."
    nm.createNotificationChannel(ch)
  }

  /** Called with the service UUIDs seen in a Bluetooth scan (upper-case strings). */
  fun handleUuids(ctx: Context, uuids: Set<String>) {
    val p = prefs(ctx)
    val watch = try {
      JSONArray(p.getString("watch", "[]"))
    } catch (_: Exception) {
      JSONArray()
    }
    val active = p.getBoolean("appActive", false)
    val suppressed = p.getStringSet("suppressed", emptySet()) ?: emptySet()
    val now = System.currentTimeMillis()
    val handled = mutableSetOf<String>()
    for (i in 0 until watch.length()) {
      val w = watch.optJSONObject(i) ?: continue
      val uuid = w.optString("uuid").uppercase()
      if (!uuids.contains(uuid)) continue
      val key = w.optString("key")
      if (!handled.add(key)) continue
      listener?.invoke(mapOf("key" to key, "tripId" to w.optString("tripId"), "deviceId" to w.optString("deviceId")))
      if (active || suppressed.contains(key)) continue
      if (now - p.getLong("last_$key", 0L) < RATE_MS) continue
      p.edit().putLong("last_$key", now).apply()
      post(ctx, key.hashCode(), w.optString("title"), w.optString("body"))
    }
  }

  @Suppress("DEPRECATION")
  private fun post(ctx: Context, id: Int, title: String, body: String) {
    if (Build.VERSION.SDK_INT >= 33 &&
      ctx.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
    ) {
      return
    }
    ensureChannel(ctx)
    val launch = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)
    val pi = launch?.let {
      PendingIntent.getActivity(ctx, id, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }
    val b = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(ctx, CHANNEL) else Notification.Builder(ctx)
    b.setSmallIcon(android.R.drawable.stat_sys_data_bluetooth)
      .setContentTitle(title)
      .setContentText(body)
      .setAutoCancel(true)
    if (pi != null) b.setContentIntent(pi)
    val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    nm.notify(id, b.build())
  }
}
