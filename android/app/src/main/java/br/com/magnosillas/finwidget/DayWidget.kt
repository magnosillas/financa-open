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

    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: android.os.Bundle) {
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
                            Vault.put(app, "lastAt", System.currentTimeMillis().toString())
                        } catch (e: java.io.IOException) {
                            error = "Sem conexão agora. Mostrando os últimos dados."
                        } catch (e: Exception) {
                            error = e.message
                        }
                    } else error = "Toque para configurar"
                    val json = Vault.get(app, "last")?.let { runCatching { JSONObject(it) }.getOrNull() }
                    val checked = Vault.get(app, "lastAt")
                    for (id in ids) {
                        // Quantas compras cabem: depende da altura que a pessoa deu ao widget.
                        val h = m.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 300)
                        val banks = json?.optJSONArray("banks")?.length() ?: 0
                        // Só entra a compra que cabe inteira: medidas folgadas, e crescem junto com o tamanho de letra do celular.
                        val fs = app.resources.configuration.fontScale.coerceAtLeast(1f)
                        val rows = ((h - (205 + banks * 24) * fs) / (44 * fs)).toInt().coerceIn(0, buyIds.size)
                        m.updateAppWidget(id, views(app, json, base, error, rows, checked))
                    }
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
        private val buyIds = intArrayOf(R.id.buy0, R.id.buy1, R.id.buy2, R.id.buy3, R.id.buy4, R.id.buy5, R.id.buy6, R.id.buy7, R.id.buy8, R.id.buy9)
        private val buyNames = intArrayOf(R.id.buy0n, R.id.buy1n, R.id.buy2n, R.id.buy3n, R.id.buy4n, R.id.buy5n, R.id.buy6n, R.id.buy7n, R.id.buy8n, R.id.buy9n)
        private val buyWhere = intArrayOf(R.id.buy0w, R.id.buy1w, R.id.buy2w, R.id.buy3w, R.id.buy4w, R.id.buy5w, R.id.buy6w, R.id.buy7w, R.id.buy8w, R.id.buy9w)
        private val buyVals = intArrayOf(R.id.buy0v, R.id.buy1v, R.id.buy2v, R.id.buy3v, R.id.buy4v, R.id.buy5v, R.id.buy6v, R.id.buy7v, R.id.buy8v, R.id.buy9v)
        private const val GONE = android.view.View.GONE
        private const val SHOWN = android.view.View.VISIBLE

        private fun dayLabel(day: String): String {
            val today = java.time.LocalDate.now()
            val d = runCatching { java.time.LocalDate.parse(day) }.getOrNull() ?: return day
            return when (d) {
                today -> "Hoje"
                today.minusDays(1) -> "Ontem"
                else -> "%02d/%02d".format(d.dayOfMonth, d.monthValue)
            }
        }

        private fun views(c: Context, d: JSONObject?, base: String?, error: String?, rows: Int, checkedAt: String?): RemoteViews {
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
                val at = runCatching { stamp.format(Instant.parse(b.optString("at"))) }.getOrNull()
                val label = android.text.SpannableString(b.optString("bank") + (if (at != null) "  $at" else ""))
                if (at != null) {
                    val from = b.optString("bank").length
                    label.setSpan(android.text.style.RelativeSizeSpan(0.8f), from, label.length, 0)
                    label.setSpan(android.text.style.ForegroundColorSpan(0xFF9A93B8.toInt()), from, label.length, 0)
                }
                v.setTextViewText(bankNames[i], label)
                v.setTextViewText(bankVals[i], brl.format(b.optDouble("balance")))
            }
            v.setTextViewText(R.id.today, brl.format(d.optDouble("spentToday")))
            v.setTextViewText(R.id.yesterday, "ontem ${brl.format(d.optDouble("spentYesterday"))}")
            val last = d.optJSONArray("last")
            for (i in 0 until rows) {
                val t = last?.optJSONObject(i) ?: break
                val amount = t.optDouble("amount")
                v.setViewVisibility(buyIds[i], SHOWN)
                v.setTextViewText(buyNames[i], t.optString("name"))
                v.setTextViewText(buyWhere[i], dayLabel(t.optString("day")) + " · " + t.optString("where"))
                v.setTextViewText(buyVals[i], (if (amount > 0) "+" else "") + brl.format(amount))
                v.setTextColor(buyVals[i], if (amount > 0) 0xFF7BE0A4.toInt() else 0xFFFF9B9B.toInt())
            }
            v.setViewVisibility(R.id.lastLabel, if (rows > 0 && (last?.length() ?: 0) > 0) SHOWN else GONE)
            v.setTextColor(R.id.today, if (d.optDouble("spentToday") == 0.0) 0xFFFFFFFF.toInt() else 0xFFFF9B9B.toInt())
            val seen = checkedAt?.toLongOrNull()?.let { DateTimeFormatter.ofPattern("HH:mm").withZone(ZoneId.systemDefault()).format(Instant.ofEpochMilli(it)) }
            v.setTextViewText(R.id.foot, error ?: (if (seen != null) "Conferido no celular às $seen" else ""))
            return v
        }
    }
}
