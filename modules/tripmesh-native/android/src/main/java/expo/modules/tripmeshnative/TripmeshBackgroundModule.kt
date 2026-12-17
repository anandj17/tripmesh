package expo.modules.tripmeshnative

import android.content.Context
import android.content.Intent
import android.os.Build
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Android: start/stop the background sync service. (iOS has its own implementation.) */
class TripmeshBackgroundModule : Module() {
  private val context: Context
    get() = appContext.reactContext?.applicationContext
      ?: throw CodedException("NO_CONTEXT", "Android context is not available", null)

  override fun definition() = ModuleDefinition {
    Name("TripmeshBackground")

    Events("onServiceStopped", "onBackgroundExpiring")

    OnCreate {
      TripmeshSyncService.listener = { reason -> sendEvent("onServiceStopped", mapOf("reason" to reason)) }
    }

    OnDestroy {
      TripmeshSyncService.listener = null
    }

    Function("supportsService") { Build.VERSION.SDK_INT >= Build.VERSION_CODES.O }

    Function("isServiceRunning") { TripmeshSyncService.running }

    AsyncFunction("startService") { title: String, text: String ->
      val i = Intent(context, TripmeshSyncService::class.java)
        .setAction(TripmeshSyncService.ACTION_START)
        .putExtra("title", title)
        .putExtra("text", text)
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(i) else context.startService(i)
      } catch (e: Exception) {
        // e.g. ForegroundServiceStartNotAllowedException when called from the background.
        throw CodedException("SERVICE_START_FAILED", e.message ?: "Could not start background sync", e)
      }
    }

    Function("updateService") { title: String, text: String ->
      if (!TripmeshSyncService.running) return@Function
      try {
        context.startService(
          Intent(context, TripmeshSyncService::class.java)
            .setAction(TripmeshSyncService.ACTION_UPDATE)
            .putExtra("title", title)
            .putExtra("text", text)
        )
      } catch (_: Exception) {}
    }

    Function("setBusy") { busy: Boolean ->
      if (!TripmeshSyncService.running) return@Function
      try {
        context.startService(Intent(context, TripmeshSyncService::class.java).setAction(TripmeshSyncService.ACTION_BUSY).putExtra("busy", busy))
      } catch (_: Exception) {}
    }

    Function("stopService") {
      context.stopService(Intent(context, TripmeshSyncService::class.java))
    }

    // iOS only; no-ops here so JS can call them on both platforms.
    Function("beginBackgroundTask") { false }
    Function("endBackgroundTask") {}
  }
}
