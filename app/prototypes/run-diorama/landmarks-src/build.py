"""Builds landmark models: `python build.py [id ...]` (all when none given).
Writes public/run-diorama/landmarks/<id>.glb and a preview PNG per model."""
import importlib, json, math, os, sys
import bpy
sys.path.insert(0, os.path.dirname(__file__))
import lm_lib

OUT = os.path.join(os.path.dirname(__file__), "../../../../public/run-diorama/landmarks")
PREVIEW = os.environ.get("PREVIEW_DIR")
MODULES = ["nyc_brooklyn", "nyc_manhattan", "sf", "hk", "kyoto", "portland", "world", "beaches"]
models = {}
for m in MODULES:
    models.update(importlib.import_module(m).MODELS)

def preview(path):
    sc = bpy.context.scene
    obs = [o for o in sc.objects if o.type == "MESH"]
    import mathutils
    pts = [o.matrix_world @ mathutils.Vector(c) for o in obs for c in o.bound_box]
    lo = mathutils.Vector([min(p[i] for p in pts) for i in range(3)])
    hi = mathutils.Vector([max(p[i] for p in pts) for i in range(3)])
    c = (lo + hi) / 2; r = (hi - lo).length / 2
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.type = "ORTHO"; cam.data.ortho_scale = r * 2.1
    d = mathutils.Vector((1, -1, 0.8)).normalized()
    cam.location = c + d * r * 4
    cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    cam.data.clip_end = r * 10
    sc.collection.objects.link(cam); sc.camera = cam
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 4; sun.rotation_euler = (0.7, 0.2, 0.8)
    sc.collection.objects.link(sun)
    w = bpy.data.worlds.new("w"); w.color = (0.6, 0.65, 0.7); sc.world = w
    sc.render.engine = "CYCLES"; sc.cycles.samples = 16; sc.cycles.device = "CPU"
    sc.render.resolution_x = 900; sc.render.resolution_y = 600
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam); bpy.data.objects.remove(sun)

ids = sys.argv[1:] or list(models)
os.makedirs(OUT, exist_ok=True)
for i in ids:
    lm_lib.reset()
    models[i]()
    if PREVIEW:
        preview(os.path.join(PREVIEW, i + ".png"))
    info = lm_lib.export(os.path.abspath(os.path.join(OUT, i + ".glb")))
    kb = os.path.getsize(os.path.join(OUT, i + ".glb")) // 1024
    print(json.dumps({"id": i, "kb": kb, **info}))
