package com.veloza.app

import android.content.Intent
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService

class VelozaTileService : TileService() {
    override fun onStartListening() {
        super.onStartListening()
        qsTile?.apply {
            label = "VELOZA"
            contentDescription = "Open VELOZA quick download panel"
            state = Tile.STATE_INACTIVE
            updateTile()
        }
    }

    override fun onClick() {
        super.onClick()
        val launch = Intent(this, CapturePopupActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        }
        startActivityAndCollapse(launch)
    }
}