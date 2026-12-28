"""Prepare MikkTSpace tangents for the standalone copy in sierra_export.mjs."""
from pathlib import Path
import bpy
import bmesh
import sys
key="pajero-h58a" if "pajero-h58a" in sys.argv else "jimny-jb74"
src=Path(f'outputs/coachwork/{key}-v2.blend')
bpy.ops.wm.open_mainfile(filepath=str(src.resolve()),load_ui=False,use_scripts=False)
# Blender requires tris or quads for tangent generation. Triangulate only
# n-gons in memory. Do not write back to the master blend or game export.
for obj in bpy.context.view_layer.objects:
    if obj.type!='MESH' or not obj.data.uv_layers:continue
    mesh=bmesh.new()
    mesh.from_mesh(obj.data)
    polys=[f for f in mesh.faces if len(f.verts)>4]
    if polys:
        bmesh.ops.triangulate(mesh,faces=polys,ngon_method='EAR_CLIP')
        mesh.to_mesh(obj.data)
        obj.data.update()
    mesh.free()
bpy.ops.export_scene.gltf(filepath=str(Path(f'outputs/coachwork/{key}-tangents.glb').resolve()),export_format='GLB',export_extras=True,export_yup=True,use_visible=True,export_tangents=True)
