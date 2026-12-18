package br.com.magnosillas.finwidget

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject

/**
 * Avisos criados no celular. Quando a pessoa protege os dados com senha própria, o servidor não tem a chave e não manda e-mail nem push:
 * o resumo traz a lista de avisos ("alerts") e o app notifica os que ainda não tinha visto. Só vale com "protected": true.
 */
object Notifier {
    private const val CHANNEL = "avisos"

    fun alerts(c: Context, json: JSONObject) {
        if (!json.optBoolean("protected")) return
        val arr = json.optJSONArray("alerts") ?: return
        val current = (0 until arr.length()).mapNotNull { arr.optJSONObject(it) }
        val first = Vault.get(c, "seen") == null
        val seen = Vault.get(c, "seen")?.let { runCatching { JSONArray(it) }.getOrNull() } ?: JSONArray()
        val known = (0 until seen.length()).map { seen.optString(it) }.toSet()
        // Guarda só os avisos de agora: o que sumir e voltar notifica de novo.
        Vault.put(c, "seen", JSONArray(current.map { it.optString("id") }).toString())
        if (first) return // primeira vez com a chave: não despeja os avisos antigos
        val fresh = current.filter { it.optString("id") !in known }.take(5)
        if (fresh.isEmpty()) return
        if (Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return

        val nm = c.getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel(CHANNEL, "Avisos das finanças", NotificationManager.IMPORTANCE_DEFAULT))
        val open = PendingIntent.getActivity(c, 0, Intent(c, LauncherActivity::class.java), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        for (a in fresh) {
            val n = android.app.Notification.Builder(c, CHANNEL)
                .setSmallIcon(c.applicationInfo.icon)
                .setContentTitle("Minhas Finanças")
                .setContentText(a.optString("text"))
                .setStyle(android.app.Notification.BigTextStyle().bigText(a.optString("text")))
                .setContentIntent(open)
                .setAutoCancel(true)
                .build()
            nm.notify(a.optString("id").hashCode(), n)
        }
    }
}
