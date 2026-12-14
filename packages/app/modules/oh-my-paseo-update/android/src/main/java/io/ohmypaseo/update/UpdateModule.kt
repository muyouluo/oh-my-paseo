package io.ohmypaseo.update

import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.Settings
import androidx.core.content.FileProvider
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.atomic.AtomicBoolean
import javax.net.ssl.HttpsURLConnection

class UpdateProvider : FileProvider()

class UpdateModule : Module() {
  private val active = AtomicBoolean(false)

  override fun definition() = ModuleDefinition {
    Name("OhMyPaseoUpdate")
    AsyncFunction("install") { revision: Int, digest: String ->
      check(active.compareAndSet(false, true))
      try {
        install(revision, digest)
      } finally {
        active.set(false)
      }
    }
  }

  private fun install(revision: Int, digest: String): String {
    val activity = checkNotNull(appContext.currentActivity)
    val id = activity.packageName
    require(id == "io.github.muyouluo.ohmypaseo" && revision in 1..2098999999)
    require(Regex("[0-9a-f]{64}").matches(digest))
    val pm = activity.packageManager
    val installed = pm.getPackageInfo(id, PackageManager.GET_SIGNING_CERTIFICATES)
    val version = 1000000L + revision
    require(version > installed.longVersionCode)
    if (!pm.canRequestPackageInstalls()) {
      activity.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$id")))
      return "permission"
    }

    val folder = File(activity.cacheDir, "omp-updates").also { it.mkdirs() }
    val apk = File(folder, "release.apk")
    val tmp = File(folder, "pending.apk")
    val url = URL("https://github.com/muyouluo/oh-my-paseo/releases/download/oh-my-paseo-r$revision/Oh-My-Paseo-r$revision-android.apk")
    val connection = url.openConnection() as HttpsURLConnection
    try {
      connection.connectTimeout = 15000
      connection.readTimeout = 30000
      check(connection.responseCode == 200 && connection.url.protocol == "https")
      val sha = MessageDigest.getInstance("SHA-256")
      connection.inputStream.use { input ->
        tmp.outputStream().use { output ->
          val buffer = ByteArray(65536)
          var total = 0L
          while (true) {
            val n = input.read(buffer)
            if (n == -1) break
            total += n
            check(total <= 536870912L)
            sha.update(buffer, 0, n)
            output.write(buffer, 0, n)
          }
        }
      }
      check(sha.digest().joinToString("") { "%02x".format(it) } == digest)
      val next = checkNotNull(pm.getPackageArchiveInfo(tmp.absolutePath, PackageManager.GET_SIGNING_CERTIFICATES))
      check(next.packageName == id && next.longVersionCode == version)
      val signers = checkNotNull(installed.signingInfo).apkContentsSigners
      check(signers.isNotEmpty() && signers.contentEquals(checkNotNull(next.signingInfo).apkContentsSigners))
      check(tmp.renameTo(apk))
      val uri = FileProvider.getUriForFile(activity, "$id.omp.updates", apk)
      val intent = Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      check(appContext.currentActivity === activity && !activity.isFinishing)
      activity.startActivity(intent)
      return "opened"
    } finally {
      connection.disconnect()
      tmp.delete()
    }
  }
}
