package br.com.magnosillas.finwidget

import android.app.Activity
import android.Manifest
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.os.Build
import android.os.Bundle
import android.widget.Button
import android.widget.EditText
import android.widget.TextView

class ConfigActivity : Activity() {
    /** Chave de dados da pessoa (só no link de Minha conta, quando ela protege os dados com senha). Fica no Keystore, nunca no servidor. */
    private var pendingKey: String? = null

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
            link.getQueryParameter("k")?.let { pendingKey = it }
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
            val key = pendingKey
            if (key != null && !Regex("^[A-Za-z0-9_-]{43}$").matches(key)) {
                status.text = "Chave de dados inválida. Abra o link de Minha conta de novo."
                return
            }
            // Outro endereço: a chave de dados e o resumo guardados são do site antigo e não podem ir para o novo.
            if (Vault.get(this, "url") != url) for (old in listOf("key", "seen", "last", "lastAt")) Vault.remove(this, old)
            Vault.put(this, "url", url)
            Vault.put(this, "token", token)
            if (key != null) {
                Vault.put(this, "key", key)
                Vault.remove(this, "seen") // primeira leitura com a chave: marca os avisos de agora sem notificar
                if (Build.VERSION.SDK_INT >= 33) requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
            }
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
