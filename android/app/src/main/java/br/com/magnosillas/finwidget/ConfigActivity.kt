package br.com.magnosillas.finwidget

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.os.Bundle
import android.widget.Button
import android.widget.EditText
import android.widget.TextView

class ConfigActivity : Activity() {
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        setContentView(R.layout.config)
        val url = findViewById<EditText>(R.id.url)
        val token = findViewById<EditText>(R.id.token)
        val status = findViewById<TextView>(R.id.status)
        Vault.get(this, "url")?.let { url.setText(it) }

        // Veio do link de Minha conta: finwidget://config?u=...&t=...
        // Só preenche: qualquer página ou app pode disparar este link, então quem confirma é a pessoa, tocando em Salvar.
        intent?.data?.let { link ->
            link.getQueryParameter("u")?.let { url.setText(it) }
            link.getQueryParameter("t")?.let { token.setText(it) }
            if (!url.text.isNullOrBlank() && !token.text.isNullOrBlank()) status.text = "Confira o endereço (${url.text}) e toque em Salvar."
        }
        findViewById<Button>(R.id.save).setOnClickListener { save(url.text.toString(), token.text.toString(), status) }
    }

    private fun save(rawUrl: String, rawToken: String, status: TextView) {
        try {
            val url = rawUrl.trim().trimEnd('/')
            val token = rawToken.trim()
            if (!url.startsWith("https://") || !Regex("^fw_[0-9a-f]{64}$").matches(token)) {
                status.text = "Endereço (https://…) ou token inválido."
                return
            }
            Vault.put(this, "url", url)
            Vault.put(this, "token", token)
            val ids = AppWidgetManager.getInstance(this).getAppWidgetIds(ComponentName(this, DayWidget::class.java))
            val sched = RefreshJob.schedule(this)
            DayWidget.refresh(this, ids)
            status.text = (if (ids.isEmpty()) "Salvo. Agora adicione o widget “Finanças Hoje” na tela inicial." else "Salvo. O widget está atualizando.") +
                (if (sched != null) "\n\nAviso: não deu pra ativar a atualização automática ($sched). Use o ↻ do widget." else "")
        } catch (e: Throwable) {
            status.text = "Deu erro: $e"
        }
    }
}
