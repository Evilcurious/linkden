#!/usr/bin/env python3
"""Render the Jober mark to PNG icons for the Chrome extension (no external deps)."""
import math
import os
import struct
import zlib

GOLD_TOP = (233, 201, 109)
GOLD_MID = (212, 175, 55)
GOLD_BOT = (184, 145, 42)
WHITE = (255, 255, 255)


def lerp(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))


def gold(t):
    return lerp(GOLD_TOP, GOLD_MID, t / 0.45) if t < 0.45 else lerp(GOLD_MID, GOLD_BOT, (t - 0.45) / 0.55)


def rounded_alpha(x, y, size, radius):
    """Coverage of a rounded square, 0..1, with 1px antialiasing."""
    r = radius
    cx = min(max(x, r), size - r)
    cy = min(max(y, r), size - r)
    d = math.hypot(x - cx, y - cy)
    if d <= r - 0.5:
        return 1.0
    if d >= r + 0.5:
        return 0.0
    return r + 0.5 - d


def in_j(x, y, s):
    """The 'J' glyph, expressed in the 64-unit design grid of favicon.svg."""
    u, v = x / s * 64.0, y / s * 64.0
    # top bar: x 22..42, y 18..23.5
    if 22 <= u <= 42 and 18 <= v <= 23.5:
        return True
    # stem: x 28.9..34.8, y 23.5..39.4
    if 28.9 <= u <= 34.8 and 23.5 <= v <= 39.4:
        return True
    # bowl: ring centred (26.3, 39.4) radius 8.5, lower half, thickness ~5.9
    dx, dy = u - 26.3, v - 39.4
    dist = math.hypot(dx, dy)
    if 2.6 <= dist <= 8.5 and v >= 39.4 and u <= 34.8:
        return True
    # right foot of the stem joining the bowl
    if 28.9 <= u <= 34.8 and 39.4 <= v <= 42.0:
        return True
    return False


def in_dot(x, y, s):
    u, v = x / s * 64.0, y / s * 64.0
    return math.hypot(u - 44.5, v - 43.5) <= 3.6


def render(size, path):
    radius = size * 15.0 / 64.0
    rows = []
    for py in range(size):
        row = bytearray([0])  # PNG filter type 0
        for px in range(size):
            # 2x2 supersample for smooth edges
            cov_bg = cov_j = cov_dot = 0.0
            for ox in (0.25, 0.75):
                for oy in (0.25, 0.75):
                    x, y = px + ox, py + oy
                    a = rounded_alpha(x, y, size, radius)
                    cov_bg += a * 0.25
                    if a > 0:
                        if in_j(x, y, size):
                            cov_j += 0.25
                        elif in_dot(x, y, size):
                            cov_dot += 0.25
            if cov_bg <= 0.001:
                row += bytes((0, 0, 0, 0))
                continue
            t = (px + py) / (2.0 * size)
            base = gold(min(1.0, max(0.0, t)))
            fg = cov_j + cov_dot * 0.9
            fg = min(1.0, fg)
            color = lerp(base, WHITE, fg)
            row += bytes((color[0], color[1], color[2], int(round(cov_bg * 255))))
        rows.append(bytes(row))
    raw = b"".join(rows)

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(raw, 9))
    png += chunk(b"IEND", b"")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(png)
    print(f"{path} ({size}x{size}, {len(png)} bytes)")


if __name__ == "__main__":
    root = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "extension", "icons")
    for s in (16, 48, 128):
        render(s, os.path.join(root, f"icon{s}.png"))
