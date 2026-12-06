"""Measures how fast the hosted farm runs: real-time factor, physics share, and camera render times."""
import os, sys, pickle, time
ROOT = os.environ.get("ROBOFARM_ROOT", "/robofarmsim"); sys.path.insert(0, ROOT); os.chdir(ROOT)
os.environ.setdefault("MUJOCO_GL", "egl")
import mujoco


def main(out="/srv/out", seconds=20.0):
  from farm_controller import FarmController
  import mujoco.rendering.classic.renderer as rr
  m = mujoco.MjModel.from_binary_path(os.path.join(out, "farm.mjb"))
  meta = pickle.load(open(os.path.join(out, "farm_meta.pkl"), "rb"))
  d = mujoco.MjData(m)
  ctrl = FarmController(m, d, meta, enable_vision=True)
  times = []
  orig = rr.Renderer.render
  def timed(self, *a, **k):
    t = time.time(); r = orig(self, *a, **k); times.append(time.time() - t); return r
  rr.Renderer.render = timed
  try:
    from OpenGL import GL
    ren = mujoco.Renderer(m, 64, 64); ren.update_scene(d); ren.render()
    print("GL renderer:", GL.glGetString(GL.GL_RENDERER), flush=True)
  except Exception as e:
    print("GL renderer: ?", e, flush=True)
  times.clear()
  t0 = time.time(); phys = 0.0; worst = 0.0
  while d.time < seconds:
    a = time.time()
    ctrl.pre_step(d); b = time.time(); mujoco.mj_step(m, d); phys += time.time() - b; ctrl.post_step(d)
    worst = max(worst, time.time() - a)
  w = time.time() - t0
  print(f"sim {seconds:.0f}s in {w:.1f}s wall: RTF {seconds / w:.2f}; physics {phys:.1f}s; "
        f"{len(times)} camera renders, mean {1000 * sum(times) / max(1, len(times)):.0f} ms, "
        f"max {1000 * max(times or [0]):.0f} ms; worst single step {1000 * worst:.0f} ms", flush=True)


if __name__ == "__main__":
  main(sys.argv[1] if len(sys.argv) > 1 else "/srv/out", float(sys.argv[2]) if len(sys.argv) > 2 else 20.0)
