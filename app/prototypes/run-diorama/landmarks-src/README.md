# Landmark models

Hand-built landmark models for Run Diorama, made with Blender's Python module
(`bpy`, no Blender app needed) from published dimensions.

    python -m venv blender-venv && blender-venv/bin/pip install bpy
    blender-venv/bin/python build.py [id ...]      # writes ../../../../public/run-diorama/landmarks/<id>.glb
    npx @gltf-transform/cli optimize <id>.glb <id>.glb --compress meshopt --texture-compress false --simplify false --flatten false

- `lm_lib.py`: the modelling kit (boxes, prisms, arches, cables, windows, letters).
- One module per area (`nyc_brooklyn.py`, `nyc_manhattan.py`, …), each with a `MODELS` map of id → builder.
- Blender's x is the landmark's long axis, y is north before turning, z up. Base at z = 0.
- Placement (coordinates, heading, footprint) lives in `../landmarks.ts`.
