package br.com.magnosillas.finwidget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.text.SpannableString
import android.text.style.ForegroundColorSpan
import android.text.style.RelativeSizeSpan
import android.view.View
import android.widget.RemoteViews
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import kotlin.concurrent.thread

/**
 * O widget só desenha o que o site manda em /api/widget ("blocks": label, hero, row) e corta o que não cabe na altura.
 * Os textos, a ordem e as cores (tone) vêm do servidor: mudar o widget costuma ser só publicar o site.
 */
class DayWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        refresh(context, ids)
        RefreshJob.schedule(context)
    }

    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) {
        refresh(context, intArrayOf(id))
    }

    override fun onEnabled(context: Context) {
        RefreshJob.schedule(context)
    }

    override fun onDisabled(context: Context) {
        RefreshJob.cancel(context)
    }

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == ACTION_REFRESH) {
            val m = AppWidgetManager.getInstance(context)
            val pending = goAsync()
            refresh(context, m.getAppWidgetIds(ComponentName(context, DayWidget::class.java))) { pending.finish() }
        } else super.onReceive(context, intent)
    }

    companion object {
        const val ACTION_REFRESH = "br.com.magnosillas.finwidget.REFRESH"
        private const val SLOTS = 22
        private val NEG = 0xFFFF9B9B.toInt()
        private val POS = 0xFF7BE0A4.toInt()
        private val MUTED = 0xFF9A93B8.toInt()
        private val WHITE = 0xFFFFFFFF.toInt()

        private fun id(c: Context, name: String) = c.resources.getIdentifier(name, "id", c.packageName)
        private fun tone(t: String?) = when (t) { "neg" -> NEG; "pos" -> POS; "muted" -> MUTED; else -> WHITE }

        /** Redesenha os widgets: primeiro com o último resumo guardado, depois com o novo, se a rede responder. */
        fun refresh(context: Context, ids: IntArray, sync: Boolean = false, done: () -> Unit = {}) {
            val app = context.applicationContext
            val m = AppWidgetManager.getInstance(app)
            thread {
                try {
                    val base = Vault.get(app, "url")
                    val token = Vault.get(app, "token")
                    var error: String? = null
                    if (base != null && token != null) {
                        try {
                            val body = fetch(app, base, token, sync)
                            Vault.put(app, "last", body)
                            runCatching { Notifier.alerts(app, JSONObject(body)) }
                            Vault.put(app, "lastAt", System.currentTimeMillis().toString())
                        } catch (e: java.io.IOException) {
                            error = "Sem conexão agora. Mostrando os últimos dados."
                        } catch (e: Exception) {
                            error = e.message
                        }
                    } else error = "Toque para configurar"
                    val json = Vault.get(app, "last")?.let { runCatching { JSONObject(it) }.getOrNull() }
                    val checked = Vault.get(app, "lastAt")
                    for (wid in ids) {
                        val h = m.getAppWidgetOptions(wid).getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 300)
                        m.updateAppWidget(wid, views(app, json, base, error, h, checked))
                    }
                } finally {
                    done()
                }
            }
        }

        private fun fetch(app: Context, base: String, token: String, sync: Boolean): String {
            val c = URL(base.trimEnd('/') + "/api/widget" + (if (sync) "?sync=1" else "")).openConnection() as HttpURLConnection
            c.connectTimeout = 10000
            c.readTimeout = if (sync) 100000 else 15000 // sincronizar com a Pluggy leva mais
            c.setRequestProperty("Authorization", "Bearer $token")
            Vault.get(app, "key")?.let { c.setRequestProperty("X-Data-Key", it) }
            c.setRequestProperty("Accept", "application/json")
            try {
                return when (val code = c.responseCode) {
                    200 -> c.inputStream.bufferedReader().readText()
                    401 -> throw Exception("Token recusado (401). Crie outro em Minha conta.")
                    404 -> throw Exception("Sem dados ainda. Sincronize no app.")
                    423 -> throw Exception("Dados protegidos por senha. Abra o link de configuração de novo em Minha conta.")
                    in 500..599 -> throw Exception("O site está fora agora. Mostrando os últimos dados.")
                    else -> throw Exception("O app respondeu $code. Confira o acesso do Cloudflare.")
                }
            } finally {
                c.disconnect()
            }
        }

        /** Altura que cada bloco ocupa, folgada, em dp (cresce com o tamanho de letra do celular). */
        private fun cost(b: JSONObject): Int = when (b.optString("kind")) {
            "label" -> 22
            "hero" -> if (b.optString("size") == "l") 42 else 32
            else -> if (b.optString("sub").isNotEmpty()) 44 else 26
        }

        private fun views(c: Context, d: JSONObject?, base: String?, error: String?, heightDp: Int, checkedAt: String?): RemoteViews {
            val v = RemoteViews(c.packageName, R.layout.widget)
            val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            val open = Intent(c, LauncherActivity::class.java).putExtra("path", "/hoje")
            v.setOnClickPendingIntent(R.id.root, PendingIntent.getActivity(c, 0, open, flags))
            v.setOnClickPendingIntent(R.id.refresh, PendingIntent.getBroadcast(c, 1, Intent(c, DayWidget::class.java).setAction(ACTION_REFRESH), flags))
            for (i in 0 until SLOTS) v.setViewVisibility(id(c, "s$i"), View.GONE)

            val blocks: JSONArray = d?.optJSONArray("blocks") ?: JSONArray()
            val fs = c.resources.configuration.fontScale.coerceAtLeast(1f)
            var left = heightDp - (32 + 30) * fs // margens do widget e rodapé
            val chosen = ArrayList<JSONObject>()
            for (i in 0 until minOf(blocks.length(), SLOTS)) {
                val b = blocks.optJSONObject(i) ?: continue
                left -= cost(b) * fs
                if (left < 0) break
                chosen.add(b)
            }
            // Título sem nada embaixo não fica.
            while (chosen.isNotEmpty() && chosen.last().optString("kind") == "label") chosen.removeAt(chosen.size - 1)

            for ((i, b) in chosen.withIndex()) {
                val s = "s$i"
                v.setViewVisibility(id(c, s), View.VISIBLE)
                for (part in listOf("label", "h1", "h2", "row")) v.setViewVisibility(id(c, s + part), View.GONE)
                when (b.optString("kind")) {
                    "label" -> {
                        v.setViewVisibility(id(c, s + "label"), View.VISIBLE)
                        v.setTextViewText(id(c, s + "lt"), b.optString("text"))
                        v.setTextViewText(id(c, s + "la"), b.optString("aside"))
                    }
                    "hero" -> {
                        val part = if (b.optString("size") == "l") "h1" else "h2"
                        v.setViewVisibility(id(c, s + part), View.VISIBLE)
                        v.setTextViewText(id(c, s + part), b.optString("text"))
                        v.setTextColor(id(c, s + part), tone(b.optString("tone")))
                    }
                    else -> {
                        v.setViewVisibility(id(c, s + "row"), View.VISIBLE)
                        val title = b.optString("title")
                        val note = b.optString("note")
                        val text = SpannableString(if (note.isNotEmpty()) "$title  $note" else title)
                        if (note.isNotEmpty()) {
                            text.setSpan(RelativeSizeSpan(0.8f), title.length, text.length, 0)
                            text.setSpan(ForegroundColorSpan(MUTED), title.length, text.length, 0)
                        }
                        v.setTextViewText(id(c, s + "rt"), text)
                        val sub = b.optString("sub")
                        v.setViewVisibility(id(c, s + "rs"), if (sub.isNotEmpty()) View.VISIBLE else View.GONE)
                        v.setTextViewText(id(c, s + "rs"), sub)
                        v.setTextViewText(id(c, s + "rv"), b.optString("value"))
                        v.setTextColor(id(c, s + "rv"), tone(b.optString("tone")))
                    }
                }
            }
            val seen = checkedAt?.toLongOrNull()?.let { DateTimeFormatter.ofPattern("HH:mm").withZone(ZoneId.systemDefault()).format(Instant.ofEpochMilli(it)) }
            v.setTextViewText(R.id.foot, error ?: (if (d == null) "Sem dados" else if (seen != null) "Conferido no celular às $seen" else ""))
            return v
        }
    }
}
