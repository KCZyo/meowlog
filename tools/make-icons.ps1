<#
  =====================================================================================
  tools/make-icons.ps1
  -------------------------------------------------------------------------------------
  Regenerates the two PWA icons (192 and 512 pixels, square PNG) from the same emoji-style
  cat-balloon mark the app itself draws in the navigation bar (NavBar.jsx, CatBalloon).
  It uses System.Drawing, which ships with Windows PowerShell, so no extra package is
  needed.

  Run it from the project root:
      powershell -ExecutionPolicy Bypass -File tools\make-icons.ps1
  The colours are the ones in frontend/src/styles/global.css:
      accent #d98b5f, primary #5d4037, background #fff8e7.

  Geometry: the SVG mark lives in a 48x48 grid. Every coordinate below is that grid times
  about 5.6 (scale 9.5 overall, with the head enlarged for the icon) placed inside the
  512x512 design space so the whole drawing - ear tips and whiskers included - stays
  inside the circle of radius ~190 around (256,256). After the 82% shrink for the
  maskable safe zone everything lands inside the 66% safe circle a round launcher mask
  crops by (verified with PIL after each regeneration).
  =====================================================================================
#>

param(
    [int[]]$Sizes = @(192, 512),
    [string]$OutDir = (Join-Path $PSScriptRoot '..\frontend\public\pwa-icons')
)

Add-Type -AssemblyName System.Drawing

if (-not (Test-Path -LiteralPath $OutDir)) {
    New-Item -ItemType Directory -Path $OutDir | Out-Null
}

# Palette from global.css.
$backgroundColor = [System.Drawing.Color]::FromArgb(255, 255, 248, 231) # cream page
$accentColor = [System.Drawing.Color]::FromArgb(255, 217, 139, 95)     # warm accent
$primaryColor = [System.Drawing.Color]::FromArgb(255, 93, 64, 55)      # brown ink

foreach ($size in $Sizes) {
    $bitmap = New-Object System.Drawing.Bitmap($size, $size)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality

    # The whole square is filled: a maskable icon must have no transparent surprises.
    $backgroundBrush = New-Object System.Drawing.SolidBrush($backgroundColor)
    $graphics.FillRectangle($backgroundBrush, 0, 0, $size, $size)

    # Work in the 512x512 design space, shrunk to 86% and centred for the safe zone.
    $scale = ($size / 512.0) * 0.82
    $offset = ($size - 512 * $scale) / 2.0
    $graphics.TranslateTransform([single]$offset, [single]$offset)
    $graphics.ScaleTransform([single]$scale, [single]$scale)

    $accentBrush = New-Object System.Drawing.SolidBrush($accentColor)
    $primaryBrush = New-Object System.Drawing.SolidBrush($primaryColor)
    $whiteBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White)
    $sparkBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 255, 253, 247))
    $blushBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(102, 93, 64, 55))

    # --- ears, drawn before the head so their lower edges disappear under the circle ----
    $leftEar = @(
        (New-Object System.Drawing.PointF(142, 89)),
        (New-Object System.Drawing.PointF(226, 231)),
        (New-Object System.Drawing.PointF(117, 231))
    )
    $rightEar = @(
        (New-Object System.Drawing.PointF(350, 89)),
        (New-Object System.Drawing.PointF(395, 231)),
        (New-Object System.Drawing.PointF(286, 231))
    )
    $graphics.FillPolygon($accentBrush, $leftEar)
    $graphics.FillPolygon($accentBrush, $rightEar)

    # Pale inner-ear triangles.
    $leftInner = @(
        (New-Object System.Drawing.PointF(162, 141)),
        (New-Object System.Drawing.PointF(178, 170)),
        (New-Object System.Drawing.PointF(145, 170))
    )
    $rightInner = @(
        (New-Object System.Drawing.PointF(350, 141)),
        (New-Object System.Drawing.PointF(367, 170)),
        (New-Object System.Drawing.PointF(334, 170))
    )
    $graphics.FillPolygon($whiteBrush, $leftInner)
    $graphics.FillPolygon($whiteBrush, $rightInner)

    # --- the balloon head ---------------------------------------------------------------
    $graphics.FillEllipse($accentBrush, 122, 136, 268, 268)

    # Cheek blush: the same brown at 25% alpha.
    $graphics.FillEllipse($blushBrush, 183, 271, 40, 23)
    $graphics.FillEllipse($blushBrush, 289, 271, 40, 23)

    # Big eyes, each with a catchlight dot.
    $graphics.FillEllipse($primaryBrush, 189, 216, 40, 46)
    $graphics.FillEllipse($primaryBrush, 283, 216, 40, 46)
    $graphics.FillEllipse($sparkBrush, 196, 220, 14, 14)
    $graphics.FillEllipse($sparkBrush, 288, 220, 14, 14)

    # Tiny nose.
    $nose = @(
        (New-Object System.Drawing.PointF(246, 270)),
        (New-Object System.Drawing.PointF(266, 270)),
        (New-Object System.Drawing.PointF(256, 284))
    )
    $graphics.FillPolygon($primaryBrush, $nose)

    # "w" mouth under the nose.
    $facePen = New-Object System.Drawing.Pen($primaryColor, 11.0)
    $facePen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $facePen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
    $graphics.DrawBezier(
        $facePen,
        (New-Object System.Drawing.PointF(241, 287)),
        (New-Object System.Drawing.PointF(244, 298)),
        (New-Object System.Drawing.PointF(252, 298)),
        (New-Object System.Drawing.PointF(256, 285))
    )
    $graphics.DrawBezier(
        $facePen,
        (New-Object System.Drawing.PointF(256, 285)),
        (New-Object System.Drawing.PointF(260, 298)),
        (New-Object System.Drawing.PointF(268, 298)),
        (New-Object System.Drawing.PointF(272, 287))
    )

    # Whiskers: two on each cheek.
    $whiskerPen = New-Object System.Drawing.Pen($primaryColor, 8.0)
    $whiskerPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $whiskerPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
    $graphics.DrawLine($whiskerPen, 121, 260, 172, 268)
    $graphics.DrawLine($whiskerPen, 122, 287, 172, 282)
    $graphics.DrawLine($whiskerPen, 391, 260, 340, 268)
    $graphics.DrawLine($whiskerPen, 390, 287, 340, 282)

    # --- the balloon string hanging below the "balloon" head ----------------------------
    $stringPen = New-Object System.Drawing.Pen($primaryColor, 12.0)
    $stringPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $stringPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
    $graphics.DrawBezier(
        $stringPen,
        (New-Object System.Drawing.PointF(256, 404)),
        (New-Object System.Drawing.PointF(284, 412)),
        (New-Object System.Drawing.PointF(228, 418)),
        (New-Object System.Drawing.PointF(256, 423))
    )

    $graphics.Dispose()
    $stringPen.Dispose()
    $whiskerPen.Dispose()
    $facePen.Dispose()
    $blushBrush.Dispose()
    $sparkBrush.Dispose()
    $whiteBrush.Dispose()
    $primaryBrush.Dispose()
    $accentBrush.Dispose()
    $backgroundBrush.Dispose()

    $path = Join-Path $OutDir "icon-$size.png"
    $bitmap.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
    $bitmap.Dispose()
    Write-Output "wrote $path"
}
