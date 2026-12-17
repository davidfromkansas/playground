"""Bake a glacial trough and its tributaries with Blender's terrain fields."""
from math import sin, exp
from pathlib import Path
import bpy
from mathutils import noise, Vector
import numpy as np

size = 768
image = bpy.data.images.new("Glacial basin", size, size)
image.colorspace_settings.name = "Non-Color"
pixels = np.ones((size, size, 4), dtype=np.float32)
for row in range(size):
    z = row / size - .5
    for col in range(size):
        x = col / size - .5
        p = Vector((x * 12, z * 10, 4.5))
        p += noise.noise_vector(p * .8) * .45
        ridge = noise.ridged_multi_fractal(p, .94, 2.1, 8, 1, 2)
        channel = abs(x + .035 * sin(z * 27) + .018 * sin(z * 56))
        banks = 1 - exp(-200 * channel ** 2)
        pixels[row, col, 0] = banks * (.16 + .42 * ridge)
        pixels[row, col, 1] = .5 + noise.fractal(p * 4, .81, 2, 6) * .4
        pixels[row, col, 2] = exp(-48 * channel ** 2)

image.pixels.foreach_set(pixels.ravel())
image.filepath_raw = str(Path(__file__).with_name("valley.png"))
image.file_format = "PNG"
image.save()
