package br.com.magnosillas.finwidget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.text.NumberFormat
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.concurrent.thread

class DayWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        refresh(context, ids)
    }

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == ACTION_REFRESH) {
            val m = AppWidgetManager.getInstance(context)
            refresh(context, m.getAppWidgetIds(ComponentName(context, DayWidget::class.java)), goAsync())
        } else super.onReceive(context, intent)
    }

    companion object {
        const val ACTION_REFRESH = "br.com.magnosillas.finwidget.REFRESH"
        private val brl = NumberFormat.getCurrencyInstance(Locale("pt", "BR"))
        private val stamp = DateTimeFormatter.ofPattern("dd/MM HH:mm").withZone(ZoneId.systemDefault())

        /** Redesenha todos os widgets: primeiro com o último resumo guardado, depois com o novo, se a rede responder. */
        fun refresh(context: Context, ids: IntArray, pending: android.content.BroadcastReceiver.PendingResult? = null) {
            val app = context.applicationContext
            val m = AppWidgetManager.getInstance(app)
            thread {
                try {
                    val base = Vault.get(app, "url")
                    val token = Vault.get(app, "token")
                    var error: String? = null
                    if (base != null && token != null) {
                        try {
                            Vault.put(app, "last", fetch(base, token))
                        } catch (e: java.io.IOException) {
                            error = "Sem conexão agora. Mostrando os últimos dados."
                        } catch (e: Exception) {
                            error = e.message
                        }
                    } else error = "Toque para configurar"
                    val json = Vault.get(app, "last")?.let { runCatching { JSONObject(it) }.getOrNull() }
                    for (id in ids) m.updateAppWidget(id, views(app, json, base, error))
                } finally {
                    pending?.finish()
                }
            }
        }

        private fun fetch(base: String, token: String): String {
            val c = URL(base.trimEnd('/') + "/api/widget").openConnection() as HttpURLConnection
            c.connectTimeout = 10000
            c.readTimeout = 15000
            c.setRequestProperty("Authorization", "Bearer $token")
            c.setRequestProperty("Accept", "application/json")
            try {
                return when (val code = c.responseCode) {
                    200 -> c.inputStream.bufferedReader().readText()
                    401 -> throw Exception("Token recusado (401). Crie outro em Minha conta.")
                    404 -> throw Exception("Sem dados ainda. Sincronize no app.")
                    else -> throw Exception("O app respondeu $code. Confira o acesso do Cloudflare.")
                }
            } finally {
                c.disconnect()
            }
        }

        private fun views(c: Context, d: JSONObject?, base: String?, error: String?): RemoteViews {
            val v = RemoteViews(c.packageName, R.layout.widget)
            val open = if (base != null) Intent(Intent.ACTION_VIEW, Uri.parse(base.trimEnd('/') + "/hoje")) else Intent(c, ConfigActivity::class.java)
            val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            v.setOnClickPendingIntent(R.id.root, PendingIntent.getActivity(c, 0, open, flags))
            v.setOnClickPendingIntent(R.id.refresh, PendingIntent.getBroadcast(c, 1, Intent(c, DayWidget::class.java).setAction(ACTION_REFRESH), flags))
            if (d == null) {
                v.setTextViewText(R.id.balance, "—")
                v.setTextViewText(R.id.today, error ?: "Sem dados")
                v.setTextViewText(R.id.last, "")
                v.setTextViewText(R.id.foot, "")
                return v
            }
            v.setTextViewText(R.id.balance, brl.format(d.optDouble("balance")))
            v.setTextViewText(R.id.today, "Hoje ${brl.format(d.optDouble("spentToday"))} · ontem ${brl.format(d.optDouble("spentYesterday"))}")
            val last = d.optJSONArray("last")
            val lines = (0 until (last?.length() ?: 0)).joinToString("\n") {
                val t = last!!.getJSONObject(it)
                "${t.optString("name")}  ${brl.format(t.optDouble("amount"))}"
            }
            v.setTextViewText(R.id.last, lines.ifEmpty { "Nada lançado hoje até agora" })
            val at = runCatching { stamp.format(Instant.parse(d.optString("dataAt"))) }.getOrDefault("?")
            v.setTextViewText(R.id.foot, error ?: "Dados dos bancos de $at")
            return v
        }
    }
}
