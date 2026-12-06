"""Hosts RoboFarm One live on Modal: one shared farm that wakes up when someone visits.

  modal deploy app/prototypes/farmsim/server/modal_app.py

Everyone who opens the link watches the same running farm. One visitor at a time can take the
controls (MuJoCo Studio hands them over in turn); the rest watch. With nobody connected for
SCALEDOWN_S seconds the container stops and costs nothing.
"""
import os
import subprocess

import modal

HERE = os.path.dirname(os.path.abspath(__file__))

# The farm that is served: robofarmsim at a pinned commit (newest scene work, PR 4).
ROBOFARM_REPO = "https://github.com/davidfromkansas/robofarmsim"
ROBOFARM_BRANCH = "claude/seeding-line"
ROBOFARM_COMMIT = os.environ.get("ROBOFARM_COMMIT", "ce673d7")
MENAGERIE = "franka_emika_panda franka_fr3_duo universal_robots_ur5e robotiq_2f85 unitree_g1"

SCALEDOWN_S = 300

image = (
    modal.Image.debian_slim(python_version="3.13")
    .apt_install("git", "libegl1", "libegl-mesa0", "libgl1-mesa-dri", "libgl1", "libosmesa6")
    .pip_install("mujoco==4.1.0", "mujoco-studio==4.1.0", "numpy", "scipy", "pillow", "trimesh", "aiohttp")
    .run_commands(
        f"git clone --branch {ROBOFARM_BRANCH} --single-branch {ROBOFARM_REPO} /robofarmsim"
        f" && git -C /robofarmsim checkout {ROBOFARM_COMMIT}",
        "git clone --depth 1 --filter=blob:none --sparse https://github.com/google-deepmind/mujoco_menagerie"
        f" /root/.cache/mujoco_menagerie && git -C /root/.cache/mujoco_menagerie sparse-checkout set {MENAGERIE}",
    )
    .add_local_file(os.path.join(HERE, "farm_server.py"), "/srv/farm_server.py", copy=True)
    .add_local_file(os.path.join(HERE, "front_proxy.py"), "/srv/front_proxy.py", copy=True)
    # Build and compile the farm once, in the image, so a cold start only loads it (~40 s, not ~3 min).
    .run_commands("cd /srv && MUJOCO_GL=egl ROBOFARM_ROOT=/robofarmsim python farm_server.py prebuild /srv/out")
    .env({"MUJOCO_GL": "egl", "ROBOFARM_ROOT": "/robofarmsim", "PYTHONUNBUFFERED": "1"})
)

app = modal.App("robofarm-one")


@app.function(image=image, cpu=4.0, memory=6144, max_containers=1, min_containers=0,
              scaledown_window=SCALEDOWN_S, timeout=24 * 3600)
@modal.concurrent(max_inputs=200)
@modal.web_server(8000, startup_timeout=120)
def farm():
  env = dict(os.environ, STUDIO_PORT="8001")
  subprocess.Popen(["python", "/srv/farm_server.py", "serve", "/srv/out"], env=env)
  subprocess.Popen(["python", "/srv/front_proxy.py"], env=dict(env, PORT="8000"))
