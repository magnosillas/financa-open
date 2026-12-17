package br.com.magnosillas.finwidget

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import com.google.androidbrowserhelper.trusted.TwaLauncher

/** Porta de entrada: abre o site de finanças em tela cheia (TWA). Sem configuração, vai para a tela de configurar. */
class LauncherActivity : Activity() {
    private var launcher: TwaLauncher? = null
    private var started = false

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        val base = Vault.get(this, "url")
        if (base.isNullOrBlank()) {
            startActivity(Intent(this, ConfigActivity::class.java))
            finish()
            return
        }
        val path = (intent?.getStringExtra("path") ?: "/").let { if (it.startsWith("/")) it else "/$it" }
        try {
            launcher = TwaLauncher(this).also { it.launch(Uri.parse(base.trimEnd('/') + path)) }
            started = true
        } catch (e: Throwable) {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(base.trimEnd('/') + path)))
            finish()
        }
    }

    override fun onResume() {
        super.onResume()
        if (started && launcher != null && isFinishing.not() && resumedOnce) finish()
        if (started) resumedOnce = true
    }

    private var resumedOnce = false

    override fun onDestroy() {
        launcher?.destroy()
        super.onDestroy()
    }
}
