package expo.modules.tripmeshnative

import android.content.Context
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.Presentation
import androidx.media3.transformer.Composition
import androidx.media3.transformer.DefaultEncoderFactory
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.ProgressHolder
import androidx.media3.transformer.Transformer
import androidx.media3.transformer.VideoEncoderSettings
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

/**
 * Shrinks a video before it's shared: H.264 at most `maxShortSide` pixels on its short side
 * (portrait or landscape) and about `videoBitrate` bits/s, AAC audio, in an MP4.
 * Small, already-light videos are returned as they are.
 */
@androidx.annotation.OptIn(markerClass = [UnstableApi::class])
class TripmeshVideoModule : Module() {
  private val main = Handler(Looper.getMainLooper())
  private var running: Transformer? = null

  private val context: Context
    get() = appContext.reactContext?.applicationContext
      ?: throw CodedException("NO_CONTEXT", "Android context is not available", null)

  override fun definition() = ModuleDefinition {
    Name("TripmeshVideo")

    Events("onProgress")

    AsyncFunction("compress") { uri: String, maxShortSide: Int, videoBitrate: Int, promise: Promise ->
      // Transformer must be created and driven from a thread with a Looper.
      main.post { compress(uri, maxShortSide, videoBitrate, promise) }
    }

    AsyncFunction("cancel") {
      main.post {
        running?.cancel()
        running = null
      }
    }
  }

  private fun compress(uri: String, maxShortSide: Int, videoBitrate: Int, promise: Promise) {
    val ctx = context
    val source = Uri.parse(uri)
    val info = probe(ctx, source)
    val shortSide = minOf(info.width, info.height)
    val needsResize = shortSide > maxShortSide
    // Already small and light (or we can't tell): send it as it is.
    if (!needsResize && info.bitrate in 1..(videoBitrate * 3 / 2)) {
      promise.resolve(result(uri, info, false))
      return
    }

    val out = File(ctx.cacheDir, "tm-video-${System.currentTimeMillis()}.mp4")
    val effects = if (needsResize) Effects(listOf(), listOf(Presentation.createForShortSide(maxShortSide))) else Effects.EMPTY
    val item = EditedMediaItem.Builder(MediaItem.fromUri(source)).setEffects(effects).build()
    val encoders = DefaultEncoderFactory.Builder(ctx)
      .setRequestedVideoEncoderSettings(VideoEncoderSettings.Builder().setBitrate(videoBitrate).build())
      .setEnableFallback(true)
      .build()

    val progress = ProgressHolder()
    lateinit var poll: Runnable
    val transformer = Transformer.Builder(ctx)
      .setVideoMimeType(MimeTypes.VIDEO_H264)
      .setAudioMimeType(MimeTypes.AUDIO_AAC)
      .setEncoderFactory(encoders)
      .addListener(object : Transformer.Listener {
        override fun onCompleted(composition: Composition, exportResult: ExportResult) {
          main.removeCallbacks(poll)
          running = null
          val outUri = Uri.fromFile(out).toString()
          promise.resolve(result(outUri, probe(ctx, Uri.fromFile(out)), true))
        }

        override fun onError(composition: Composition, exportResult: ExportResult, exportException: ExportException) {
          main.removeCallbacks(poll)
          running = null
          out.delete()
          promise.reject(CodedException("COMPRESS_FAILED", "Couldn't compress the video: ${exportException.message}", exportException))
        }
      })
      .build()
    running = transformer

    poll = Runnable {
      if (running !== transformer) return@Runnable
      if (transformer.getProgress(progress) == Transformer.PROGRESS_STATE_AVAILABLE) {
        sendEvent("onProgress", mapOf("uri" to uri, "progress" to progress.progress / 100.0))
      }
      main.postDelayed(poll, 250)
    }
    try {
      transformer.start(item, out.absolutePath)
      main.postDelayed(poll, 250)
    } catch (e: Exception) {
      running = null
      promise.reject(CodedException("COMPRESS_FAILED", "Couldn't compress the video: ${e.message}", e))
    }
  }

  private data class Info(val width: Int, val height: Int, val bitrate: Int, val durationMs: Long)

  /** Display size (rotation applied), bitrate and length, or zeros when unknown. */
  private fun probe(ctx: Context, uri: Uri): Info {
    val r = MediaMetadataRetriever()
    return try {
      r.setDataSource(ctx, uri)
      val w = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 0
      val h = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 0
      val rot = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
      val bitrate = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_BITRATE)?.toIntOrNull() ?: 0
      val dur = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
      if (rot == 90 || rot == 270) Info(h, w, bitrate, dur) else Info(w, h, bitrate, dur)
    } catch (e: Exception) {
      Info(0, 0, 0, 0)
    } finally {
      try { r.release() } catch (e: Exception) {}
    }
  }

  private fun result(uri: String, info: Info, compressed: Boolean) = mapOf(
    "uri" to uri,
    "width" to info.width,
    "height" to info.height,
    "duration" to info.durationMs / 1000.0,
    "compressed" to compressed,
  )
}
