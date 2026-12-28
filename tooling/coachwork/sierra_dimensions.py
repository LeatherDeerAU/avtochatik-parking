"""Verify the assembled JB74 panels and tyres, independently of their design cage.

python sierra_dimensions.py [path/to/model.blend] [--json report.json]
"""
import argparse
import json
import math
from pathlib import Path

import bpy
import numpy as np

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('model', nargs='?', type=Path, default=Path('outputs/coachwork/jimny-jb74.blend'))
parser.add_argument('--json', type=Path)
args = parser.parse_args()
bpy.ops.wm.open_mainfile(filepath=str(args.model.resolve()), load_ui=False, use_scripts=False)

# Convert the applied Blender surfaces to +X left, +Y up, +Z forward.
panels = {}
windows = {}
wheels = {}
for obj in bpy.context.view_layer.objects:
    if obj.type != 'MESH' or obj.name == 'Ground':
        continue
    world = obj.matrix_world
    xyz = np.array([(p.x, p.z, -p.y) for p in (world @ v.co for v in obj.data.vertices)])
    panels[obj.name] = xyz
    if obj.name.startswith('Glass ·'):
        for index, material in enumerate(obj.data.materials):
            if material.name not in ('Solar glass', 'Privacy glass'):
                continue
            ids = {i for face in obj.data.polygons if face.material_index == index
                   for i in face.vertices}
            windows[material.name] = xyz[list(ids)]
    if obj.get('wheel'):
        x, y, z = world.translation
        wheels[obj.name] = {
            'hub': [x, z, -y], 'ground': float(xyz[:, 1].min()),
            'diameter': float(np.ptp(xyz[:, 1])), 'width': float(np.ptp(xyz[:, 0]))
        }

def gather(*prefixes):
    return np.concatenate([a for name, a in panels.items() if not prefixes or name.startswith(prefixes)])

def check(name, actual, expected, tolerance=.0001):
    if abs(actual - expected) > tolerance:
        raise ValueError(f'{name} = {actual}, expected {expected} ± {tolerance}')

assert set(wheels) == {'FL', 'FR', 'RL', 'RR'}
for key, data in wheels.items():
    check(key + ' ground', data['ground'], 0, .00001)
    check(key + ' diameter', data['diameter'], .69)
    check(key + ' width', data['width'], .195)
    check(key + ' height', data['hub'][1], .345)
    half = .6975 if key[0]=='F' else .7025
    check(key + ' lateral', data['hub'][0], half if key[1] == 'L' else -half)
    check(key + ' longitudinal', data['hub'][2], 1.095 if key[0] == 'F' else -1.155)

vehicle = gather()
body = np.concatenate([v for k, v in panels.items() if not k.startswith('Spare')])
screen = gather('Windshield frame')
centre = screen[np.abs(screen[:, 0]) < .15]
a, b = centre[np.argmin(centre[:, 1])], centre[np.argmax(centre[:, 1])]
# Measure glass at the level centre of each pane, avoiding corner radii
# and the local drop next to the mirror. Sill datum = upper lip of the step.
solar, privacy = windows['Solar glass'], windows['Privacy glass']
door = solar[(solar[:, 0] > .63) & (np.abs(solar[:, 2]) < .2)]
rear = privacy[(privacy[:, 0] > .63) & (np.abs(privacy[:, 2] + .98) < .20)]
windshield = solar[np.abs(solar[:, 0]) < .12]
rocker = gather('Rocker guard')
roof_height = max(v[:, 1].max() for k,v in panels.items() if not k.startswith('Scuttle vents'))
body_height = roof_height - rocker[:, 1].max()
spare = gather('Spare')
lights = gather('Lamp · projector')
values = {
    'sill_bottom': float(rocker[:, 1].min()),
    'sill_top': float(rocker[:, 1].max()),
    'glass_bottom': float(door[:, 1].min()),
    'bonnet_length': float(np.ptp(gather('Bonnet')[:, 2])),
    'spare_axis': float((spare[:, 1].min() + spare[:, 1].max()) / 2),
    'headlamp_diameter': float(np.ptp(lights[:, 1])),
    'length': float(np.ptp(vehicle[:, 2])),
    'bumpers': float(np.ptp(body[:, 2])),
    'height': float(vehicle[:, 1].max()),
    'clearance': float(gather('Chassis', 'Articulated')[:, 1].min()),
    'steel': float(np.ptp(gather('Pressed door skin', 'Continuous wing')[:, 0])),
    'flares': float(np.ptp(gather('Formed wheel arch')[:, 0])),
    'roof_height': float(roof_height),
    'rear_track': wheels['RL']['hub'][0] - wheels['RR']['hub'][0],
    'track': wheels['FL']['hub'][0] - wheels['FR']['hub'][0],
    'wheelbase': wheels['FL']['hub'][2] - wheels['RL']['hub'][2],
    'windscreen_degrees': math.degrees(math.atan2(b[1] - a[1], a[2] - b[2]))
}
for name, pane in [('door', door), ('rear_side', rear), ('windshield', windshield)]:
    glass_height = float(np.ptp(pane[:, 1]))
    ratio = glass_height / body_height
    values[name + '_glass_height'] = glass_height
    values[name + '_glass_fraction'] = float(ratio)
    # Targets estimated from the visible openings of the factory drawing.
    check(name+' clear opening',glass_height,dict(door=.44,rear_side=.427,windshield=.39)[name],.015)
values['length_height_ratio'] = values['bumpers'] / values['roof_height']
check('length/height', values['length_height_ratio'], 2.02, .005)
check('bonnet',values['bonnet_length'],.97,.012)
check('window sill',values['glass_bottom'],1.10,.012)
check('rocker',values['sill_bottom'],.35,.012)
for key, target in dict(length=3.625, bumpers=3.48, spare_axis=.934, headlamp_diameter=.214, roof_height=1.72, height=1.73, clearance=.21,
                        steel=1.48, flares=1.645, track=1.395, rear_track=1.405, wheelbase=2.25).items():
    check(key, values[key], target)
check('centreline frame chord', values['windscreen_degrees'], 55, 1.5)
check('lowest point', vehicle[:, 1].min(), 0, .00001)
print('JB74 dimensions OK', values)
if args.json:
    args.json.write_text(json.dumps(dict(unit='m', values=values, wheels=wheels), indent=2) + '\n',
                         encoding='utf-8')
