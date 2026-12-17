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
        RefreshJob.schedule(context)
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
        private val brl = NumberFormat.getCurrencyInstance(Locale("pt", "BR"))
        private val stamp = DateTimeFormatter.ofPattern("dd/MM HH:mm").withZone(ZoneId.systemDefault())

        /** Redesenha todos os widgets: primeiro com o último resumo guardado, depois com o novo, se a rede responder. */
        fun refresh(context: Context, ids: IntArray, done: () -> Unit = {}) {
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
                    done()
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

        private val bankIds = intArrayOf(R.id.bank0, R.id.bank1, R.id.bank2, R.id.bank3)
        private val bankNames = intArrayOf(R.id.bank0n, R.id.bank1n, R.id.bank2n, R.id.bank3n)
        private val bankVals = intArrayOf(R.id.bank0v, R.id.bank1v, R.id.bank2v, R.id.bank3v)
        private val buyIds = intArrayOf(R.id.buy0, R.id.buy1, R.id.buy2, R.id.buy3, R.id.buy4)
        private val buyNames = intArrayOf(R.id.buy0n, R.id.buy1n, R.id.buy2n, R.id.buy3n, R.id.buy4n)
        private val buyWhere = intArrayOf(R.id.buy0w, R.id.buy1w, R.id.buy2w, R.id.buy3w, R.id.buy4w)
        private val buyVals = intArrayOf(R.id.buy0v, R.id.buy1v, R.id.buy2v, R.id.buy3v, R.id.buy4v)
        private const val GONE = android.view.View.GONE
        private const val SHOWN = android.view.View.VISIBLE

        private fun views(c: Context, d: JSONObject?, base: String?, error: String?): RemoteViews {
            val v = RemoteViews(c.packageName, R.layout.widget)
            val open = if (base != null) Intent(Intent.ACTION_VIEW, Uri.parse(base.trimEnd('/') + "/hoje")) else Intent(c, ConfigActivity::class.java)
            val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            v.setOnClickPendingIntent(R.id.root, PendingIntent.getActivity(c, 0, open, flags))
            v.setOnClickPendingIntent(R.id.refresh, PendingIntent.getBroadcast(c, 1, Intent(c, DayWidget::class.java).setAction(ACTION_REFRESH), flags))
            for (i in bankIds.indices) v.setViewVisibility(bankIds[i], GONE)
            for (i in buyIds.indices) v.setViewVisibility(buyIds[i], GONE)
            v.setViewVisibility(R.id.empty, GONE)
            if (d == null) {
                v.setTextViewText(R.id.balance, "—")
                v.setTextViewText(R.id.today, "")
                v.setTextViewText(R.id.yesterday, "")
                v.setTextViewText(R.id.foot, error ?: "Sem dados")
                return v
            }
            v.setTextViewText(R.id.balance, brl.format(d.optDouble("balance")))
            val banks = d.optJSONArray("banks")
            for (i in bankIds.indices) {
                val b = banks?.optJSONObject(i) ?: break
                v.setViewVisibility(bankIds[i], SHOWN)
                v.setTextViewText(bankNames[i], b.optString("bank"))
                v.setTextViewText(bankVals[i], brl.format(b.optDouble("balance")))
            }
            v.setTextViewText(R.id.today, brl.format(d.optDouble("spentToday")))
            v.setTextViewText(R.id.yesterday, "ontem ${brl.format(d.optDouble("spentYesterday"))}")
            val last = d.optJSONArray("last")
            for (i in buyIds.indices) {
                val t = last?.optJSONObject(i) ?: break
                val amount = t.optDouble("amount")
                v.setViewVisibility(buyIds[i], SHOWN)
                v.setTextViewText(buyNames[i], t.optString("name"))
                v.setTextViewText(buyWhere[i], t.optString("where"))
                v.setTextViewText(buyVals[i], (if (amount > 0) "+" else "") + brl.format(amount))
                v.setTextColor(buyVals[i], if (amount > 0) 0xFF7BE0A4.toInt() else 0xFFFF9B9B.toInt())
            }
            if ((last?.length() ?: 0) == 0) {
                v.setViewVisibility(R.id.empty, SHOWN)
                v.setTextViewText(R.id.empty, "Nada lançado hoje até agora")
            }
            val at = runCatching { stamp.format(Instant.parse(d.optString("dataAt"))) }.getOrDefault("?")
            v.setTextViewText(R.id.foot, error ?: "Dados dos bancos de $at")
            return v
        }
    }
}
