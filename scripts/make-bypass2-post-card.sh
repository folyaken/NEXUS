#!/usr/bin/env bash
# Карточка релиза NEXUS 1.7.1 «Обход 2.0» для Telegram (1280x720).
#
# Индивидуальная сетка этого выпуска: гигантская «2.0» — герой макета,
# три строки изменений вместо плиток 2x2 прошлых карточек, знак NEXUS
# лентой — компактной плашкой в шапке (узнаваемость — через знак).
#
# Фирменный язык повторяет приложение: тёмный фон со светящейся пылью,
# бирюзово-синий акцент индиговой темы #7cf2d3 → #3f7fd6, Space Grotesk
# у латиницы и цифр, Inter у кириллицы, JetBrains Mono у служебного текста.
# Значки и типографские знаки рисуются фигурами: в нарезанных шрифтах есть
# только кириллица и латиница.
#
# Использование:  bash scripts/make-bypass2-post-card.sh [путь-к-png]
set -e

OUT="${1:-brand/posts/card-1.7.1.png}"
case "$OUT" in
  /*) ;;
  *) OUT="$(pwd)/$OUT" ;;
esac

W=1280; H=720
BG='#0b0e16'        # глубокий индиго-графит
INK='#eef3fb'       # --text
MUT='#93a1b6'       # --muted
DIM='#5d6b80'       # приглушённый служебный
ACC='#7cf2d3'       # светлый бирюзовый: текст, значки, тонкие линии
DEEP='#3f7fd6'      # глубокий синий: заливки, свечения, градиенты

F_BOLD=/tmp/fonts/Inter-Bold.ttf
F_SEMI=/tmp/fonts/Inter-Semi.ttf
F_REG=/tmp/fonts/Inter-Regular.ttf
F_MONO=/tmp/fonts/Mono-Medium.ttf
F_GROT=/tmp/fonts/SpaceGrotesk-Bold.ttf

# ── Шрифты: если их ещё нет, нарезаются из шрифтов приложения ─────────────
if [ ! -f "$F_BOLD" ] || [ ! -f "$F_REG" ] || [ ! -f "$F_MONO" ] || [ ! -f "$F_GROT" ]; then
  ROOT="$(cd "$(dirname "$0")/.." && pwd)"
  python3 - "$ROOT" <<'PYEOF'
import sys, os
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.merge import Merger

root, fonts_dir = sys.argv[1], '/tmp/fonts'
os.makedirs(fonts_dir, exist_ok=True)

def instance(src, wght, out):
    f = TTFont(os.path.join(root, 'assets/fonts', src))
    instantiateVariableFont(f, {'wght': wght}, inplace=True)
    f.save(out)

for wght, name in [(400, 'Regular'), (600, 'Semi'), (700, 'Bold')]:
    merger = Merger()
    instance('inter-latin-wght-normal.woff2', wght, f'{fonts_dir}/Inter-{name}-latin.ttf')
    instance('inter-cyrillic-wght-normal.woff2', wght, f'{fonts_dir}/Inter-{name}-cyr.ttf')
    merger.merge([f'{fonts_dir}/Inter-{name}-latin.ttf', f'{fonts_dir}/Inter-{name}-cyr.ttf']).save(f'{fonts_dir}/Inter-{name}.ttf')

merger = Merger()
instance('jetbrains-mono-latin-wght-normal.woff2', 500, f'{fonts_dir}/Mono-Medium-latin.ttf')
instance('jetbrains-mono-cyrillic-wght-normal.woff2', 500, f'{fonts_dir}/Mono-Medium-cyr.ttf')
merger.merge([f'{fonts_dir}/Mono-Medium-latin.ttf', f'{fonts_dir}/Mono-Medium-cyr.ttf']).save(f'{fonts_dir}/Mono-Medium.ttf')

# У названия NEXUS и цифр «2.0» — фирменный гротеск, он латинский.
instance('space-grotesk-latin-wght-normal.woff2', 700, f'{fonts_dir}/SpaceGrotesk-Bold.ttf')
PYEOF
fi

cd /tmp
rm -f b2-*.png

# ── Фон: два свечения, скоростные полосы и фирменная пыль ─────────────────
convert -size 1000x1000 radial-gradient:'#1d5f74'-none -alpha set -channel A -evaluate multiply 0.22 +channel b2-glowA.png
convert -size 900x900 radial-gradient:'#243f86'-none -alpha set -channel A -evaluate multiply 0.18 +channel b2-glowB.png
convert -size ${W}x${H} xc:"$BG" \
  b2-glowA.png -geometry -340+380 -composite \
  b2-glowB.png -geometry +760-460 -composite \
  b2-bg1.png

# Скоростные полосы — пологие диагонали на всю ширину: мотив движения
# (у прошлых карточек диагонали были короткими в углу — здесь другая сетка).
convert -size ${W}x${H} xc:none \
  -draw "stroke '#ffffff' stroke-width 1 fill none line -200,760 1480,120" \
  -draw "stroke '#ffffff' stroke-width 1 fill none line -200,600 1480,-40" \
  -draw "stroke '#ffffff' stroke-width 2 fill none line -200,860 1480,220" \
  -draw "stroke '#ffffff' stroke-width 1 fill none line -200,420 1480,-220" \
  -alpha set -channel A -evaluate multiply 0.05 +channel b2-lines.png
convert b2-bg1.png b2-lines.png -composite b2-bg2.png

# Пыль — фирменная черта живого фона: редкие мягкие точки.
convert -size ${W}x${H} xc:none \
  -fill 'rgba(124,242,211,0.30)' -draw "circle 72,268 72,271" \
  -fill 'rgba(124,242,211,0.18)' -draw "circle 560,120 560,122" \
  -fill 'rgba(124,242,211,0.22)' -draw "circle 1232,96 1232,98" \
  -fill 'rgba(124,242,211,0.16)' -draw "circle 1206,624 1206,626" \
  -fill 'rgba(124,242,211,0.24)' -draw "circle 88,646 88,649" \
  -fill 'rgba(124,242,211,0.18)' -draw "circle 628,438 628,440" \
  -fill 'rgba(124,242,211,0.14)' -draw "circle 320,700 320,702" \
  -fill 'rgba(124,242,211,0.20)' -draw "circle 1120,300 1120,302" \
  -blur 0x2.5 b2-dust.png
convert b2-bg2.png b2-dust.png -composite b2-bg.png

# ── Плашка бренда: знак NEXUS лентой + слово + версия ─────────────────────
# Лента — фирменный знак приложения. Координаты пересчитаны в пиксели
# заранее: через translate/scale внутри -draw ImageMagick заливает
# внутренности ломаной — вместо знака выходит сплошная клякса.
RIBBON='M70.6 198v-52l39-39 62.4 67.6 62.4-67.6 39 39v52l-39 39-62.4-67.6-62.4 67.6-39-39Z'

convert -size 344x344 xc:none \
  -stroke white -strokewidth 12 -fill none \
  -draw "stroke-linejoin round stroke-linecap round path '$RIBBON'" \
  b2-ribbon-mask-big.png
convert -size 344x344 gradient:"$ACC"-"$DEEP" b2-ribbon-mask-big.png \
  -compose CopyOpacity -composite b2-ribbon-big.png
convert b2-ribbon-big.png -resize 42x42 b2-ribbon.png

# Ширина слова NEXUS нужна, чтобы поставить плашку версии вплотную.
# Замеряется через label: без xc:none: иначе первый холст добавляет «1»
# к ширине и плашка уезжает.
NEXUS_W=$(convert -font "$F_GROT" -pointsize 22 -kerning 3 label:'NEXUS' -format '%w' info:)

convert -size 78x26 xc:none \
  -fill 'rgba(124,242,211,0.12)' -stroke 'rgba(124,242,211,0.7)' -strokewidth 1 \
  -draw 'roundrectangle 0,0 77,25 9,9' b2-vpill.png

convert b2-bg.png b2-ribbon.png -geometry +88+54 -composite \
  -font "$F_GROT" -pointsize 22 -kerning 3 -fill "$INK" -annotate +142+84 'NEXUS' \
  b2-vpill.png -geometry +$((142 + NEXUS_W + 14))+56 -composite \
  -font "$F_MONO" -pointsize 11 -kerning 0 -fill "$ACC" -annotate +$((142 + NEXUS_W + 28))+73 'v1.7.1' \
  b2-brand.png

# ── Левая колонка: кикер, герой «Обход 2.0», подзаголовок ────────────────
convert b2-brand.png \
  -draw "fill '$ACC' roundrectangle 88,166 94,172 2,2" \
  -font "$F_MONO" -pointsize 11 -kerning 3 -fill "$ACC" -annotate +104+180 'БОЛЬШОЕ ОБНОВЛЕНИЕ' \
  b2-kicker.png

convert b2-kicker.png \
  -font "$F_BOLD" -pointsize 80 -kerning 0 -fill "$INK" -annotate +88+290 'Обход' \
  b2-hero1.png

# «2.0» — герой макета: гигантские цифры градиентом, как вторая строка
# заголовка прошлых карточек, но в разы крупнее и вместо слов.
convert -size 460x280 xc:none -font "$F_GROT" -pointsize 190 -fill white \
  -annotate +0+212 '2.0' b2-h2-mask.png
convert -size 460x280 gradient:'#9dfbe4'-"$DEEP" b2-h2-mask.png \
  -compose CopyOpacity -composite b2-h2.png
convert b2-hero1.png b2-h2.png -geometry +88+318 -composite \
  -font "$F_REG" -pointsize 17 -kerning 0 -fill "$MUT" -annotate +88+566 'новое поколение обхода блокировок' \
  b2-left.png

# ── Правая колонка: три строки изменений, значки фигурами ─────────────────
# Значки рисуются на холсте 168x168 и уменьшаются до 40x40: штрих получается
# ровным и со сглаживанием, в отличие от рисования сразу в мелком размере.
icon() { # icon <файл> <glyph-draw...>
  local out="$1"; shift
  local big="${out%.png}-big.png"
  convert -size 168x168 xc:none \
    -stroke "$ACC" -strokewidth 8 -fill none \
    -draw "stroke-linejoin round stroke-linecap round $*" \
    "$big"
  convert "$big" -resize 40x40 "$out"
  rm -f "$big"
}

# Молния — скорость обхода
icon b2-i1.png "path 'M100 8 L34 92 L82 92 L68 160 L134 72 L86 72 Z'"
# Геймпад — игровой фильтр
icon b2-i2.png "roundrectangle 26,54 142,118 26,26" "path 'M52 86 L78 86'" "path 'M65 73 L65 99'" "circle 108,76 108,86" "circle 126,94 126,104"
# Круг с треугольником — догрузка видео
icon b2-i3.png "circle 84,84 84,18" "path 'M70 58 L116 84 L70 110 Z'"

convert b2-left.png \
  -draw "stroke 'rgba(255,255,255,0.06)' stroke-width 1 fill none line 656,292 1192,292" \
  -draw "stroke 'rgba(255,255,255,0.06)' stroke-width 1 fill none line 656,432 1192,432" \
  b2-i1.png -geometry +656+196 -composite \
  b2-i2.png -geometry +656+336 -composite \
  b2-i3.png -geometry +656+476 -composite \
  b2-rows.png

convert b2-rows.png \
  -font "$F_SEMI" -pointsize 20 -kerning 0 -fill "$INK" \
    -annotate +716+218 'YouTube и Discord открываются' \
    -annotate +716+358 'Играм не мешает' \
    -annotate +716+498 'Видео догружаются' \
  -font "$F_REG" -pointsize 13.5 -kerning 0 -fill "$MUT" \
    -annotate +716+244 'новые Lua-скрипты против блокировок' \
    -annotate +716+384 'игровой фильтр TCP и UDP' \
    -annotate +716+524 'застрявшие ролики доигрываются до конца' \
  b2-body.png

# ── Подвал: разделитель и канал ──────────────────────────────────────────
TELE_W=$(convert -font "$F_MONO" -pointsize 12 label:'t.me/nexus_flex' -format '%w' info:)

convert b2-body.png \
  -draw "stroke 'rgba(255,255,255,0.06)' stroke-width 1 fill none line 88,640 1192,640" \
  -font "$F_MONO" -pointsize 11 -kerning 2.5 -fill "$DIM" -annotate +88+678 'ССЫЛКА НА ОБНОВЛЕНИЕ В КАНАЛЕ' \
  -font "$F_MONO" -pointsize 12 -kerning 0 -fill "$ACC" -annotate +$((1192 - TELE_W))+678 't.me/nexus_flex' \
  "$OUT"

rm -f b2-*.png
echo "Карточка записана: $OUT"
