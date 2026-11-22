/*
 * ONA Launcher 2 - floating overlay controls. GPL-3.0.
 */
package com.onalauncher.controls.service

import android.app.AlertDialog
import android.content.Context
import android.view.View
import android.view.ViewGroup
import android.widget.AdapterView
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.SeekBar
import android.widget.Spinner
import android.widget.TextView
import com.onalauncher.controls.R
import com.onalauncher.controls.model.ButtonShape
import com.onalauncher.controls.model.ElementType
import com.onalauncher.controls.model.KeyCategory
import com.onalauncher.controls.model.OverlayElement
import com.onalauncher.controls.model.OverlayKey
import com.onalauncher.controls.model.StickOutput
import java.util.UUID

/** Plain-View dialogs for the overlay editor (Compose needs an activity; these run from the service). */
object ElementDialogs {

    private const val THEME = android.R.style.Theme_DeviceDefault_Dialog_Alert

    fun keyName(k: OverlayKey): String = when (k.category) {
        KeyCategory.NONE -> "NONE"
        KeyCategory.KEYBOARD -> "${k.label}  (${k.name})"
        KeyCategory.MOUSE -> "Mouse ${k.label}"
        KeyCategory.GAMEPAD -> "Pad ${k.label}"
        KeyCategory.TOUCH -> "Touch tap (point)"
    }

    fun chooseNewElement(ctx: Context, show: (AlertDialog.Builder) -> AlertDialog, onCreated: (OverlayElement) -> Unit) {
        val types = ElementType.entries
        val names = arrayOf(
            ctx.getString(R.string.ona_overlay_type_button),
            ctx.getString(R.string.ona_overlay_type_row),
            ctx.getString(R.string.ona_overlay_type_dpad),
            ctx.getString(R.string.ona_overlay_type_stick),
            ctx.getString(R.string.ona_overlay_type_trackpad)
        )
        show(
            AlertDialog.Builder(ctx, THEME)
                .setTitle(R.string.ona_overlay_add)
                .setItems(names) { _, i -> onCreated(newElement(types[i])) }
        )
    }

    fun newElement(type: ElementType): OverlayElement {
        val id = "e" + UUID.randomUUID().toString().take(8)
        return when (type) {
            ElementType.BUTTON -> OverlayElement(id, type, 0.5f, 0.5f, bindings = mutableListOf(OverlayKey.SPACE))
            ElementType.BUTTON_ROW -> OverlayElement(id, type, 0.5f, 0.5f, shape = ButtonShape.SQUARE,
                bindings = mutableListOf(OverlayKey.K1, OverlayKey.K2, OverlayKey.K3, OverlayKey.K4))
            ElementType.DPAD -> OverlayElement(id, type, 0.5f, 0.5f,
                bindings = mutableListOf(OverlayKey.UP, OverlayKey.RIGHT, OverlayKey.DOWN, OverlayKey.LEFT))
            ElementType.STICK -> OverlayElement(id, type, 0.5f, 0.5f,
                bindings = mutableListOf(OverlayKey.W, OverlayKey.D, OverlayKey.S, OverlayKey.A))
            ElementType.TRACKPAD -> OverlayElement(id, type, 0.5f, 0.5f)
        }
    }

    /**
     * Settings of one control: bindings, shape, size, toggle, stick output + deadzone, 4/8-way,
     * touch point. Changes are applied when OK is pressed.
     */
    fun editElement(
        ctx: Context,
        el: OverlayElement,
        show: (AlertDialog.Builder) -> AlertDialog,
        onChanged: () -> Unit,
        onPickPoint: () -> Unit
    ) {
        val d = ctx.resources.displayMetrics.density
        val root = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            val p = (16 * d).toInt()
            setPadding(p, p / 2, p, 0)
        }
        fun label(res: Int) = TextView(ctx).apply {
            setText(res)
            setPadding(0, (10 * d).toInt(), 0, (2 * d).toInt())
        }

