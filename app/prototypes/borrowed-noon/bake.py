"""Run with Blender -b -t 4 --python app/prototypes/borrowed-noon/bake.py."""
from math import cos, sin, pi
from pathlib import Path

import bpy
from mathutils import Vector, noise
import numpy as np

width, height = 2048, 1024
image = bpy.data.images.new("Relief, weather and granulation", width, height)
image.colorspace_settings.name = "Non-Color"
pixels = np.ones((height, width, 4), dtype=np.float32)


def field(p, layers):
    return noise.fractal(p, 0.85, 2.1, layers, noise_basis="PERLIN_NEW")


for y in range(height):
    lat = pi * ((y + 0.5) / height - 0.5)
    for x in range(width):
        lon = 2 * pi * (x + 0.5) / width
        p = Vector((cos(lat) * cos(lon), cos(lat) * sin(lon), sin(lat)))
        rock = p * 3.6 + noise.noise_vector(p * 4) * 0.34
        ridges = noise.ridged_multi_fractal(rock * 3, 1, 2, 7, 1, 2)
        pixels[y, x, 0] = 0.42 + field(rock, 9) * 0.33 + ridges * 0.12
        wind = p * 6 + noise.noise_vector(p * 3) * 0.9
        wind.z *= 2.6
        pixels[y, x, 1] = 0.44 + field(wind, 8) * 0.48
        pixels[y, x, 2] = 0.5 + field(p * 29, 6) * 0.45

image.pixels.foreach_set(pixels.ravel())
image.filepath_raw = str(Path(__file__).with_name("world.png"))
image.file_format = "PNG"
image.save()
