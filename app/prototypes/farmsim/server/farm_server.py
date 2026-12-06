"""Runs RoboFarm One live in MuJoCo Studio's web viewer, for hosting.

  python farm_server.py prebuild OUT_DIR   # build + compile once, save farm.mjb and farm_meta.pkl
  python farm_server.py serve OUT_DIR      # serve the saved farm on $PORT (default 8000)
"""
import os, pickle, sys, time

_CWD = os.getcwd()
ROOT = os.environ.get("ROBOFARM_ROOT", "/robofarmsim")
sys.path.insert(0, ROOT)
os.chdir(ROOT)
os.environ.setdefault("MUJOCO_GL", "egl")

import mujoco

# One full seed-to-shelf story plays before the farm resets itself (the seeding line,
# the nursery hand-off and the Grow hand-off finish at about 367 s of sim time).
LOOP_S = float(os.environ.get("ROBOFARM_LOOP_S", "380"))


def prebuild(out):
  from facility_spec import FarmBuildConfig, build_farm_spec
  t0 = time.time()
  spec, meta = build_farm_spec(FarmBuildConfig())
  model = spec.compile()
  os.makedirs(out, exist_ok=True)
  mujoco.mj_saveModel(model, os.path.join(out, "farm.mjb"))
  with open(os.path.join(out, "farm_meta.pkl"), "wb") as f:
    pickle.dump(meta, f)
  print(f"prebuilt in {time.time() - t0:.0f}s", flush=True)


def load(out):
  model = mujoco.MjModel.from_binary_path(os.path.join(out, "farm.mjb"))
  with open(os.path.join(out, "farm_meta.pkl"), "rb") as f:
    meta = pickle.load(f)
  return model, meta


def frame_overview(m):
  """Opens the free camera on the dome overview (the ground plane made the default framing 175 m wide)."""
  near, far = m.vis.map.znear * m.stat.extent, m.vis.map.zfar * m.stat.extent
  fog0, fog1 = m.vis.map.fogstart * m.stat.extent, m.vis.map.fogend * m.stat.extent
  m.stat.extent = 12.0
  m.stat.center[:] = (0.0, 0.0, 1.5)
  m.vis.map.znear, m.vis.map.zfar = near / 12.0, far / 12.0
  m.vis.map.fogstart, m.vis.map.fogend = fog0 / 12.0, fog1 / 12.0
  m.vis.global_.azimuth, m.vis.global_.elevation = 37.6, -22.0


def serve(out, model=None, meta=None):
  from mujoco.studio import launch_web, viewer_protocol
  from mujoco.studio.app.plugins import App, SIM_PLUGINS
  import sim_plugin
  import viewer_plugin
  if model is None:
    model, meta = load(out)

  # The controller can report more telemetry fields than the viewer message knows about;
  # keep only the known ones so one new metric never stops the farm.
  import dataclasses
  import messages as user_messages
  _Telem = user_messages.FarmTelemetry
  _known = {f.name for f in dataclasses.fields(_Telem)}
  sim_plugin.user_messages.FarmTelemetry = lambda **kw: _Telem(**{k: v for k, v in kw.items() if k in _known})

  frame_overview(model)

  class HostedSim(sim_plugin.SimPlugin):
    auto_loop_s = LOOP_S

  from mujoco.studio import messages
  from mujoco.studio.app.plugins import Config
  imgui = viewer_plugin.imgui

  class _FoldControlCenter:
    """imgui, except the Control Center window is created folded (visitors land on the farm itself)."""
    def __getattr__(self, name):
      return getattr(imgui, name)

    def Begin(self, title, *args, **kw):  # noqa: N802 (imgui name)
      if title.endswith("###CEAFarmControlCenter"):
        imgui.SetNextWindowCollapsed(True, imgui.Cond.FirstUseEver)
      return imgui.Begin(title, *args, **kw)

  viewer_plugin.imgui = _FoldControlCenter()

  class HostedViewer(viewer_plugin.ViewerPlugin):
    """The Control Center can't be closed for good: with one shared farm it would vanish for every visitor."""

    @messages.handler
    def on_build_gui(self, event: messages.BuildGuiEvent) -> None:
      self.window_open = True
      return super().on_build_gui(event)

  sim = HostedSim()
  sim.meta = meta
  port = int(os.environ.get("STUDIO_PORT", "8001"))
  # Loopback only: the public side is front_proxy.py.
  cfg = viewer_protocol.ViewerConfig(gfx="web", http_port=port, title="RoboFarm One", private=True)
  launch_web.run(cfg, model=model, plugins=[App(Config(show_inspector=False)), *SIM_PLUGINS, sim, HostedViewer()])


if __name__ == "__main__":
  mode, out = sys.argv[1], os.path.abspath(os.path.join(_CWD, sys.argv[2]))
  prebuild(out) if mode == "prebuild" else serve(out)
