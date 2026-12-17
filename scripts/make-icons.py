"""Renders the TripMesh app icons into assets/ from the logo geometry in src/ui/Logo.tsx.

    python3 scripts/make-icons.py

Needs Pillow only. Shapes are drawn 4x larger and scaled down for smooth edges.
"""
from pathlib import Path

from PIL import Image, ImageDraw

ASSETS = Path(__file__).resolve().parent.parent / "assets"
SS = 4  # supersampling

FROM = (0x0F, 0x76, 0x6E)  # gradient.from
TO = (0x08, 0x91, 0xB2)  # gradient.to
CORAL = (0xF2, 0x6B, 0x3A)  # colors.accent
WHITE = (255, 255, 255)

NODES = [(50, 21), (24, 39), (76, 39), (31, 73), (69, 73)]
CENTER = (50, 50)
RING = [(0, 1), (0, 2), (1, 3), (2, 4), (3, 4)]


def gradient(size: int) -> Image.Image:
    """Diagonal gradient, top-left FROM to bottom-right TO."""
    small = Image.new("RGB", (64, 64))
    px = small.load()
    for y in range(64):
        for x in range(64):
            t = (x + y) / 126
            px[x, y] = tuple(round(a + (b - a) * t) for a, b in zip(FROM, TO))
    return small.resize((size, size), Image.BICUBIC).convert("RGBA")


def draw_mesh(img: Image.Image, scale: float, ox: float, oy: float, mono: bool = False) -> None:
    """Draws the mesh (100-unit grid) onto img at the given scale and offset."""
    # Lines go on their own layer so their transparency blends with what's below.
    lines = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(lines)
    p = lambda pt: (ox + pt[0] * scale, oy + pt[1] * scale)
    w = round(3.5 * scale)

    def line(a, b, alpha):
        d.line([p(a), p(b)], fill=WHITE + (alpha,), width=w)
        for pt in (a, b):  # round caps
            x, y = p(pt)
            d.ellipse([x - w / 2, y - w / 2, x + w / 2, y + w / 2], fill=WHITE + (alpha,))

    for a, b in RING:
        line(NODES[a], NODES[b], 255 if mono else 115)
    for n in NODES:
        line(CENTER, n, 255 if mono else 205)
    img.alpha_composite(lines)
    d = ImageDraw.Draw(img)

    def dot(pt, r, fill):
        x, y = p(pt)
        d.ellipse([x - r * scale, y - r * scale, x + r * scale, y + r * scale], fill=fill)

    for n in NODES:
        dot(n, 6.5, WHITE + (255,))
    dot(CENTER, 9.5 + 1.75, WHITE + (255,))
    dot(CENTER, 9.5 - 1.75, WHITE + (255,) if mono else CORAL + (255,))


def save(img: Image.Image, size: int, name: str, mode: str = "RGBA") -> None:
    img.resize((size, size), Image.LANCZOS).convert(mode).save(ASSETS / name, optimize=True)
    print("wrote", name)


def rounded_mask(size: int, radius: float) -> Image.Image:
    m = Image.new("L", (size, size), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, size - 1, size - 1], radius=radius, fill=255)
    return m


def main() -> None:
    # iOS / store icon: full-bleed square (the OS rounds the corners).
    S = 1024 * SS
    icon = gradient(S)
    draw_mesh(icon, S * 0.72 / 100, S * 0.14, S * 0.14)
    save(icon, 1024, "icon.png", "RGB")

    # Splash + favicon: the rounded mark on transparent.
    mark = gradient(S)
    draw_mesh(mark, S * 0.72 / 100, S * 0.14, S * 0.14)
    mark.putalpha(rounded_mask(S, S * 0.26))
    save(mark, 1024, "splash-icon.png")
    save(mark, 48, "favicon.png")

    # Android adaptive icon: mesh well inside the 66% safe zone, gradient background layer.
    A = 512 * SS
    fg = Image.new("RGBA", (A, A), (0, 0, 0, 0))
    draw_mesh(fg, A * 0.72 / 100, A * 0.14, A * 0.14)
    save(fg, 512, "android-icon-foreground.png")
    save(gradient(A), 512, "android-icon-background.png")

    M = 432 * SS
    mono = Image.new("RGBA", (M, M), (0, 0, 0, 0))
    draw_mesh(mono, M * 0.72 / 100, M * 0.14, M * 0.14, mono=True)
    save(mono, 432, "android-icon-monochrome.png")


if __name__ == "__main__":
    main()
