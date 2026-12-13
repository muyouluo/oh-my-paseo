package sh.paseo.windowlayout

data class RectPx(
  val left: Int,
  val top: Int,
  val right: Int,
  val bottom: Int,
) {
  val width: Int get() = right - left
  val height: Int get() = bottom - top
}

data class InsetsPx(
  val top: Int,
  val right: Int,
  val bottom: Int,
  val left: Int,
)

data class RectDp(
  val x: Double,
  val y: Double,
  val width: Double,
  val height: Double,
) {
  fun toEventMap(): Map<String, Double> = mapOf(
    "x" to x,
    "y" to y,
    "width" to width,
    "height" to height,
  )
}

data class InsetsDp(
  val top: Double,
  val right: Double,
  val bottom: Double,
  val left: Double,
) {
  fun toEventMap(): Map<String, Double> = mapOf(
    "top" to top,
    "right" to right,
    "bottom" to bottom,
    "left" to left,
  )
}

data class WindowGeometryPayload(
  val bounds: RectDp,
  val safeAreaInsets: InsetsDp,
  val divisions: List<RectDp>,
  val fontScale: Double,
) {
  fun toEventMap(): Map<String, Any?> = mapOf(
    "bounds" to bounds.toEventMap(),
    "safeAreaInsets" to safeAreaInsets.toEventMap(),
    "verticalBarEdge" to "none",
    "verticalBar" to null,
    "bottomClearance" to null,
    "topBar" to null,
    "occlusions" to emptyList<Map<String, Double>>(),
    "divisions" to divisions.map { it.toEventMap() },
    "fontScale" to fontScale,
  )
}

fun buildWindowGeometryPayload(
  windowBoundsPx: RectPx,
  insetsPx: InsetsPx,
  separatingFoldBoundsPx: List<RectPx>,
  density: Float,
  fontScale: Float,
  contentWidthPx: Int = windowBoundsPx.width,
  navigationLeftPx: Int = 0,
  navigationRightPx: Int = 0,
): WindowGeometryPayload? {
  if (density <= 0f || windowBoundsPx.width <= 0 || windowBoundsPx.height <= 0) {
    return null
  }
  // On some Android devices the activity content already excludes a side
  // navigation bar. The probe fills that content, while WindowMetrics and
  // the decor insets describe the full window. Only consume a matching
  // horizontal gap. A rotation or the keyboard can resize the probe too.
  val navigationWidth = navigationLeftPx + navigationRightPx
  val excludedNavigation = navigationWidth > 0 && contentWidthPx > 0 &&
    windowBoundsPx.width - contentWidthPx == navigationWidth
  val consumedLeft = if (excludedNavigation) navigationLeftPx else 0
  val consumedRight = if (excludedNavigation) navigationRightPx else 0
  val contentRight = windowBoundsPx.width - consumedRight
  val scale = density.toDouble()
  val bounds = RectDp(
    x = 0.0,
    y = 0.0,
    width = (contentRight - consumedLeft) / scale,
    height = windowBoundsPx.height / scale,
  )
  val safeAreaInsets = InsetsDp(
    top = insetsPx.top.coerceAtLeast(0) / scale,
    right = (insetsPx.right - consumedRight).coerceAtLeast(0) / scale,
    bottom = insetsPx.bottom.coerceAtLeast(0) / scale,
    left = (insetsPx.left - consumedLeft).coerceAtLeast(0) / scale,
  )
  // androidx.window DisplayFeature.bounds are already in activity window-relative coordinates
  // (origin at 0,0 within the window), even for split-screen/freeform windows with non-zero
  // screen origin.
  val divisions = separatingFoldBoundsPx.mapNotNull { fold ->
    val fitsWindow =
      fold.left >= 0 &&
        fold.top >= 0 &&
        fold.right <= windowBoundsPx.width &&
        fold.bottom <= windowBoundsPx.height
    val left = maxOf(fold.left, consumedLeft)
    val right = minOf(fold.right, contentRight)
    if (right <= left || fold.height <= 0 || !fitsWindow) {
      null
    } else {
      RectDp(
        x = (left - consumedLeft) / scale,
        y = fold.top / scale,
        width = (right - left) / scale,
        height = fold.height / scale,
      )
    }
  }
  val resolvedFontScale = if (fontScale > 0f) fontScale.toDouble() else 1.0
  return WindowGeometryPayload(
    bounds = bounds,
    safeAreaInsets = safeAreaInsets,
    divisions = divisions,
    fontScale = resolvedFontScale,
  )
}