        val keys = OverlayKey.pickerOrder
        val keyAdapter = ArrayAdapter(ctx, android.R.layout.simple_spinner_dropdown_item, keys.map(::keyName))
        fun keySpinner(k: OverlayKey) = Spinner(ctx).apply {
            adapter = keyAdapter
            setSelection(keys.indexOf(k).coerceAtLeast(0))
        }

        // ---- text (buttons)
        val textEdit = EditText(ctx).apply { setText(el.text); hint = ctx.getString(R.string.ona_overlay_text_hint) }
        if (el.type == ElementType.BUTTON) { root.addView(label(R.string.ona_overlay_text)); root.addView(textEdit) }

        // ---- shape
        val shapeSpinner = Spinner(ctx).apply {
            adapter = ArrayAdapter(ctx, android.R.layout.simple_spinner_dropdown_item, ButtonShape.entries.map { it.name })
            setSelection(el.shape.ordinal)
        }
        if (el.type == ElementType.BUTTON) { root.addView(label(R.string.ona_overlay_shape)); root.addView(shapeSpinner) }

        // ---- bindings
        val bindingBox = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL }
        val spinners = ArrayList<Spinner>()
        fun rebuildBindings(count: Int) {
            bindingBox.removeAllViews()
            val old = spinners.map { keys[it.selectedItemPosition] }
            spinners.clear()
            val dirNames = arrayOf("↑", "→", "↓", "←")
            for (i in 0 until count) {
                val row = LinearLayout(ctx).apply { orientation = LinearLayout.HORIZONTAL }
                val tag = when (el.type) {
                    ElementType.DPAD, ElementType.STICK -> dirNames[i]
                    else -> "${i + 1}"
                }
                row.addView(TextView(ctx).apply { text = tag; minWidth = (28 * d).toInt() })
                val sp = keySpinner(old.getOrNull(i) ?: el.bindings.getOrNull(i) ?: OverlayKey.NONE)
                row.addView(sp, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
                spinners.add(sp)
                bindingBox.addView(row)
            }
            // A button presses all its keys together: the same key twice (A + A) would be a double
            // press macro, so a key that is already on this button cannot be picked again.
            if (el.type == ElementType.BUTTON) {
                spinners.forEachIndexed { i, sp ->
                    sp.onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
                        override fun onItemSelected(p: AdapterView<*>?, v: View?, pos: Int, id: Long) {
                            val k = keys.getOrNull(pos) ?: return
                            if (k == OverlayKey.NONE) return
                            val taken = spinners.withIndex().any { (j, other) ->
                                j != i && keys.getOrNull(other.selectedItemPosition) == k
                            }
                            if (taken) {
                                sp.setSelection(keys.indexOf(OverlayKey.NONE).coerceAtLeast(0))
                                android.widget.Toast.makeText(ctx, R.string.ona_overlay_key_twice, android.widget.Toast.LENGTH_SHORT).show()
                            }
                        }
                        override fun onNothingSelected(p: AdapterView<*>?) = Unit
                    }
                }
            }
        }
        val rowCount = Spinner(ctx).apply {
            adapter = ArrayAdapter(ctx, android.R.layout.simple_spinner_dropdown_item, (1..12).map { it.toString() })
            setSelection((el.bindings.size.coerceIn(1, 12)) - 1)
        }
        when (el.type) {
            ElementType.BUTTON -> { root.addView(label(R.string.ona_overlay_bindings_button)); rebuildBindings(2) }
            ElementType.BUTTON_ROW -> {
                root.addView(label(R.string.ona_overlay_row_count)); root.addView(rowCount)
                root.addView(label(R.string.ona_overlay_bindings)); rebuildBindings(el.bindings.size.coerceIn(1, 12))
                rowCount.onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
                    override fun onItemSelected(p: AdapterView<*>?, v: View?, pos: Int, id: Long) {
                        if (pos + 1 != spinners.size) rebuildBindings(pos + 1)
                    }
                    override fun onNothingSelected(p: AdapterView<*>?) = Unit
                }
            }
            ElementType.DPAD -> { root.addView(label(R.string.ona_overlay_bindings)); rebuildBindings(4) }
            ElementType.STICK -> Unit // added after the output picker
            ElementType.TRACKPAD -> Unit
        }
        if (el.type != ElementType.STICK && el.type != ElementType.TRACKPAD) root.addView(bindingBox)

        // ---- toggle / 8-way
        val toggle = CheckBox(ctx).apply { setText(R.string.ona_overlay_toggle); isChecked = el.toggle }
        if (el.type == ElementType.BUTTON) root.addView(toggle)
        val eight = CheckBox(ctx).apply { setText(R.string.ona_overlay_eight_way); isChecked = el.eightWay }
        if (el.type == ElementType.DPAD) root.addView(eight)

        // ---- stick
        val output = Spinner(ctx).apply {
            adapter = ArrayAdapter(ctx, android.R.layout.simple_spinner_dropdown_item, StickOutput.entries.map { it.name })
            setSelection(el.stickOutput.ordinal)
        }
        val dead = SeekBar(ctx).apply { max = 90; progress = (el.deadzone * 100).toInt() }
        val reach = SeekBar(ctx).apply { max = 40; progress = (el.dragRadius * 100).toInt() }
        if (el.type == ElementType.STICK) {
            root.addView(label(R.string.ona_overlay_stick_output)); root.addView(output)
            root.addView(label(R.string.ona_overlay_bindings_stick)); rebuildBindings(4); root.addView(bindingBox)
            root.addView(label(R.string.ona_overlay_deadzone)); root.addView(dead)
            root.addView(label(R.string.ona_overlay_drag_radius)); root.addView(reach)
        }

        // ---- size, width, height (each with its value shown)
        fun valueLabel(res: Int, v: Float) = ctx.getString(res) + "  " + String.format(java.util.Locale.ROOT, "%.1f×", v)
        val size = SeekBar(ctx).apply { max = 26; progress = ((el.scale - 0.4f) * 10).toInt().coerceIn(0, 26) }
        val sizeLabel = label(R.string.ona_overlay_size).apply { text = valueLabel(R.string.ona_overlay_size, 0.4f + size.progress / 10f) }
        root.addView(sizeLabel); root.addView(size)
        val extras = ArrayList<() -> Unit>()
        val widthBar = SeekBar(ctx).apply { max = 27; progress = ((el.width - 0.3f) * 10).toInt().coerceIn(0, 27) }
        val widthLabel = label(R.string.ona_overlay_width).apply { text = valueLabel(R.string.ona_overlay_width, 0.3f + widthBar.progress / 10f) }
        val heightBar = SeekBar(ctx).apply { max = 27; progress = ((el.height - 0.3f) * 10).toInt().coerceIn(0, 27) }
        val heightLabel = label(R.string.ona_overlay_height).apply { text = valueLabel(R.string.ona_overlay_height, 0.3f + heightBar.progress / 10f) }
        root.addView(widthLabel); root.addView(widthBar)
        root.addView(heightLabel); root.addView(heightBar)
        fun follow(bar: SeekBar, lbl: TextView, res: Int, min: Float) {
            bar.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(s: SeekBar?, progress: Int, fromUser: Boolean) {
                    lbl.text = valueLabel(res, min + progress / 10f)
                }
                override fun onStartTrackingTouch(s: SeekBar?) = Unit
                override fun onStopTrackingTouch(s: SeekBar?) = Unit
            })
        }
        follow(size, sizeLabel, R.string.ona_overlay_size, 0.4f)
        follow(widthBar, widthLabel, R.string.ona_overlay_width, 0.3f)
        follow(heightBar, heightLabel, R.string.ona_overlay_height, 0.3f)
        extras.add {
            el.width = 0.3f + widthBar.progress / 10f
            el.height = 0.3f + heightBar.progress / 10f
        }

        // ---- colour: a row of round swatches, the chosen one has a thick white ring
        var chosenColor = el.color
        val swatches = ArrayList<android.view.View>()
        val colorRow = LinearLayout(ctx).apply { orientation = LinearLayout.HORIZONTAL }
        fun paintSwatch(v: android.view.View, c: Int) {
            v.background = android.graphics.drawable.GradientDrawable().apply {
                shape = android.graphics.drawable.GradientDrawable.OVAL
                setColor(if (c == 0) com.onalauncher.controls.view.ElementRenderer.DEFAULT_COLOR else c)
                setStroke(((if (c == chosenColor) 4 else 1) * d).toInt(), if (c == chosenColor) android.graphics.Color.WHITE else android.graphics.Color.GRAY)
            }
        }
        for (c in com.onalauncher.controls.view.ElementRenderer.PALETTE) {
            val v = android.view.View(ctx)
            val sz = (30 * d).toInt()
            colorRow.addView(v, LinearLayout.LayoutParams(sz, sz).apply { setMargins((3 * d).toInt(), (4 * d).toInt(), (3 * d).toInt(), (4 * d).toInt()) })
            swatches.add(v)
            v.setOnClickListener {
                chosenColor = c
                com.onalauncher.controls.view.ElementRenderer.PALETTE.forEachIndexed { i, pc -> paintSwatch(swatches[i], pc) }
            }
        }
        com.onalauncher.controls.view.ElementRenderer.PALETTE.forEachIndexed { i, pc -> paintSwatch(swatches[i], pc) }
        root.addView(label(R.string.ona_overlay_color))
        root.addView(android.widget.HorizontalScrollView(ctx).apply { addView(colorRow) })
        extras.add { el.color = chosenColor }

        // ---- touch point
        var dialog: AlertDialog? = null
        val pickBtn = Button(ctx).apply {
            setText(R.string.ona_overlay_pick_point)
            setOnClickListener {
                applyTo(el, textEdit, shapeSpinner, spinners, keys, toggle, eight, output, dead, reach, size)
                extras.forEach { it() }
                dialog?.dismiss()
                onPickPoint()
            }
        }
        if (el.type == ElementType.BUTTON || el.type == ElementType.BUTTON_ROW || el.type == ElementType.STICK) {
            root.addView(label(R.string.ona_overlay_touch_point)); root.addView(pickBtn)
        }

        dialog = show(
            AlertDialog.Builder(ctx, THEME)
                .setTitle(R.string.ona_overlay_element_settings)
                .setView(ScrollView(ctx).apply { addView(root) })
                .setPositiveButton(android.R.string.ok) { _, _ ->
                    applyTo(el, textEdit, shapeSpinner, spinners, keys, toggle, eight, output, dead, reach, size)
                    extras.forEach { it() }
                    onChanged()
                }
                .setNegativeButton(android.R.string.cancel, null)
        )
    }

    private fun applyTo(
        el: OverlayElement, textEdit: EditText, shape: Spinner, spinners: List<Spinner>, keys: List<OverlayKey>,
        toggle: CheckBox, eight: CheckBox, output: Spinner, dead: SeekBar, reach: SeekBar, size: SeekBar
    ) {
        el.text = textEdit.text.toString().trim()
        el.shape = ButtonShape.entries[shape.selectedItemPosition.coerceAtLeast(0)]
        if (spinners.isNotEmpty()) {
            val picked = spinners.map { keys[it.selectedItemPosition.coerceAtLeast(0)] }.toMutableList()
            // a button's second key is optional: drop a trailing NONE so the label stays clean
            if (el.type == ElementType.BUTTON) {
                // never the same key twice on one button (no double-press macro)
                val unique = picked.filter { it != OverlayKey.NONE }.distinct().toMutableList()
                el.bindings = if (unique.isEmpty()) mutableListOf(OverlayKey.NONE) else unique
            } else {
                el.bindings = picked
            }
        }
        el.toggle = toggle.isChecked
        el.eightWay = eight.isChecked
        el.stickOutput = StickOutput.entries[output.selectedItemPosition.coerceAtLeast(0)]
        el.deadzone = dead.progress / 100f
        el.dragRadius = (reach.progress / 100f).coerceAtLeast(0.03f)
        el.scale = 0.4f + size.progress / 10f
    }
}
